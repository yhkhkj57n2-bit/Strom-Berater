// Feste Preisfarben: Derselbe Preis hat an jedem Tag dieselbe Farbe.
// Der Endpreis läuft fließend von Grün über Gelb (ab 30 ct) und Rot (ab 40 ct) nach Lila (über 1 €).
// Liegt der Börsenpreis bei 0 oder darunter, zeigt Blau, wie weit er im Minus ist.
const ENDPREIS = [[15, "#00522a"], [20, "#0f7a3a"], [25, "#5cb45a"], [29.2, "#b5db7a"], [30, "#f4e257"], [33, "#fcc62f"], [37, "#f58a1b"], [40, "#dc3b2b"], [50, "#b3122f"], [60, "#ab1263"], [80, "#8f1a8c"], [100, "#5a0c5c"], [130, "#2a052c"]];
const BOERSE = [[-50, "#00388a"], [-20, "#004fb4"], [-10, "#0068d8"], [-5, "#2086f0"], [-2, "#52a8fa"], [0, "#93cffd"]];

// Zwischentöne im Farbraum OKLab, damit sie so gleichmäßig wirken, wie der Preis steigt
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), gamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const nachLab = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const nachHex = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return "#" + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((c) => Math.round(255 * gamma(Math.min(1, Math.max(0, c)))).toString(16).padStart(2, "0")).join("");
};
const LAB = new Map([ENDPREIS, BOERSE].map((skala) => [skala, skala.map(([x, f]) => [x, nachLab(f)])]));
function ton(skala, x) {
  const s = LAB.get(skala), k = s.findIndex((p) => x <= p[0]); if (k === 0) return skala[0][1]; if (k < 0) return skala.at(-1)[1];
  const [x0, a] = s[k - 1], [x1, b] = s[k], t = (x - x0) / (x1 - x0); return nachHex(a.map((v, i) => v + (b[i] - v) * t));
}

export const imMinus = (boerse) => boerse < 0.05;      // was als 0,0 ct angezeigt wird, zählt mit
export const preisFarbe = (endpreis, boerse) => (imMinus(boerse) ? ton(BOERSE, boerse) : ton(ENDPREIS, endpreis));
export const GRENZEN = [30, 40], WORT = ["günstig", "mittel", "teuer"], wortNr = (endpreis) => GRENZEN.filter((g) => endpreis >= g - 0.05).length;   // was als 30,0 ct angezeigt wird, zählt schon als 30

// Farbleiste mit gleich breiten Abschnitten zwischen den Marken. Sonst bliebe für 20 bis 40 ct kaum Platz.
const verlauf = (skala, marken) => { const n = marken.length - 1; return `linear-gradient(90deg,${Array.from({ length: n * 8 + 1 }, (_, i) => { const k = Math.min(n - 1, i >> 3); return ton(skala, marken[k] + (i / 8 - k) * (marken[k + 1] - marken[k])); }).join(",")})`; };
export const LEISTEN = {
  boerse: { marken: [-50, -10, 0], bild: verlauf(BOERSE, [-50, -10, 0]) },
  endpreis: { marken: [15, 20, 25, 30, 35, 40, 50, 60, 80, 100], bild: verlauf(ENDPREIS, [15, 20, 25, 30, 35, 40, 50, 60, 80, 100]) },
  woerter: [[18, 29.9], [30, 39.9], [40, 80]].map((m) => verlauf(ENDPREIS, m)) };
