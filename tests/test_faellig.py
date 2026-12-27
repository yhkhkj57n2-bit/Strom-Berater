"""python3 -m unittest discover -s tests"""
import datetime as dt, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "werkzeuge"))
import faellig as f


def z(text):
    return dt.datetime.fromisoformat(text).replace(tzinfo=f.ORT)


class Faellig(unittest.TestCase):
    def grund(self, jetzt, stand, bekannt_bis, smard=False):
        def frage(_):
            if smard is None:
                raise AssertionError("SMARD haette nicht gefragt werden duerfen")
            if isinstance(smard, Exception):
                raise smard
            return smard
        return f.grund(z(jetzt), z(stand).timestamp(), z(bekannt_bis).timestamp(), frage)

    def test_uhrzeiten(self):
        morgen, danach = "2026-12-26T00:00", "2026-12-27T00:00"
        self.assertIsNone(self.grund("2026-12-25T03:59", "2026-12-24T14:35", morgen, None))
        self.assertIn("04:00", self.grund("2026-12-25T04:00", "2026-12-24T14:35", morgen, None))
        self.assertIn("04:00", self.grund("2026-12-25T06:40", "2026-12-24T14:35", morgen, None))         # verspaetet
        self.assertIsNone(self.grund("2026-12-25T13:29", "2026-12-25T04:01", morgen, None))
        self.assertIn("13:30", self.grund("2026-12-25T13:30", "2026-12-25T04:01", morgen, None))
        self.assertIsNone(self.grund("2026-12-25T14:15", "2026-12-25T13:31", danach, None))
        self.assertIn("14:30", self.grund("2026-12-25T14:31", "2026-12-25T13:31", danach, None))
        self.assertIsNone(self.grund("2026-12-25T16:52", "2026-12-25T14:31", danach, None))

    def test_preise_nachholen(self):
        a = ("2026-12-25T15:00", "2026-12-25T14:31", "2026-12-26T00:00")
        self.assertIn("morgen", self.grund(*a, True))
        self.assertIsNone(self.grund(*a, False))
        self.assertIsNone(self.grund(*a, OSError("aus")))

    def test_warten(self):
        for jetzt, minuten in (("2026-12-27T03:49", 11), ("2026-12-26T13:11", 19), ("2026-12-26T14:14", 16), ("2026-12-26T14:30", 13.5 * 60), ("2026-12-26T23:00", 300)):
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
