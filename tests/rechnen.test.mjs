import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import * as R from "../rechnen.js";
import { pruefeAngaben, netzUmziehen } from "../angaben.js";
import { NETZBETREIBER } from "../netzbetreiber.js";
const nah = (a, b, d = 0.005) => assert.ok(Math.abs(a - b) <= d, `${a} statt ${b}`);
const S = (iso) => ({ i: 0, ...R.ortszeit(Date.parse(iso) / 1000) });
const D = JSON.parse(readFileSync(new URL("./daten/2026-12-24/preise.json", import.meta.url)));

test("Endpreis 2026 und 2027 von Hand nachgerechnet", () => {
  const e = R.mitBeispiel({});
  // 2026: (10 + 7,17 + 1,32 + 2,946 + 2,05) × 1,19 + 2 = 29,94834
  nah(R.preisTeile(e, S("2026-12-28T12:00:00+01:00"), 10).summe, 29.948);
  // 2027: (10 + 7,17 + 1,32 + 3,621 + 0,1) × 1,19 + 2 = 28,43109
  nah(R.preisTeile(e, S("2027-01-01T00:00:00+01:00"), 10).summe, 28.431);
  const p = R.preisTeile(e, S("2026-12-28T12:00:00+01:00"), 10);
  nah(p.boerse + p.netz + p.konzession + p.umlagen + p.steuer + p.mwst + p.aufschlag, p.summe, 1e-9);
});
test("Jahreswechsel gilt nach deutscher Zeit", () => { assert.equal(S("2026-12-31T23:30:00Z").jahr, 2027); });
test("Modul 3: Fenster, Grenzen, über Mitternacht, Quartale", () => {
  const e = R.mitBeispiel({ modul: "3", netzAP: 10, netzNT: 2, netzHT: 15, fenster: [{ art: "HT", von: "17:00", bis: "19:00" }, { art: "NT", von: "23:00", bis: "05:00" }], quartale: [1, 4] });
  const n = (h, m = "12") => R.netzentgelt(e, S(`2027-${m}-10T${h}:00+01:00`)).wert;
  assert.deepEqual([n("16:45"), n("17:00"), n("18:45"), n("19:00"), n("23:00"), n("04:45"), n("05:00")], [10, 15, 15, 10, 2, 2, 10]);
  assert.equal(n("17:00", "02"), 15); assert.equal(R.netzentgelt(e, S("2027-07-10T17:00:00+02:00")).wert, 10);
});
test("Modul 2 nur für Geräte mit eigenem Zähler", () => {
  const e = R.mitBeispiel({ modul: "2", netzAP: 10, zaehlerAuto: true }), s = S("2027-02-01T12:00:00+01:00");
  assert.equal(R.netzentgelt(e, s, "auto").wert, 4); assert.equal(R.netzentgelt(e, s).wert, 10);
});
test("Modul 1 Jahresgutschrift", () => nah(R.modul1Jahr(R.mitBeispiel({ netzAP: 10 })), 80 + 89.25));
test("'Weiß ich nicht' rechnet mit Beispielwert", () => assert.equal(R.mitBeispiel({ netzAP: "?" }).netzAP, 7.17));
const A0 = JSON.parse(readFileSync(new URL("./daten/2026-12-24/archiv.json", import.meta.url))).tage;
test("Fahrtbedarf: 200 km", () => {
  const e = R.mitBeispiel({ verbrauch: 20, winter: false }), b = R.fahrtbedarf(e, { km: 200, strecke: "gemischt" }, 5);
  nah(b.fahrt, 40); nah(b.ausAkku, 40); nah(b.unterwegs, 0); nah(R.fahrtbedarf(e, { km: 400, strecke: "gemischt" }, 5).unterwegs, 80 - 54);
  nah(R.fahrtbedarf(R.mitBeispiel({ verbrauch: 20 }), { km: 100, strecke: "autobahn" }, 0).verbrauch, 28.8);
});
const P = Array.from({ length: 400 }, (_, i) => 30 + 12 * Math.sin(i / 9) + ((i * 37) % 11)), T0 = Array(100).fill(20);
// Spielt einen Plan Viertelstunde für Viertelstunde nach und prüft alle Regeln
function spielNach(e, r, soc, frei) {
  let kwh = (soc / 100) * e.akku, kosten = 0; const lad = new Map(r.stuecke.map((s) => [s.i, s.kwh])); assert.equal(lad.size, r.stuecke.length, "doppelt geladen");
  for (let i = 0; i < 400; i++) {
    for (const f of r.F) if (f.ab === i) { assert.ok(kwh >= f.ausAkku + ((f.ziel ?? e.reserve) / 100) * e.akku - 0.01, `zu leer bei ${i}: ${kwh}`); kwh -= f.ausAkku; }
    if (lad.has(i)) { assert.ok(frei(i) && !r.F.some((f) => i >= f.ab && i < f.zurueck), "Laden unterwegs"); assert.ok(lad.get(i) <= r.kw / 4 + 1e-9); kwh += lad.get(i) * (1 - e.verlust / 100); kosten += (lad.get(i) * P[i]) / 100; }
    assert.ok(kwh <= e.akku * 1.005 + 0.01, `übervoll ${kwh}`);
  }
  nah(kosten, r.kosten, 1e-6);
}
for (const ziele of [false, true]) test(`Mehrere Fahrten${ziele ? " und Ladeziele" : ""}: Regeln eingehalten, Zufallsfälle`, () => {
  let z = 7; const zufall = (n) => (z = (z * 48271) % 2147483647) % n; let mit = 0;
  for (let k = 0; k < 150; k++) {
    const e = R.mitBeispiel({ akku: 40 + zufall(50), verbrauch: 18, reserve: 10 + zufall(15), wallbox: [3.7, 11, 22][zufall(3)] }), soc = zufall(101); let ab = 20;
    const fahrten = Array.from({ length: 1 + zufall(4) }, () => { ab += 30 + zufall(40); if (ziele && zufall(2)) return { ab, zurueck: ab, km: 0, strecke: "gemischt", ziel: 30 + zufall(71) }; const f = { ab, zurueck: ab + 10 + zufall(30), km: 20 + zufall(320), strecke: "gemischt" }; ab = f.zurueck; return f; });
    const frei = zufall(2) ? (i) => i % 96 < 70 : () => true;
    for (const weise of ["stueck", "bloecke"]) { const r = R.fahrtenplan(e, P, { soc, fahrten: [...fahrten].reverse(), weise, jetzt: 3, temp: T0, erlaubt: frei }); if (r.fehler) { assert.equal(r.fehler, "zeit"); assert.ok(r.moeglich < r.noetig + 6, JSON.stringify([r.moeglich, r.noetig])); continue; } mit++; spielNach(e, r, soc, frei); if (r.sofort != null) assert.ok(r.sofort >= r.kosten - 1e-6 || weise === "bloecke"); }
  }
  assert.ok(mit > 150, "zu wenige lösbare Fälle: " + mit);
});
test("Zwei Fahrten: Kosten gleich dem Ergebnis durch Durchprobieren", () => {
  const e = R.mitBeispiel({ akku: 50, verbrauch: 20, winter: false, reserve: 10, verlust: 0, wallbox: 11 });
  const fahrten = [{ ab: 60, zurueck: 90, km: 150, strecke: "gemischt" }, { ab: 150, zurueck: 180, km: 200, strecke: "gemischt" }], r = R.fahrtenplan(e, P, { soc: 40, fahrten, weise: "stueck", jetzt: 0, temp: T0 });
  // Start 20 kWh, vor Fahrt 1 nötig 35, vor Fahrt 2 nötig 45: x1 >= 15, x1 <= 30, x1 + x2 >= 55
  const block = (x, a0, b0) => { if (x < 1e-9) return 0; const n = Math.ceil(x / 2.75 - 1e-9), rest = x - (n - 1) * 2.75; let b = Infinity; for (let a = a0; a + n <= b0; a++) { let k = 0; for (let j = 0; j < n; j++) k += P[a + j] * (j < n - 1 ? 2.75 : rest); b = Math.min(b, k); } return b / 100; };
  let best = Infinity; for (let x = 15; x <= 30 + 1e-9; x += 0.25) best = Math.min(best, block(x, 0, 60) + block(55 - x, 90, 150));
  nah(r.kosten, best, 1e-6);
});
test("Fahrten: Sonderfälle", () => {
  const e = R.mitBeispiel({ akku: 60, winter: false }), o = { soc: 90, weise: "stueck", jetzt: 0, temp: T0 }, f = (ab, zurueck, km) => ({ ab, zurueck, km, strecke: "gemischt" });
  assert.equal(R.fahrtenplan(e, P, { ...o, fahrten: [f(50, 80, 100)] }).stuecke.length, 0);
  assert.equal(R.fahrtenplan(e, P, { ...o, fahrten: [f(50, 80, 10), f(70, 90, 10)] }).fehler, "ueberschneidung");
  const z = R.fahrtenplan(e, P, { ...o, soc: 10, fahrten: [f(4, 80, 250)] }); assert.equal(z.fehler, "zeit"); nah(z.moeglich, 10 + (11 * 0.9 / 60) * 100, 0.01);
  assert.ok(R.fahrtenplan(e, P, { ...o, fahrten: [f(-10, 40, 50), f(90, 120, 200)], soc: 20 }).stuecke.every((s) => s.i >= 40));   // Auto ist gerade unterwegs
  const lang = R.fahrtenplan(e, P, { ...o, soc: 10, fahrten: [f(300, 320, 250)], erlaubt: (i) => i % 96 < 8 }); assert.ok(lang.ausweich && lang.weise === "bloecke");
  assert.ok(R.fahrtenplan(e, P, { ...o, fahrten: [f(200, 260, 500)] }).F[0].unterwegs > 0);
});
test("Rückblick: Kennzahlen unabhängig geprüft", () => {
  const e = R.mitBeispiel({ aufschlag: 0 }), b = Array(24).fill(10), ist = b.map((x, h) => (h >= 2 && h < 5 ? 4 : 10)), p = b.map((x, h) => (h >= 12 && h < 15 ? 6 : 11));
  const [t] = R.rueckblick(e, { "2026-11-10": { ist, v: { 1: { p, l: p.map((x) => x - 2), h: p.map((x) => x + 2), a: "n" } } }, "2026-11-11": { v: { 1: { p } } } }, 1);
  nah(t.fehler, (18 * 1 + 3 * 7 + 3 * 4) / 24); assert.equal(t.drin, 18); nah(t.folgt - t.best, 6 * 1.19); assert.deepEqual([t.aProg, t.aBest], [12, 2]);
  const r = R.rueckblick(e, A0, 1); assert.ok(r.length >= 60); const m = R.mittel(r.map((x) => x.fehler)); assert.ok(m > 3.8 && m < 4.2, String(m));
});
test("Ladezeiten werktags gelten nicht am Wochenende", () => {
  const sl = R.raster(D), f = R.ladeErlaubt(R.mitBeispiel({ ladenWerktagVon: "18:00", ladenWerktagBis: "07:00" }), sl);
  const wo = (tag, h) => f(sl.find((s) => s.tag === tag && s.h === h).i);
  assert.equal(wo(sl[0].tag, 12), [0, 6].includes(sl[0].wt)); assert.equal(sl.filter((s) => [0, 6].includes(s.wt)).every((s) => f(s.i)), true);
});
test("Sätze verstehen", () => {
  const j = Date.parse("2026-12-23T08:00:00+01:00") / 1000, v = (t) => R.verstehe(t, j);
  assert.deepEqual(v("Ich habe momentan 50% Akku und will spätestens in drei Tagen 200 km weit fahren"), { soc: 50, km: 200, tag: "2026-12-26" });
  assert.deepEqual(v("35 Prozent, übermorgen um 7:30 Uhr 120 Kilometer Autobahn"), { soc: 35, km: 120, tag: "2026-12-25", zeit: "07:30", strecke: "autobahn" });
  assert.equal(v("Samstag 80 km").tag, "2026-12-26"); assert.equal(v("morgen 80 km").tag, "2026-12-24"); assert.equal(v("heute Morgen 80 km").tag, "2026-12-23");
});
test("Mehrere Fahrten in einem Satz", () => {
  const j = Date.parse("2026-12-23T08:00:00+01:00") / 1000, v = (t) => R.versteheFahrten(t, j);
  assert.deepEqual(v("morgen 100 km, übermorgen 230 km"), { fahrten: [{ km: 100, tag: "2026-12-24" }, { km: 230, tag: "2026-12-25" }] });
  assert.deepEqual(v("Ich habe momentan 50% Akku und will spätestens in drei Tagen 200 km weit fahren"), { soc: 50, fahrten: [{ km: 200, tag: "2026-12-26" }] });
  assert.deepEqual(v("Morgen um 7:30 Uhr 100 km Autobahn, zurück um 16 Uhr und am Samstag 40 km. Akku 35 %"), { soc: 35, fahrten: [{ ende: "16:00", km: 100, tag: "2026-12-24", zeit: "07:30", strecke: "autobahn" }, { km: 40, tag: "2026-12-26" }].map(({ ende, ...r }) => (ende ? { ...r, ende } : r)) });
  assert.deepEqual(v("morgen 100 km übermorgen 230 km").fahrten.map((f) => [f.km, f.tag.slice(8)]), [[100, "24"], [230, "25"]]);
  assert.deepEqual(v("100 km morgen 230 km übermorgen").fahrten.map((f) => [f.km, f.tag.slice(8)]), [[100, "24"], [230, "25"]]);
  assert.deepEqual(v("am 27.12. um 9 Uhr 1.000 km").fahrten, [{ km: 1000, tag: "2026-12-27", zeit: "09:00" }]);
  assert.deepEqual(v("200 km hin und zurück").fahrten, [{ km: 200 }]); assert.deepEqual(v("hallo"), { fahrten: [] });
});
test("Ein ausgelassener Tag zwischen festen Preisen ist Prognose, der Tag danach nicht", () => {
  const boerse = Array(288).fill(10), d = { start: D.start, schritt: 900, prognoseAb: D.start, boerse, tief: boerse.map((x, i) => (i < 96 || i >= 192 ? x - 3 : x)), hoch: boerse.map((x, i) => (i < 96 || i >= 192 ? x + 3 : x)) };
  assert.deepEqual([0, 95, 96, 191, 192].map((i) => R.raster(d)[i].prognose), [true, true, false, false, true]);
});
test("Datendatei vollständig", () => {
  assert.equal(D.boerse.length % 96, 0); assert.ok(D.boerse.every((x, i) => Number.isFinite(x) && D.tief[i] <= x && x <= D.hoch[i]));
  assert.ok(D.temp.mitte.length * 4 >= D.boerse.length);
});

