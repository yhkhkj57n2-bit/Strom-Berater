import test from "node:test";
import assert from "node:assert/strict";
import * as X from "../sonne.js";
import { ortszeit } from "../rechnen.js";
const nah = (a, b, d, was = "") => assert.ok(Math.abs(a - b) <= d, `${was} ${a} statt ${b} ± ${d}`), sek = (s) => Date.parse(s) / 1000;

test("Sonnenstand: Höhe und Richtung stimmen mit dem Kalender überein", () => {
  const hoehe = (s, o) => (Math.asin(X.sonnenstand(sek(s), o).cz) * 180) / Math.PI, ort = [51, 10];      // Mittag bei 10° Ost: etwa 11:20 UTC
  nah(hoehe("2026-06-21T11:22Z", ort), 90 - 51 + 23.44, 0.2, "Sommer"); nah(hoehe("2026-12-21T11:18Z", ort), 90 - 51 - 23.44, 0.2, "Winter"); nah(hoehe("2026-03-20T11:27Z", ort), 39, 0.4, "Frühling");
  assert.ok(X.sonnenstand(sek("2026-06-21T07:00Z"), ort).west < 0, "morgens im Osten"); assert.ok(X.sonnenstand(sek("2026-06-21T16:00Z"), ort).west > 0, "abends im Westen"); assert.ok(X.sonnenstand(sek("2026-06-21T23:00Z"), ort).cz < 0);
  const s = X.sonnenstand(sek("2026-06-21T09:10Z"), ort); nah(s.cz ** 2 + s.west ** 2 + s.sued ** 2, 1, 1e-9);
});

test("Ertrag: Dachrichtung, Grenzen und Nacht", () => {
  const p = (dach, s, g, t = 15, k = 10) => X.leistung(k, dach, X.ORTE.sued, sek(s), g, t);
  assert.equal(p("sued", "2026-06-21T23:00Z", 0), 0); assert.equal(p("sued", "2026-06-21T11:00Z", null), 0);
  nah(p("sued", "2026-06-21T11:00Z", 0.85), 7.3, 0.7, "klarer Sommermittag"); nah(p("sued", "2026-12-21T11:00Z", 0.28, 0), 5.8, 1.2, "klarer Wintermittag");
  assert.ok(p("ost", "2026-06-21T06:00Z", 0.4) > 1.5 * p("west", "2026-06-21T06:00Z", 0.4)); assert.ok(p("west", "2026-06-21T16:00Z", 0.4) > 1.5 * p("ost", "2026-06-21T16:00Z", 0.4));
  nah(p("ostwest", "2026-06-21T11:00Z", 0.6), (p("ost", "2026-06-21T11:00Z", 0.6) + p("west", "2026-06-21T11:00Z", 0.6)) / 2, 1e-9);
  nah(p("sued", "2026-06-21T11:00Z", 0.5, 15, 5) * 2, p("sued", "2026-06-21T11:00Z", 0.5), 1e-9); assert.ok(p("sued", "2026-06-21T11:00Z", 0.7, 0) > p("sued", "2026-06-21T11:00Z", 0.7, 30));
  // Bei tiefer Sonne dürfen keine unmöglichen Werte entstehen
  for (let h = 0; h < 8760; h += 1) for (const d of Object.keys(X.DACH)) { const v = X.leistung(10, d, X.ORTE.nord, sek("2026-01-01T00:00Z") + h * 3600, 0.3, 5); assert.ok(v >= 0 && v <= 9.5); }
});

