// Fragen der Seite "Angaben". wichtig = zählt für den Fortschritt, wenn = nur unter dieser Bedingung zeigen,
// unbekannt = Knopf "Weiß ich nicht".
import { NETZBETREIBER } from "./netzbetreiber.js";
import { BEISPIEL, inListe } from "./rechnen.js";

const WN = ["?", "Weiß ich nicht"], JA = [[true, "Ja"], [false, "Nein"]];
// Erklärung zur gewählten Antwort bei "Was trifft auf deine Anlage zu?"
const GATEWAY = "Ein Smart Meter hat neben dem digitalen Zähler ein Gateway, das Daten verschickt. Ein digitaler Zähler allein zählt nicht.";
const REGELTEXT = {
  keiner: `Es gilt nur die Grenze beim Einspeisen. Strom darüber ginge verloren und kostet im Auto nichts. ${GATEWAY}`,
  ohne: "Beide Regeln gelten. Eigener Strom kostet im Auto nichts, wenn er über der Grenze liegt oder der Börsenpreis negativ ist.",
  mit: "Bei negativem Börsenpreis bekommst du keine Vergütung. Eigener Strom kostet im Auto dann nichts.",
  alt: "Für kleine Anlagen aus dieser Zeit rechnet die App ohne die beiden neuen Regeln. Hast du trotzdem eine Grenze, trag sie hier ein.",
};
const mitPV = (e, w) => w.hatPV === "ja", mitWP = (e, w) => w.hatPV === "ja" && w.hatWP === true, mitSpeicher = (e, w) => w.hatPV === "ja" && w.speicher > 0;