test("Rückblick: Tage ohne echte Preise werden übersprungen, Teiltage zählen ohne Empfehlung", () => {
  const v = { 1: { p: Array(24).fill(10), l: Array(24).fill(8), h: Array(24).fill(12), a: "n" } }, leer = Array(24).fill(null);
  const r = R.rueckblick(R.mitBeispiel({}), { "2026-12-18": { v }, "2026-12-19": { ist: leer, v }, "2026-12-20": { ist: leer.map((x, i) => (i < 6 ? 11 : x)), v } }, 1);
  assert.equal(r.length, 1); assert.equal(r[0].tag, "2026-12-20"); assert.equal(r[0].fehler, 1); assert.equal(r[0].stunden, 6); assert.equal(r[0].best, undefined);
});

test("Rückblick: zweites, fast gleich günstiges Fenster wird genannt, ändert die Quote aber nicht", () => {
  const e = R.mitBeispiel({ modul: "1" }), tag = (zwei) => { const p = Array(24).fill(20); [11, 12, 13].forEach((h) => (p[h] = 5)); [2, 3, 4].forEach((h) => (p[h] = zwei)); const ist = Array(24).fill(20); [2, 3, 4].forEach((h) => (ist[h] = 1)); return { ist, v: { 1: { p, l: p, h: p, a: "e" } } }; };
  const [nah] = R.rueckblick(e, { "2026-12-24": tag(5.3) }, 1), [fern] = R.rueckblick(e, { "2026-12-24": tag(6) }, 1);
  assert.equal(nah.aProg, 11); assert.equal(nah.aAuch, 2); assert.equal(nah.aBest, 2); assert.ok(nah.folgt - nah.best > 1);
  assert.equal(fern.aProg, 11); assert.equal(fern.aAuch, undefined);
});

