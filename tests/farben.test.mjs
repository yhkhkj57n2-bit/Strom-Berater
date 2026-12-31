import test from "node:test";
import assert from "node:assert/strict";
import { preisFarbe, imMinus, wortNr, WORT, LEISTEN } from "../farben.js";
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), abstand = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i]));
const f = (x) => preisFarbe(x, 5);

test("Endpreis: grün, gelb, rot, lila, ohne Sprünge und ohne Lücke bis über 1 Euro", () => {
  for (const x of [5, 18, 22, 25, 28]) { const [r, g, b] = rgb(f(x)); assert.ok(g > r && g > b, x + " ct ist grün"); }
  for (const x of [30, 32, 34]) { const [r, g, b] = rgb(f(x)); assert.ok(r > 235 && g > 170 && b < 100, x + " ct ist gelb"); }
  for (const x of [40, 45, 50]) { const [r, g, b] = rgb(f(x)); assert.ok(r > 170 && g < 70 && b < 70, x + " ct ist rot"); }
  for (const x of [65, 80, 100]) { const [r, g, b] = rgb(f(x)); assert.ok(r > g + 60 && b > g + 60, x + " ct ist lila"); }
  for (let x = 15; x < 130; x += 0.5) assert.ok(abstand(f(x), f(x + 0.5)) < (x < 29 || x >= 30 ? 25 : 60), "Sprung bei " + x);
  for (const [a, b] of [[50, 60], [60, 80], [80, 100], [100, 130], [25, 30], [30, 35], [35, 40]]) assert.ok(abstand(f(a), f(b)) > 35, a + " und " + b + " sind zu unterscheiden");
  assert.equal(f(131), f(500)); assert.match(f(131), /^#[0-9a-f]{6}$/); assert.equal(f(-20), f(10));
});

test("Börsenpreis 0 oder negativ ist blau, je tiefer, desto dunkler, und unabhängig vom Endpreis", () => {
  let vorher = 999; for (const b of [0, -1, -3, -8, -15, -40]) { const [r, g, bl] = rgb(preisFarbe(19, b)); assert.ok(bl > g && bl > r + 60, b + " ist blau"); assert.ok(r + g + bl < vorher, b + " ist dunkler"); vorher = r + g + bl; assert.equal(preisFarbe(45, b), preisFarbe(19, b)); }
  assert.equal(preisFarbe(19, -500), preisFarbe(19, -50)); assert.ok(imMinus(0) && imMinus(0.04) && !imMinus(0.05));
  for (let b = -50; b <= 0; b += 2) for (const e of [15, 20, 40, 60, 80, 100, 130]) assert.ok(abstand(preisFarbe(0, b), f(e)) > 60, `Börse ${b} und Endpreis ${e}`);
});

test("Wörter haben feste Grenzen, die Leisten passen zu den Farben", () => {
  assert.deepEqual([-39, 29.94, 29.96, 39.9, 40, 131].map((x) => WORT[wortNr(x)]), ["günstig", "günstig", "mittel", "mittel", "teuer", "teuer"]);
  for (const [k, l] of [["endpreis", LEISTEN.endpreis], ["boerse", LEISTEN.boerse]]) { const farben = l.bild.match(/#[0-9a-f]{6}/g); assert.equal(farben.length, (l.marken.length - 1) * 8 + 1); l.marken.forEach((m, i) => assert.equal(farben[i * 8], k === "boerse" ? preisFarbe(0, m) : f(m), k + " " + m)); }
});
