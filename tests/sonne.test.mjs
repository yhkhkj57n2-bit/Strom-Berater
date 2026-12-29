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
  const s = { rest: [5, 7, 7, 7], frei: [0, 1, 1, 1] }, slots = [2026, 2026, 2027, 2027].map((jahr) => ({ jahr })), b = [-3, -3, -3, 4];
  assert.deepEqual(X.umsonst({ pvRegel: "ohne", smartJahr: 2026 }, s, slots, b), [0, 1, 7, 1]); assert.deepEqual(X.umsonst({ pvRegel: "keiner", smartJahr: 2026 }, s, slots, b), [0, 1, 1, 1]);
  // negativer Börsenpreis, 7 kW übrig, Laden mit 11 kW, Netzstrom 18 ct: eigene Sonne 0 ct, der Rest aus dem Netz
  nah(X.mischpreis([18], [7], 11, 8, [7])[0], (4 * 18) / 11, 1e-9);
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
