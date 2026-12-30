// Eigene Sonne: Was die Photovoltaikanlage voraussichtlich liefert, was Haushalt und Wärmepumpe davon brauchen und was fürs Auto bleibt.
// Alles ist eine Schätzung aus der Wettervorhersage und den Jahreswerten unter „Angaben“. Ohne Oberfläche, damit es einzeln testbar bleibt.

import { ortszeit } from "./rechnen.js";

export const ORTE = { nord: [54.3, 9.1], nordwest: [53, 8], ost: [52.4, 12.5], mitte: [51, 9.5], west: [51.2, 6.8], sued: [48.4, 11] };
// Dachausrichtung als Abweichung von Süden in Grad, nach Westen positiv. Bei zwei Seiten liegt auf jeder die Hälfte der Module.
export const DACH = { sued: [0], suedost: [-45], suedwest: [45], ost: [-90], west: [90], nordost: [-135], nordwest: [135], nord: [180], ostwest: [-90, 90], suednord: [0, 180] };
const RAD = Math.PI / 180;

/* Sonnenstand zur Mitte der Stunde: cz = Kosinus des Winkels zum Zenit, dazu Vektor nach Westen und Süden */
export function sonnenstand(sek, [breite, laenge]) {
  const tage = sek / 86400 - 10957.5, g = (357.529 + 0.98560028 * tage) * RAD, q = 280.459 + 0.98564736 * tage;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, eps = 23.439 * RAD, dek = Math.asin(Math.sin(eps) * Math.sin(l));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(l), Math.cos(l)), stern = (280.46062 + 360.98564737 * tage + laenge) * RAD, w = stern - ra, b = breite * RAD;
  return { cz: Math.sin(b) * Math.sin(dek) + Math.cos(b) * Math.cos(dek) * Math.cos(w), west: Math.cos(dek) * Math.sin(w), sued: Math.sin(b) * Math.cos(dek) * Math.cos(w) - Math.cos(b) * Math.sin(dek), abstand: 1 + 0.033 * Math.cos(g) };
}

/* Flach auftreffendes Licht spiegelt am Glas (Martin und Ruiz 2001): Bei 80° zur Senkrechten kommen zwei Drittel an, bei Streulicht 95 %.
   Das zählt vor allem im Winter und bei Dächern nach Norden. */
const durchGlas = (kosinus) => (1 - Math.exp(-kosinus / 0.16)) / (1 - Math.exp(-1 / 0.16)), GLAS_STREU = 0.95;

/* Leistung einer Anlage in kW aus der Einstrahlung auf den Boden (kWh/m² in einer Stunde). Die Strahlung wird in direktes und
   gestreutes Licht geteilt (Erbs 1982) und auf das geneigte Dach umgerechnet. 14 % Verlust für Wechselrichter, Leitung und Schmutz,
   warme Module leisten 0,35 % weniger je Grad. */
export function leistung(kwp, dach, ort, sek, strahlung, temp, neigung = 35) {
  if (!(strahlung > 0)) return 0;
  const s = sonnenstand(sek + 1800, ort), cz = Math.max(s.cz, 0.05), klar = 1.361 * s.abstand * cz, kt = Math.min(1, strahlung / klar), b = neigung * RAD;
  const streu = strahlung * (kt <= 0.22 ? 1 - 0.09 * kt : kt <= 0.8 ? 0.9511 - 0.1604 * kt + 4.388 * kt ** 2 - 16.638 * kt ** 3 + 12.336 * kt ** 4 : 0.165);
  const flaechen = DACH[dach] ?? DACH.sued; let p = 0;
  for (const a of flaechen) {
    const auf = Math.max(0, s.cz * Math.cos(b) + Math.sin(b) * (s.sued * Math.cos(a * RAD) + s.west * Math.sin(a * RAD))), direkt = Math.min(1.1, (strahlung - streu) * (s.cz > 0.05 ? auf / s.cz : 0)) * durchGlas(auf);
    const schraeg = direkt + (GLAS_STREU * (streu * (1 + Math.cos(b)) + 0.2 * strahlung * (1 - Math.cos(b)))) / 2;
    p += schraeg * (1 - 0.0035 * (temp + 30 * schraeg - 25));
  }
  return Math.max(0, Math.min(0.95 * kwp, (kwp * 0.86 * p) / flaechen.length));
}