test("Flaches Licht spiegelt am Glas, Wetter kommt aus dem Postleitzahlgebiet", () => {
  // klarer Wintermittag: Die Sonne steht 18° hoch und trifft ein flaches Norddach nur streifend
  const w = sek("2026-12-21T11:00Z"), nord = X.leistung(10, "nord", X.ORTE.sued, w, 0.28, 0, 8), sued = X.leistung(10, "sued", X.ORTE.sued, w, 0.28, 0, 35); assert.ok(nord > 0.5 && nord < 1.6, "Norddach " + nord); assert.ok(sued > 4 && sued < 7, "Süddach " + sued);
  const trueb = X.leistung(10, "nord", X.ORTE.sued, w, 0.05, 0, 8) / 0.05, klar = nord / 0.28; assert.ok(trueb > 1.3 * klar, "trübes Licht kommt von oben und wird besser genutzt");
  const D = { start: sek("2026-06-20T22:00Z"), schritt: 900, boerse: Array(96).fill(1), strahlung: { sued: Array(24).fill(0.2) }, temp: { sued: Array(24).fill(15) }, gebiete: { 72: { o: [48.5, 9.05], w: Array(24).fill(400) } } }, e = { hatPV: "ja", pvKWp: 10, pvDach: "sued", pvNeigung: 30, haushalt: 3500, hatWP: false, pvRegel: "alt" }, um12 = (plz) => X.eigeneSonne({ ...e, plz }, D, "sued").ertrag[48];
  assert.ok(um12("72000") > 1.5 * um12("70000")); assert.equal(um12("70000"), um12(undefined)); nah(um12("72000"), X.leistung(10, "sued", [48.5, 9.05], D.start + 12 * 3600, 0.4, 15, 30), 1e-9);
  assert.ok(X.eigeneSonne({ ...e, plz: "72000" }, { ...D, strahlung: undefined }, "sued"), "Gebiete reichen allein");
});

test("Dachrichtung und Neigung: Norden, flach und senkrecht", () => {
  const p = (dach, n, s = "2026-06-21T11:00Z", g = 0.8) => X.leistung(10, dach, X.ORTE.sued, sek(s), g, 15, n), winter = ["2026-12-21T11:00Z", 0.28];
  for (const d of Object.keys(X.DACH)) nah(p(d, 0), p("sued", 0), 1e-9, "flach ist die Richtung egal: " + d);
  assert.ok(p("sued", 30) > p("nordwest", 30) && p("nordwest", 30) > p("nord", 30)); assert.ok(p("nord", 30) > p("nord", 60)); assert.ok(p("nord", 35, ...winter) < 0.35 * p("sued", 35, ...winter), "Norddach im Winter ohne direkte Sonne"); assert.ok(p("nord", 35, ...winter) > 0);
  assert.ok(p("sued", 90, ...winter) > p("sued", 0, ...winter), "steil hilft im Winter"); assert.ok(p("sued", 90) < p("sued", 0), "aber nicht im Sommer");
  nah(p("suednord", 35), (p("sued", 35) + p("nord", 35)) / 2, 1e-9); assert.equal(p("sued", undefined), p("sued", 35));
  for (let h = 0; h < 8760; h += 3) for (const n of [0, 20, 90]) for (const d of ["nord", "nordost", "suednord"]) { const v = X.leistung(10, d, X.ORTE.nord, sek("2026-01-01T00:00Z") + h * 3600, 0.3, 5, n); assert.ok(v >= 0 && v <= 9.5); }
});

test("Einspeisegrenze: Strom darüber kostet im Auto nichts", () => {
  const D = { start: sek("2026-06-20T22:00Z"), schritt: 900, boerse: Array(96).fill(1), strahlung: { sued: Array.from({ length: 24 }, (_, i) => (i > 5 && i < 21 ? 0.85 * Math.sin(((i - 5.5) / 15) * Math.PI) : 0)) }, temp: { sued: Array(24).fill(18) } }, e = { hatPV: "ja", pvKWp: 10, pvDach: "sued", pvNeigung: 35, haushalt: 3500, hatWP: false };
  const ohne = X.eigeneSonne({ ...e, pvRegel: "alt" }, D, "sued"), mit = X.eigeneSonne({ ...e, pvRegel: "keiner" }, D, "sued"), halb = X.eigeneSonne({ ...e, pvGrenze: 50 }, D, "sued"), null0 = X.eigeneSonne({ ...e, pvGrenze: 0 }, D, "sued");
  assert.ok(ohne.frei.every((x) => x === 0)); assert.deepEqual(mit.rest, ohne.rest); mit.rest.forEach((r, i) => nah(mit.frei[i], Math.max(0, r - 6), 1e-9)); assert.ok(mit.frei[52] > 0.5 && mit.frei[4] === 0); nah(halb.frei[52], mit.frei[52] + 1, 1e-9); assert.deepEqual(null0.frei, null0.rest);
  // 7 kW übrig, höchstens 6 kW dürfen ins Netz, das Auto lädt mit 11 kW: 1 kW gratis, 6 kW zu 8 ct, 4 kW zu 25 ct
  nah(X.mischpreis([25], [7], 11, 8, [1])[0], (6 * 8 + 4 * 25) / 11, 1e-9); nah(X.mischpreis([25], [7], 3.7, 8, [1])[0], (2.7 * 8) / 3.7, 1e-9); assert.equal(X.mischpreis([25], [7], 3.7, 8, [5])[0], 0); assert.deepEqual(X.mischpreis([25], [7], 11, 8, [0]), X.mischpreis([25], [7], 11, 8));
});

