"""Schreibt betreiber.json fuer Impressum und Datenschutz.

Aufruf:  IMPRESSUM="..." python werkzeuge/impressum.py _site/betreiber.json
Quelle ist das GitHub-Secret IMPRESSUM mit einer Angabe je Zeile: Name, Strasse und Hausnummer, PLZ und Ort, E-Mail,
wer mag auch Telefon. Die Angaben selbst werden nie ausgegeben, denn die Protokolle der Auslieferung sind oeffentlich.
"""
import json, os, pathlib, re, sys

VORSATZ = re.compile(r"^(name|anschrift|adresse|stra(ß|ss)e|ort|e-?mail|mail|tel(efon)?|mobil)\.?\s*:\s*", re.I)


def lesen(text):
    aus, rest = {"name": "", "anschrift": [], "email": "", "telefon": ""}, []
    for zeile in (z.strip().strip(",;") for z in text.splitlines()):
        wert = VORSATZ.sub("", zeile).strip()
        if not wert:
            continue
        if re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}", wert):
            aus["email"] = aus["email"] or wert
        elif re.match(r"(tel|mobil)", zeile, re.I) or re.fullmatch(r"\+?[\d\s()/.-]{6,}", wert):
            aus["telefon"] = aus["telefon"] or wert
        else:
            rest.append(wert)
    aus["name"], aus["anschrift"] = (rest[0], rest[1:]) if rest else ("", [])
    ort = [z for z in aus["anschrift"] if re.match(r"(D-?\s?)?\d{5}\s+\S", z)]
    strasse = [z for z in aus["anschrift"] if z not in ort and re.search(r"\d", z) and not re.search(r"postfach|packstation", z, re.I)]
    aus["fehlt"] = [was for was, da in (("Name", aus["name"]), ("Straße und Hausnummer", strasse), ("Postleitzahl und Ort", ort), ("E-Mail", aus["email"])) if not da]
    return aus


if __name__ == "__main__":
    d = lesen(os.environ.get("IMPRESSUM", ""))
    pathlib.Path(sys.argv[1]).write_text(json.dumps(d, ensure_ascii=False) + "\n", encoding="utf-8")
    if not any((d["name"], d["anschrift"], d["email"])):
        print("Kein Secret IMPRESSUM: Die App zeigt kein Impressum.")
    else:
        print("::warning::Impressum unvollstaendig. Im Secret IMPRESSUM fehlt: " + ", ".join(d["fehlt"]) if d["fehlt"] else "Impressum vollstaendig")
