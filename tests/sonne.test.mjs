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
