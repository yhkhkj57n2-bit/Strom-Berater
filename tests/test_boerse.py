"""Boersenpreise aus zwei Quellen: Luecken, Ausfall, Zeitumstellung. Spricht nie mit den echten Quellen."""
import contextlib, datetime as dt, io, json, os, pathlib, sys, tempfile, unittest, urllib.error
from unittest import mock
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "werkzeuge"))
import boerse as b
try:
    import pandas as pd, prognose as P
except ImportError:
    P = None

TAG = dt.date(2027, 1, 2)
VOR, NACH = TAG - b.EIN_TAG, TAG + b.EIN_TAG


def reihe(tag, wert):
    """Ein ganzer Tag als [(Zeit in Sekunden, Preis)]; wert ist eine Zahl, None oder eine Funktion der Viertelstunde"""
    a, e = b.um(tag).timestamp(), b.um(tag + b.EIN_TAG).timestamp()
    return [(int(a) + i * 900, wert(i) if callable(wert) else wert) for i in range(int(e - a) // 900)]


class Quellen(unittest.TestCase):
    def setUp(self):
        self.smard, self.ec, self.fragen = {}, {}, []       # je Tag ein Preis, oder statt allem ein Fehler
        self.nur_mit_ende, self.uhr, self.wann = False, 1000.0, []
        for p in (mock.patch.object(b, "hole", self.hole), mock.patch.object(b, "ec_ab", 0.0), mock.patch("time.sleep", self.schlafe), mock.patch("time.monotonic", lambda: self.uhr)):
            p.start()
            self.addCleanup(p.stop)

    def schlafe(self, sekunden):
        self.uhr += sekunden

    def hole(self, url, pausen=(), frist=0):
        quelle = "smard" if "smard.de" in url else "ec"
        daten = getattr(self, quelle)
        if quelle == "ec":
            self.fragen.append(url.split("start=")[1])
            self.wann.append(self.uhr)
            if self.nur_mit_ende and "&end=" not in url:
                raise OSError("504")
        if isinstance(daten, Exception):
            raise daten
        if url.endswith("index_quarterhour.json"):
            return {"timestamps": [b.um(dt.date(2026, 12, 28)).timestamp() * 1000]}
        if quelle == "smard":
            return {"series": [[t * 1000, p] for tag, w in daten.items() for t, p in reihe(tag, w)]}
        punkte = [x for tag, w in daten.items() if self.fragen[-1] in (f"{tag}", f"{tag}&end={tag}") for x in reihe(tag, w)]
        if not punkte:
            raise urllib.error.HTTPError(url, 404, "no content available", {}, None)
        return {"unix_seconds": [t for t, _ in punkte], "price": [p for _, p in punkte], "unit": "EUR / MWh"}

    def lade(self, uhrzeit="14:00", bekannt=()):
        """Preis um 12 Uhr gestern, heute und morgen"""
        with contextlib.redirect_stdout(io.StringIO()) as aus:
            punkte = b.lade(VOR, b.um(TAG, uhrzeit), dict(bekannt))
        self.text = aus.getvalue()
        return [punkte.get(int(b.um(t, "12:00").timestamp())) for t in (VOR, TAG, NACH)]

    def test_eine_quelle_reicht(self):
        self.smard = {VOR: 50, TAG: 60, NACH: 70}
        self.assertEqual(self.lade(), [50, 60, 70])
        self.assertEqual(self.fragen, [])

    def test_zweite_quelle_fuellt_den_fehlenden_tag(self):
        self.smard, self.ec = {VOR: 50, TAG: None, NACH: 70}, {TAG: 61, NACH: 99}
        self.assertEqual(self.lade(), [50, 61, 70])                   # was SMARD hat, gilt
        self.assertEqual(self.fragen, ["2027-01-02"])
        self.smard[NACH] = None
        self.assertEqual(self.lade(), [50, 61, 99])
        self.assertEqual(self.lade("12:59"), [50, 61, None])          # nach morgen wird erst ab 13 Uhr gefragt

    def test_schon_bekannte_preise(self):
        self.smard, self.ec = {VOR: 50, TAG: None, NACH: None}, OSError("aus")
        self.assertEqual(self.lade(bekannt=reihe(TAG, 62) + reihe(VOR, 1)), [50, 62, None])
        self.assertEqual(self.fragen, ["2027-01-03", "2027-01-03&end=2027-01-03", "2027-01-03"])
        self.assertIn("Energy-Charts antwortet nicht: aus", self.text)

    def test_ausfall(self):
        self.smard, self.ec = OSError("aus"), {VOR: 50, TAG: 60}
        self.assertEqual(self.lade(), [None, 60, None])
        self.assertIn("SMARD antwortet nicht: aus", self.text)
        self.ec = OSError("auch aus")
        self.assertEqual(self.lade(), [None] * 3)

    def test_zweite_form_der_frage_und_abstand(self):
        self.smard, self.ec, self.nur_mit_ende = {}, {TAG: 60, NACH: 70}, True
        self.assertEqual(self.lade(), [None, 60, 70])
        self.ec = OSError("aus")
        self.assertEqual(self.lade(), [None] * 3)
        self.assertEqual(len(self.wann), 4 + 6)
        self.assertTrue(all(y - x >= 31 for x, y in zip(self.wann, self.wann[1:])), self.wann)       # erlaubt sind 2 Fragen je Minute

    def test_wer_hat_den_tag(self):
        halb = lambda i: 60 if i < 90 else None
        for smard, ec, soll in (({TAG: 60}, {TAG: 60}, "SMARD"), ({TAG: None}, {TAG: 60}, "Energy-Charts"), ({TAG: halb}, {TAG: 60}, "Energy-Charts"),
                                ({TAG: None}, {TAG: halb}, None), ({}, {}, None), (OSError("aus"), {TAG: 60}, "Energy-Charts"), ({TAG: 60}, OSError("aus"), "SMARD")):
            self.smard, self.ec = smard, ec
            with contextlib.redirect_stdout(io.StringIO()):
                name, punkte = b.suche(TAG)
            self.assertEqual((name, len(punkte)), (soll, 96 if soll else 0))

    def test_gefundene_preise_gehen_nicht_verloren(self):
        """Was das Nachsehen gefunden hat, braucht der Rechenlauf nicht noch einmal abzufragen"""
        self.smard = self.ec = OSError("aus")
        with mock.patch.dict(os.environ, PREISE=json.dumps(dict(reihe(TAG, 60)))):
            self.assertEqual(b.suche(TAG), ("Der vorige Job", dict(reihe(TAG, 60))))
            self.assertEqual(self.lade("09:00", b.gefunden()), [None, 60, None])
        self.assertEqual(self.fragen, [])
        for leer in ("", "{}"):
            with mock.patch.dict(os.environ, PREISE=leer):
                self.assertEqual(b.gefunden(), {})

    def test_falsche_einheit_wird_abgelehnt(self):
        with mock.patch.object(b, "hole", lambda *x, **y: {"unix_seconds": [0], "price": [1], "unit": "ct/kWh"}), self.assertRaises(ValueError):
            b.energy_charts(TAG)

    def test_zeitumstellung(self):
        for tag, viertel in ((dt.date(2027, 3, 28), 92), (dt.date(2026, 10, 25), 100)):
            r = dict(reihe(tag, 50))
            self.assertEqual(len(r), viertel)
            self.assertEqual(b.luecken(r, [tag]), [])
            r.popitem()
            self.assertEqual(b.luecken(r, [tag]), [tag])


class Holen(unittest.TestCase):
    def test_wiederholen(self):
        for fehler, aufrufe in ((OSError("aus"), 3), (urllib.error.HTTPError("", 404, "fehlt", {}, None), 1)):
            with mock.patch("urllib.request.urlopen", side_effect=fehler) as u, mock.patch("time.sleep") as s, self.assertRaises(OSError):
                b.hole("https://beispiel.invalid")
            self.assertEqual((u.call_count, [x.args[0] for x in s.call_args_list]), (aufrufe, [2, 4][:aufrufe - 1]))


@unittest.skipIf(P is None, "pandas oder scikit-learn fehlt")
class Gemerkt(unittest.TestCase):
    def test_eigene_preise(self):
        """Feste Preise der letzten Vorschau je Viertelstunde, aeltere Tage je Stunde, Prognosen nie"""
        with tempfile.TemporaryDirectory() as ordner:
            ziel, archiv, zeit = pathlib.Path(ordner) / "preise.json", pathlib.Path(ordner) / "archiv.json", lambda t, u: int(b.um(t, u).timestamp())
            with mock.patch.multiple(P, ZIEL=ziel, ARCHIV=archiv):
                self.assertEqual(P.eigene_preise(), {})
                ziel.write_text(json.dumps({"start": zeit(TAG, "00:00"), "schritt": 900, "boerse": [6.12] * 192, "tief": [6.12] * 96 + [3] * 96, "hoch": [6.12] * 96 + [9] * 96}))
                archiv.write_text(json.dumps({"tage": {"2026-10-25": {"ist": [5.0] * 24}, "2026-03-29": {"ist": [4.0, 4.0, None] + [4.0] * 21}, str(NACH): {"v": {}}}}))
                e = P.eigene_preise()
        self.assertEqual(len(e), 96 + 24 + 23)
        self.assertAlmostEqual(e[zeit(TAG, "23:45")], 61.2)
        self.assertEqual((e[zeit(dt.date(2026, 10, 25), "12:00")], e.get(zeit(dt.date(2026, 10, 25), "12:15")), e.get(zeit(NACH, "00:00"))), (50, None, None))

    def test_halber_tag_gilt_als_unbekannt(self):
        raster = pd.date_range(pd.Timestamp(TAG, tz=P.TZ).tz_convert("UTC"), periods=288, freq="15min")
        fest = P.feste_preise(pd.Series(50.0, index=raster[:180]), raster)
        self.assertEqual((fest.notna().sum(), fest.first_valid_index(), fest.last_valid_index()), (96, raster[0], raster[95]))


if __name__ == "__main__":
    unittest.main()