test("Signal: Stufen, Anteil der Ersparnis und feste Uhrzeit", () => {
  const e = R.mitBeispiel({ modul: "1" }), reihe = (o) => Array.from({ length: 24 }, (_, h) => o[h] ?? 20), v = (o) => { const p = reihe(o); return { p, l: p, h: p, a: "n" }; }, block = (h, x) => ({ [h]: x, [h + 1]: x, [h + 2]: x });
  // Echt: beste Zeit 2 bis 5 (5 ct), zweitbeste 11 bis 14 (10 ct), Rest 20 ct
  const tag = { ist: reihe({ ...block(2, 5), ...block(11, 10) }), v: { 1: v(block(2, 1)), 3: v(block(11, 1)), 5: v(block(18, 1)) } };
  const g = R.signal(e, { "2026-12-01": tag, "2026-12-02": tag });
  assert.deepEqual(g.reihen.map((r) => r.zahl), [[0, 0, 2], [0, 2, 0], [2, 0, 0]]); assert.ok(Math.abs(g.reihen[0].anteil - 1) < 1e-9); assert.ok(g.reihen[1].anteil > 0.5 && g.reihen[1].anteil < 0.7); assert.ok(g.reihen[2].anteil < 0);
  assert.equal(g.fest.h, 2); assert.equal(g.fest.getroffen, 2); assert.ok(Math.abs(g.fest.mehr) < 1e-9);
  const h = R.signal(e, { "2026-12-01": { ist: tag.ist, v: { 1: tag.v[1] } } }); assert.deepEqual(h.reihen.map((r) => r.T.length), [1, 0, 0]);
  assert.equal(R.signal(e, {}).fest, null);
});

