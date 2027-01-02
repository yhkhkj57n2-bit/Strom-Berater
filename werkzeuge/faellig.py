"""Ist ein Rechenlauf faellig?

GitHub startet geplante Laeufe oft erst 40 bis 60 Minuten spaeter und laesst manche ganz aus. Der Zeitplan fragt deshalb
haeufig nach, und dieses Skript entscheidet nach deutscher Uhrzeit. Gerechnet wird, wenn
  1. seit dem letzten Rechenstand eine der Uhrzeiten in LAEUFE vergangen ist oder
  2. Boersenpreise fehlen, die es schon geben muesste, und eine der beiden Quellen sie jetzt hat (boerse.py):
     die fuer heute zu jeder Uhrzeit, die fuer morgen ab 13 Uhr.
Mit --warten 60 bleibt das Skript bis zu 60 Minuten dran, wenn in dieser Zeit ein Termin kommt oder solange Preise fehlen.
Nach fehlenden Preisen fragt es alle 5 Minuten. So startet der Lauf puenktlich oder sobald die Preise da sind.
Ausgabe fuer GitHub Actions:  faellig=ja  oder  faellig=nein,  dazu  preise=  mit den gefundenen Preisen
"""
import datetime as dt, json, os, pathlib, sys, time
import boerse
from boerse import EIN_TAG, ORT, PREISE_AB, faellige_tage, um

LAEUFE = ("04:00", "13:30", "14:30")
PAUSE = 300
DATEN = pathlib.Path(__file__).resolve().parent.parent / "daten" / "preise.json"


def letzter_termin(jetzt):
    return max(z for n in (0, 1) for l in LAEUFE if (z := um(jetzt.date() - n * EIN_TAG, l)).timestamp() <= jetzt.timestamp())


def bis_termin(jetzt):
    """Sekunden bis zum naechsten Lauf oder bis die Preise fuer morgen zu erwarten sind"""
    return min(s for n in (0, 1) for l in (*LAEUFE, PREISE_AB) if (s := um(jetzt.date() + n * EIN_TAG, l).timestamp() - jetzt.timestamp()) > 0)


def fehlende_tage(jetzt, d):
    def fest(tag):
        i = round((um(tag).timestamp() - d["start"]) / d["schritt"])
        return 0 <= i < len(d["tief"]) and d["tief"][i] == d["hoch"][i]      # bei einer Prognose liegen sie auseinander
    return [t for t in faellige_tage(jetzt) if not fest(t)]


def grund(jetzt, d, suche=boerse.suche):
    """Warum jetzt gerechnet werden soll, und die dabei gefundenen Preise"""
    termin = letzter_termin(jetzt)
    if d["stand"] < termin.timestamp():
        return f"Lauf von {termin:%H:%M} Uhr steht aus", {}
    for tag in fehlende_tage(jetzt, d):
        name, punkte = suche(tag)
        print(f"{jetzt:%H:%M} Uhr: Boersenpreise fuer {tag} fehlen,", f"{name} hat sie jetzt" if name else "keine Quelle liefert sie", flush=True)
        if name:
            return f"Boersenpreise fuer {tag} sind da", punkte
    return None, {}


def warte_auf_grund(d, sekunden, uhr=lambda: dt.datetime.now(ORT), schlafe=time.sleep, suche=boerse.suche):
    ende = uhr().timestamp() + sekunden
    while True:
        jetzt = uhr()
        g, punkte = grund(jetzt, d, suche)
        pause = min(bis_termin(jetzt) + 1, PAUSE if fehlende_tage(jetzt, d) else 86400)
        if g or uhr().timestamp() + pause > ende:
            return g, punkte
        print(f"{jetzt:%H:%M} Uhr: warte {pause / 60:.0f} Minuten", flush=True)
        schlafe(pause)


if __name__ == "__main__":
    g, punkte = warte_auf_grund(json.loads(DATEN.read_text()), int(sys.argv[sys.argv.index("--warten") + 1]) * 60 if "--warten" in sys.argv else 0)
    print(f"{dt.datetime.now(ORT):%d.%m.%Y %H:%M} Uhr:", g or "nichts zu tun")
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"faellig={'ja' if g else 'nein'}\npreise={json.dumps(punkte)}\n")
