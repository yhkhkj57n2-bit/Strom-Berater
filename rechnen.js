// Rechenkern: Preise, Netzentgelte und Empfehlungen. Ohne Oberfläche, damit er einzeln testbar bleibt.

import { NETZBETREIBER } from "./netzbetreiber.js";

export const MWST = 0.19;
// Netto in ct/kWh. Umlagen = KWKG + Offshore + besondere Netznutzung (§ 19 StromNEV).
export const ABGABEN = {
  2026: { umlagen: 0.446 + 0.941 + 1.559, steuer: 2.05 },
  2027: { umlagen: 0.451 + 1.143 + 2.027, steuer: 0.1 },   // Senkung der Stromsteuer gilt zunächst nur 2027
  2028: { umlagen: 0.451 + 1.143 + 2.027, steuer: 2.05 },  // noch nicht veröffentlicht, daher Umlagen wie 2027
};
export const KONZESSION = { klein: 1.32, mittel: 1.59, gross: 1.99, metropole: 2.39 };

// Beispielwerte: gelten nur, solange zu einem Feld nichts eingetragen ist.
export const BEISPIEL = {
  gemeinde: "klein", tarif: "dynamisch", aufschlag: 2, grundgebuehr: 5.99, festpreis: 35,
  netzAP: 7.17, modul: "keins", netzNT: null, netzHT: null,
  fenster: [{ art: "HT", von: "17:00", bis: "19:00" }, { art: "NT", von: "01:00", bis: "05:00" }],
  quartale: [1, 2, 3, 4], zaehlerAuto: false,
  akku: 60, verbrauch: 18, autoKW: 11, wallbox: 11, verlust: 10, reserve: 10, winter: true,
  ladenWerktagVon: "", ladenWerktagBis: "",
  pvDach: "sued", pvNeigung: 35, einspeisung: 8, pvRegel: "keiner", smartJahr: 2026, speicherKW: 5, speicherZuerst: "speicher", haushalt: 3500, wpVerbrauch: 4000, wpZaehler: false,
};

export const minuten = (s) => { const [h, m] = String(s).split(":").map(Number); return h * 60 + (m || 0); };
const imFenster = (m, von, bis) => (von === bis ? true : von < bis ? m >= von && m < bis : m >= von || m < bis);

const FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export function ortszeit(sek) {
  const p = Object.fromEntries(FMT.formatToParts(sek * 1000).map((x) => [x.type, x.value]));
  const tag = `${p.year}-${p.month}-${p.day}`;
  return { t: sek, tag, jahr: +p.year, monat: +p.month, h: +p.hour, min: +p.hour * 60 + +p.minute, wt: new Date(tag + "T12:00:00Z").getUTCDay() };
}

// Ein fester Börsenpreis hat keine Spanne. Eine Prognose hat immer eine, auch wenn die Quellen einen Tag zwischen festen Preisen ausgelassen haben.
export function raster(daten) {
  return daten.boerse.map((_, i) => ({ i, ...ortszeit(daten.start + i * daten.schritt), prognose: daten.tief[i] < daten.hoch[i] }));
}

// Netzentgelte aus der Liste, einmal in die Form der eigenen Angaben gebracht: LISTE[id][jahr]
const LISTE = Object.fromEntries(Object.entries(NETZBETREIBER).map(([id, b]) => [id, Object.fromEntries(Object.entries(b.j).map(([jahr, x]) => [jahr, {
  netzAP: x.ap, netzHT: x.ht, netzNT: x.nt, fenster: x.f.map(([art, von, bis]) => ({ art, von, bis })), quartale: x.q, jahr: +jahr, vorlaeufig: !!x.v,
}]))]));
export const inListe = (id) => Object.hasOwn(LISTE, id ?? "");
// Netzentgelte für ein Kalenderjahr. Ohne Listeneintrag gelten die eigenen Angaben, fehlt das Jahr, das nächstliegende.
export function netzwerte(e, jahr) {
  if (!e.netzListe) return e;
  const j = LISTE[e.netzListe];
  return j[jahr] ?? j[Object.keys(j).reduce((a, b) => (Math.abs(b - jahr) < Math.abs(a - jahr) ? b : a))];
}

// Eingetragene Werte über die Beispielwerte legen. "?" heißt "weiß ich nicht" und zählt wie leer.
export function mitBeispiel(werte) {
  const e = { ...BEISPIEL };
  for (const [k, v] of Object.entries(werte)) if (v !== "?" && v !== "" && v != null) e[k] = v;
  e.netzListe = inListe(e.netzbetreiber) && e.netzQuelle !== "selbst" ? e.netzbetreiber : "";
  if (e.modul === "3") {
    e.netzNT ??= +(e.netzAP * 0.4).toFixed(2);
    e.netzHT ??= +(e.netzAP * 1.4).toFixed(2);
  }
  return e;
}

