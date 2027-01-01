// Feste Preisfarben: Derselbe Endpreis hat an jedem Tag dieselbe Farbe.
// Eine durchgängige Skala, an der drei Dinge zu erkennen sind: kostenlos oder negativ (Blau, bis 0 ct), unter 30 ct (Grün) und über 40 ct (Rot).
// Dazwischen liegt Gelb bis Orange, sehr hohe Preise gehen ab 60 ct in Lila über. Türkis ist nur der Übergang zwischen etwa 3 und 9 ct.
// Die Wörter dazu: günstig bis 25 ct, akzeptabel bis 31 ct, ab 31 ct teuer, ab 40 ct sehr teuer.
const GRENZEN = [0.1, 25.1, 31, 40]; export const WORT = ["kostenlos", "günstig", "akzeptabel", "teuer", "sehr teuer"];
const RUND = 0.05;      // Es zählt der angezeigte Preis: 0,0 ct ist noch kostenlos, 25,0 ct noch günstig, 31,0 ct schon teuer
export const wortNr = (endpreis) => GRENZEN.filter((g) => endpreis >= g - RUND).length;
const TOENE = [[-40, "#03398b"], [-7, "#0054bd"], [0, "#0165d2"], [3.7, "#0191c8"], [7.5, "#0daaa1"], [11.5, "#00a65a"], [15, "#1aa441"], [19.5, "#37af43"], [26, "#6dcb5e"], [28.8, "#99d76a"],
  [30.2, "#dce15b"], [31, "#f8df52"], [36, "#ffb03a"], [38, "#f9871a"], [39.6, "#e84c28"], [41, "#db372d"], [50, "#b3122f"], [60, "#ab1263"], [80, "#8f1a8c"], [100, "#5a0c5c"], [130, "#2a052c"]];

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

// Farbleiste mit gleich breiten Abschnitten zwischen den Marken, je 20 Farbpunkte
function verlauf(marken) {
  const n = marken.length - 1, ton = (i) => { const k = Math.min(n - 1, Math.floor(i / 20)); return preisFarbe(marken[k] + (i / 20 - k) * (marken[k + 1] - marken[k])); };
  return `linear-gradient(90deg,${Array.from({ length: 20 * n + 1 }, (_, i) => `${ton(i)} ${+((5 * i) / n).toFixed(2)}%`).join(",")})`;
}
const MARKEN = [-40, 0, 10, 20, 30, 40, 50, 60, 80, 100];
export const SKALA = { marken: MARKEN, bild: verlauf(MARKEN) };
export const WORTBILD = [[-40, 0], [9, 25], [25.1, 30.9], [31, 38], [41, 80]].map(verlauf);