// Ungefähre Werte: nutzbarer Akku (kWh), Alltagsverbrauch (kWh/100 km), Ladeleistung an der Wallbox (kW)
export const AUTOS = [
  ["Audi Q4 e-tron (77 kWh)", 77, 19, 11], ["BMW i4 eDrive40", 81, 18, 11], ["BMW iX1 xDrive30", 65, 19, 11], ["Cupra Born (58 kWh)", 58, 17, 11],
  ["Dacia Spring", 25, 14.5, 7], ["Fiat 500e (42 kWh)", 37, 15, 11], ["Hyundai Ioniq 5 (77 kWh)", 74, 19, 11], ["Hyundai Kona (65 kWh)", 65, 17, 11],
  ["Kia EV3 (81 kWh)", 78, 17, 11], ["Kia EV6 (77 kWh)", 74, 19, 11], ["Mercedes EQA 250+", 70, 18, 11], ["MG4 (64 kWh)", 62, 18, 11],
  ["Opel Corsa Electric (51 kWh)", 48, 16, 11], ["Polestar 2 Long Range", 79, 18, 11], ["Renault 5 (52 kWh)", 52, 16, 11], ["Skoda Elroq 60", 59, 17, 11],
  ["Skoda Enyaq 85", 77, 19, 11], ["Tesla Model 3 Hinterrad", 60, 14.5, 11], ["Tesla Model Y Hinterrad", 60, 16, 11], ["Tesla Model Y Long Range", 75, 16.5, 11],
  ["Volvo EX30 (69 kWh)", 65, 18, 11], ["VW ID.3 Pro (58 kWh)", 58, 17, 11], ["VW ID.4 Pro (77 kWh)", 77, 19, 11], ["VW ID.7 Pro (77 kWh)", 77, 17, 11],
];
const ohneListe = (e) => !e.netzListe, modul3 = (e, w) => w.modul === "3" && !e.netzListe;
const dyn = (e, w) => w.tarif !== "fest", hatAuto = (e, w) => w.auto !== "keins";
export const TEILE = [
  { id: "zuhause", titel: "Zuhause", text: "Netzentgelte und Konzessionsabgabe hängen vom Wohnort ab.", felder: [
    { id: "plz", typ: "text", name: "Postleitzahl", muster: "z. B. 01234", art: "numeric", max: 5, wichtig: true, hilfe: "Bestimmt auch, aus welcher Region das Wetter kommt." },
    { id: "netzbetreiber", typ: "netz", name: "Netzbetreiber", wichtig: true, unbekannt: true, hilfe: "Er betreibt das Stromnetz vor deiner Tür und steht auf der Stromrechnung. Meist ist das nicht dein Stromanbieter." },
    { id: "netzName", typ: "text", name: "Name deines Netzbetreibers", muster: "steht auf der Stromrechnung", wenn: (e, w) => w.netzbetreiber === "anderer" },
    { id: "gemeinde", typ: "wahl", name: "Einwohner in deiner Gemeinde", wichtig: true, opt: [["klein", "bis 25.000"], ["mittel", "bis 100.000"], ["gross", "bis 500.000"], ["metropole", "über 500.000"]], hilfe: "Danach richtet sich die Konzessionsabgabe." },
  ] },
  { id: "tarif", titel: "Stromtarif", text: "Aus dem Börsenpreis wird mit diesen Angaben dein Endpreis.", felder: [
    { id: "tarif", typ: "wahl", name: "Welchen Tarif hast du heute?", wichtig: true, opt: [["dynamisch", "Dynamisch"], ["fest", "Fester Preis"], WN] },
    { id: "anbieter", typ: "text", name: "Stromanbieter", muster: "z. B. Stadtwerke" },
    { id: "aufschlag", typ: "zahl", name: "Aufschlag des Anbieters (brutto)", einheit: "ct/kWh", wenn: dyn, hilfe: "Kommt beim dynamischen Tarif auf den Börsenpreis. Steht im Vertrag." },
    { id: "festpreis", typ: "zahl", name: "Dein Arbeitspreis (brutto)", einheit: "ct/kWh", wichtig: true, wenn: (e, w) => w.tarif === "fest", hilfe: "Die App vergleicht ihn mit einem dynamischen Tarif." },
    { id: "smartmeter", typ: "wahl", name: "Hast du einen Smart Meter?", wichtig: true, opt: [["ja", "Ja"], ["bestellt", "Bestellt"], ["nein", "Nein"], WN], hilfe: "Gemeint ist ein Zähler, der Daten selbst überträgt. Ein digitaler Zähler allein reicht nicht." },
  ] },
  { id: "netz", titel: "Netzentgelt und § 14a", text: "Das Netzentgelt zahlst du für die Nutzung des Stromnetzes. Hast du unter „Zuhause“ einen Netzbetreiber aus der Liste gewählt, kennt die App die Werte schon.", felder: [
    { id: "netzQuelle", typ: "wahl", name: "Woher kommen die Werte?", opt: [["liste", "Aus der Liste"], ["selbst", "Selbst eintragen"]], wenn: (e, w) => inListe(w.netzbetreiber) },
    { id: "netzInfo", typ: "netzinfo", wenn: (e) => !!e.netzListe },
    { id: "netzAP", typ: "zahl", name: "Arbeitspreis Netz (netto)", einheit: "ct/kWh", wichtig: true, unbekannt: true, wenn: ohneListe, hilfe: "Steht im Preisblatt deines Netzbetreibers. Suche im Internet nach „Preisblatt Netzentgelte Strom“ und seinem Namen. Die Werte ändern sich meist zum 1. Januar, eigene Werte passt du dann selbst an. Beispielwert: Netze BW 2027." },
    { id: "modul", typ: "wahl", name: "Welches § 14a-Modul hast du?", wichtig: true, opt: [["keins", "Keins"], ["1", "Modul 1"], ["2", "Modul 2"], ["3", "Modul 1 + 3"], WN], hilfe: "Modul 1: fester Rabatt pro Jahr. Modul 2: 60 % weniger Netzentgelt, eigener Zähler nötig. Modul 3: Netzentgelt je nach Uhrzeit, nur zusammen mit Modul 1 und Smart Meter." },
    { id: "zaehlerAuto", typ: "wahl", name: "Hat die Wallbox einen eigenen Zähler?", opt: JA, wenn: (e, w) => w.modul === "2" },
    { id: "netzHT", typ: "zahl", name: "Hochtarif (netto)", einheit: "ct/kWh", wenn: modul3 },
    { id: "netzNT", typ: "zahl", name: "Niedertarif (netto)", einheit: "ct/kWh", wenn: modul3 },
    { id: "fenster", typ: "fenster", name: "Zeitfenster", wenn: modul3, hilfe: "HT ist Hochtarif, NT ist Niedertarif. In der übrigen Zeit gilt der normale Arbeitspreis." },
    { id: "quartale", typ: "quartale", name: "In welchen Quartalen gelten die Zeitfenster?", wenn: modul3 },
  ] },
  { id: "auto", titel: "Elektroauto", text: "Die Werte zum Modell sind ungefähr. Prüfe sie bitte und passe sie an.", felder: [
    { id: "auto", typ: "auto", name: "Modell", wichtig: true },
    { id: "akku", typ: "zahl", name: "Nutzbare Akkugröße", einheit: "kWh", wenn: hatAuto },
    { id: "verbrauch", typ: "zahl", name: "Verbrauch bei mildem Wetter", einheit: "kWh/100 km", wenn: hatAuto },
    { id: "winter", typ: "wahl", name: "Mehrverbrauch bei Kälte einrechnen?", opt: JA, wenn: hatAuto, hilfe: "Annahme: 1 % mehr je Grad unter 20 °C." },
    { id: "autoKW", typ: "zahl", name: "Das Auto lädt an der Wallbox mit höchstens", einheit: "kW", wenn: hatAuto },
    { id: "wallbox", typ: "wahl", name: "Leistung der Wallbox", wichtig: true, zahl: true, opt: [[2.3, "Steckdose 2,3 kW"], [3.7, "3,7 kW"], [7.4, "7,4 kW"], [11, "11 kW"], [22, "22 kW"]], wenn: hatAuto },
    { id: "reserve", typ: "zahl", name: "Reserve bei der Ankunft", einheit: "%", wenn: hatAuto },
    { id: "verlust", typ: "zahl", name: "Ladeverluste", einheit: "%", wenn: hatAuto, hilfe: "Ein Teil des Stroms geht beim Laden als Wärme verloren." },
    { id: "laden", typ: "zeiten", name: "Wann steht das Auto werktags zu Hause?", ids: ["ladenWerktagVon", "ladenWerktagBis"], wenn: hatAuto, hilfe: "Leer heißt: immer. Am Wochenende rechnet die App rund um die Uhr." },
  ] },
  { id: "pv", titel: "Photovoltaik und Speicher", text: "Damit rechnet die App deinen eigenen Strom beim Laden des Autos ein. Es geht um Haushalt, Wärmepumpe und Wallbox an einem gemeinsamen Zähler.", felder: [
    { id: "hatPV", typ: "wahl", name: "Hast du eine Photovoltaikanlage?", wichtig: true, opt: [["ja", "Ja"], ["geplant", "Geplant"], ["nein", "Nein"]], hilfe: "Eingerechnet wird sie erst bei „Ja“." },
    { id: "pvKWp", typ: "zahl", name: "Größe der Anlage", einheit: "kWp", ohne: true, wichtig: true, wenn: (e, w) => ["ja", "geplant"].includes(w.hatPV) },
    { id: "pvDach", typ: "wahl", name: "Wohin zeigt das Dach?", wichtig: true, opt: [["sued", "Süden"], ["suedost", "Südosten"], ["suedwest", "Südwesten"], ["ost", "Osten"], ["west", "Westen"], ["nordost", "Nordosten"], ["nordwest", "Nordwesten"], ["nord", "Norden"], ["ostwest", "Osten und Westen"], ["suednord", "Süden und Norden"]], wenn: mitPV, hilfe: "Bei zwei Seiten rechnet die App mit je der Hälfte der Module." },
    { id: "pvNeigung", typ: "zahl", name: "Neigung der Module", einheit: "Grad", wichtig: true, wenn: mitPV, hilfe: "Flach liegend 0, übliches Satteldach 30 bis 45, senkrecht an der Wand 90." },
    { id: "einspeisung", typ: "zahl", name: "Einspeisevergütung", einheit: "ct/kWh", wenn: mitPV, hilfe: "So viel bekommst du für jede Kilowattstunde, die du ins Netz gibst. Diesen Betrag rechnet die App für eigenen Strom im Auto." },
    { id: "pvRegel", typ: "wahl", name: "Was trifft auf deine Anlage zu?", wichtig: true, opt: [["keiner", "Kein Smart Meter"], ["ohne", "Smart Meter, Grenze gilt noch"], ["mit", "Smart Meter, Grenze aufgehoben"], ["alt", "Läuft seit vor dem 25. Februar 2025"]], wenn: mitPV, hilfe: (w) => REGELTEXT[w.pvRegel] ?? `Gemeint ist die Grenze von 60 % beim Einspeisen. Davon hängt ab, wann eigener Strom im Auto nichts kostet. ${GATEWAY}` },
    { id: "smartJahr", typ: "zahl", name: "Einbaujahr des Smart Meters", einheit: "", wichtig: true, wenn: (e, w) => mitPV(e, w) && ["ohne", "mit"].includes(w.pvRegel), hilfe: "Die Regel für negative Preise beginnt am 1. Januar danach." },
    { id: "pvGrenze", typ: "zahl", name: "Grenze beim Einspeisen", einheit: "% der kWp", ohne: true, muster: (w) => (w.pvRegel === "alt" ? "keine" : "Üblich: 60"), wenn: (e, w) => mitPV(e, w) && w.pvRegel !== "mit", hilfe: "So viel Prozent der Anlagenleistung dürfen höchstens ins Netz. Für neue Anlagen ab 2027 sind 50 vorgesehen." },
    { id: "haushalt", typ: "zahl", name: "Stromverbrauch im Haushalt pro Jahr", einheit: "kWh", wichtig: true, wenn: mitPV, hilfe: "Ohne Auto und Wärmepumpe. Grob reicht: zwei Personen etwa 3.000, vier Personen etwa 4.000 kWh." },
    { id: "hatWP", typ: "wahl", name: "Hast du eine Wärmepumpe?", wichtig: true, opt: JA, wenn: mitPV },
    { id: "wpVerbrauch", typ: "zahl", name: "Stromverbrauch der Wärmepumpe pro Jahr", einheit: "kWh", wichtig: true, wenn: mitWP, hilfe: "Steht oft in der App oder am Gerät. Grob reicht." },
    { id: "wpZaehler", typ: "wahl", name: "Hat die Wärmepumpe einen eigenen Zähler?", opt: JA, wenn: mitWP, hilfe: "Dann bekommt sie meist keinen Strom vom Dach und zählt hier nicht mit." },
    { id: "speicher", typ: "zahl", name: "Nutzbare Größe des Batteriespeichers", einheit: "kWh", ohne: true, muster: "kein Speicher", wenn: mitPV, hilfe: "Die App rechnet mit Laden aus eigener Sonne und Entladen für Haushalt und Wärmepumpe. Steuern kann sie den Speicher nicht." },
    { id: "speicherKW", typ: "zahl", name: "Leistung des Speichers", einheit: "kW", wichtig: true, wenn: mitSpeicher, hilfe: "So schnell lädt und entlädt er höchstens. Steht im Datenblatt." },
    { id: "speicherZuerst", typ: "wahl", name: "Wer bekommt übrige Sonne zuerst?", wichtig: true, opt: [["speicher", "Speicher"], ["auto", "Auto"]], wenn: mitSpeicher, hilfe: "Das ist in Speicher oder Wallbox eingestellt. Ohne Antwort rechnet die App mit dem Speicher." },
  ] },
];