export function netzentgelt(e, slot, geraet) {
  const n = netzwerte(e, slot.jahr);
  if (e.modul === "2" && geraet === "auto" && e.zaehlerAuto) return { wert: n.netzAP * 0.4, stufe: "Modul 2" };
  if (e.modul === "3" && n.quartale.includes(Math.ceil(slot.monat / 3))) {
    const f = n.fenster.find((x) => x.von && x.bis && imFenster(slot.min, minuten(x.von), minuten(x.bis)));
    if (f) return f.art === "HT" ? { wert: n.netzHT, stufe: "Hochtarif" } : { wert: n.netzNT, stufe: "Niedertarif" };
    return { wert: n.netzAP, stufe: "Standardtarif" };
  }
  return { wert: n.netzAP, stufe: "" };
}

// Endpreis in ct/kWh brutto mit allen Bestandteilen
export function preisTeile(e, slot, boerse, geraet) {
  const a = ABGABEN[slot.jahr] ?? ABGABEN[2028];
  const netz = netzentgelt(e, slot, geraet), kon = KONZESSION[e.gemeinde] ?? KONZESSION.klein;
  const netto = boerse + netz.wert + kon + a.umlagen + a.steuer;
  return { boerse, netz: netz.wert, stufe: netz.stufe, konzession: kon, umlagen: a.umlagen, steuer: a.steuer, mwst: netto * MWST, aufschlag: e.aufschlag, summe: netto * (1 + MWST) + e.aufschlag };
}
export const preisreihe = (e, slots, reihe, geraet) => slots.map((s, i) => preisTeile(e, s, reihe[i], geraet).summe);

// Modul 1: 80 € brutto plus 3.750 kWh × Arbeitspreis × 20 %, Ergebnis in Euro brutto pro Jahr
export const modul1Jahr = (e, jahr) => 80 + 3750 * (netzwerte(e, jahr).netzAP / 100) * 0.2 * (1 + MWST);

export const mittel = (a) => a.reduce((x, y) => x + y, 0) / a.length;
export function quantil(a, q) { const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, u = Math.floor(p); return s[u] + (s[Math.min(u + 1, s.length - 1)] - s[u]) * (p - u); }

// Günstigstes (oder teuerstes) zusammenhängendes Fenster. gewicht = Energieanteil je Viertelstunde.
export function bestesFenster(preis, n, { von = 0, bis = preis.length, erlaubt = () => true, gewicht = null, teuerstes = false } = {}) {
  let best = null;
  for (let a = von; a + n <= bis; a++) {
    let k = 0, ok = true;
    for (let j = 0; j < n; j++) { if (!erlaubt(a + j)) { ok = false; a += j; break; } k += preis[a + j] * (gewicht ? gewicht[j] : 1); }
    if (ok && (!best || (teuerstes ? k > best.k + 1e-9 : k < best.k - 1e-9))) best = { a, n, k };
  }
  return best;
}

// Was eine Fahrt kostet: Energie, davon höchstens ein voller Akku bis zur Reserve, der Rest unterwegs
export function fahrtbedarf(e, { km, strecke }, temp) {
  const f = { stadt: 0.9, gemischt: 1, autobahn: 1.2 }[strecke] ?? 1;
  const winter = e.winter ? 1 + 0.01 * Math.max(0, Math.min(30, 20 - temp)) : 1;     // etwa 1 % Mehrverbrauch je Grad unter 20 °C
  const verbrauch = e.verbrauch * f * winter, fahrt = (km / 100) * verbrauch, max = e.akku * (1 - e.reserve / 100);
  return { verbrauch, fahrt, ausAkku: Math.min(fahrt, max), unterwegs: Math.max(0, fahrt - max) };
}

export function ladeErlaubt(e, slots) {
  const v = e.ladenWerktagVon, b = e.ladenWerktagBis;
  if (!v || !b) return () => true;
  return (i) => slots[i].wt === 0 || slots[i].wt === 6 || imFenster(slots[i].min, minuten(v), minuten(b));
}