test("Einspeiseregeln: Grenze, negative Preise oder beides, je nach Zähler und Einbaujahr", () => {
  assert.deepEqual(["keiner", "ohne", "mit", "alt", undefined].map((pvRegel) => X.grenze({ pvRegel })), [60, 60, 100, 100, 60]); assert.deepEqual(["keiner", "ohne", "mit", "alt"].map((pvRegel) => X.grenze({ pvRegel, pvGrenze: 50 })), [50, 50, 100, 50]);
  const f = (pvRegel, smartJahr, jahr, b) => X.ohneVerguetung({ pvRegel, smartJahr }, jahr, b);
  assert.equal(f("ohne", 2026, 2026, -1), false, "im Einbaujahr gibt es noch Geld"); assert.equal(f("ohne", 2026, 2027, -1), true); assert.equal(f("mit", 2026, 2027, -0.01), true); assert.equal(f("mit", 2026, 2027, 0), false, "genau null ist nicht negativ"); assert.equal(f("mit", 2027, 2027, -1), false);
  assert.equal(f("keiner", 2020, 2027, -5), false); assert.equal(f("alt", 2020, 2027, -5), false);
  const s = { rest: [5, 7, 7, 7], netz: [5, 7, 7, 7], frei: [0, 1, 1, 1] }, slots = [2026, 2026, 2027, 2027].map((jahr) => ({ jahr })), b = [-3, -3, -3, 4];
  assert.deepEqual(X.umsonst({ pvRegel: "ohne", smartJahr: 2026 }, s, slots, b), [0, 1, 7, 1]); assert.deepEqual(X.umsonst({ pvRegel: "keiner", smartJahr: 2026 }, s, slots, b), [0, 1, 1, 1]);
  // negativer Börsenpreis, 7 kW übrig, Laden mit 11 kW, Netzstrom 18 ct: eigene Sonne 0 ct, der Rest aus dem Netz
  nah(X.mischpreis([18], [7], 11, 8, [7])[0], (4 * 18) / 11, 1e-9);
});

// Zwei gleiche Tage im Juni oder Januar, Strom abends teurer
const speicherTage = (monat, hoehe) => {
  const tage = 3, n = tage * 24, start = sek(monat === 6 ? "2026-06-09T22:00Z" : "2026-01-12T23:00Z"), D = { start, schritt: 900, boerse: Array(n * 4).fill(5), strahlung: { sued: Array.from({ length: n }, (_, i) => { const h = i % 24, a = monat === 6 ? 6 : 9, b = monat === 6 ? 21 : 16; return h > a && h < b ? hoehe * Math.sin(((h - a) / (b - a)) * Math.PI) : 0; }) }, temp: { sued: Array(n).fill(monat === 6 ? 20 : 2) } };
  return { D, preis: Array.from({ length: n * 4 }, (_, i) => ((i >> 2) % 24 >= 17 ? 35 : 25)), e: { hatPV: "ja", pvKWp: 10, pvDach: "sued", pvNeigung: 35, haushalt: 4000, hatWP: false, pvRegel: "keiner", speicher: 8, speicherKW: 4, speicherZuerst: "speicher" } };
};