/* Haushalt: Profil H25 des BDEW (2025) samt Jahresgang, Watt je 1.000 kWh Jahresverbrauch.
   Je Monat drei Tagesgänge mit 24 Stunden: Samstag, Sonn- und Feiertag, Werktag. */
const H25 = [
  ["102 87 79 76 76 77 91 116 143 160 173 190 189 181 177 177 188 213 221 208 186 168 154 129", "109 94 85 80 78 78 87 107 136 162 185 211 207 192 181 178 187 216 226 213 191 168 148 119", "93 80 76 75 78 89 115 125 118 114 115 126 132 130 127 132 150 188 209 207 189 168 149 119"],
  ["100 86 80 78 78 80 94 121 148 161 170 183 179 170 164 163 168 191 214 205 183 165 151 126", "104 90 83 80 79 81 91 116 150 175 194 215 203 182 170 164 168 193 221 212 188 165 144 116", "91 79 76 76 79 90 117 124 116 111 110 120 123 120 116 119 132 164 201 204 186 165 145 117"],
  ["92 79 74 72 74 76 88 113 137 148 155 166 162 154 149 147 150 163 183 188 170 152 139 115", "95 83 77 75 74 77 85 107 137 159 176 194 184 165 153 147 147 163 186 189 174 153 133 105", "82 72 69 69 73 85 106 111 103 100 100 110 114 112 109 112 121 143 174 187 171 151 132 104"],
  ["89 75 70 68 70 73 85 111 135 146 151 160 157 148 142 138 139 148 160 161 163 155 138 114", "93 79 72 70 71 75 83 106 138 159 173 189 178 157 143 135 133 146 161 165 166 155 132 104", "80 68 64 64 69 82 102 108 101 99 98 106 110 107 103 104 112 131 152 163 166 156 133 104"],
  ["82 69 63 62 62 64 76 99 120 131 136 146 145 136 132 129 130 138 147 148 144 139 128 106", "85 73 67 64 63 65 74 95 121 140 152 167 159 143 132 126 125 137 150 152 146 139 122 95", "75 64 60 60 63 73 92 98 93 90 90 98 103 101 97 98 106 123 142 149 146 140 123 96"],
  ["83 70 64 62 61 63 73 93 111 122 128 137 136 129 125 123 123 130 137 136 130 124 121 103", "85 73 66 63 61 61 69 85 107 126 139 155 150 136 127 122 122 132 143 144 139 130 119 94", "75 65 61 60 62 69 86 92 88 86 86 94 99 97 95 96 103 117 134 139 136 128 119 96"],
  ["83 72 66 63 63 64 73 91 109 120 127 137 136 129 126 124 124 130 136 134 129 124 118 102", "85 73 67 63 62 63 69 85 108 127 141 156 152 137 128 123 122 131 140 140 135 128 117 94", "76 66 62 61 63 69 81 89 88 89 91 100 103 100 97 97 104 118 132 137 133 127 119 95"],
  ["80 70 65 62 62 65 72 89 107 117 125 135 134 127 123 121 121 127 134 133 131 128 116 99", "83 72 66 63 62 64 69 85 108 127 139 153 148 133 124 118 118 129 139 140 137 132 113 90", "75 66 61 60 62 71 82 86 85 86 87 96 100 97 94 95 102 116 131 136 136 132 114 92"],
  ["76 65 60 58 58 61 74 95 116 127 133 143 140 131 126 124 124 133 145 153 150 133 116 97", "81 69 63 60 59 62 71 89 117 138 152 168 161 144 133 127 128 141 155 162 156 135 111 86", "69 60 57 56 59 70 92 95 89 87 88 96 99 97 94 95 104 121 140 152 153 134 111 87"],
  ["82 70 64 63 64 68 80 101 122 135 143 152 151 142 136 134 137 150 172 178 159 141 127 106", "84 72 65 63 63 66 78 100 128 150 165 182 174 157 146 140 143 162 181 185 164 142 120 94", "74 64 60 60 64 76 98 105 99 96 97 106 111 108 104 106 115 138 167 180 162 142 121 96"],
  ["87 74 69 67 68 70 85 112 137 149 157 169 167 159 155 157 171 199 203 189 170 153 138 114", "91 78 71 69 68 70 81 104 135 159 177 199 192 173 162 160 172 203 209 195 173 151 129 101", "79 67 64 65 69 81 108 115 105 99 99 109 115 115 112 118 139 176 192 190 172 152 132 104"],
  ["96 80 73 71 72 74 89 113 138 153 165 179 178 172 170 172 187 207 208 194 175 160 147 125", "102 86 78 74 73 75 86 108 140 168 190 213 205 187 177 175 186 206 210 200 182 162 144 117", "88 76 71 71 74 85 112 125 118 114 115 125 130 128 127 134 159 190 204 202 186 166 145 116"],
].map((m) => m.map((t) => t.split(" ").map(Number)));
const FEIERTAG = new Set(["01-01", "05-01", "10-03", "12-25", "12-26"]);
export const haushalt = (jahr, z) => (jahr / 1000) * (H25[z.monat - 1][z.wt === 0 || FEIERTAG.has(z.tag.slice(5)) ? 1 : z.wt === 6 ? 0 : 2][z.h] / 1000);