test("Tageswahl: empfohlener Tag, Rang und Mehrpreis", () => {
  const e = R.mitBeispiel({ modul: "1" }), flach = (x) => Array(24).fill(x), v = (x) => { const p = flach(x); return { p, l: p, h: p, a: "n" }; };
  const tag = (ist, je) => ({ ist: flach(ist), v: Object.fromEntries(Object.entries(je).map(([k, x]) => [k, v(x)])) });
  // Start 30.11.: Prognose sieht den 3. Tag vorn (4), echt ist der 5. am billigsten (2), der 3. ist Zweiter (5)
  const A = { "2026-12-01": tag(10, { 1: 9 }), "2026-12-02": tag(8, { 1: 8, 2: 8 }), "2026-12-03": tag(5, { 2: 5, 3: 4 }), "2026-12-04": tag(9, { 3: 9, 4: 9 }), "2026-12-05": tag(2, { 4: 3, 5: 6 }) };
  const w = R.tageswahl(e, A); assert.equal(w.F.length, 1); const [f] = w.F;
  assert.equal(f.start, "2026-11-30"); assert.equal(f.tage[f.w].tag, "2026-12-03"); assert.equal(f.tage[f.g].tag, "2026-12-05"); assert.equal(f.rang, 2); assert.deepEqual(w.zahl, [0, 1, 0]);
  assert.ok(Math.abs(f.mehr - 3 * 1.19) < 1e-6); assert.ok(Math.abs(f.morgen - 8 * 1.19) < 1e-6); assert.ok(Math.abs(f.zufall - 4.8 * 1.19) < 1e-6);
  assert.equal(R.tageswahl(e, { ...A, "2026-12-04": { v: {} } }).F.length, 0); assert.equal(R.tageswahl(e, {}).F.length, 0);
});
test("Tageswahl: Archiv ergibt dieselben Werte wie die getrennte Rechnung", () => {
  const w = R.tageswahl(R.mitBeispiel({ aufschlag: 1, fenster: [{ art: "HT", von: "17:00", bis: "22:00" }, { art: "NT", von: "10:00", bis: "14:00" }], gemeinde: "klein", modul: "3", netzAP: 7.17, netzHT: 10.47, netzNT: 2.87 }), A0);
  const bis = w.F.filter((f) => f.start <= "2026-12-19" && f.start >= "2026-10-24"); assert.equal(bis.length, 57);
  assert.deepEqual([1, 2, 3, 4, 5].map((r) => bis.filter((f) => f.rang === r).length), [34, 15, 3, 2, 3]); assert.equal(R.mittel(bis.map((f) => f.mehr)).toFixed(2), "1.72"); assert.equal(R.mittel(bis.map((f) => f.morgen)).toFixed(2), "5.52"); assert.equal(R.mittel(bis.map((f) => f.zufall)).toFixed(2), "6.49");
});
test("Angaben einfügen: nur Bekanntes und Gültiges wird übernommen", () => {
  const w = { plz: "01234", netzbetreiber: "?", tarif: "dynamisch", netzAP: 7.5, netzHT: 999, modul: "3", fenster: [{ art: "HT", von: "17:00", bis: "22:00", x: 1 }], quartale: [1, 4], auto: "anderes", akku: 80, wallbox: 11, winter: false, hatWP: true, ladenWerktagVon: "18:00", ladenWerktagBis: "25:00", __proto__: { boese: 1 } };
  assert.deepEqual(pruefeAngaben("Meine Angaben für den Strom-Berater:\n" + JSON.stringify(w, null, 1)), { plz: "01234", netzbetreiber: "?", tarif: "dynamisch", netzAP: 7.5, modul: "3", fenster: [{ art: "HT", von: "17:00", bis: "22:00" }], quartale: [1, 4], auto: "anderes", akku: 80, wallbox: 11, winter: false, hatWP: true, ladenWerktagVon: "18:00" });
  for (const t of ["", "Hallo", "{}", "{kaputt", "[1,2]", '{"plz":12345,"tarif":"gratis","fenster":[{"art":"XX"}]}', "null"]) assert.equal(pruefeAngaben(t), null, t);
});