test("Heimspeicher: Energie geht auf, Grenzen werden eingehalten, Reihenfolge Speicher oder Auto", () => {
  const l = X.speicherLauf(5, 2, [...Array(20).fill(3), ...Array(76).fill(0)], [...Array(20).fill(0), ...Array(76).fill(1)]), sum = (a) => a.reduce((x, y) => x + y, 0) / 4, w = Math.sqrt(0.9);
  nah(l.anfang + sum(l.ein) * w - sum(l.aus) / w, l.stand[95], 1e-9, "Bilanz"); assert.equal(l.ein[0], 2, "höchstens die Speicherleistung"); nah(l.stand[19], 5, 1e-9); assert.ok(l.stand.every((x) => x >= 0 && x <= 5)); nah(l.stand[95], 0, 1e-9); nah(sum(l.aus), 5 * w, 1e-9); assert.ok(l.ein.every((x, i) => x === 0 || l.aus[i] === 0));
  const { D, e } = speicherTage(6, 0.8), s = X.eigeneSonne(e, D, "sued"), a = X.eigeneSonne({ ...e, speicherZuerst: "auto" }, D, "sued"), o = X.eigeneSonne({ ...e, speicher: undefined }, D, "sued");
  assert.deepEqual(s.rest, s.netz); assert.deepEqual(a.rest, o.rest); assert.deepEqual(a.netz, s.netz); a.rest.forEach((r, i) => nah(r, a.akku[i] + a.netz[i], 1e-9)); assert.ok(sum(s.akku) > 9 && sum(s.akku) < 27, "an drei Sommertagen wird ersetzt, was Abend und Nacht verbrauchen"); assert.ok(Math.max(...s.akku) <= 4 + 1e-9);
  assert.equal(o.stand, undefined); assert.ok(o.akku.every((x) => x === 0)); assert.deepEqual(o.netz, o.rest); s.frei.forEach((f, i) => nah(f, Math.max(0, s.netz[i] - 6), 1e-9, "die Grenze gilt nach dem Speicher"));
  const j = speicherTage(1, 0.12), w0 = X.eigeneSonne(j.e, j.D, "sued"); assert.ok(sum(w0.akku) > 3 && Math.max(...w0.stand) < 8, "im Winter wird er nicht voll");
});

test("Auto vor dem Speicher: Der Strom zählt so viel, wie er später im Haus wert wäre", () => {
  // unabhängige Gegenrechnung: Kosten des Hauses mit und ohne Auto, das zwei Stunden lang lädt
  const kosten = (e, s, preis, v, auto) => { const u = s.rest.map((r, i) => Math.max(0, r - auto(i))), b = s.ertrag.map((g, i) => (s.rest[i] > 0 ? 0 : Math.max(0, s.haus[i] + s.wp[i] - g))); let st = s.anfang, k = 0; u.forEach((x, i) => { const w = Math.sqrt(0.9), ein = Math.min(e.speicherKW, x, ((e.speicher - st) * 4) / w), aus = x > 0 ? 0 : Math.min(e.speicherKW, b[i], st * 4 * w); st += (ein * w - aus / w) / 4; k += (b[i] - aus) * preis[i] - Math.min(x - ein, 6) * v[i]; }); return { k, st }; };
  for (const [monat, hoehe] of [[1, 0.12], [1, 0.25], [6, 0.8], [6, 0.35]]) {
    const { D, preis, e } = speicherTage(monat, hoehe), f = { ...e, speicherZuerst: "auto" }, s = X.eigeneSonne(f, D, "sued"), v = preis.map(() => 8), w = X.speicherWert(f, s, preis, v, 11), ohne = kosten(f, s, preis, v, () => 0); let n = 0;
    w.forEach((x, t) => { if (s.akku[t] < 0.01) return assert.equal(x, 0); if (t > 190) return; n++; const mit = kosten(f, s, preis, v, (i) => (i >= t - 4 && i < t + 4 ? 11 : 0)); let netz = 0, weg = 0; for (let i = Math.max(0, t - 4); i < t + 4; i++) { const a = Math.min(11, s.rest[i]), g = Math.min(a, s.netz[i]); netz += (Math.min(s.netz[i], 6) - Math.min(s.netz[i] - g, 6)) * 8; weg += a - g; } if (Math.abs(mit.st - ohne.st) < 1e-6) nah(x, Math.max(0, (mit.k - ohne.k - netz) / weg), 1e-6, `Monat ${monat}, Viertelstunde ${t}`); });
    assert.ok(n > 15); const mittag = w.filter((x) => x > 0), m = mittag.reduce((a, b) => a + b, 0) / mittag.length;
    if (hoehe === 0.12) assert.ok(m > 0.9 * 25 - 0.5 && m < 0.9 * 35 + 0.5, "Winter: fehlt abends, " + m); if (hoehe === 0.8) nah(w[96 + 7 * 4], 8, 0.5, "Sommermorgen: Der Speicher wird später trotzdem voll");
  }
  // drei Schichten: 2 kW ins Netz zu 8 ct, 3 kW sonst in den Speicher zu 27 ct, 6 kW aus dem Netz zu 30 ct
  nah(X.mischpreis([30], [5], 11, 8, [0], [2], [27])[0], (2 * 8 + 3 * 27 + 6 * 30) / 11, 1e-9); nah(X.mischpreis([30], [5], 1.5, 8, [1], [2], [27])[0], (0.5 * 8) / 1.5, 1e-9); nah(X.mischpreis([30], [5], 11, 8)[0], (5 * 8 + 6 * 30) / 11, 1e-9);
});

