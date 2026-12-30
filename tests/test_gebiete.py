"""Sonnenvorhersage je Postleitzahlgebiet: Zeitversatz, Luecken, Ausfall. Braucht pandas und scikit-learn."""
import contextlib, io, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "werkzeuge"))
try:
    import pandas as pd, prognose as P
except ImportError:
    P = None


@unittest.skipIf(P is None, "pandas oder scikit-learn fehlt")
class Gebiete(unittest.TestCase):
    st = pd.date_range("2026-12-29T23:00Z", periods=24, freq="h") if P else None

    def antwort(self, wert, leer=()):
        def laden(url):
            g = next(k for k, (la, lo) in P.GEBIETE.items() if f"lat={la}&lon={lo}&" in url)
            if g in leer:
                raise OSError("nicht erreichbar")
            return {"weather": [{"timestamp": t.isoformat(), "solar": wert(g, i)} for i, t in enumerate(pd.date_range(self.st[0], periods=26, freq="h"))]}
        return laden

    def test_versatz_und_einheit(self):
        a = P.strahlung_gebiete(self.st, self.antwort(lambda g, i: i / 1000))     # der Wert um 13 Uhr gilt fuer 12 bis 13 Uhr
        self.assertEqual(set(a), set(P.GEBIETE)); self.assertEqual(a["72"]["w"], list(range(1, 25))); self.assertEqual(a["10"]["o"], list(P.GEBIETE["10"]))

    def test_luecken_aus_nachbarn(self):
        with contextlib.redirect_stderr(io.StringIO()):
            a = P.strahlung_gebiete(self.st, self.antwort(lambda g, i: None if g == "80" and i == 5 else 0.3 if g[0] in "89" else 0.1, leer=("81",)))
        self.assertEqual(a["80"]["w"][4], 300); self.assertEqual(a["81"]["w"], [300] * 24); self.assertEqual(a["20"]["w"], [100] * 24)

    def test_ausfall(self):
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(P.strahlung_gebiete(self.st, self.antwort(lambda g, i: 0, leer=tuple(P.GEBIETE))), {})

    def test_punkte(self):
        self.assertEqual(len(P.GEBIETE), 95); self.assertTrue(all(47.2 < la < 55.1 and 5.8 < lo < 15.1 for la, lo in P.GEBIETE.values()))


if __name__ == "__main__":
    unittest.main()