// Tabelle für einen Ladeabschnitt: kosten[x] in Euro für x Schritte zu je q kWh im Akku, wahl(x) = Ladestücke dazu
function ladetabelle(preis, { von, bis, erlaubt, weise, je, qNetz, max }) {
  const kosten = new Float64Array(max + 1).fill(Infinity), merk = new Array(max + 1); kosten[0] = 0; merk[0] = [];
  if (weise === "stueck") {
    const summe = [0]; for (let i = von; i < bis; i++) summe.push(summe[i - von] + preis[i]);
    const frei = new Int32Array(bis - von + 1); for (let i = bis - von - 1; i >= 0; i--) frei[i] = erlaubt(von + i) ? frei[i + 1] + 1 : 0;
    for (let x = 1; x <= max; x++) {
      const g = x * qNetz, n = Math.ceil(g / je - 1e-9), rest = g - (n - 1) * je; let best = Infinity, wo = -1;
      for (let a = 0; a + n <= bis - von; a++) { if (frei[a] < n) continue; const k = (summe[a + n - 1] - summe[a]) * je + preis[von + a + n - 1] * rest; if (k < best - 1e-9) { best = k; wo = a; } }
      if (wo < 0) break;
      kosten[x] = best / 100; merk[x] = () => Array.from({ length: n }, (_, j) => ({ i: von + wo + j, kwh: j < n - 1 ? je : rest }));
    }
  } else {
    // Reihenfolge der Viertelstunden: günstigste volle Stunden zuerst ("bloecke") oder so früh wie möglich ("sofort")
    let folge = [];
    if (weise === "bloecke") {
      const st = []; for (let i = Math.ceil(von / 4) * 4; i + 4 <= bis; i += 4) if ([0, 1, 2, 3].every((j) => erlaubt(i + j))) st.push({ i, k: mittel(preis.slice(i, i + 4)) });
      folge = st.sort((x, y) => x.k - y.k || x.i - y.i).flatMap((b) => [0, 1, 2, 3].map((j) => b.i + j));
    } else for (let i = von; i < bis; i++) if (erlaubt(i)) folge.push(i);
    const k = [0]; folge.forEach((i, j) => k.push(k[j] + (preis[i] * je) / 100));
    for (let x = 1; x <= max; x++) {
      const g = x * qNetz, n = Math.ceil(g / je - 1e-9), rest = g - (n - 1) * je; if (n > folge.length) break;
      kosten[x] = k[n - 1] + (preis[folge[n - 1]] * rest) / 100; merk[x] = () => folge.slice(0, n).map((i, j) => ({ i, kwh: j < n - 1 ? je : rest })).sort((p, q) => p.i - q.i);
    }
  }
  return { kosten, wahl: (x) => (x ? merk[x]() : []) };
}

const SCHRITTE = 200;   // Akku in Schritten von 0,5 %

/* Günstigster Ladeplan über mehrere Fahrten. Vor jeder Fahrt muss genug im Akku sein, mehr als voll geht nie,
   und unterwegs wird nicht zu Hause geladen. Der Plan darf für spätere Fahrten vorladen, wenn es günstiger ist.
   fahrten: [{ ab, zurueck, km, strecke }] mit ab und zurueck als Viertelstunden-Index.
   Ein Ladeziel ist ein Eintrag mit ziel in Prozent, 0 km und zurueck = ab: Bis dahin muss mindestens so viel im Akku sein. */
