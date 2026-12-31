// Feste Preisfarben: Derselbe Endpreis hat an jedem Tag dieselbe Farbe.
// Eine Skala ohne Lücke: Blau (sehr günstig), Grün (ab 15 ct), Gelb (ab 30 ct), Rot (ab 40 ct), Lila (ab 60 ct bis über 1 €).
// 15 ct ist ungefähr der Endpreis, bei dem der Börsenpreis ins Minus geht. Je nach Netzentgelt liegt er 2027 meist bei 14 bis 17 ct.
export const GRENZEN = [15, 30, 40], WORT = ["sehr günstig", "günstig", "mittel", "teuer"];
const RUND = 0.05, KANTE = GRENZEN[0] - RUND;      // Was als 15,0 ct angezeigt wird, zählt schon als 15
export const wortNr = (endpreis) => GRENZEN.filter((g) => endpreis >= g - RUND).length;
// Zwischen Hellblau und Dunkelgrün gibt es keinen Übergang, sonst entstünde ein Farbton, der zu keinem von beiden gehört
const TOENE = [[-40, "#00388a"], [-15, "#004fb4"], [0, "#0068d8"], [7, "#2086f0"], [11.5, "#52a8fa"], [KANTE - 1e-6, "#93cffd"],
  [KANTE, "#00522a"], [20, "#0f7a3a"], [25, "#5cb45a"], [29.2, "#b5db7a"], [30, "#f4e257"], [33, "#fcc62f"], [37, "#f58a1b"], [40, "#dc3b2b"], [50, "#b3122f"], [60, "#ab1263"], [80, "#8f1a8c"], [100, "#5a0c5c"], [130, "#2a052c"]];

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
const LAB = TOENE.map(([x, f]) => [x, nachLab(f)]);
export function preisFarbe(endpreis) {
  const k = LAB.findIndex((p) => endpreis <= p[0]); if (k === 0) return TOENE[0][1]; if (k < 0) return TOENE.at(-1)[1];
  const [x0, a] = LAB[k - 1], [x1, b] = LAB[k], t = (endpreis - x0) / (x1 - x0); return nachHex(a.map((v, i) => v + (b[i] - v) * t));
}

// Farbleiste mit gleich breiten Abschnitten zwischen den Marken. Sonst bliebe für 20 bis 40 ct kaum Platz.
function verlauf(marken) {
  const n = marken.length - 1, s = [];
  for (let k = 0; k < n; k++) for (let i = 0; i <= 8; i++) {
    const x = marken[k] + (i / 8) * (marken[k + 1] - marken[k]), blau = i === 8 && marken[k + 1] === GRENZEN[0];      // links der Kante endet das Blau
    s.push(`${preisFarbe(blau ? KANTE - 0.01 : x)} ${+((100 * (k + i / 8)) / n).toFixed(2)}%`);
  }
  return `linear-gradient(90deg,${s.join(",")})`;
}
const MARKEN = [-40, -20, 0, 15, 20, 25, 30, 35, 40, 50, 60, 80, 100];
export const SKALA = { marken: MARKEN, neben: [-20, 20, 25, 35, 50, 80], bild: verlauf(MARKEN) };      // neben: entfällt auf sehr schmalen Handys
export const WORTBILD = [[-20, 14.9], [16, 29.9], [30, 39.9], [40, 80]].map(verlauf);