test("Haushalt und Wärmepumpe ergeben übers Jahr den eingetragenen Verbrauch", () => {
  let haus = 0; for (let h = 0; h < 8760; h++) haus += X.haushalt(3500, ortszeit(sek("2026-12-31T23:00Z") + h * 3600)); nah(haus, 3500, 40);
  assert.ok(X.haushalt(3500, ortszeit(sek("2027-01-13T18:00Z"))) > 2 * X.haushalt(3500, ortszeit(sek("2027-01-13T02:00Z"))), "abends mehr als nachts");
  assert.deepEqual(X.haushalt(1000, ortszeit(sek("2026-12-25T11:00Z"))), X.haushalt(1000, ortszeit(sek("2026-12-27T11:00Z"))), "Feiertag wie Sonntag");
  const tag = (t) => 24 * X.waermepumpe(4000, "ost", t); nah(tag(0), 29, 2); nah(tag(10), 9, 1.5); nah(tag(20), 2, 0.1); assert.ok(tag(-10) > 1.8 * tag(0));
});

test("Mischpreis: eigener Strom kostet die entgangene Vergütung", () => {
  nah(X.mischpreis([25], [4.5], 11, 8)[0], 18.05, 0.01, "Beispiel vom März"); assert.deepEqual(X.mischpreis([25, 20], [0, 0], 11, 8), [25, 20]); assert.deepEqual(X.mischpreis([25], [20], 11, 8), [8]); nah(X.mischpreis([-5], [5.5], 11, 8)[0], 1.5, 1e-9);
});

test("Alles zusammen: Haushalt und Wärmepumpe zuerst, das Auto bekommt den Rest", () => {
  const start = sek("2027-03-02T23:00Z"), n = 48, sonne = Array.from({ length: n }, (_, i) => Math.max(0, 0.5 * Math.cos((((i % 24) - 12) / 5.5) * (Math.PI / 2)) * (Math.abs((i % 24) - 12) < 5.5)));
  const D = { start, schritt: 900, boerse: Array(n * 4).fill(1), strahlung: { sued: sonne }, temp: { sued: Array(n).fill(2) } }, e = { hatPV: "ja", pvKWp: 10, pvDach: "sued", haushalt: 3500, hatWP: true, wpVerbrauch: 4000, wpZaehler: false };
  const s = X.eigeneSonne(e, D, "sued"); for (const k of ["ertrag", "haus", "wp", "rest"]) assert.equal(s[k].length, n * 4);
  s.ertrag.forEach((x, i) => { nah(s.rest[i], Math.max(0, x - s.haus[i] - s.wp[i]), 1e-9); assert.ok(s.rest[i] >= 0); }); assert.equal(s.rest[4], 0); assert.ok(s.rest[48] > 3, "mittags bleibt etwas übrig"); nah(s.wp[48], 0.9, 0.05);
  const ohneWP = X.eigeneSonne({ ...e, hatWP: false }, D, "sued"), eigen = X.eigeneSonne({ ...e, wpZaehler: true }, D, "sued"); assert.ok(ohneWP.rest[48] > s.rest[48] + 0.8); assert.deepEqual(eigen, ohneWP);
  for (const x of [{ hatPV: "geplant" }, { hatPV: "nein" }, { hatPV: undefined }, { pvKWp: undefined }, { pvKWp: 0 }]) assert.equal(X.eigeneSonne({ ...e, ...x }, D, "sued"), null);
  assert.equal(X.eigeneSonne(e, { ...D, strahlung: undefined }, "sued"), null, "alte Daten ohne Sonnenvorhersage");
});