/* Wärmepumpe: 18 % des Jahresverbrauchs für Warmwasser, gleichmäßig verteilt. Der Rest folgt der Kälte unter 15 °C,
   und je kälter es ist, desto mehr Strom braucht sie für dieselbe Wärme (3 % je Grad). temp24 = Mittel über einen Tag.
   HEIZJAHR = Summe von heizbedarf() über ein Jahr, Mittel aus 2024 bis 2026 je Region. */
export const heizbedarf = (temp24) => Math.max(0, 15 - temp24) * (1 + 0.03 * Math.max(-5, 10 - temp24));
export const HEIZJAHR = { nord: 57400, nordwest: 52100, ost: 56500, mitte: 67800, west: 43800, sued: 65000 };
export const waermepumpe = (jahr, region, temp24) => jahr * (0.18 / 8760 + (0.82 * heizbedarf(temp24)) / HEIZJAHR[region]);
const tagesmittel = (t, i) => { const a = Math.max(0, i - 11), b = Math.min(t.length, i + 13); let s = 0; for (let j = a; j < b; j++) s += t[j]; return s / (b - a); };

/* Zwei Regeln für Anlagen unter 100 kW, die seit dem 25.2.2025 laufen. Sie können gleichzeitig gelten:
   1. Höchstens 60 % der Leistung dürfen ins Netz, bis Smart Meter und Steuerung eingebaut und vom Netzbetreiber getestet sind (§ 9 Abs. 2 EEG).
   2. Bei negativem Börsenpreis gibt es keine Vergütung, sobald das Jahr vorbei ist, in dem der Smart Meter eingebaut wurde (§ 51 EEG).
   pvRegel: keiner = kein Smart Meter (nur 1), ohne = Smart Meter, Grenze gilt noch (beide), mit = Grenze aufgehoben (nur 2), alt = ältere Anlage (keine). */
