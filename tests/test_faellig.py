"""python3 -m unittest discover -s tests"""
import contextlib, datetime as dt, io, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "werkzeuge"))
import faellig as f


def z(text):
    return dt.datetime.fromisoformat(text).replace(tzinfo=f.ORT)


def daten(stand, feste_tage):
    """Datendatei mit 6 Tagen ab dem Tag des Standes; feste_tage sind die mit Boersenpreis, 0 = erster Tag"""
    start = f.um(z(stand).date()).timestamp()
    return {"stand": z(stand).timestamp(), "start": start, "schritt": 900, "tief": [10 - (i // 96 not in feste_tage) for i in range(576)], "hoch": [10] * 576}


class Faellig(unittest.TestCase):
    def grund(self, jetzt, stand, feste_tage, quelle=None):
        """quelle: Woerterbuch Tag -> Name. None: Es darf gar nicht gefragt werden"""
        def suche(tag):
            if quelle is None:
                raise AssertionError("Die Quellen haetten nicht gefragt werden duerfen")
            return (quelle[str(tag)], {1: 2}) if str(tag) in quelle else (None, {})
        with contextlib.redirect_stdout(io.StringIO()):
            g, punkte = f.grund(z(jetzt), daten(stand, feste_tage), suche)
        self.assertEqual(punkte, {1: 2} if g and "sind da" in g else {})
        return g

    def test_uhrzeiten(self):
        self.assertIsNone(self.grund("2026-12-25T03:59", "2026-12-24T14:35", (0, 1)))
        self.assertIn("04:00", self.grund("2026-12-25T04:00", "2026-12-24T14:35", (0, 1)))
        self.assertIn("04:00", self.grund("2026-12-25T06:40", "2026-12-24T14:35", (0, 1)))         # verspaetet
        self.assertIsNone(self.grund("2026-12-25T12:59", "2026-12-25T04:01", (0,)))
        self.assertIn("13:30", self.grund("2026-12-25T13:30", "2026-12-25T04:01", (0,)))
        self.assertIsNone(self.grund("2026-12-25T14:15", "2026-12-25T13:31", (0, 1)))
        self.assertIn("14:30", self.grund("2026-12-25T14:31", "2026-12-25T13:31", (0, 1)))
        self.assertIsNone(self.grund("2026-12-25T16:52", "2026-12-25T14:31", (0, 1)))

    def test_preise_fuer_morgen(self):
        for jetzt, stand in (("2026-12-25T13:00", "2026-12-25T04:01"), ("2026-12-25T21:50", "2026-12-25T14:31")):
            self.assertEqual(self.grund(jetzt, stand, (0,), {"2026-12-26": "Energy-Charts"}), "Boersenpreise fuer 2026-12-26 sind da")
            self.assertIsNone(self.grund(jetzt, stand, (0,), {}))

    def test_preise_fuer_heute(self):
        # Am Morgen fehlt der heutige Tag: gesucht wird sofort, nach morgen wird erst ab 13 Uhr gefragt
        self.assertIn("2026-12-25", self.grund("2026-12-25T07:10", "2026-12-25T04:01", (), {"2026-12-25": "SMARD", "2026-12-26": "SMARD"}))
        self.assertIsNone(self.grund("2026-12-25T07:10", "2026-12-25T04:01", (), {"2026-12-26": "SMARD"}))
        # Nach Mitternacht gilt der Stand vom Vortag weiter
        self.assertIn("2026-12-26", self.grund("2026-12-26T01:00", "2026-12-25T14:31", (0,), {"2026-12-26": "SMARD"}))
        # Heute bleibt verschollen, morgen ist da: einmal rechnen, dann nicht wieder
        self.assertIn("2026-12-26", self.grund("2026-12-25T15:10", "2026-12-25T14:31", (), {"2026-12-26": "SMARD"}))
        self.assertIsNone(self.grund("2026-12-25T15:30", "2026-12-25T15:12", (1,), {"2026-12-26": "SMARD"}))

    def warte(self, jetzt, stand, feste_tage, minuten, da_ab=None):
        """Grund, Uhrzeit am Ende, Zahl der Fragen nach Preisen"""
        uhr, fragen = [z(jetzt).timestamp()], []
        def schlafe(s):
            uhr[0] += s
        def suche(tag):
            fragen.append(uhr[0])
            return ("SMARD", {1: 2}) if da_ab and uhr[0] >= z(da_ab).timestamp() else (None, {})
        with contextlib.redirect_stdout(io.StringIO()):
            g, _ = f.warte_auf_grund(daten(stand, feste_tage), minuten * 60, lambda: dt.datetime.fromtimestamp(uhr[0], f.ORT), schlafe, suche)
        return g, f"{dt.datetime.fromtimestamp(uhr[0], f.ORT):%H:%M}", len(fragen)

    def test_warten(self):
        frueh, mittag = ("2026-12-25T04:01", (0,)), ("2026-12-25T14:31", (0,))
        da = "Boersenpreise fuer 2026-12-26 sind da"
        self.assertEqual(self.warte("2026-12-25T12:31", *frueh, 60), ("Lauf von 13:30 Uhr steht aus", "13:30", 6))      # gefragt wird ab 13 Uhr
        self.assertEqual(self.warte("2026-12-25T12:31", *frueh, 60, "2026-12-25T13:04"), (da, "13:05", 2))               # die Preise sind frueher da
        self.assertEqual(self.warte("2026-12-25T11:50", *frueh, 60), (None, "11:50", 0))                                 # bis 13 Uhr ist nichts zu tun
        self.assertEqual(self.warte("2026-12-25T18:00", *mittag, 60), (None, "19:00", 13))                               # fehlende Preise: dranbleiben
        self.assertEqual(self.warte("2026-12-25T18:00", *mittag, 60, "2026-12-25T18:21"), (da, "18:25", 6))
        self.assertEqual(self.warte("2026-12-25T18:00", "2026-12-25T14:31", (0, 1), 60), (None, "18:00", 0))             # alles da
        self.assertEqual(self.warte("2026-12-25T13:20", *frueh, 0), (None, "13:20", 1))

    def test_bis_termin(self):
        for jetzt, minuten in (("2026-12-27T03:49", 11), ("2026-12-26T12:31", 29), ("2026-12-26T13:11", 19), ("2026-12-26T14:14", 16), ("2026-12-26T14:30", 13.5 * 60), ("2026-12-26T23:00", 300)):
            self.assertEqual(f.bis_termin(z(jetzt)), minuten * 60, jetzt)

    def test_sommerzeit(self):
        # 13:30 Uhr in Deutschland ist im Sommer 11:30 UTC, im Winter 12:30 UTC
        for tag, utc in (("2026-07-01", 11), ("2026-12-01", 12)):
            t = f.letzter_termin(dt.datetime.fromisoformat(f"{tag}T{utc}:30+00:00").astimezone(f.ORT))
            self.assertEqual(f"{t:%H:%M}", "13:30")
        for tag in ("2026-03-29", "2026-10-25"):
            self.assertEqual(f"{f.letzter_termin(z(tag + 'T05:00')):%d %H:%M}", f"{tag[-2:]} 04:00")


if __name__ == "__main__":
    unittest.main()