export function fahrtenplan(e, preis, { soc, fahrten, weise, jetzt, temp, erlaubt = () => true, erlaubtErster = erlaubt }) {
  const n = preis.length, alle = [...fahrten].sort((a, b) => a.ab - b.ab || a.zurueck - b.zurueck), laufend = alle.filter((f) => f.ab < jetzt && f.zurueck > jetzt);
  const F = alle.filter((f) => f.ab >= jetzt).map((f) => ({ ...f, ...fahrtbedarf(e, f, temp[Math.min(f.ab, n - 1) >> 2]) }));
  const start0 = Math.max(jetzt, ...laufend.map((f) => f.zurueck));
  for (let j = 0; j < F.length; j++) if (F[j].ab < (j ? F[j - 1].zurueck : laufend.length ? start0 : 0)) return { F, fehler: "ueberschneidung", bei: j };
  const q = e.akku / SCHRITTE, eta = 1 - e.verlust / 100, kw = Math.min(e.wallbox, e.autoKW), je = kw / 4, start = (soc / 100) * e.akku, halten = (f) => ((f.ziel ?? e.reserve) / 100) * e.akku;
  let weg = 0, vorMax = 0; const seg = F.map((f, j) => {
    const min = Math.max(0, Math.ceil((f.ausAkku + halten(f) + weg - start) / q - 1e-6)), max = Math.max(min, vorMax, Math.floor((e.akku + weg - start) / q + 1e-6)); weg += f.ausAkku; vorMax = max;     // vorMax: ein auf 0,5 % aufgerundetes Ziel darf danach nicht als "übervoll" gelten
    return { von: j ? F[j - 1].zurueck : start0, bis: f.ab, min, max };
  });
  const rechne = (art, frei) => {
    let f = new Map([[0, 0]]); const zurueck = [];
    for (const [j, s] of seg.entries()) {
      const tab = ladetabelle(preis, { von: s.von, bis: Math.max(s.von, s.bis), erlaubt: j ? erlaubt : frei, weise: art, je, qNetz: q / eta, max: Math.min(SCHRITTE + 1, s.max) }), g = new Map(), w = new Map();
      for (const [bisher, k] of f) for (let x = Math.max(0, s.min - bisher); x < tab.kosten.length && bisher + x <= s.max; x++) {
        if (tab.kosten[x] === Infinity) break;
        const neu = k + tab.kosten[x], z = bisher + x; if (!(g.get(z) <= neu + 1e-9)) { g.set(z, neu); w.set(z, x); }
        if (art === "sofort") break;      // Vergleich: gleich nach der Rückkehr nur das Nötige laden
      }
      if (!g.size) return { bei: j };
      zurueck.push({ tab, w }); f = g;
    }
    let [z, kosten] = [...f].reduce((a, b) => (b[1] < a[1] - 1e-9 ? b : a), [0, Infinity]); const laden = [];
    for (let j = seg.length - 1; j >= 0; j--) { const x = zurueck[j].w.get(z); laden[j] = { x, stuecke: zurueck[j].tab.wahl(x) }; z -= x; }
    return { kosten, laden };
  };
  let art = weise, plan = rechne(weise, erlaubtErster), ausweich = false;
  if (!plan.laden && weise === "stueck") { plan = rechne((art = "bloecke"), erlaubtErster); ausweich = !!plan.laden; }
  if (!plan.laden) {
    // Wie voll wird der Akku bis zu dieser Fahrt, wenn jede mögliche Viertelstunde geladen wird?
    let v = start; for (let j = 0; j <= plan.bei; j++) { let frei = 0; for (let i = seg[j].von; i < seg[j].bis; i++) if (erlaubt(i)) frei++; v = Math.min(e.akku, v + frei * je * eta); if (j < plan.bei) v -= F[j].ausAkku; }
    return { F, fehler: "zeit", bei: plan.bei, moeglich: (v / e.akku) * 100, noetig: ((F[plan.bei].ausAkku + halten(F[plan.bei])) / e.akku) * 100, kw };
  }
  const sofort = rechne("sofort", erlaubt); let akku = start;
  const abschnitte = plan.laden.map(({ x, stuecke }, j) => {
    const vor = akku, voll = Math.min(e.akku, akku + x * q); akku = voll - F[j].ausAkku;
    return { stuecke, kosten: kostenVon(stuecke, preis), netzKwh: stuecke.reduce((s, y) => s + y.kwh, 0), socVon: (vor / e.akku) * 100, socBis: (voll / e.akku) * 100, socNach: (akku / e.akku) * 100 };
  });
  return { F, abschnitte, kosten: plan.kosten, sofort: sofort.laden ? sofort.kosten : null, stuecke: abschnitte.flatMap((a) => a.stuecke), kw, weise: art, ausweich, start: start0 };
}

