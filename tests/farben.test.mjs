import test from "node:test";
import assert from "node:assert/strict";
import { preisFarbe as f, wortNr, WORT, SKALA, WORTBILD } from "../farben.js";
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), abstand = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i]));
const stufen = (bild) => [...bild.matchAll(/(#[0-9a-f]{6}) ([\d.]+)%/g)].map((x) => [x[1], +x[2]]);

test("Endpreis: blau, türkis, grün, gelb, orange, rot, lila, von stark negativ bis über 1 Euro", () => {
  for (const x of [-60, -40, -15, -5, 0]) { const [r, g, b] = rgb(f(x)); assert.ok(b > g + 70 && b > r + 120, x + " ct ist blau"); }
  for (const x of [4, 6, 8]) { const [r, g, b] = rgb(f(x)); assert.ok(r < 20 && g > 140 && b > 140, x + " ct ist türkis"); }
  for (const x of [11, 12.5, 15, 18, 22, 24, 25]) { const [r, g, b] = rgb(f(x)); assert.ok(g > r + 40 && g > b + 60, x + " ct ist grün"); }
  for (const x of [28.5, 29, 30, 30.9]) { const [r, g, b] = rgb(f(x)); assert.ok(r > 225 && g > 205 && b < 100, x + " ct ist gelb"); }
  for (const x of [33, 35, 37, 38]) { const [r, g, b] = rgb(f(x)); assert.ok(r > 235 && g > 100 && g < 190 && b < 80, x + " ct ist orange"); }
  for (const x of [40, 41, 45, 50]) { const [r, g, b] = rgb(f(x)); assert.ok(r > 170 && g < 75 && b < 75, x + " ct ist rot"); }
  for (const x of [65, 80, 100]) { const [r, g, b] = rgb(f(x)); assert.ok(r > g + 60 && b > g + 60, x + " ct ist lila"); }
  for (let x = -60; x < 131; x += 0.1) assert.match(f(x), /^#[0-9a-f]{6}$/);
  assert.equal(f(131), f(500)); assert.equal(f(-41), f(-500));
});

test("Die Skala ist durchgängig: kein Preis hat eine Kante zum nächsten", () => {
  for (let x = -45; x < 135; x += 0.1) assert.ok(abstand(f(x), f(x + 0.1)) < 9, "Kante bei " + x.toFixed(1) + " ct");
});

test("Die Bereiche der Wörter sind auseinanderzuhalten, billiger ist dunkler", () => {
  for (const [a, b] of [[-2, 8], [0, 15], [6, 19], [19, 28], [28, 35], [37, 42], [20, 45], [-40, 0], [0, 5], [5, 10], [50, 60], [60, 80], [80, 100], [100, 130]]) assert.ok(abstand(f(a), f(b)) > 35, a + " und " + b + " sind zu unterscheiden");
  for (let x = -40; x <= 0; x += 1) for (const y of [10, 15, 20, 30, 40, 60, 80, 100, 130]) assert.ok(abstand(f(x), f(y)) > 90, `${x} und ${y} ct`);
  const hell = (x) => rgb(f(x)).reduce((a, b) => a + b);
  for (const [von, bis] of [[-40, 0], [14, 28]]) for (let x = von; x < bis; x += 2) assert.ok(hell(x) < hell(x + 2), x + " ct ist dunkler als " + (x + 2));
});

test("Wörter: sehr günstig bis 12,5, günstig bis 25, akzeptabel bis 31, teuer ab 31, sehr teuer ab 40 ct, es zählt der angezeigte Preis", () => {
  const soll = { kostenlos: [-39, 0, 0.04], "sehr günstig": [0.06, 5, 12.5, 12.54], günstig: [12.56, 15, 25, 25.04], akzeptabel: [25.06, 28, 30.94], teuer: [30.96, 31, 31.5, 39.94], "sehr teuer": [39.96, 40, 131] };
  for (const [wort, preise] of Object.entries(soll)) for (const x of preise) assert.equal(WORT[wortNr(x)], wort, x + " ct");
});

test("Die Legende hat keine Lücke, jede Marke steht bei ihrer Farbe", () => {
  const s = stufen(SKALA.bild), n = SKALA.marken.length - 1; assert.equal(s[0][1], 0); assert.equal(s.at(-1)[1], 100);
  for (let i = 1; i < s.length; i++) { assert.ok(s[i][1] > s[i - 1][1] && s[i][1] - s[i - 1][1] < 0.6, "Lücke bei " + s[i][1]); assert.ok(abstand(s[i][0], s[i - 1][0]) < 40, "Kante bei " + s[i][1]); }
  SKALA.marken.forEach((m, i) => assert.equal(s.find((x) => Math.abs(x[1] - (100 * i) / n) < 0.01)[0], f(m), m + " ct"));
  assert.deepEqual(SKALA.marken.slice(1, 8), [0, 10, 20, 30, 40, 50, 60]);      // gleichmäßige Zehnerschritte, damit Grün so breit ist wie sein Preisbereich
  assert.equal(WORTBILD.length, WORT.length);
  WORTBILD.forEach((b, i) => { const [von, bis] = [[-40, 0], [1, 12.5], [12.6, 25], [25.1, 30.9], [31, 38], [41, 80]][i], x = stufen(b); assert.equal(x[0][0], f(von)); assert.equal(x.at(-1)[0], f(bis)); assert.equal(wortNr(von), i); assert.equal(wortNr(bis), i); });
});
