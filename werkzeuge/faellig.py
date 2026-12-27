"""Ist ein Rechenlauf faellig?

GitHub startet geplante Laeufe oft erst 40 bis 60 Minuten spaeter und laesst manche ganz aus. Der Zeitplan fragt deshalb
haeufig nach, und dieses Skript entscheidet nach deutscher Uhrzeit. Gerechnet wird, wenn
  1. seit dem letzten Rechenstand eine der Uhrzeiten in LAEUFE vergangen ist oder
  2. nach dem ersten Mittagslauf die Boersenpreise fuer morgen noch fehlen und SMARD sie jetzt hat.
Mit --warten 45 wartet das Skript auf den naechsten Termin, wenn er hoechstens 45 Minuten entfernt ist. So startet der
Lauf puenktlich, obwohl GitHub nur etwa alle 40 bis 60 Minuten nachfragt.
Ausgabe fuer GitHub Actions:  faellig=ja  oder  faellig=nein
"""
import datetime as dt, json, os, pathlib, sys, time, urllib.request
from zoneinfo import ZoneInfo

ORT = ZoneInfo("Europe/Berlin")
LAEUFE = ("04:00", "13:30", "14:30")
NACHHOLEN_AB = "13:30"
SMARD = "https://www.smard.de/app/chart_data/4169/DE-LU/"
DATEN = pathlib.Path(__file__).resolve().parent.parent / "daten" / "preise.json"


def um(tag, zeit):
    return dt.datetime.combine(tag, dt.time.fromisoformat(zeit), ORT)


def letzter_termin(jetzt):
    return max(z for n in (0, 1) for l in LAEUFE if (z := um(jetzt.date() - dt.timedelta(days=n), l)).timestamp() <= jetzt.timestamp())


def bis_termin(jetzt):
    """Sekunden bis zum naechsten Termin"""
    return min(s for n in (0, 1) for l in LAEUFE if (s := um(jetzt.date() + dt.timedelta(days=n), l).timestamp() - jetzt.timestamp()) > 0)


def morgen_fehlt(jetzt, prognose_ab):
    return prognose_ab <= um(jetzt.date() + dt.timedelta(days=1), "00:00").timestamp()


def smard_hat_morgen(jetzt):
    def hole(datei):
        with urllib.request.urlopen(urllib.request.Request(SMARD + datei, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r:
            return json.load(r)
    ab, bis = (um(jetzt.date() + dt.timedelta(days=n), "00:00").timestamp() * 1000 for n in (1, 2))
    for woche in hole("index_quarterhour.json")["timestamps"][-2:]:
        if any(wert is not None and ab <= t < bis for t, wert in hole(f"4169_DE-LU_quarterhour_{woche}.json")["series"]):
            return True
    return False


def grund(jetzt, stand, prognose_ab, hat_morgen=smard_hat_morgen):
    termin = letzter_termin(jetzt)
    if stand < termin.timestamp():
        return f"Lauf von {termin:%H:%M} Uhr steht aus"
    if jetzt.timestamp() >= um(jetzt.date(), NACHHOLEN_AB).timestamp() and morgen_fehlt(jetzt, prognose_ab):
        try:
            if hat_morgen(jetzt):
                return "Boersenpreise fuer morgen sind da"
        except Exception as fehler:
            print("SMARD nicht erreichbar:", fehler)
    return None


if __name__ == "__main__":
    d, jetzt = json.loads(DATEN.read_text()), dt.datetime.now(ORT)
    g = grund(jetzt, d["stand"], d["prognoseAb"])
    grenze = int(sys.argv[sys.argv.index("--warten") + 1]) * 60 if "--warten" in sys.argv else 0
    if not g and (rest := bis_termin(jetzt)) <= grenze:
        print(f"Warte {rest / 60:.0f} Minuten auf den naechsten Termin", flush=True)
        time.sleep(rest + 1)
        jetzt = dt.datetime.now(ORT)
        g = grund(jetzt, d["stand"], d["prognoseAb"])
    print(f"{jetzt:%d.%m.%Y %H:%M} Uhr:", g or "nichts zu tun")
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"faellig={'ja' if g else 'nein'}\n")