export const GRENZE = { akku: [5, 200], verbrauch: [5, 60], autoKW: [1, 50], reserve: [0, 90], verlust: [0, 50], netzAP: [0, 40], netzHT: [0, 60], netzNT: [0, 40], aufschlag: [0, 30], festpreis: [5, 100], pvKWp: [0, 200], pvNeigung: [0, 90], pvGrenze: [0, 100], smartJahr: [2017, 2100], speicher: [0, 200], speicherKW: [0.5, 50], einspeisung: [0, 60], haushalt: [300, 30000], wpVerbrauch: [300, 40000] };

// Früher war der Netzbetreiber ein freies Textfeld. Hier wird daraus ein Eintrag der Liste, wenn der Name passt.
const glatt = (s) => s.toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/\b(gmbh|ag|co|kg|mbh)\b/g, "").replace(/[^a-z0-9]/g, "");
const NAMEN = new Map();   // Namensteile, die auf mehrere Betreiber passen (etwa "Stadtwerke"), zählen nicht
for (const [id, b] of Object.entries(NETZBETREIBER)) for (const x of new Set([b.n, ...b.n.split(/[()]/), id].map(glatt))) if (x.length > 3) NAMEN.set(x, NAMEN.has(x) ? null : id);
const gleich = (a, b) => Math.abs(a - b) < 0.005, schluessel = (f) => f.map((x) => x.art + x.von + x.bis).sort().join();
export function netzUmziehen(w) {
  const alt = w.netzbetreiber;
  if (!alt || alt === "?" || alt === "anderer") return w;
  if (inListe(alt)) return w.netzQuelle ? w : { ...w, netzQuelle: "liste" };
  const id = NAMEN.get(glatt(String(alt))), neu = { ...w, netzbetreiber: id ?? "anderer" };
  if (!id) return { ...neu, netzName: String(alt) };
  // Eigene Werte bleiben gültig, außer sie stehen genau so in der Liste. Dann übernimmt die Liste und kennt auch den Jahreswechsel.
  const wieListe = (x) => gleich(w.netzAP, x.ap) && (w.modul !== "3" || (gleich(w.netzHT, x.ht) && gleich(w.netzNT, x.nt)
    && schluessel(w.fenster ?? BEISPIEL.fenster) === schluessel(x.f.map(([art, von, bis]) => ({ art, von, bis }))) && [...(w.quartale ?? BEISPIEL.quartale)].sort().join() === x.q.join()));
  neu.netzQuelle = typeof w.netzAP !== "number" || Object.values(NETZBETREIBER[id].j).some(wieListe) ? "liste" : "selbst";
  return neu;
}

