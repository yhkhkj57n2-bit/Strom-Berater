"""Boersenpreise (Day-Ahead, Deutschland und Luxemburg) aus zwei Quellen mit denselben Preisen.

SMARD der Bundesnetzagentur bekommt sie von ENTSO-E, dem Verband der europaeischen Netzbetreiber, und hat auch alle frueheren.
Energy-Charts des Fraunhofer ISE nennt ausserdem die Strompreisboerse EPEX SPOT als Quelle und hat deshalb manchmal einen Tag,
der bei SMARD fehlt. Es ist aber zeitweise ueberlastet. Deshalb wird dort nur nach einzelnen Tagen gefragt, die SMARD nicht hat,
und was einmal gefunden wurde, geht nicht wieder verloren (gefunden hier, eigene_preise in prognose.py).

Preise in EUR/MWh als {Beginn der Viertelstunde in Unix-Sekunden: Preis}. Braucht nur die Standardbibliothek.
"""
import collections, datetime as dt, json, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo

ORT = ZoneInfo("Europe/Berlin")
EIN_TAG = dt.timedelta(days=1)
PREISE_AB = "13:00"          # Die Auktion fuer morgen ist fruehestens um 12:55 Uhr ausgewertet


def um(tag, zeit="00:00"):
    return dt.datetime.combine(tag, dt.time.fromisoformat(zeit), ORT)


def hole(url, pausen=(2, 4), frist=20):
    """JSON aus dem Netz. Nach einem Fehler wird nach jeder der Pausen (Sekunden) noch einmal gefragt, ausser es gibt die Adresse nicht."""
    for pause in (*pausen, None):
        try:
            with urllib.request.urlopen(url, timeout=frist) as r:
                return json.load(r)
        except Exception as fehler:
            if pause is None or getattr(fehler, "code", None) == 404:
                raise
            time.sleep(pause)


def smard(von, bis):
    """In Wochendateien. Was noch nicht veroeffentlicht ist, steht dort als null."""
    basis, a, b = "https://www.smard.de/app/chart_data/4169/DE-LU/", um(von).timestamp(), um(bis + EIN_TAG).timestamp()
    wochen = [t for t in hole(basis + "index_quarterhour.json")["timestamps"] if a - 8 * 86400 < t / 1000 < b]
    with ThreadPoolExecutor(5) as pool:
        reihen = list(pool.map(lambda t: hole(f"{basis}4169_DE-LU_quarterhour_{t}.json")["series"], wochen))
    return {t // 1000: p for r in reihen for t, p in r if p is not None and a <= t / 1000 < b}


ec_ab = 0.0                  # ab wann Energy-Charts wieder gefragt werden darf


def energy_charts(tag, versuche=2):
    """Ein Tag. Ist Energy-Charts ueberlastet, kommt nur zurueck, was dort schon fertig bereitliegt, sonst nach 30 Sekunden Fehler 504.
    Mal liegt die Antwort auf die Frage nur mit start bereit, mal die auf start und end. Deshalb wechseln sich beide ab."""
    global ec_ab
    for i in range(versuche):
        time.sleep(max(0.0, ec_ab - time.monotonic()))
        ec_ab = time.monotonic() + 31                # erlaubt sind 2 Abfragen je Minute
        try:
            j = hole(f"https://api.energy-charts.info/price?bzn=DE-LU&start={tag}" + f"&end={tag}" * (i % 2), (), 40)
            break
        except Exception as fehler:
            if getattr(fehler, "code", None) == 404:
                return {}                            # noch nicht veroeffentlicht
            if i == versuche - 1:
                raise
    if j["unit"].replace(" ", "") != "EUR/MWh":
        raise ValueError(f"unbekannte Einheit {j['unit']}")
    a, b = um(tag).timestamp(), um(tag + EIN_TAG).timestamp()
    return {t: p for t, p in zip(j["unix_seconds"], j["price"], strict=True) if p is not None and a <= t < b}


def frage(name, abruf):
    try:
        return abruf()
    except Exception as fehler:
        print(name, "antwortet nicht:", fehler, flush=True)
        return {}


def luecken(punkte, tage):
    """Die Tage, an denen nicht jede Viertelstunde einen Preis hat"""
    n = collections.Counter(dt.datetime.fromtimestamp(t, ORT).date() for t in punkte)
    return [t for t in tage if n[t] * 900 < um(t + EIN_TAG).timestamp() - um(t).timestamp()]


def faellige_tage(jetzt):
    """Die Tage, deren Preise es schon geben muesste: heute und ab PREISE_AB auch morgen"""
    heute = jetzt.date()
    return [heute, heute + EIN_TAG] if jetzt.timestamp() >= um(heute, PREISE_AB).timestamp() else [heute]


def gefunden():
    """Preise, die faellig.py beim Nachsehen gefunden und an diesen Lauf weitergegeben hat"""
    return {int(t): p for t, p in json.loads(os.environ.get("PREISE") or "{}").items()}


def suche(tag):
    """Die erste Quelle, die den ganzen Tag hat, und ihre Preise"""
    for name, abruf in (("Der vorige Job", gefunden), ("SMARD", lambda: smard(tag, tag)), ("Energy-Charts", lambda: energy_charts(tag))):
        punkte = frage(name, abruf)
        if not luecken(punkte, [tag]):
            return name, punkte
    return None, {}


def lade(von, jetzt, bekannt):
    """Alle Preise ab von. Was SMARD nicht hat, kommt aus bekannt, den Preisen frueherer Laeufe, und sonst von Energy-Charts."""
    punkte = {**bekannt, **frage("SMARD", lambda: smard(von, jetzt.date() + EIN_TAG))}
    for tag in luecken(punkte, faellige_tage(jetzt)):
        neu = frage("Energy-Charts", lambda: energy_charts(tag, versuche=3))
        print(f"{tag} fehlt bei SMARD, Energy-Charts hat", len(neu), "Viertelstunden")
        punkte = {**neu, **punkte}
    return punkte