export const grenze = (e) => (e.pvRegel === "mit" ? 100 : e.pvGrenze ?? (e.pvRegel === "alt" ? 100 : 60));
export const ohneVerguetung = (e, jahr, boerse) => (e.pvRegel === "ohne" || e.pvRegel === "mit") && jahr > e.smartJahr && boerse < 0;
// Eigener Strom in kW, der im Auto nichts kostet: bei negativem Börsenpreis alles, sonst nur der Teil über der Grenze
export const umsonst = (e, s, slots, boerse) => s.rest.map((r, i) => (ohneVerguetung(e, slots[i].jahr, boerse[i]) ? s.netz[i] : s.frei[i]));

/* Heimspeicher im üblichen Betrieb: Überschuss vom Dach lädt ihn, danach versorgt er Haushalt und Wärmepumpe, bis er leer ist.
   Aus dem Netz lädt er nicht, und ins Auto gibt er nichts ab. 10 % gehen verloren, je die Hälfte beim Laden und beim Entladen.
   ueber und bedarf in kW je Viertelstunde. Der Anfangsstand ist unbekannt: Er wird geschätzt, als wäre gestern wie heute gewesen. */
const WIRKUNG = Math.sqrt(0.9);
const schrittSpeicher = (voll, kw, stand, u, b) => {
  const ein = Math.max(0, Math.min(kw, u, ((voll - stand) * 4) / WIRKUNG)), aus = u > 0 ? 0 : Math.min(kw, b, stand * 4 * WIRKUNG);
  return { ein, aus, stand: Math.min(voll, Math.max(0, stand + (ein * WIRKUNG - aus / WIRKUNG) / 4)) };
};
export function speicherLauf(voll, kw, ueber, bedarf) {
  let stand = 0; const l = { ein: [], aus: [], stand: [] };
  for (let i = 0; i < Math.min(96, ueber.length); i++) stand = schrittSpeicher(voll, kw, stand, ueber[i], bedarf[i]).stand;
  l.anfang = stand; ueber.forEach((u, i) => { const x = schrittSpeicher(voll, kw, stand, u, bedarf[i]); stand = x.stand; l.ein.push(x.ein); l.aus.push(x.aus); l.stand.push(stand); });
  return l;
}

/* Bekommt das Auto die Sonne vor dem Speicher, fehlt sie später im Haus, falls der Speicher am selben Tag nicht mehr voll wird.
   Wert in ct je kWh für Strom, der sonst in den Speicher ginge: Die App rechnet nach, was es kostet, wenn das Auto zwei Stunden rund um
   diese Viertelstunde mit autoKW lädt. preis = Haushaltsstrom, verguetung = Einspeisevergütung je Viertelstunde. */
export function speicherWert(e, s, preis, verguetung, autoKW) {
  const n = s.rest.length, voll = e.speicher, kw = e.speicherKW, max = (e.pvKWp * grenze(e)) / 100, bedarf = (i) => Math.max(0, s.haus[i] + s.wp[i] - s.ertrag[i]);
  const spaet = preis.slice(-96).reduce((a, b) => a + b, 0) / Math.min(96, n), erloes = (f, i) => Math.min(f, max) * verguetung[i];
  return s.akku.map((x, t) => {
    if (x < 0.01) return 0;
    const a = Math.max(0, t - 4), b = Math.min(n, t + 4); let stand = a ? s.stand[a - 1] : s.anfang, kosten = 0, weg = 0; const anteil = (k) => (weg > 1e-6 ? Math.max(0, k / weg) : 0);
    for (let i = a; i < n; i++) {
      const auto = i < b ? Math.min(autoKW, s.rest[i]) : 0, y = schrittSpeicher(voll, kw, stand, s.rest[i] - auto, s.rest[i] > 0 ? 0 : bedarf(i)); stand = y.stand;
      if (auto) { const f = Math.min(auto, s.netz[i]); weg += auto - f; kosten -= erloes(s.netz[i], i) - erloes(s.netz[i] - f, i); }     // die Einspeisung zählt mischpreis() schon
      kosten += (s.aus[i] - y.aus) * preis[i] + erloes(s.netz[i], i) - erloes(s.rest[i] - auto - y.ein, i);
      if (i >= b && Math.abs(stand - s.stand[i]) < 1e-6) return anteil(kosten);
    }
    return anteil(kosten + (s.stand[n - 1] - stand) * 4 * WIRKUNG * spaet);      // was am Ende der Vorschau im Speicher fehlt
  });
}