// Liest Angaben aus eingefügtem Text („Angaben kopieren“ auf einem anderen Gerät). Übernommen wird nur, was die App kennt
// und was gültig ist. Ergebnis: Objekt mit den Werten oder null, wenn der Text keine Angaben enthält.
export function pruefeAngaben(text) {
  let x; try { x = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { return null; }
  if (!x || typeof x !== "object") return null;
  const zeit = (v) => v === "" || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)), aus = {};
  const nimm = (id, gut) => { if (Object.hasOwn(x, id) && gut(x[id])) aus[id] = x[id]; };
  for (const f of TEILE.flatMap((t) => t.felder)) {
    if (f.unbekannt && x[f.id] === "?") aus[f.id] = "?";
    else if (f.typ === "wahl") nimm(f.id, (v) => f.opt.some(([o]) => o === v));
    else if (f.typ === "zahl") nimm(f.id, (v) => typeof v === "number" && v >= (GRENZE[f.id]?.[0] ?? 0) && v <= (GRENZE[f.id]?.[1] ?? 1000));
    else if (f.typ === "text") nimm(f.id, (v) => typeof v === "string" && v.length <= 80 && (f.id !== "plz" || /^\d{5}$/.test(v)));
    else if (f.typ === "netz") nimm(f.id, (v) => typeof v === "string" && v.length <= 80);
    else if (f.typ === "auto") nimm(f.id, (v) => ["keins", "anderes", ...AUTOS.map((a) => a[0])].includes(v));
    else if (f.typ === "zeiten") f.ids.forEach((i) => nimm(i, zeit));
    else if (f.typ === "quartale") nimm(f.id, (v) => Array.isArray(v) && v.length <= 4 && v.every((q) => [1, 2, 3, 4].includes(q)));
    else if (f.typ === "fenster" && Array.isArray(x.fenster) && x.fenster.length <= 12 && x.fenster.every((w) => ["HT", "NT"].includes(w?.art) && zeit(w.von) && zeit(w.bis))) aus.fenster = x.fenster.map(({ art, von, bis }) => ({ art, von, bis }));
  }
  return Object.keys(aus).length ? netzUmziehen(aus) : null;
}