/* ---------- Vergangene Fahrten und Akkustand ---------- */
// Ortszeit in Deutschland -> Sekunden seit 1970, unabhängig von der Vorschau
export function zeitpunkt(tag, zeit) {
  const utc = Date.parse(tag + "T00:00Z") / 1000 + minuten(zeit) * 60;
  for (const d of [7200, 3600]) { const z = ortszeit(utc - d); if (z.tag === tag && z.min === minuten(zeit)) return utc - d; }
  return utc - 3600;     // die Stunde, die im März ausfällt
}
const amNaechsten = (tag) => { const d = new Date(tag + "T12:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
// Beginn und Ende eines Eintrags; endet eine Fahrt vor der Abfahrt, ist der nächste Tag gemeint
export function zeiten(f) {
  const ab = zeitpunkt(f.tag, f.zeit || "08:00"); if (f.ziel != null) return { ab, bis: ab };
  return { ab, bis: zeitpunkt(minuten(f.ende || "18:00") > minuten(f.zeit || "08:00") ? f.tag : amNaechsten(f.tag), f.ende || "18:00") };
}
// Muss ein vorhandener Eintrag dem neuen weichen? Fahrten, wenn sie sich zeitlich überschneiden, Ladeziele zur selben Zeit oder mitten in der neuen Fahrt
export function ersetzt(neu, da) {
  const a = zeiten(neu), b = zeiten(da);
  if (neu.ziel != null) return da.ziel != null && a.ab === b.ab;
  return da.ziel != null ? b.ab > a.ab && b.ab < a.bis : a.ab < b.bis && b.ab < a.bis;
}
/* Führt den Akkustand von "seit" bis "jetzt" fort: Laden nach dem zuletzt gezeigten Plan, Fahrten gleichmäßig über ihre Dauer.
   ladungen: [[Beginn der Viertelstunde, Prozent]], fahrten: [{ ab, bis, p }] mit p = Verbrauch aus dem Akku in Prozent.
   ohne = Stand, falls seit der letzten Fahrt doch nicht geladen wurde, lad = Zeitraum dieses Ladens */
export function fortschreiben({ soc, seit, ladungen, fahrten, mindest = 0 }, jetzt) {
  const E = [...ladungen.map(([t, p]) => ({ t, z: t + 900, p })), ...fahrten.map((f) => ({ t: f.ab, z: f.bis, p: -f.p }))].sort((a, b) => a.t - b.t);
  let v = soc, ohne = soc, lad = null, gefahren = false;
  for (const x of E) {
    const teil = Math.max(0, Math.min(x.z, jetzt) - Math.max(x.t, seit)) / (x.z - x.t); if (!teil) continue;
    if (x.p > 0) { v = Math.min(100, v + x.p * teil); lad = { von: lad?.von ?? x.t, bis: Math.min(x.z, jetzt) }; }
    else { v = Math.max(Math.min(mindest, v), v + x.p * teil); ohne = v; lad = null; gefahren = true; }
  }
  return { soc: v, ohne, lad, gefahren };
}
export const kostenVon = (st, preis) => st.reduce((s, x) => s + (x.kwh * preis[x.i]) / 100, 0);
export function bloecke(st) {
  const r = [];
  for (const { i } of st) { const l = r[r.length - 1]; if (l && l.bis === i) l.bis = i + 1; else r.push({ von: i, bis: i + 1 }); }
  return r;
}

export const REGION = (plz) => ({ 0: "ost", 1: "ost", 2: "nord", 3: "mitte", 4: "west", 5: "west", 6: "west", 7: "sued", 8: "sued", 9: "sued" }[String(plz ?? "")[0]] ?? "mitte");

// "50 % Akku und spätestens in drei Tagen 200 km" -> { soc, km, tag, zeit }
// Uhrzeiten zuerst und im ganzen Satz lesen, sonst zerlegt ihn das Trennen an "und" ("zwischen 14 und 22 Uhr").
// Aus "von 14 bis 22 Uhr" werden zwei Marken: ‹a…› Abfahrt und ‹r…› Rückkehr. Ihre Ziffern sind verschlüsselt, damit
// spätere Schritte sie nicht mit Kilometern oder einem Datum verwechseln.
const ZAHLWORT = ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"];
const UHR = String.raw`(\d{1,2})(?::([0-5]\d))?(?!\d|[.:,]\d|\s*(?:%|prozent|km|kilometer|tag|stund|grad|cent|euro))`, TEIL = String.raw`(?:am\s+)?(?:abends?|nachmittags?)`;
const marke = (art, h, m, teil) => { h = +h + (teil && +h < 12 ? 12 : 0); return h > 24 ? null : `‹${art}${[...String(h % 24).padStart(2, "0") + (m ?? "00")].map((z) => String.fromCharCode(0xe000 + +z)).join("")}›`; };
const ausMarke = (t, art) => { const m = t.match(new RegExp(`‹${art}(....)›`)); if (!m) return; const z = [...m[1]].map((c) => c.charCodeAt(0) - 0xe000).join(""); return `${z.slice(0, 2)}:${z.slice(2)}`; };
export function markiereZeiten(text) {
  const w = ZAHLWORT.join("|"), re = (s) => new RegExp(s, "g"), zuHause = String.raw`(?:zurück|heim|daheim|zu\s*hause|da(?=\W|$))`;
  let t = text.toLowerCase().replace(/(um|bis|gegen)\s+mitternacht/g, "$1 24 uhr");
  t = t.replace(re(`(^|[^a-zäöüß])(um|von|bis|ab|gegen|halb|zwischen)\\s+(${w})(?![a-zäöüß])`), (_, a, b, z) => `${a}${b} ${ZAHLWORT.indexOf(z)}`);
  t = t.replace(re(`(^|[^a-zäöüß])(${w}|ein)\\s+uhr`), (_, a, z) => `${a}${z === "ein" ? 1 : ZAHLWORT.indexOf(z)} uhr`);
  t = t.replace(/halb\s+(\d{1,2})(?!\d)(\s*uhr)?/g, (_, h) => `${+h === 1 ? 12 : h - 1}:30 uhr`);
  t = t.replace(/(\d{1,2})\s*uhr\s*([0-5]\d)(?!\d|[.:,]\d|\s*(?:%|prozent|km|kilometer))/g, "$1:$2 uhr");
  t = t.replace(/(\d{1,2})\.([0-5]\d)(?=\s*uhr|\s*(?:bis|-|–)\s*\d{1,2}(?:[.:]\d{2})?\s*uhr)/g, "$1:$2").replace(/((?:um|gegen|ab)\s+\d{1,2})\.([0-5]\d)(?![\d.])/g, "$1:$2");
  // von … bis …
  t = t.replace(re(`(?:(${TEIL})\\s+)?(?:(von|zwischen|ab|um)\\s+)?${UHR}\\s*(uhr)?\\s*(bis|-|–|und)\\s*(?:um\\s+|etwa\\s+|ca\\.?\\s+|gegen\\s+)?${UHR}(\\s*uhr)?(?:\\s+(${TEIL}))?`),
    (alles, teil, vor, h1, m1, u1, wort, h2, m2, u2, teil2) => {
      if ((wort === "und" && vor !== "zwischen") || !(vor === "von" || vor === "zwischen" || u1 || u2 || (m1 && m2))) return alles;
      const nachher = teil ?? teil2, a = marke("a", h1, m1, nachher && +h1 <= +h2 ? nachher : null), r = marke("r", h2, m2, nachher); return a && r ? ` ${a} ${r} ` : alles;
    });
  // Rückkehr: "um 22 Uhr zurück", "zurück um 22 Uhr", "bis 22 Uhr"
  const r = (alles, h, m, teil) => { const x = marke("r", h, m, teil); return x ? ` ${x} ` : alles; };
  t = t.replace(re(`(?:um\\s+|gegen\\s+|ab\\s+)?${UHR}\\s*uhr(?:\\s+(${TEIL}))?\\s+(?:(?:bin|sind|komme|kommen)\\s+(?:ich|wir)\\s+)?(?:wieder(?:\\s+${zuHause})?|${zuHause})(?!\\s*(?:los|weg|ab(?=\\W|$))|\\s+(?:um\\s+|gegen\\s+|ab\\s+)?\\d{1,2}(?::\\d{2})?\\s*uhr)`), r);
  t = t.replace(re(`(?:zurück|rückkehr|rückfahrt|heimfahrt|wieder\\s+${zuHause})[^\\d,;.‹]{0,25}?${UHR}\\s*uhr(?:\\s+(${TEIL}))?`), r);
  if (!/gelad|laden|voll|fertig/.test(t)) t = t.replace(re(`bis\\s+(?:um\\s+|etwa\\s+|ca\\.?\\s+|gegen\\s+|spätestens\\s+)?${UHR}\\s*uhr(?:\\s+(${TEIL}))?`), r);
  // Was übrig ist, ist die Abfahrt
  return t.replace(re(`(?:(${TEIL})\\s+)?(?:(um|gegen|ab)\\s+)?${UHR}(\\s*uhr)?(?:\\s+(${TEIL}))?`), (alles, teil, vor, h, m, u, teil2) => (u || m || vor ? (marke("a", h, m, teil ?? teil2) ?? alles).replace(/^‹.*›$/, " $& ") : alles));
}
export function verstehe(text, jetzt) {
  const t = markiereZeiten(text.replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2")), o = {}, zahl = { einem: 1, einen: 1, eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5 };
  let m;
  if ((m = t.match(/(\d{1,3})\s*(%|prozent)/))) o.soc = Math.min(100, +m[1]);
  if ((m = t.match(/(\d{1,4})\s*(km|kilometer)/))) o.km = +m[1];
  const plus = (n) => ortszeit(jetzt + n * 86400).tag;
  if ((m = t.match(/in\s+(\d+|einem|zwei|drei|vier|fünf)\s+tag/))) o.tag = plus(zahl[m[1]] ?? +m[1]);
  else if ((m = t.match(/(?:^|\D)(\d{1,2})\.\s?(\d{1,2})\.?(?!\d|\s*uhr)/)) && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) {
    const j = +ortszeit(jetzt).jahr, d = (x) => `${x}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; o.tag = d(j) < ortszeit(jetzt).tag ? d(j + 1) : d(j);
  } else if (/übermorgen/.test(t)) o.tag = plus(2);
  else if (/morgen(?!s)/.test(t.replace(/(am|heute)\s+morgen/g, ""))) o.tag = plus(1);
  else if (/heute/.test(t)) o.tag = plus(0);
  else {
    const w = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"].findIndex((x) => t.includes(x));
    if (w >= 0) for (let n = 0; n < 7; n++) if (ortszeit(jetzt + n * 86400).wt === w) { o.tag = plus(n); break; }
  }
  const ab = ausMarke(t, "a"), zurueck = ausMarke(t, "r"); if (ab) o.zeit = ab; if (zurueck) o.ende = zurueck;
  if (/autobahn/.test(t)) o.strecke = "autobahn";
  return o;
}

// "50 % Akku, morgen 100 km, übermorgen um 9 Uhr 230 km" -> { soc, fahrten: [{ km, tag, zeit, ende, strecke }] }
// "Morgen um 8 Uhr 70 % Ladestand" -> { fahrten: [{ ziel: 70, tag, zeit }] }; ohneZeit = Ziel, zu dem der Zeitpunkt fehlt
export function versteheFahrten(text, jetzt) {
  const KM = /\d+\s*(?:km|kilometer)/gi, TAG = /(heute|übermorgen|morgen|sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|in\s+\S+\s+tag|\d{1,2}\.\s?\d{1,2}\.)/i, PROZENT = /\d+\s*(?:%|prozent)/gi;
  const WUNSCH = /lade(?!s)|laden|soll|brauch|benötig|möcht|will|mindestens|ziel/, IST = /jetzt|aktuell|gerade|momentan|derzeit|im moment/;
  const marken = markiereZeiten(text.replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2")).replace(/(^|[^a-zäöüß\d%])voll(?:ständig)?(?=[\s.,;!]|(?:auf)?ge?laden|$)/g, (m, vor, i, ganz) => (/(?:%|prozent)\s*$/.test(ganz.slice(0, i + vor.length)) ? m : `${vor}100 % `));
  const teile = (t, re, schnitt) => { const k = [...t.matchAll(re)], g = k.slice(1).map((m, i) => schnitt(k[i], m, t)).filter((x) => x != null); return [0, ...g].map((a, i) => t.slice(a, g[i] ?? undefined)); };
  const stuecke = marken.split(/[,;\n]|\.\s+(?=\D)|\s(?:und|dann|danach|sowie)\s/i)
    // Prozent und Kilometer ohne Satzzeichen dazwischen: "40 % Akku morgen um 8 Uhr 70 %"
    .flatMap((t) => teile(t, /\d+\s*(?:%|prozent|km|kilometer)/gi, (a, b) => {
      if (/km|kilo/i.test(a[0]) && /km|kilo/i.test(b[0])) return null;
      const e = a.index + a[0].length, w = t.slice(e, b.index), tag = w.search(TAG), uhr = w.indexOf("‹"), vorn = TAG.test(t.slice(0, a.index));
      if (tag >= 0) return /km|kilo/i.test(a[0]) && !vorn ? null : e + tag;
      return uhr >= 0 && /%|proz/i.test(b[0]) ? e + uhr : null;
    }))
    .flatMap((t) => { const vorn = TAG.test(t.slice(0, Math.max(0, t.search(/\d+\s*(?:km|kilometer)/i)))); return teile(t, KM, (a, b) => { if (!vorn) return b.index; const e = a.index + a[0].length, w = t.slice(e, b.index).search(TAG); return w < 0 ? e : e + w; }); });   // "morgen 100 km bis 17 Uhr übermorgen 230 km"
  const o = { fahrten: [] }, heute = ortszeit(jetzt).tag; let offen = {}, fraglich = null;
  const ziel = (p, v, wunsch) => {
    const zeit = v.zeit ?? v.ende ?? (v.tag && v.tag !== heute ? "08:00" : null); if (!zeit) { if (wunsch) o.ohneZeit = p; return; }
    const tag = v.tag ?? (zeitpunkt(heute, zeit) > jetzt ? heute : amNaechsten(heute)); o.fahrten.push({ ziel: p, tag, zeit });
  };
  for (const t of stuecke) {
    const v = verstehe(t, jetzt), zeit = v.zeit ?? v.ende, p = v.soc; delete v.soc;
    if (p != null && v.km == null) {
      const wunsch = WUNSCH.test(t);
      if (!IST.test(t) && (zeit || (v.tag && v.tag !== heute) || wunsch)) { ziel(p, { ...offen, ...v }, wunsch); offen = {}; continue; }
      o.soc = p; if (Object.keys(offen).length && !IST.test(t)) fraglich = p;     // "Morgen um 8 Uhr, 70 % Ladestand": Ziel, falls keine Kilometer mehr folgen
      if (Object.keys(v).length === 0 || v.tag === heute) continue;
    } else if (p != null) o.soc = p;
    const l = o.fahrten[o.fahrten.length - 1];
    if (v.km != null) { o.fahrten.push({ ...(l?.ziel != null && !v.tag && !offen.tag ? { tag: l.tag, zeit: l.zeit } : {}), ...offen, ...v }); offen = {}; fraglich = null; }
    else if (l && l.ziel == null && !Object.keys(offen).length && Object.keys(v).length && Object.keys(v).every((k) => l[k] == null)) Object.assign(l, v);
    else Object.assign(offen, v);
  }
  if (fraglich != null) { delete o.soc; ziel(fraglich, offen, true); }
  return o;
}

/* Rückblick: Prognose gegen echten Preis. Verglichen wird auch, was ein dreistündiger Verbraucher gezahlt hätte,
   der zur vorhergesagt günstigsten Zeit des Tages gelaufen wäre (Endpreis mit dem eigenen Tarif). */
const FAST_GLEICH = 0.5;
const viertelPreise = (e, tag, werte) => werte.flatMap((b, h) => [0, 15, 30, 45].map((m) => preisTeile(e, { jahr: +tag.slice(0, 4), monat: +tag.slice(5, 7), min: h * 60 + m }, b).summe));
export function rueckblick(e, tage, vorlauf) {
  const viertel = (tag, werte) => viertelPreise(e, tag, werte);
  return Object.entries(tage).flatMap(([tag, z]) => {
    const v = z.v?.[vorlauf]; if (!z.ist || !v) return [];
    const h = z.ist.map((x, i) => i).filter((i) => z.ist[i] != null && v.p[i] != null); if (!h.length) return [];
    const o = { tag, echt: v.a === "e", art: v.a, ist: z.ist, ...{ p: v.p, l: v.l, h: v.h }, fehler: mittel(h.map((i) => Math.abs(z.ist[i] - v.p[i]))), drin: h.filter((i) => z.ist[i] >= v.l[i] && z.ist[i] <= v.h[i]).length, stunden: h.length };
    if (h.length === 24) {
      const ist = viertel(tag, z.ist), prog = viertel(tag, v.p), a = bestesFenster(prog, 12).a, b = bestesFenster(ist, 12);
      // Zweites Fenster ohne Überschneidung, das laut Prognose höchstens FAST_GLEICH ct/kWh teurer war (nur zur Anzeige, zählt nicht für die Quote)
      const f = (x) => mittel(prog.slice(x, x + 12)); let c = null;
      for (let x = 0; x <= prog.length - 12; x++) if (Math.abs(x - a) >= 12 && (c == null || f(x) < f(c) - 1e-9)) c = x;
      if (c != null && f(c) - f(a) <= FAST_GLEICH) o.aAuch = c / 4;
      o.erwartet = f(a);
      Object.assign(o, { folgt: mittel(ist.slice(a, a + 12)), best: b.k / 12, schnitt: mittel(ist), aProg: a / 4, aBest: b.a / 4 });
    }
    return [o];
  });
}

// Wurde die günstigste Zeit erkannt? 2 = getroffen (höchstens 1 ct/kWh teurer als die beste Zeit),
// 1 = teilweise (mindestens die halbe mögliche Ersparnis gegenüber dem Tagesdurchschnitt), 0 = verfehlt.
export const trefferStufe = (t) => (t.folgt - t.best <= 1 + 1e-9 ? 2 : t.schnitt - t.folgt >= (t.schnitt - t.best) / 2 - 1e-9 ? 1 : 0);
export function signal(e, tage, vorlaeufe = [1, 3, 5]) {
  const reihen = vorlaeufe.map((v) => {
    const T = rueckblick(e, tage, v).filter((t) => t.best != null).map((t) => ({ ...t, stufe: trefferStufe(t) })), s = (k) => T.reduce((a, t) => a + t[k], 0);
    return { v, T, zahl: [0, 1, 2].map((n) => T.filter((t) => t.stufe === n).length), anteil: T.length ? (s("schnitt") - s("folgt")) / Math.max(1e-9, s("schnitt") - s("best")) : 0, mehr: T.length ? (s("folgt") - s("best")) / T.length : 0 };
  });
  // Zum Vergleich ohne Prognose: jeden Tag dieselbe Startstunde, und zwar die, die im Nachhinein am besten war
  const T = reihen[0].T, P = T.map((t) => viertelPreise(e, t.tag, t.ist)); let fest = null;
  if (T.length) for (let h = 0; h <= 21; h++) {
    const m = P.map((p, j) => mittel(p.slice(h * 4, h * 4 + 12)) - T[j].best), k = mittel(m);
    if (!fest || k < fest.mehr) fest = { h, mehr: k, getroffen: m.filter((x) => x <= 1 + 1e-9).length, n: T.length };
  }
  return { reihen, fest };
}

// Wurde der günstigste Tag erkannt? Für jeden Starttag werden die Prognosen für die nächsten 5 Tage verglichen, die an diesem
// Starttag vorlagen (1 bis 5 Tage Vorlauf). Empfohlen ist der Tag mit den laut Prognose günstigsten drei Stunden.
// rang = Platz des empfohlenen Tages nach echten Preisen, mehr = Aufpreis gegenüber der besten Gelegenheit in ct/kWh.
const tagPlus = (tag, n) => { const d = new Date(tag + "T12:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export function tageswahl(e, tage, n = 5) {
  const je = Array.from({ length: n }, (_, k) => new Map(rueckblick(e, tage, k + 1).filter((t) => t.best != null).map((t) => [t.tag, t]))), F = [];
  for (const erster of [...je[0].keys()].sort()) {
    const start = tagPlus(erster, -1), T = je.map((m, k) => m.get(tagPlus(start, k + 1))); if (T.some((t) => !t)) continue;
    const min = (f) => T.reduce((a, t, i) => (f(t) < f(T[a]) - 1e-9 ? i : a), 0), w = min((t) => t.erwartet), g = min((t) => t.best), best = T[g].best;
    F.push({ start, tage: T, w, g, rang: 1 + T.filter((t) => t.best < T[w].best - 1e-9).length, mehr: T[w].folgt - best, morgen: T[0].folgt - best, zufall: mittel(T.map((t) => t.folgt)) - best, echt: T.every((t) => t.echt) });
  }
  const m = (k) => (F.length ? mittel(F.map((f) => f[k])) : 0);
  return { F, zahl: [F.filter((f) => f.rang > 2).length, F.filter((f) => f.rang === 2).length, F.filter((f) => f.rang === 1).length], mehr: m("mehr"), morgen: m("morgen"), zufall: m("zufall") };
}