/* Alles zusammen für jede Viertelstunde der Vorschau, in kW. null = keine Anlage oder keine Sonnendaten.
   rest = Sonnenstrom, den das Auto bekommen kann: nach Haushalt und Wärmepumpe, und nach dem Speicher, wenn der zuerst dran ist
   akku = Sonnenstrom in den Speicher, aus = Strom aus dem Speicher, stand = sein Inhalt in kWh, alles ohne Laden des Autos
   netz = Sonnenstrom, der ohne Auto ins Netz ginge
   frei = der Teil davon über der Einspeisegrenze. Sie gilt am Netzanschluss, also nach dem Verbrauch im Haus. Ohne Auto würde er abgeregelt. */
export function eigeneSonne(e, daten, region, slots) {
  // Sonne aus dem Postleitzahlgebiet (erste zwei Ziffern), ersatzweise aus der Region
  const g = daten.gebiete?.[String(e.plz ?? "").slice(0, 2)], st = g ? g.w.map((x) => x / 1000) : daten.strahlung?.[region], ort = g?.o ?? ORTE[region], t = daten.temp[region]; if (e.hatPV !== "ja" || !(e.pvKWp > 0) || !st) return null;
  const jeStunde = st.map((x, i) => {
    const sek = daten.start + i * 3600, z = slots?.[i * 4] ?? ortszeit(sek), ertrag = leistung(e.pvKWp, e.pvDach, ort, sek, x, t[i], e.pvNeigung);
    const haus = haushalt(e.haushalt, z), wp = e.hatWP === true && !e.wpZaehler ? waermepumpe(e.wpVerbrauch, region, tagesmittel(t, i)) : 0;
    const rest = Math.max(0, ertrag - haus - wp); return { ertrag, haus, wp, rest };
  });
  const reihe = (k) => jeStunde.flatMap((x) => [x[k], x[k], x[k], x[k]]);
  const s = { ertrag: reihe("ertrag"), haus: reihe("haus"), wp: reihe("wp"), rest: reihe("rest") }, max = (e.pvKWp * grenze(e)) / 100;
  const l = e.speicher > 0 ? speicherLauf(e.speicher, e.speicherKW, s.rest, s.ertrag.map((x, i) => Math.max(0, s.haus[i] + s.wp[i] - x))) : null;
  s.akku = l?.ein ?? s.rest.map(() => 0); s.netz = s.rest.map((x, i) => x - s.akku[i]); s.frei = s.netz.map((x) => Math.max(0, x - max));
  if (l) { s.aus = l.aus; s.stand = l.stand; s.anfang = l.anfang; if (e.speicherZuerst !== "auto") s.rest = s.netz; }
  return s;
}

/* Preis je kWh beim Laden mit kw: Was umsonst() liefert, kostet nichts. Was ins Netz ginge (ins), kostet die entgangene Einspeisevergütung, was in den Speicher ginge, den Wert aus speicherWert(),
   der Rest kommt aus dem Netz. */
export const sonnenanteil = (rest, kw) => Math.min(1, rest / kw);
export const mischpreis = (netz, rest, kw, verguetung, gratis = [], ins = rest, wert = []) => netz.map((p, i) => {
  const s = sonnenanteil(rest[i], kw), n = sonnenanteil(ins[i], kw), f = sonnenanteil(gratis[i] ?? 0, kw); return (n - f) * verguetung + (s - n) * (wert[i] ?? 0) + (1 - s) * p;
});
