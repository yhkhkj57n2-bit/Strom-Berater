import test from "node:test";
import assert from "node:assert/strict";
import { preisFarbe as f, wortNr, WORT, GRENZEN, SKALA, WORTBILD } from "../farben.js";
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), abstand = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i]));
const stufen = (bild) => [...bild.matchAll(/(#[0-9a-f]{6}) ([\d.]+)%/g)].map((x) => [x[1], +x[2]]);

test("Endpreis: blau, grün, gelb, rot, lila, von stark negativ bis über 1 Euro", () => {
  for (const x of [-60, -40, -5, 0, 5, 10, 14, 14.9]) { const [r, g, b] = rgb(f(x)); assert.ok(b > g && b > r + 60, x + " ct ist blau"); }
  for (const x of [15, 18, 22, 25, 28]) { const [r, g, b] = rgb(f(x)); assert.ok(g > r && g > b, x + " ct ist grün"); }
  for (const x of [30, 32, 34]) { const [r, g, b] = rgb(f(x)); assert.ok(r > 235 && g > 170 && b < 100, x + " ct ist gelb"); }
  for (const x of [40, 45, 50]) { const [r, g, b] = rgb(f(x)); assert.ok(r > 170 && g < 70 && b < 70, x + " ct ist rot"); }
  for (const x of [65, 80, 100]) { const [r, g, b] = rgb(f(x)); assert.ok(r > g + 60 && b > g + 60, x + " ct ist lila"); }
  for (let x = -60; x < 131; x += 0.1) assert.match(f(x), /^#[0-9a-f]{6}$/);
  assert.equal(f(131), f(500)); assert.equal(f(-41), f(-500));
});

test("Blau wird nach unten dunkler, grenzt direkt an Grün und ähnelt keiner anderen Farbe", () => {
  let vorher = 0; for (let x = -40; x < 14.9; x += 1) { const summe = rgb(f(x)).reduce((a, b) => a + b); assert.ok(summe >= vorher, x + " ct ist nicht dunkler als ein tieferer Preis"); vorher = summe; }
  assert.ok(abstand(f(14.94), f(14.96)) > 100, "klare Kante bei 15 ct");
  for (let x = -40; x < 131; x += 0.5) if (x + 0.5 <= 14.5 || x >= 15) assert.ok(abstand(f(x), f(x + 0.5)) < (x >= 29 && x < 30 ? 60 : 26), "Sprung bei " + x);
  for (let x = -40; x < 15; x += 1) for (const y of [15, 20, 40, 60, 80, 100, 130]) assert.ok(abstand(f(x), f(y)) > 60, `${x} und ${y} ct`);
  for (const [a, b] of [[-40, 0], [0, 10], [10, 14.9], [25, 30], [30, 35], [35, 40], [50, 60], [60, 80], [80, 100], [100, 130]]) assert.ok(abstand(f(a), f(b)) > 35, a + " und " + b + " sind zu unterscheiden");
});

test("Wörter wechseln genau dort, wo die Farbe wechselt", () => {
  assert.deepEqual(GRENZEN, [15, 30, 40]);
  assert.deepEqual([-39, 14.94, 14.96, 29.94, 29.96, 39.9, 40, 131].map((x) => WORT[wortNr(x)]), ["sehr günstig", "sehr günstig", "günstig", "günstig", "mittel", "mittel", "teuer", "teuer"]);
});

test("Die Skala hat keine Lücke, jede Marke steht bei ihrer Farbe", () => {
  const s = stufen(SKALA.bild), n = SKALA.marken.length - 1; assert.equal(s[0][1], 0); assert.equal(s.at(-1)[1], 100);
  for (let i = 1; i < s.length; i++) assert.ok(s[i][1] >= s[i - 1][1] && s[i][1] - s[i - 1][1] < 1.1, "Lücke bei " + s[i][1]);
  SKALA.marken.forEach((m, i) => assert.equal(s.filter((x) => Math.abs(x[1] - (100 * i) / n) < 0.01).at(-1)[0], f(m), m + " ct"));
  const kanten = s.filter((x, i) => i && x[1] === s[i - 1][1] && x[0] !== s[i - 1][0]); assert.deepEqual(kanten, [[f(15), 25]]);      // nur Blau zu Grün, genau an der Marke 15
  assert.ok(SKALA.neben.every((m) => SKALA.marken.includes(m) && ![15, 30, 40].includes(m))); assert.equal(WORTBILD.length, WORT.length);
  WORTBILD.forEach((b, i) => { const [von, bis] = [[-20, 14.9], [16, 29.9], [30, 39.9], [40, 80]][i], x = stufen(b); assert.equal(x[0][0], f(von)); assert.equal(x.at(-1)[0], f(bis)); assert.equal(wortNr(von), i); assert.equal(wortNr(bis), i); });
});