test("Netzbetreiber: jeder Eintrag hält die Regeln der Bundesnetzagentur ein", () => {
  const alle = Object.entries(NETZBETREIBER); assert.ok(alle.length >= 50); assert.equal(new Set(alle.map(([, b]) => b.n)).size, alle.length);
  for (const [id, b] of alle) {
    assert.match(id, /^[a-z0-9-]+$/); assert.ok(["r", "s"].includes(b.g)); assert.match(b.u, /^https:\/\/[^\s"<>]+$/, id); assert.ok(b.j[2026] && b.j[2027], id);
    for (const [jahr, x] of Object.entries(b.j)) {
      const w = `${id} ${jahr}`, tag = Array.from({ length: 96 }, (_, i) => { const t = x.f.filter(([, von, bis]) => { const a = R.minuten(von), z = R.minuten(bis), m = i * 15; return a < z ? m >= a && m < z : m >= a || m < z; }); assert.ok(t.length < 2, w); return t[0]?.[0]; });
      assert.ok(tag.filter((t) => t === "HT").length >= 8, w); assert.ok(tag.includes("NT"), w); assert.ok(x.q.length >= 2 && x.q.every((q) => [1, 2, 3, 4].includes(q)), w);
      assert.ok(x.ap < x.ht && x.ht <= 2 * x.ap + 0.02 && x.nt >= 0.1 * x.ap - 0.02 && x.nt <= 0.4 * x.ap + 0.02, w);
    }
  }
});
test("Netzbetreiber: Werte der Liste gelten je Jahr, eigene Werte gehen auf Wunsch vor", () => {
  const w = (o, t, geraet) => R.netzentgelt(R.mitBeispiel({ netzbetreiber: "netze-bw", ...o }), S(t), geraet).wert, alt = "2026-12-31T18:00:00+01:00", neu = "2027-01-01T18:00:00+01:00";
  // Preisblätter Netze BW: 2026 7,57 / 11,06 / 3,03 und 2027 7,17 / 10,47 / 2,87, Hochtarif 17 bis 22, Niedertarif 10 bis 14 Uhr
  assert.deepEqual([w({}, alt), w({}, neu)], [7.57, 7.17]); assert.deepEqual([w({ modul: "3" }, alt), w({ modul: "3" }, neu)], [11.06, 10.47]);
  assert.equal(w({ modul: "3" }, "2027-07-01T10:00:00+02:00"), 2.87); assert.equal(w({ modul: "3" }, "2027-07-01T14:00:00+02:00"), 7.17); nah(w({ modul: "2", zaehlerAuto: true }, neu, "auto"), 7.17 * 0.4);
  assert.equal(w({}, "2028-02-01T12:00:00+01:00"), 7.17);   // noch kein Preisblatt: letztes bekanntes Jahr
  assert.equal(w({ netzAP: 5 }, neu), 7.17); assert.equal(w({ netzAP: 5, netzQuelle: "selbst" }, neu), 5);
  // Avacon: Zeitfenster nur im 1. und 4. Quartal, Niedertarif über Mitternacht
  const a = (t) => R.netzentgelt(R.mitBeispiel({ netzbetreiber: "avacon", modul: "3" }), S(t)).stufe; assert.deepEqual([a("2027-02-01T04:45:00+01:00"), a("2027-02-01T05:00:00+01:00"), a("2027-05-01T04:45:00+02:00")], ["Niedertarif", "Standardtarif", ""]);
  const e = R.mitBeispiel({ netzbetreiber: "netze-bw" }); nah(R.modul1Jahr(e, 2026), 80 + 3750 * 0.0757 * 0.2 * 1.19); nah(R.modul1Jahr(e, 2027), 80 + 3750 * 0.0717 * 0.2 * 1.19);
  assert.equal(R.mitBeispiel({ netzbetreiber: "constructor" }).netzListe, "");
});
test("Netzbetreiber: frühere Freitexte finden ihren Eintrag, eigene Werte bleiben", () => {
  const f = [{ art: "HT", von: "17:00", bis: "22:00" }, { art: "NT", von: "10:00", bis: "14:00" }], bw = { netzbetreiber: "Netze BW GmbH", modul: "3", netzAP: 7.17, netzHT: 10.47, netzNT: 2.87, fenster: f }, u = (o) => { const x = netzUmziehen(o); return [x.netzbetreiber, x.netzQuelle, x.netzName]; };
  assert.deepEqual(u(bw), ["netze-bw", "liste", undefined]); assert.equal(netzUmziehen(bw).netzAP, 7.17);
  assert.deepEqual(u({ ...bw, netzHT: 10.5 }), ["netze-bw", "selbst", undefined]); assert.deepEqual(u({ ...bw, quartale: [1, 4] }), ["netze-bw", "selbst", undefined]); assert.deepEqual(u({ ...bw, fenster: f.slice(1) }), ["netze-bw", "selbst", undefined]);
  assert.deepEqual(u({ netzbetreiber: "stromnetz berlin", netzAP: "?" }), ["stadtwerke-berlin", "liste", undefined]); assert.deepEqual(u({ netzbetreiber: "Stadtwerke Nürtingen" }), ["stadtwerke-nuertingen", "liste", undefined]);
  for (const n of ["Stadtwerke", "wesernetz", "Stuttgart Netze"]) assert.deepEqual(u({ netzbetreiber: n, netzAP: 8 }), ["anderer", undefined, n]);
  for (const o of [{}, { netzbetreiber: "?" }, { netzbetreiber: "anderer", netzName: "X" }, { netzbetreiber: "netze-bw", netzQuelle: "selbst" }]) assert.equal(netzUmziehen(o), o);
  assert.deepEqual(pruefeAngaben(JSON.stringify({ netzbetreiber: "syna", netzQuelle: "quatsch" })), { netzbetreiber: "syna", netzQuelle: "liste" });
});

test("Sätze mit Abfahrt und Rückkehr", () => {
  const j = Date.parse("2026-12-24T12:00:00+01:00") / 1000, v = (t) => R.versteheFahrten(t, j), z = (t) => v(t).fahrten.map((f) => [f.tag?.slice(8), f.zeit, f.ende, f.km]);
  assert.deepEqual(v("Ich habe 90 % Akku und fahre morgen von 14 bis 22:00 Uhr 130 km und übermorgen von 14 bis 22:00 Uhr 250 km"), { soc: 90, fahrten: [{ km: 130, tag: "2026-12-25", zeit: "14:00", ende: "22:00" }, { km: 250, tag: "2026-12-26", zeit: "14:00", ende: "22:00" }] });
  for (const t of ["von 14 bis 22 Uhr", "von 14:00 bis 22:00 Uhr", "von 14 Uhr bis 22 Uhr", "von 14 bis 22:00", "von 14 bis 22", "14-22 Uhr", "14 – 22 Uhr", "zwischen 14 und 22 Uhr", "von 14.00 bis 22.00 Uhr", "von 2 bis 10 Uhr abends", "ab 14 Uhr bis 22 Uhr", "von zwei bis 10 Uhr abends"])
    for (const s of [`Morgen ${t} 130 km und übermorgen ${t} 250 km`, `morgen 130 km ${t}, übermorgen 250 km ${t}`, `morgen 130 km ${t} übermorgen 250 km ${t}`, `130 km morgen ${t} 250 km übermorgen ${t}`]) assert.deepEqual(z(s), [["25", "14:00", "22:00", 130], ["26", "14:00", "22:00", 250]], s);
  for (const t of ["um 8 Uhr 100 km und um 17 Uhr zurück", "um acht Uhr los, zurück um 17 Uhr, 100 km", "um 8 Uhr zu Hause los, 100 km, gegen 17 Uhr wieder da", "ab 8 Uhr 100 km bis 17 Uhr", "um 8 Uhr 100 km, Rückkehr 17 Uhr"]) assert.deepEqual(z("morgen " + t), [["25", "08:00", "17:00", 100]], t);
  assert.deepEqual(z("morgen um 8 Uhr los, um 18 Uhr zurück, 120 km, übermorgen um 14 Uhr los, um 22 Uhr zurück, 250 km"), [["25", "08:00", "18:00", 120], ["26", "14:00", "22:00", 250]]);
  assert.deepEqual(z("morgen um 8 Uhr 30 100 km"), [["25", "08:30", undefined, 100]]); assert.deepEqual(z("morgen um 8 Uhr 30 km"), [["25", "08:00", undefined, 30]]); assert.deepEqual(z("morgen Abend um 8 Uhr 40 km"), [["25", "20:00", undefined, 40]]);
  assert.deepEqual(z("morgen von 18 Uhr bis Mitternacht 60 km"), [["25", "18:00", "00:00", 60]]); assert.deepEqual(z("am 27.12. von 9.30 bis 17.45 Uhr 1.000 km"), [["27", "09:30", "17:45", 1000]]);
  assert.deepEqual(z("morgen 50 bis 60 km"), [["25", undefined, undefined, 60]]); assert.deepEqual(z("morgen bis 8 Uhr geladen für 200 km"), [["25", "08:00", undefined, 200]]);
  for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) { const h = (x) => String(x).padStart(2, "0"); assert.deepEqual(z(`morgen von ${a} bis ${b}:15 Uhr 90 km`), [["25", h(a) + ":00", h(b) + ":15", 90]]); }
});

test("Sätze mit Ladeziel", () => {
  const j = Date.parse("2026-12-25T09:30:00+01:00") / 1000, v = (t) => { const o = R.versteheFahrten(t, j); return [o.soc ?? null, ...o.fahrten.map((f) => [f.tag?.slice(8), f.zeit, f.ziel != null ? f.ziel + "%" : f.km].join(" "))]; };
  for (const t of ["Morgen um 8 Uhr 70% Ladestand", "Morgen um 8 Uhr, 70 % Ladestand", "70 % Ladestand morgen um 8 Uhr", "Bis morgen 8 Uhr auf 70 Prozent laden", "Morgen um 8 Uhr möchte ich 70 % haben", "Morgen soll der Akku 70 % haben"]) assert.deepEqual(v(t), [null, "26 08:00 70%"], t);
  for (const t of ["Ich habe 40 % Akku morgen um 7 Uhr 70 % Ladestand", "Ich habe jetzt 40 % und brauche morgen um 7 Uhr 70 %"]) assert.deepEqual(v(t), [40, "26 07:00 70%"], t);
  assert.deepEqual(v("Montag um halb acht vollgeladen"), [null, "28 07:30 100%"]); assert.deepEqual(v("um 7 Uhr 60 %"), [null, "26 07:00 60%"]); assert.deepEqual(v("um 18 Uhr 60 %"), [null, "25 18:00 60%"]);
  assert.deepEqual(v("Morgen 100 km übermorgen um 8 Uhr 70 %"), [null, "26  100", "27 08:00 70%"]); assert.deepEqual(v("Morgen um 8 Uhr 70 % und um 9 Uhr 100 km"), [null, "26 08:00 70%", "26 09:00 100"]);
  // Weiterhin der Akkustand jetzt
  assert.deepEqual(v("Heute 50 % Akku, morgen 100 km"), [50, "26  100"]); assert.deepEqual(v("Morgen um 8 Uhr, 50 % Akku, 100 km"), [50, "26 08:00 100"]); assert.deepEqual(v("Ich lade gerade und habe 55 %"), [55]); assert.deepEqual(v("Der Akku ist voll, morgen 200 km"), [100, "26  200"]);
  assert.equal(R.versteheFahrten("Lade auf 80 %", j).ohneZeit, 80); assert.equal(R.versteheFahrten("Lade auf 80 %", j).soc, undefined);
});
test("Zeitpunkte: Winter, Sommer, Zeitumstellung, über Mitternacht", () => {
  const z = (a, b) => new Date(R.zeitpunkt(a, b) * 1000).toISOString().slice(0, 16); assert.equal(z("2026-12-26", "08:00"), "2026-12-26T07:00"); assert.equal(z("2026-07-01", "00:00"), "2026-06-30T22:00"); assert.equal(z("2026-03-29", "03:00"), "2026-03-29T01:00"); assert.equal(z("2026-10-25", "04:00"), "2026-10-25T03:00");
  const n = R.zeiten({ tag: "2026-12-31", zeit: "22:00", ende: "02:00" }); assert.equal(n.bis - n.ab, 4 * 3600);
});
test("Ersetzt wird nur, was sich überschneidet", () => {
  const f = (zeit, ende, tag = "2026-12-26") => ({ tag, zeit, ende, km: 50 }), l = (zeit, tag = "2026-12-26") => ({ tag, zeit, ziel: 70 });
  assert.ok(R.ersetzt(f("10:00", "12:00"), f("08:00", "18:00"))); assert.ok(R.ersetzt(f("06:00", "20:00"), f("08:00", "18:00"))); assert.ok(!R.ersetzt(f("18:00", "20:00"), f("08:00", "18:00"))); assert.ok(!R.ersetzt(f("08:00", "18:00", "2026-12-27"), f("08:00", "18:00"))); assert.ok(R.ersetzt(f("01:00", "05:00", "2026-12-27"), f("22:00", "02:00")));
  assert.ok(R.ersetzt(l("08:00"), l("08:00"))); assert.ok(!R.ersetzt(l("08:00"), l("09:00"))); assert.ok(!R.ersetzt(l("08:00"), f("08:00", "18:00"))); assert.ok(!R.ersetzt(f("08:00", "18:00"), l("08:00"))); assert.ok(R.ersetzt(f("08:00", "18:00"), l("12:00")));
});
test("Akkustand fortschreiben: Laden, Fahren, Teilstücke", () => {
  const lad = [0, 900, 1800, 2700].map((t) => [t, 5]), fahrt = { ab: 7200, bis: 14400, p: 40 }, s = { soc: 30, seit: 0, ladungen: lad, fahrten: [fahrt] }, r = (jetzt, x = {}) => R.fortschreiben({ ...s, ...x }, jetzt);
  nah(r(0).soc, 30); nah(r(1350).soc, 37.5); assert.deepEqual(r(3600), { soc: 50, ohne: 30, lad: { von: 0, bis: 3600 }, gefahren: false }); nah(r(10800).soc, 30); assert.deepEqual(r(20000), { soc: 10, ohne: 10, lad: null, gefahren: true });
  // In vielen Schritten kommt dasselbe heraus wie in einem
  let soc = 30, seit = 0; for (let t = 500; t <= 20000; t += 500) { soc = r(t, { soc, seit }).soc; seit = t; } nah(soc, 10, 1e-6);
  const nach = r(30000, { ladungen: [...lad, [18000, 5], [18900, 5]] }); nah(nach.soc, 20); nah(nach.ohne, 10); assert.equal(nach.lad.von, 18000);
  nah(r(20000, { ladungen: [], mindest: 20 }).soc, 20); nah(r(20000, { ladungen: [], soc: 15, mindest: 20 }).soc, 15); nah(r(20000, { ladungen: [], soc: 15 }).soc, 0); nah(r(3600, { soc: 95 }).soc, 100); nah(r(20000, { seit: 20000 }).soc, 30);
});
