"""Erzeugt netzbetreiber.js: Netzentgelte je Netzbetreiber und Jahr, mit Modul 3.

Aufruf:  git clone --depth 1 https://github.com/MaStr/dynamic_energy_fees sammlung
         python werkzeuge/netzbetreiber.py sammlung
Braucht: pyyaml
Quellen: offene Sammlung dynamic_energy_fees (MIT-Lizenz, siehe LIZENZEN.md) und werkzeuge/netzbetreiber_eigene.json.
Jeder Wert wird gegen die Regeln der Bundesnetzagentur (BK8-22/010-A) geprueft. Bei einem Fehler wird nichts geschrieben.
"""
import datetime as dt, json, pathlib, re, subprocess, sys
import yaml

HIER = pathlib.Path(__file__).resolve().parent
ZIEL = HIER.parent / "netzbetreiber.js"
EIGEN = json.loads((HIER / "netzbetreiber_eigene.json").read_text())
MIN = lambda s: int(s[:2]) * 60 + int(s[3:])
UHR = lambda m: "%02d:%02d" % divmod(m % 1440, 60)


def yaml_uhr(x):
    return x if isinstance(x, str) else UHR(x)          # YAML liest 10:00 ohne Anfuehrungszeichen als Zahl


def fenster_aus(tag):
    """Tagesablauf -> [[Art, von, bis], ...] ohne Standardtarif; 23-24 und 0-5 Uhr werden zu 23-5."""
    f = [[x["tariff"], yaml_uhr(x["from"]), UHR(MIN(yaml_uhr(x["to"])))] for x in tag if x["tariff"] != "ST"]
    if len(f) > 1 and f[0][1] == "00:00" and f[-1][2] == "00:00" and f[0][0] == f[-1][0]:
        f = [*f[1:-1], [f[0][0], f[-1][1], f[0][2]]]
    return f


def aus_sammlung(ordner):
    for datei in sorted((ordner / "operators" / "de").glob("*.yaml")):
        text = datei.read_text()
        d = yaml.safe_load(text)
        jahre = {}
        for jahr, quartale in d["tariffs"].items():
            if int(jahr) < 2026:
                continue
            preis, muster = {}, {}
            for q, tag in quartale.items():
                for x in tag:
                    preis.setdefault(x["tariff"], set()).add(float(x["price_ct_kwh_net"]))
                if len(tag) > 1:
                    muster[int(q[1])] = fenster_aus(tag)
            if any(len(v) != 1 for v in preis.values()) or len({str(m) for m in muster.values()}) != 1:
                raise SystemExit(f"{datei.stem} {jahr}: mehrere Preise oder Zeitfenster, das kann die App nicht abbilden")
            e = {"ap": min(preis["ST"]), "ht": min(preis["HT"]), "nt": min(preis["NT"]), "f": next(iter(muster.values())), "q": sorted(muster)}
            abschnitt = text.split(f'"{jahr}":')[-1] if f'"{jahr}":' in text else ""
            kopf = " ".join(re.findall(rf"# Stand {jahr}: (.*)", text))
            if re.search(r"^vorläufig", kopf) or "# VORLÄUFIG" in abschnitt[:400]:
                e["v"] = 1
            jahre[jahr] = e
        quelle = re.findall(r"# Quelle 2027: (https?://\S+\.\S+/\S*)", text) or re.findall(r"# Quelle: (https?://\S+)", text)
        yield d["id"], {"web": d["website"], "quelle": quelle[0] if quelle else d["website"], "jahre": jahre}


def aus_eigenen():
    for id, d in EIGEN["betreiber"].items():
        jahre = {j: {"ap": x["ap"], "ht": x["ht"], "nt": x["nt"], "f": [[a, *z.split("-")] for a in ("HT", "NT") for z in x[a]], "q": x["q"]} for j, x in d.items() if j.isdigit()}
        yield id, {"web": d["web"], "quelle": d["quelle"], "jahre": jahre}


def fehler(jahr, e):
    ap, ht, nt = e["ap"], e["ht"], e["nt"]
    if not (1 < ap < 20 and ap < ht <= 2 * ap + .02 and .1 * ap - .02 <= nt <= .4 * ap + .02):
        yield f"Preise passen nicht zu den Regeln: {ap}/{ht}/{nt}"
    if len(e["q"]) < 2 or not set(e["q"]) <= {1, 2, 3, 4}:
        yield f"Quartale {e['q']}"
    belegt, stunden = [None] * 96, 0
    for art, von, bis in e["f"]:
        a, b = MIN(von), MIN(bis) or 1440
        if a % 15 or b % 15 or a == b:
            yield f"Zeitfenster {von}-{bis}"
        for m in range(a, b if b > a else b + 1440, 15):
            if belegt[m // 15 % 96]:
                yield f"Zeitfenster ueberschneiden sich um {UHR(m)}"
            belegt[m // 15 % 96] = art
    if belegt.count("HT") < 8 or "NT" not in belegt:
        yield "Hochtarif unter 2 Stunden oder kein Niedertarif"


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    ordner = pathlib.Path(sys.argv[1])
    namen = {**{k: (v, "r") for k, v in EIGEN["namen"].items()}, **{k: (v, "s") for k, v in EIGEN["staedte"].items()}}
    alle, probleme = {}, []
    for quelle in (aus_sammlung(ordner), aus_eigenen()):          # eigene Eintraege gehen vor
        for id, d in quelle:
            if id in EIGEN["weglassen"]:
                continue
            if id not in namen:
                probleme.append(f"{id}: Anzeigename fehlt in netzbetreiber_eigene.json")
                continue
            for j, e in d["jahre"].items():
                probleme += [f"{id} {j}: {x}" for x in fehler(j, e)]
            alle[id] = {"n": namen[id][0], "g": namen[id][1], "u": d["quelle"] if d["quelle"].startswith("https://") else d["web"], "j": d["jahre"]}
    if probleme:
        raise SystemExit("Nichts geschrieben:\n" + "\n".join(probleme))
    stand = max(subprocess.run(["git", "-C", str(ordner), "log", "-1", "--format=%cs"], capture_output=True, text=True, check=True).stdout.strip(), *(d["stand"] for d in EIGEN["betreiber"].values()))
    sortiert = dict(sorted(alle.items(), key=lambda x: (x[1]["g"], x[1]["n"].lower())))
    zeilen = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False, separators=(',', ':'))}" for k, v in sortiert.items())
    ZIEL.write_text(f"""// Erzeugt von werkzeuge/netzbetreiber.py, nicht von Hand ändern. Quellen und Lizenz: LIZENZEN.md
// n = Name, g = r(egional) oder s(tadt), u = Preisblatt, j = Jahre. Netto in ct/kWh: ap = Arbeitspreis und Standardtarif,
// ht/nt = Hoch- und Niedertarif in Modul 3, f = Zeitfenster, q = Quartale mit Zeitfenstern, v = noch vorläufig.
export const NETZ_STAND = "{stand}";
export const NETZBETREIBER = {{
{zeilen},
}};
""")
    print(len(alle), "Netzbetreiber,", sum(1 for d in alle.values() if d["j"].get("2027", {}).get("v")), "davon 2027 noch vorlaeufig, Stand", stand, "|", ZIEL.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
