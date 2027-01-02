import * as R from "./rechnen.js";
import * as X from "./sonne.js";
import { TEILE, AUTOS, GRENZE, pruefeAngaben, netzUmziehen } from "./angaben.js";
import { NETZBETREIBER, NETZ_STAND } from "./netzbetreiber.js";
import { impressum, datenschutz, hatKontakt } from "./rechtliches.js";
import * as A from "./abgleich.js";
import { preisFarbe, wortNr, WORT, SKALA, WORTBILD } from "./farben.js";

const $ = (s, w = document) => w.querySelector(s), $$ = (s, w = document) => [...w.querySelectorAll(s)];
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const nf = (x, n = 1) => (Math.abs(x) < 0.5 * 10 ** -n ? 0 : x).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });
const roh = (x) => (x == null ? "" : String(x).replace(".", ","));
const euro = (x) => nf(x, 2) + " €", ct = (x) => nf(x, 1) + " ct";
const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], seite = $("#seite");

/* ---------- Speichern: auf dem Gerät, auf Wunsch verschlüsselt mit anderen Geräten abgeglichen (abgleich.js) ---------- */
const PLATZ = "strom-berater";
const anfang = () => ({ ts: 0, werte: {}, fahrt: { soc: 50, km: 200, tag: "", zeit: "08:00", strecke: "gemischt", weise: "stueck" } });
let Z = anfang();
try { const x = JSON.parse(localStorage.getItem(PLATZ)); if (x?.werte) Z = { ...Z, ...x, fahrt: { ...Z.fahrt, ...x.fahrt } }; } catch {}
// Frühere Fassungen kannten nur eine Fahrt (Z.fahrt). Akkustand und Ladeart stehen weiter dort, die Fahrten in Z.fahrten.
const umziehen = () => { if (!Array.isArray(Z.fahrten)) Z.fahrten = [{ km: Z.fahrt.km, tag: Z.fahrt.tag, zeit: Z.fahrt.zeit || "08:00", ende: "18:00", strecke: Z.fahrt.strecke || "gemischt", ...(Z.fahrt.tag ? {} : { bsp: true }) }]; Z.fahrt.eingabe ??= Z.fahrt.socTs; };
umziehen(); Z.werte = netzUmziehen(Z.werte);
const ablegen = () => { try { localStorage.setItem(PLATZ, JSON.stringify(Z)); } catch {} };
function speichern() { Z.ts = Date.now(); A.geaendert(); ablegen(); punkt(); }

/* ---------- Daten ---------- */
let D, S, N, ARCHIV = null, jetztI, jetztSek, alt = false, fehlt = [], wahlH = 0;
const gemerkt = new Map();
const E = () => R.mitBeispiel(Z.werte);
function preis(geraet = "", reihe = "boerse") {
  const e = E(), k = geraet + reihe + JSON.stringify([e.gemeinde, e.aufschlag, e.netzListe, e.netzAP, e.modul, e.netzNT, e.netzHT, e.fenster, e.quartale, e.zaehlerAuto]);
  if (!gemerkt.has(k)) { if (gemerkt.size > 30) gemerkt.clear(); gemerkt.set(k, R.preisreihe(e, S, D[reihe], geraet)); }
  return gemerkt.get(k);
}
const gebiet = () => { const g = String(Z.werte.plz ?? "").slice(0, 2); return D.gebiete?.[g] ? g : ""; };
// Eigene Sonne je Viertelstunde in kW, null ohne Anlage. Hat die Wallbox einen eigenen Zähler, kommt der Strom vom Dach dort nicht an.
function sonne() {
  const e = E(), o = R.REGION(Z.werte.plz), k = "sonne" + JSON.stringify([o, gebiet(), e.hatPV, e.pvKWp, e.pvDach, e.pvNeigung, X.grenze(e), e.haushalt, e.hatWP, e.wpVerbrauch, e.wpZaehler, e.speicher, e.speicherKW, e.speicherZuerst]);
  if (!gemerkt.has(k)) gemerkt.set(k, X.eigeneSonne(e, D, o, S)); return gemerkt.get(k);
}
const wallboxGetrennt = (e) => e.modul === "2" && !!e.zaehlerAuto, sonneAuto = () => (wallboxGetrennt(E()) ? null : sonne()), ladeKW = (e) => Math.min(e.wallbox, e.autoKW);
// Eigener Strom, der im Auto nichts kostet, und warum: über der Einspeisegrenze oder keine Vergütung bei negativem Börsenpreis
const umsonst = (reihe = "boerse") => X.umsonst(E(), sonne(), S, D[reihe]), negativ = (i) => X.ohneVerguetung(E(), S[i].jahr, D.boerse[i]);
// Lädt das Auto vor dem Speicher: Wert des Stroms, der dem Speicher dann fehlt, in ct je kWh
function speicherWert(reihe = "boerse") {
  const e = E(), s = sonneAuto(); if (!s || !(e.speicher > 0) || e.speicherZuerst !== "auto") return [];
  const k = "akku" + reihe + JSON.stringify(Z.werte); if (!gemerkt.has(k)) gemerkt.set(k, X.speicherWert(e, s, preis("", reihe), S.map((x, i) => (X.ohneVerguetung(e, x.jahr, D[reihe][i]) ? 0 : e.einspeisung)), ladeKW(e))); return gemerkt.get(k);
}
// Preis beim Laden: Netzstrom und eigene Sonne gemischt
function ladepreis(reihe) { const e = E(), p = preis("auto", reihe), s = sonneAuto(); return s ? X.mischpreis(p, s.rest, ladeKW(e), e.einspeisung, umsonst(reihe), s.netz, speicherWert(reihe)) : p; }
function stelleUhr() {
  const n = Date.now() / 1000, ende = D.start + S.length * D.schritt;
  alt = n >= ende - 86400 || n < D.start; jetztSek = alt ? D.stand : n;
  jetztI = Math.floor((jetztSek - D.start) / D.schritt);
  // Tage ohne Börsenpreise, obwohl es sie schon geben müsste: heute immer, morgen ab 13 Uhr
  fehlt = alt ? [] : [heute(), ...(S[jetztI].h >= 13 ? [morgen()] : [])].filter((t) => S.some((s) => s.tag === t && s.prognose));
}
const heute = () => S[jetztI].tag, nachbar = (n) => { const d = new Date(heute() + "T12:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }, morgen = () => nachbar(1);
const hm = (i) => (i >= N ? "24:00" : `${String(S[i].h).padStart(2, "0")}:${String(S[i].min % 60).padStart(2, "0")}`);
const datum = (tag) => `${+tag.slice(8)}.${+tag.slice(5, 7)}.`;
const tagName = (tag, kurz) => (tag === heute() ? "Heute" : tag === morgen() ? "Morgen" : tag === nachbar(-1) ? "Gestern" : `${WT[new Date(tag + "T12:00Z").getUTCDay()]}${kurz ? "" : " " + datum(tag)}`);
const spanne = (a, b) => `${tagName(S[a].tag)}, ${hm(a)} bis ${b % 96 === 0 || b >= N ? "24:00" : hm(b)} Uhr`;
const mitten = (t) => t.replace(/^(Heute|Morgen|Gestern)/, (m) => m.toLowerCase());   // Tagesname mitten im Satz
const tage = () => [...new Set(S.map((s) => s.tag))];
const stundenMittel = (p) => Array.from({ length: Math.floor(N / 4) }, (_, h) => R.mittel(p.slice(h * 4, h * 4 + 4)));
/* Farbe einer Stunde für Überblick und Detailgrafik (farben.js), vergangene Stunden sind blass */
const farbe = (f, vorbei) => (vorbei ? `color-mix(in srgb,${f} 30%,#fff)` : f);

/* ---------- Bausteine ---------- */
const wichtige = () => { const e = E(), w = Z.werte; return TEILE.flatMap((t) => t.felder.filter((f) => f.wichtig && (!f.wenn || f.wenn(e, w)))); };
const beantwortet = (f) => Z.werte[f.id] !== undefined && Z.werte[f.id] !== "";
const offen = () => wichtige().filter((f) => !beantwortet(f)).length;
function punkt() { $("#punkt").hidden = offen() === 0; }
function hinweise() {
  let h = "";
  if (alt) h += `<div class="hinweis"><b>Diese Vorschau ist abgelaufen</b><p>Sie zeigt den Stand vom ${datum(R.ortszeit(D.stand).tag)} Prüfe die Internetverbindung oder öffne die App später noch einmal.</p></div>`;
  else if (fehlt.includes(heute())) h += `<div class="hinweis"><b>Die Börsenpreise für heute${fehlt.length > 1 ? " und morgen" : ""} fehlen noch</b><p>${jetztSek - D.stand > 20 * 3600 ? `Diese Vorschau ist vom ${datum(R.ortszeit(D.stand).tag)} Prüfe die Internetverbindung oder öffne die App später noch einmal.` : "Die Datenquellen der App haben sie noch nicht geliefert."} Bis dahin siehst du die Prognose. Den genauen Preis kennt dein Stromanbieter.</p></div>`;
  else if (fehlt.length) h += `<div class="hinweis"><b>Die Börsenpreise für morgen fehlen noch</b><p>Sie kommen meist zwischen 13:15 und 14:30 Uhr. Bis dahin siehst du für morgen die Prognose.</p></div>`;
  const o = offen();
  if (o) h += `<div class="hinweis"><b>Noch ${o === 1 ? "fehlt 1 Angabe" : `fehlen ${o} Angaben`}</b><p>Solange rechnet die App mit Beispielwerten.</p><a class="knopf" href="#angaben">Angaben machen</a></div>`;
  return h;
}
const prognoseSatz = (i) => (S[Math.min(i, N - 1)].prognose ? "Prognose" : "fester Börsenpreis");

// Maus darüber bewegen oder mit dem Finger entlangfahren. fn bekommt die Stelle in der Grafik von 0 (links) bis 1 (rechts).
// Die Teile der Grafik nehmen selbst keine Berührung an (stil.css), denn sie werden beim Wischen neu gezeichnet
// und das iPhone würde die Geste dann abbrechen. Senkrechtes Wischen rollt weiter die Seite (touch-action: pan-y).
function wischen(svg, links, fn) {
  const los = (ev) => { const r = svg.getBoundingClientRect(), a = (ev.clientX - r.left - links) / (r.width - links); if (a < 0 && ev.pointerType === "mouse") return; fn(Math.max(0, Math.min(0.99999, a))); };
  svg.onpointerdown = (ev) => { try { svg.setPointerCapture(ev.pointerId); } catch {} los(ev); };
  svg.onpointermove = los;
}

// Dasselbe für den Überblick mit einer Zeile je Tag. fn bekommt die Stunde ab Beginn der Vorschau.
// Finger: waagerecht wischen wählt, senkrecht rollt die Seite, und erst 10 Punkte über den Rand hinaus wechselt der Tag.
// Maus: Darüberfahren zeigt die Stunde an. Erst ein Klick hält sie fest, sonst würde der Weg zur Detailgrafik den Tag verstellen.
function wischenKarte(karte, fn) {
  let start = null, reihe = null, fest = null, zuletzt, ende = -1e9; const reihen = $$(".reihe", karte);
  const waehle = (ev, luft) => {
    const weg = (r) => { const q = r.getBoundingClientRect(); return Math.max(q.top - ev.clientY, ev.clientY - q.bottom, 0); };
    if (!reihe || weg(reihe) > luft) reihe = reihen.reduce((a, b) => (weg(b) < weg(a) ? b : a));
    const z = $(".zellen", reihe).getBoundingClientRect(), a = (ev.clientX - z.left) / z.width; if (a < 0 && ev.pointerType === "mouse") return;
    zuletzt = +reihe.dataset.tag + Math.floor(Math.max(0, Math.min(0.99999, a)) * 24); if (zuletzt !== wahlH) fn(zuletzt);
  };
  karte.onpointerdown = (ev) => { start = ev.pointerType === "mouse" ? null : { x: ev.clientX, y: ev.clientY, an: false }; if (start) reihe = ev.target.closest(".reihe"); };
  karte.onpointermove = (ev) => {
    if (ev.pointerType === "mouse") { fest ??= wahlH; return waehle(ev, 0); }
    if (!start) return; const dx = Math.abs(ev.clientX - start.x); if (!start.an && dx > 5 && dx > Math.abs(ev.clientY - start.y)) start.an = true;
    if (start.an) waehle(ev, 10);
  };
  karte.onpointerup = karte.onpointercancel = (ev) => { if (start?.an) ende = ev.timeStamp; start = null; };
  karte.onpointerleave = (ev) => { if (ev.pointerType !== "mouse") return; if (fest != null && wahlH === zuletzt && fest !== wahlH) fn(fest); fest = null; };
  karte.onclick = (ev) => {
    const z = ev.target.closest("[data-h]"), r = ev.target.closest(".reihe"); if (!r || ev.timeStamp - ende < 400) return;   // nach dem Wischen kein Antippen
    fn(z ? +z.dataset.h : +r.dataset.tag + (wahlH % 24)); if (fest != null) fest = wahlH;
  };
}

/* ---------- Seite Preise ---------- */
const uhrText = () => { const z = R.ortszeit(jetztSek); return `${WT[z.wt]} ${datum(z.tag)}, ${uhrzeit(jetztSek)} Uhr`; };
function seitePreise() {
  const e = E(), p = preis(), h = stundenMittel(p), ton = (k) => preisFarbe(h[k]), jh = jetztI >> 2, jetzt = p[jetztI], wort = WORT[wortNr(jetzt)];      // das Wort gilt für den Preis, der darüber steht, nicht für das Mittel der Stunde
  const b = R.bestesFenster(p, 12, { von: jetztI }), bm = b.k / 12, diff = jetzt - bm, pr = S[jetztI].prognose;
  if (wahlH < 0 || wahlH >= h.length) wahlH = jh;
  seite.innerHTML = `<section class="kopf"><p>${pr ? "Endpreis laut Prognose" : "Dein Endpreis jetzt"}, <span id="uhr">${uhrText()}</span></p><div class="gross">${nf(jetzt)}<small>ct/kWh</small></div>
  <h1>${wort === "akzeptabel" ? "Der Preis" : "Strom"} ist gerade ${pr ? "wahrscheinlich " : ""}${wort}.</h1>
  <p>${pr ? `Fest steht er noch nicht, wahrscheinlich sind es ${nf(preis("", "tief")[jetztI], 0)} bis ${nf(preis("", "hoch")[jetztI], 0)} ct. ` : ""}${diff > 0.5 ? `Am günstigsten wird es ${mitten(spanne(b.a, b.a + 12))}. Dann kostet die Kilowattstunde ${ct(bm)}, also ${ct(diff)} weniger als jetzt (${prognoseSatz(b.a)}).` : `Günstiger wird es in den nächsten Tagen kaum noch. Große Verbraucher kannst du jetzt starten.`}</p>${hinweise()}</section>
  ${e.tarif === "fest" ? tarifVergleich(e, h, jh) : ""}
  <section class="innen"><h2>Die nächsten Tage auf einen Blick</h2><p class="leise klein" style="margin:6px 0 14px">Jedes Feld ist eine Stunde. <span class="mitFinger">Wische darüber oder tippe eine Stunde an.</span><span class="mitMaus">Fahr mit der Maus darüber. Ein Klick hält die Stunde fest.</span></p>
  <div class="karte">${tage().map((t) => {
    const i0 = S.findIndex((s) => s.tag === t) >> 2, pr = S[i0 * 4 + 4].prognose;
    return `<button class="reihe" data-tag="${i0}" aria-pressed="${S[wahlH * 4].tag === t}" aria-label="${tagName(t)}, ${pr ? "Prognose" : "fester Preis"}, im Mittel ${ct(R.mittel(h.slice(i0, i0 + 24)))}"><span><b>${tagName(t, true)}</b>${pr ? "Prognose" : "fest"}</span><div class="zellen">${h.slice(i0, i0 + 24).map((x, j) => `<i data-h="${i0 + j}" class="${i0 + j < jh ? "vorbei" : i0 + j === jh ? "jetzt" : ""}${i0 + j >= jh && x > 75 ? " tief" : ""}" style="background-color:${farbe(ton(i0 + j), i0 + j < jh)}"></i>`).join("")}</div></button>`;
  }).join("")}</div><div class="stunden"><span></span><span>0</span><span>6</span><span>12</span><span><span>18</span><span>24 Uhr</span></span></div>
  <div class="farbskala" role="img" aria-label="Farbskala für den Endpreis: bis 0 Cent blau, darüber über Türkis zu Grün, ab 25 Cent gelb, ab 31 Cent orange, ab 40 Cent rot, ab 60 Cent lila."><div style="background:${SKALA.bild}"></div>${SKALA.marken.map((g, i) => `<em style="left:${(100 * i) / (SKALA.marken.length - 1)}%">${String(g).replace("-", "−")}</em>`).join("")}<u>Endpreis in ct/kWh</u></div>
  <div class="legende"><span><i class="zwahl"></i>ausgewählt&ensp; <i class="zjetzt"></i>jetzt</span></div></section>
  <section class="innen zwei"><div><h2 id="tagTitel"></h2><div class="ablese fest" id="ablese" aria-live="polite"></div><svg class="bild" id="tagBild" tabindex="0" role="img"></svg>
  <div class="legende woerter">${["bis 0", "bis 12,5", "bis 25", "bis 31", "ab 31", "ab 40"].map((w, i) => `<span${i < 2 ? ` data-selten="${i}"` : ""}><i style="background:${WORTBILD[i]}"></i>${WORT[i]}, ${w} ct</span>`).join("")}<span id="blass"></span></div></div>
  <div><h2 id="teileTitel"></h2><p class="leise klein" style="margin:6px 0 14px" id="teileText"></p><dl class="teile eng" id="teile"></dl></div></section>
  ${sonne() ? `<section class="innen" id="sonneTeil"><h2 id="sonneTitel"></h2><p class="leise klein" style="margin:6px 0 14px" id="sonneSumme"></p><div class="ablese fest" id="sonneAblese" aria-live="polite"></div><svg class="bild" id="sonneBild" role="img"></svg>
  <div class="legende woerter"><span><span><i style="background:var(--sonne)"></i></span>übrig, zum Beispiel fürs Auto</span>${sonne().stand ? `<span><span><i style="background:var(--speicher)"></i></span>in den Speicher${E().speicherZuerst === "auto" ? ", wenn das Auto nicht lädt" : ""}</span>` : ""}<span><span><i style="background:var(--normal)"></i></span>${sonne().wp.some((x) => x) ? "brauchen Haushalt und Wärmepumpe" : "braucht der Haushalt"}</span><span id="sonneGratis" hidden><span><i class="streifen"></i></span><span></span></span></div></section>` : ""}
  <section class="innen"><details><summary><b>Alle Werte des Tages</b></summary><div class="scroll" id="tabelle"></div></details></section>
  <section class="innen klein leise"><p>Börsenpreise: Bundesnetzagentur | SMARD.de (CC BY 4.0), zum Teil über Energy-Charts.info. Wetter: Deutscher Wetterdienst über Bright Sky. Netzentgelte: Preisblätter der Netzbetreiber, zum großen Teil aus der offenen Sammlung dynamic_energy_fees (MIT-Lizenz). Prognosen und alle anderen Angaben ohne Gewähr.</p></section>`;
  const male = () => tagBild(p, h, ton);
  wischenKarte($(".karte"), (k) => { wahlH = k; male(); });
  $("#tagBild").onkeydown = (ev) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); wahlH = Math.max(0, Math.min(h.length - 1, wahlH + d)); male(); } };
  beobachte($("#tagBild"), male);
}
function tarifVergleich(e, h, jh) {
  const m = R.mittel(h.slice(jh)), d = e.festpreis - m;
  return `<section class="innen"><div class="hinweis"><b>Du hast einen festen Preis</b><p>Ein dynamischer Tarif läge in den nächsten Tagen im Mittel bei ${ct(m)}, dein Festpreis ist ${ct(e.festpreis)}${Z.werte.festpreis ? "" : " (Beispielwert)"}. ${d > 0 ? `Dynamisch wäre also ${ct(d)} günstiger` : `Dein Festpreis ist also ${ct(-d)} günstiger`}, ohne Grundgebühr. Alle Zeiten hier gelten für einen dynamischen Tarif.</p></div></section>`;
}
function tagBild(p, h, ton) {
  const svg = $("#tagBild"); if (!svg) return;
  const i0 = Math.floor(wahlH / 24) * 24, B = svg.clientWidth || 340, H = 210, L = 30, U = 24, O = 12, hh = h.slice(i0, i0 + 24), jh = jetztI >> 2;
  const lo = stundenMittel(preis("", "tief")).slice(i0, i0 + 24), hi = stundenMittel(preis("", "hoch")).slice(i0, i0 + 24);
  const max = Math.ceil(Math.max(...hi, 10) / 10) * 10, min = Math.min(0, Math.floor(Math.min(...lo) / 10) * 10), y = (v) => O + (H - O - U) * (1 - (v - min) / (max - min)), w = (B - L) / 24;
  const teil = max - min > 50 ? 20 : 10; let s = ""; for (let v = Math.ceil(min / teil) * teil; v <= max; v += teil) s += `<line x1="${L}" x2="${B}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linie)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  hh.forEach((v, j) => {
    const x = L + j * w + 1, b = Math.min(24, w - 2), o = Math.min(y(v), y(0)), ho = Math.max(1, Math.abs(y(v) - y(0))), k = i0 + j, pr = S[k * 4].prognose, r = Math.min(4, ho, b / 2);
    s += `<g data-h="${k}"><path class="saeule" d="M${x},${o + ho}V${o + r}q0,${-r} ${r},${-r}h${b - 2 * r}q${r},0 ${r},${r}V${o + ho}z" fill="${farbe(ton(k), k < jh)}"/>${pr ? ["var(--bg)", "var(--ink)"].map((f, q) => `<line x1="${x + b / 2}" x2="${x + b / 2}" y1="${y(hi[j])}" y2="${y(lo[j])}" stroke="${f}" stroke-width="${q ? 1.5 : 4}"/>`).join("") : ""}</g>`;
    if (k === wahlH) s += `<rect x="${x - 1}" y="${O - 8}" width="${b + 2}" height="${H - U - O + 8}" rx="4" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
  });
  [0, 6, 12, 18].forEach((j) => (s += `<text x="${L + j * w}" y="${H - 5}">${j} Uhr</text>`));
  svg.setAttribute("viewBox", `0 0 ${B} ${H}`); svg.style.height = H + "px"; svg.innerHTML = s;
  wischen(svg, L, (a) => { const k = i0 + Math.floor(a * hh.length); if (k !== wahlH) { wahlH = k; tagBild(p, h, ton); } });
  const i = wahlH * 4, v = h[wahlH], pr = S[i].prognose, tag = tagName(S[i].tag);
  svg.setAttribute("aria-label", `Strompreis je Stunde, ${tag}. Mit den Pfeiltasten wählst du eine Stunde.`);
  // Auswahl auch im Überblick zeigen, egal ob sie dort, in der Detailgrafik oder mit den Pfeiltasten getroffen wurde
  $$(".zellen i").forEach((z) => z.classList.toggle("an", +z.dataset.h === wahlH));
  $$(".reihe").forEach((r) => r.setAttribute("aria-pressed", $(".an", r) !== null));
  $("#tagTitel").textContent = `${tag} im Detail`;
  $("#blass").textContent = S[i0 * 4].prognose ? "Alle Werte sind Prognose, der Strich zeigt die Spanne" : jh > i0 && jh < i0 + hh.length ? "blasse Balken: schon vorbei" : "";
  $$("[data-selten]").forEach((w) => (w.hidden = !hh.some((x) => wortNr(x) === +w.dataset.selten)));      // Preise bis 12,5 ct sind selten
  $("#ablese").innerHTML = `<b>${ct(v)}</b><span>${S[i].h} bis ${S[i].h + 1} Uhr, ${WORT[wortNr(v)]}<br>${pr ? `wahrscheinlich ${nf(lo[wahlH - i0], 0)} bis ${nf(hi[wahlH - i0], 0)} ct` : "fester Börsenpreis"}</span>`;
  $("#tabelle").innerHTML = `<table><tr><th>Uhrzeit</th><th>ct/kWh</th><th>Spanne</th><th></th></tr>${hh.map((x, j) => `<tr><td>${j}–${j + 1}</td><td>${nf(x)}</td><td>${S[(i0 + j) * 4].prognose ? `${nf(lo[j], 0)}–${nf(hi[j], 0)}` : "fest"}</td><td>${WORT[wortNr(x)]}</td></tr>`).join("")}</table>`;
  const e = E(), T = [0, 1, 2, 3].map((j) => R.preisTeile(e, S[i + j], D.boerse[i + j])), m = (k) => R.mittel(T.map((t) => t[k])), stufe = [...new Set(T.map((t) => t.stufe))].filter(Boolean).join(" / ");
  const L2 = [["Börsenpreis" + (pr ? " (Prognose)" : ""), "boerse"], ["Aufschlag des Anbieters", "aufschlag"], ["Netzentgelt" + (stufe ? `, ${stufe}` : ""), "netz"], ["Konzessionsabgabe", "konzession"], ["Umlagen", "umlagen"], ["Stromsteuer", "steuer"], ["Mehrwertsteuer", "mwst"]].map(([n, k]) => [n, m(k)]), g = Math.max(...L2.map((x) => x[1]), 1);
  $("#teileTitel").textContent = `Woraus die ${ct(m("summe"))} bestehen`;
  $("#teileText").textContent = `${tag}, ${S[i].h} bis ${S[i].h + 1} Uhr, in ct/kWh`;
  $("#teile").innerHTML = L2.map(([n, x]) => `<div><dt>${esc(n)}</dt><dd>${nf(x, 2)}</dd><i style="width:${Math.max(0, (x / g) * 100)}%"></i></div>`).join("") + `<div class="summe"><dt>Endpreis</dt><dd>${nf(m("summe"), 2)}</dd></div>${e.modul === "1" || e.modul === "3" ? `<div><dt class="leise">Modul 1 bringt zusätzlich etwa ${nf(R.modul1Jahr(e, S[i].jahr), 0)} € im Jahr, unabhängig von der Uhrzeit.</dt></div>` : ""}`;
  sonnenBild((k) => { wahlH = k; tagBild(p, h, ton); });
}
/* Eigene Sonne am gewählten Tag: grau der Teil für Haushalt und Wärmepumpe, gelb der Rest. Die Auswahl gilt gemeinsam mit den Preisgrafiken. */
function sonnenBild(waehle) {
  const svg = $("#sonneBild"), s = sonne(); if (!svg || !s) return;
  const i0 = Math.floor(wahlH / 24) * 24, n = Math.min(24, (N >> 2) - i0), B = svg.clientWidth || 340, H = 170, L = 30, U = 24, O = 12, jh = jetztI >> 2, wert = (k, j) => s[k][(i0 + j) * 4], stunde = (k, j) => R.mittel(s[k].slice((i0 + j) * 4, (i0 + j) * 4 + 4)), summe = (k) => Array.from({ length: n }, (_, j) => stunde(k, j)).reduce((a, b) => a + b, 0);
  const gratis = umsonst(), hoch = Math.max(...s.ertrag, 0.9), schritt = [0.5, 1, 2, 5, 10, 20, 50].find((x) => hoch / x <= 4) ?? 100, max = Math.ceil(hoch / schritt) * schritt, y = (v) => O + (H - O - U) * (1 - v / max), w = (B - L) / 24, blass = (c, j) => (i0 + j < jh ? `color-mix(in srgb,var(${c}) 30%,#fff)` : `var(${c})`);
  let t = `<defs><pattern id="streifen" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="5" fill="var(--bg)"/></pattern></defs>`; for (let v = 0; v <= max + 1e-9; v += schritt) t += `<line x1="${L}" x2="${B}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linie)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${nf(v, schritt % 1 ? 1 : 0)}</text>`;
  for (let j = 0; j < n; j++) {
    const x = L + j * w + 1, b = Math.min(24, w - 2), g = wert("ertrag", j), r = stunde("netz", j), ak = stunde("akku", j), fr = R.mittel(gratis.slice((i0 + j) * 4, (i0 + j) * 4 + 4)), selbst = g - r - ak, balken = (v0, v1, c) => (v1 - v0 > 0.01 ? `<rect class="saeule" x="${x}" y="${y(v1)}" width="${b}" height="${Math.max(1, y(v0) - y(v1))}" fill="${blass(c, j)}"/>` : "");
    t += `<g>${balken(0, selbst, "--normal")}${balken(selbst, selbst + ak, "--speicher")}${balken(selbst + ak, g, "--sonne")}${fr > 0.01 ? `<rect x="${x}" y="${y(g)}" width="${b}" height="${Math.max(1, y(g - fr) - y(g))}" fill="url(#streifen)"/>` : ""}</g>`; if (i0 + j === wahlH) t += `<rect x="${x - 1}" y="${O - 8}" width="${b + 2}" height="${H - U - O + 8}" rx="4" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
  }
  [0, 6, 12, 18].forEach((j) => (t += `<text x="${L + j * w}" y="${H - 5}">${j} Uhr</text>`));
  svg.setAttribute("viewBox", `0 0 ${B} ${H}`); svg.style.height = H + "px"; svg.innerHTML = t; wischen(svg, L, (a) => { const k = i0 + Math.floor(a * n); if (k !== wahlH) waehle(k); });
  const j = wahlH - i0, g = summe("ertrag"), r = summe("rest"), ak = summe("akku"), autoVor = E().speicherZuerst === "auto", ab = i0 * 4, tagI = Array.from({ length: 96 }, (_, k) => ab + k).filter((i) => i < N && gratis[i] > 0.01), fr = tagI.reduce((x, i) => x + gratis[i] / 4, 0), ueber = tagI.some((i) => !negativ(i)), minus = tagI.some(negativ), gehen = (x) => `${nf(x, 0) === "1" ? "geht" : "gehen"} ${nf(x, 0)} kWh`, gratisText = fr >= 0.5 ? `, ${nf(fr, 0)} kWh davon ${ueber && minus ? "kosten im Auto nichts" : minus ? "ohne Einspeisevergütung" : "über deiner Einspeisegrenze"}` : "", tag = tagName(S[wahlH * 4].tag), wp = wert("wp", j), satz = g < 0.5 ? "Die Anlage liefert voraussichtlich fast nichts." : `Die Anlage liefert voraussichtlich ${nf(g, 0)} kWh. ${ak >= 0.5 && !autoVor ? `Davon ${gehen(ak)} in den Speicher${r < 0.5 ? ", sonst bleibt fast nichts übrig." : ` und ${nf(r, 0)} kWh ${nf(r, 0) === "1" ? "bleibt" : "bleiben"} übrig${gratisText}.`}` : r < 0.5 ? "Davon bleibt fast nichts übrig." : `Davon ${nf(r, 0) === "1" ? "ist" : "sind"} ${nf(r, 0)} kWh übrig${gratisText}.${ak >= 0.5 ? ` Lädt das Auto nicht, ${gehen(ak)} davon in den Speicher.` : ""}`}`;
  $("#sonneGratis").hidden = !tagI.length; $("#sonneGratis").lastElementChild.textContent = ueber && minus ? "kostet im Auto nichts" : minus ? "keine Vergütung, Börsenpreis negativ" : "über der Einspeisegrenze, ginge sonst verloren";
  $("#sonneTitel").textContent = `Eigene Sonne: ${mitten(tag)}`; $("#sonneSumme").textContent = `${satz} Geschätzt aus der Wettervorhersage für ${gebiet() ? `das Postleitzahlgebiet ${gebiet()}` : "deine Region"}.`;
  $("#sonneAblese").innerHTML = `<b>${nf(stunde("rest", j))} kW</b><span>übrig von ${S[wahlH * 4].h} bis ${S[wahlH * 4].h + 1} Uhr<br>Anlage ${nf(wert("ertrag", j))}, Haushalt ${nf(wert("haus", j))}${wp ? `, Wärmepumpe ${nf(wp)}` : ""} kW${s.stand ? `<br>Speicher danach etwa ${nf((s.stand[Math.min(N, wahlH * 4 + 4) - 1] / E().speicher) * 100, 0)} %` : ""}</span>`;
  svg.setAttribute("aria-label", `Eigene Sonne in kW je Stunde, ${tag}. ${satz}`);
}
const temp = () => D.temp[R.REGION(Z.werte.plz)];
/* ---------- Seite Auto ---------- */
const STRECKEN = [["gemischt", "Gemischt"], ["stadt", "Stadt"], ["autobahn", "Autobahn"]];
const freieTage = () => tage().filter((t) => t >= heute());
const uhrzeit = (sek) => { const z = R.ortszeit(sek); return `${String(z.h).padStart(2, "0")}:${String(z.min % 60).padStart(2, "0")}`; };
// Fahrt oder Ladeziel mit Zeitpunkten (von, bis) und Index in der Vorschau. Läuft die Fahrt schon, liegt ab vor jetzt.
function mitIndex(f, nr) {
  const z = R.zeiten(f), i = (sek) => Math.min(N, Math.ceil((sek - D.start) / D.schritt)), ab = f.ziel == null && z.ab <= jetztSek ? Math.min(i(z.ab), jetztI - 1) : i(z.ab);
  return { km: 0, strecke: "gemischt", ...f, nr, von: z.ab, bis: z.bis, ab, zurueck: f.ziel != null ? ab : Math.max(ab + 1, i(z.bis)) };
}
// Verbrauch einer Fahrt aus dem Akku in Prozent
const anteil = (e, f) => (R.fahrtbedarf(e, f, temp()[Math.max(0, Math.min(N - 1, mitIndex(f).ab)) >> 2]).ausAkku / e.akku) * 100;
/* Beim Öffnen: Vergangene Fahrten und Ladeziele kommen aus der Liste. Der Akkustand wird bis jetzt fortgeschrieben, mit dem Verbrauch
   der Fahrten und dem Laden nach dem zuletzt gezeigten Plan (Z.plan). Z.notiz erklärt das, bis es bestätigt oder geändert ist. */
function nachfuehren() {
  const t = freieTage(), e = E(), f = Z.fahrt;
  Z.fahrten.forEach((x) => { if (!x.tag) x.tag = t[Math.min(3, t.length - 1)]; }); if (alt) return; A.vorAutomatik();
  if (f.socTs && jetztSek > f.socTs) {
    const echt = Z.fahrten.filter((x) => x.ziel == null && !x.bsp).map((x) => ({ ...R.zeiten(x), x, p: x.p ?? anteil(e, x) }));
    const r = R.fortschreiben({ soc: f.soc, seit: f.socTs, ladungen: Z.fahrten.some((x) => x.bsp) ? [] : Z.plan ?? [], fahrten: echt, mindest: Z.plan ? 0 : e.reserve }, jetztSek);
    const fertig = echt.filter((z) => z.bis <= jetztSek && z.bis > f.socTs), n = { ...Z.notiz, ...(r.gefahren ? { lad: null } : {}) };
    const lad = r.lad ? { von: n.lad?.von ?? r.lad.von, bis: r.lad.bis, ohne: n.lad?.ohne ?? r.ohne } : n.lad, F = fertig.length ? fertig.map(({ x }) => ({ km: x.km, tag: x.tag })) : n.fahrten ?? [];
    Z.notiz = F.length || lad ? { fahrten: F, lad: lad ?? null } : null; f.soc = Math.round(r.soc * 100) / 100; f.socTs = Math.round(jetztSek);
  }
  Z.fahrten = ordne(Z.fahrten.filter((x) => R.zeiten(x).bis > jetztSek)); ablegen();
}
const ordne = (l) => l.map((x) => [R.zeiten(x), x]).sort((a, b) => a[0].ab - b[0].ab || a[0].bis - b[0].bis).map((x) => x[1]);
function notizBox() {
  const n = Z.notiz; if (!n) return "";
  const k = n.fahrten.length, jetzt = nf(Z.fahrt.soc, 0), wann = (s) => `${mitten(tagName(R.ortszeit(s).tag))}, ${uhrzeit(s)} Uhr`, l = n.lad;
  return `<div class="hinweis" id="notiz"><b>${k ? (k === 1 ? "Fahrt erledigt" : `${k} Fahrten erledigt`) : "Laut Plan geladen"}, Akkustand jetzt ${jetzt} %</b><p>${k ? `${n.fahrten.map((f) => `${tagName(f.tag)} ${nf(f.km, 0)} km`).join(", ")}. ${l ? `Nach der ${k === 1 ? "" : "letzten "}Fahrt waren es ${nf(l.ohne, 0)} %. ` : ""}` : ""}${l ? `Dein Plan sah Laden ab ${wann(l.von)} vor. Hast du doch nicht geladen, ${k ? "" : `waren es ${nf(l.ohne, 0)} %. Dann `}tippe auf „Nicht geladen“.` : "Der Wert ist berechnet. Stimmt er nicht, verschieb unten den Regler."}</p><button type="button" class="knopf" data-notiz="ja">Passt</button>${l ? ` <button type="button" class="knopf" data-notiz="nein">Nicht geladen</button>` : ""}</div>`;
}
function neueFahrt(v = {}) {
  const t = freieTage(), l = Z.fahrten.reduce((m, f) => (f.ziel == null && f.tag > m ? f.tag : m), ""), n = t.find((x) => x > (l || heute())) ?? t[t.length - 1];
  // Heute ohne Uhrzeit: ab der nächsten vollen Stunde, falls 8 Uhr schon vorbei ist
  const zeit = v.zeit ?? (v.tag === heute() && S[jetztI].h >= 8 ? `${String(Math.min(23, S[jetztI].h + 1)).padStart(2, "0")}:00` : "08:00");
  // Späte Abfahrt ohne genannte Rückkehr: drei Stunden später, sonst käme das Auto erst am nächsten Abend zurück
  const spaet = zeit >= "16:00" ? `${String((+zeit.slice(0, 2) + 3) % 24).padStart(2, "0")}${zeit.slice(2)}` : "18:00";
  return { km: 50, tag: n, ende: spaet, strecke: "gemischt", ...v, zeit };
}
function neuesZiel() {
  const t = freieTage(), belegt = Z.fahrten.filter((f) => f.ziel != null).map((f) => f.tag); return { ziel: 80, tag: t.find((x) => x > heute() && !belegt.includes(x)) ?? t[t.length - 1], zeit: "08:00" };
}
function autoRechnung() {
  const e = E(), p = ladepreis(), erlaubt = R.ladeErlaubt(e, S), alle = Z.fahrten.map(mitIndex).filter((f) => f.bis > jetztSek);
  // Fahrt läuft gerade: Der Plan beginnt mit dem Akkustand bei der Rückkehr
  const lauf = alle.filter((f) => f.ziel == null && f.von <= jetztSek).map((f) => ({ ...f, rest: (anteil(e, f) * (f.bis - jetztSek)) / (f.bis - f.von) })), soc = Math.max(0, Z.fahrt.soc - lauf.reduce((s, f) => s + f.rest, 0));
  const o = { soc, fahrten: alle, weise: Z.fahrt.weise, jetzt: jetztI, temp: temp(), erlaubt }, r = R.fahrtenplan(e, p, o);
  // Alternative nur mit schon feststehenden Börsenpreisen, falls die erste Ladung auf der Prognose beruht
  const erst = r.abschnitte?.find((a) => a.stuecke.length), j = r.abschnitte?.indexOf(erst);
  r.sicher = j === 0 && S.slice(jetztI).some((s) => !s.prognose) && erst.stuecke.some((x) => S[x.i].prognose) ? R.fahrtenplan(e, p, { ...o, erlaubtErster: (i) => !S[i].prognose && erlaubt(i) }) : null;
  if (!alt) {      // für nachfuehren()
    Z.plan = r.abschnitte ? r.stuecke.map((x) => [D.start + x.i * D.schritt, Math.round(((x.kwh * (1 - e.verlust / 100)) / e.akku) * 1e5) / 1e3]) : null;
    alle.forEach((f) => { if (f.ziel == null) Z.fahrten[f.nr].p = Math.round(anteil(e, f) * 100) / 100; }); ablegen();
  }
  const s = sonneAuto(), vomDach = (st, reihe = s?.rest) => (s ? st.reduce((x, y) => x + y.kwh * X.sonnenanteil(reihe[y.i], ladeKW(e)), 0) : 0);
  return { ...r, e, p, s, vomDach, lauf, socRueck: soc, vorbei: Z.fahrten.length - alle.length };
}
const tagWahl = (f, j) => `<div><label for="tag${j}">Tag</label><select id="tag${j}" data-n="tag">${[...new Set([f.tag, ...freieTage()])].sort().map((t) => `<option value="${esc(t)}" ${t === f.tag ? "selected" : ""}>${tagName(t)}</option>`).join("")}</select></div>`;
const feldZiel = (f, j) => `<fieldset class="fahrt" data-j="${j}"><legend class="kopfzeile"><span>Ladeziel</span></legend><button type="button" class="weg" data-fahrtweg="${j}" aria-label="Ladeziel entfernen">×</button>
  <div class="nebenein"><div><label for="ziel${j}">Akkustand</label><span class="mitein"><input id="ziel${j}" data-n="ziel" inputmode="numeric" value="${esc(f.ziel)}"><em>%</em></span></div>
  ${tagWahl(f, j)}<div><label for="zeit${j}">Bis</label><input id="zeit${j}" data-n="zeit" type="time" value="${esc(f.zeit)}"></div></div></fieldset>`;
const fahrtNr = (j) => Z.fahrten.slice(0, j + 1).filter((f) => f.ziel == null).length;
const feldFahrt = (f, j) => (f.ziel != null ? feldZiel(f, j) : `<fieldset class="fahrt" data-j="${j}"><legend class="kopfzeile"><span>${f.bsp ? "Beispielfahrt" : `Fahrt ${fahrtNr(j)}`}</span></legend><button type="button" class="weg" data-fahrtweg="${j}" aria-label="Fahrt ${fahrtNr(j)} entfernen">×</button>
  <div class="nebenein"><div><label for="km${j}">Kilometer</label><span class="mitein"><input id="km${j}" data-n="km" inputmode="numeric" value="${esc(roh(f.km))}"><em>km</em></span></div>
  ${tagWahl(f, j)}
  <div><label for="zeit${j}">Abfahrt</label><input id="zeit${j}" data-n="zeit" type="time" value="${esc(f.zeit)}"></div><div><label for="ende${j}">Zurück</label><input id="ende${j}" data-n="ende" type="time" value="${esc(f.ende)}"></div></div>
  <label for="str${j}" class="nurlese">Art der Strecke</label><select id="str${j}" data-n="strecke">${STRECKEN.map(([v, l]) => `<option value="${v}" ${v === f.strecke ? "selected" : ""}>${l}</option>`).join("")}</select></fieldset>`);
let erkannt = null;
function seiteAuto() {
  if (Z.werte.auto === "keins") { seite.innerHTML = `<section class="kopf"><h1>Kein Elektroauto eingetragen</h1><p>Wenn sich das ändert, trag es unter „Angaben“ ein.</p></section>`; return; }
  nachfuehren(); erkannt = null; const f = Z.fahrt, altSoc = f.eingabe && jetztSek - f.eingabe > 12 * 3600;
  seite.innerHTML = `<section class="kopf" id="autoKopf"></section><section class="innen zwei"><div>
  <h2>Was hast du vor?</h2><div class="feld" style="margin-top:14px"><label for="satz">Sag es in einem Satz</label><textarea id="satz" placeholder="Ich habe 50 % Akku. Morgen von 8 bis 17 Uhr 100 km. Übermorgen um 8 Uhr 70 % Ladestand"></textarea><p class="hilfe" id="satzInfo" role="status">Du kannst auch das Mikrofon deiner Tastatur nutzen.</p><button type="button" class="knopf" id="satzOk" hidden>Übernehmen</button></div>
  <div class="feld"><div class="kopfzeile"><label for="soc">Akkustand jetzt</label><output id="socAus">${nf(f.soc, 0)} %</output></div><input type="range" id="soc" min="0" max="100" value="${Math.round(f.soc)}">${altSoc ? `<p class="hilfe" id="socAlt">Zuletzt eingetragen: ${mitten(tagName(R.ortszeit(f.eingabe).tag))}, ${uhrzeit(f.eingabe)} Uhr. Stimmt der Wert noch?</p>` : ""}</div>
  <div class="feld"><h3>Deine Fahrten und Ladeziele</h3><p class="hilfe">Kilometer insgesamt, also hin und zurück. „Zurück“ ist die Zeit, ab der das Auto wieder zu Hause laden kann. Nach der Rückkehr verschwindet die Fahrt, und der Akkustand wird angepasst.</p><div id="fahrten"></div><button type="button" class="knopf zart" id="fahrtNeu" style="margin-top:14px">Fahrt hinzufügen</button> <button type="button" class="knopf zart" id="zielNeu" style="margin-top:14px">Ladeziel hinzufügen</button></div>
  <fieldset class="feld"><legend>Wie soll geladen werden?</legend><div class="wahl">${[["stueck", "Am Stück"], ["bloecke", "In Stundenblöcken"]].map(([v, l]) => radio("weise", v, l, f.weise)).join("")}</div><p class="hilfe">„Am Stück“ heißt: höchstens eine Ladung vor jeder Fahrt. Stundenblöcke sind oft günstiger, dafür muss Auto oder Wallbox mehrere Ladezeiten können.</p></fieldset></div>
  <div id="autoRechts"><h2>Dein Fahrplan</h2><ul class="plan" id="fahrplan" style="margin-top:6px"></ul><div id="autoGrafik"><h3 style="margin-top:22px">Preis und Ladezeiten</h3><div class="ablese fest" id="autoAblese"></div><svg class="bild" id="autoBild" role="img" tabindex="0"></svg><div class="legende"><span><i class="f1" style="border-radius:3px;margin-right:6px"></i>Laden&ensp;</span><span><i style="background:var(--linie);border-radius:3px;margin-right:6px"></i>unterwegs&ensp;</span><span>graues Band: Spanne der Prognose</span></div>
  <h3 style="margin-top:22px">Akkustand</h3><p class="klein leise" id="zielLegende" hidden>Kreis: dein Ladeziel</p><svg class="bild" id="akkuBild" role="img" style="margin-top:8px"></svg></div><div id="autoTexte" class="stapel" style="margin-top:20px"></div></div></section>`;
  const neu = () => { f.socTs ??= Math.round(jetztSek); speichern(); autoZeigen(); }, liste = () => ($("#fahrten").innerHTML = Z.fahrten.map(feldFahrt).join(""));
  const setzeSoc = (v) => { f.soc = v; f.socTs = f.eingabe = Math.round(jetztSek); Z.notiz = null; $("#soc").value = Math.round(v); $("#socAus").textContent = nf(v, 0) + " %"; $("#socAlt")?.remove(); };
  liste();
  $("#soc").oninput = (ev) => { setzeSoc(+ev.target.value); neu(); };
  $("#autoKopf").onclick = (ev) => { const n = ev.target.dataset?.notiz; if (n) { setzeSoc(n === "nein" ? Z.notiz.lad.ohne : f.soc); neu(); $("#soc").focus({ preventScroll: true }); } };
  $("#fahrten").oninput = (ev) => { const n = ev.target.dataset.n, feld = ev.target.closest(".fahrt"), j = +feld.dataset.j, max = { km: 3000, ziel: 100 }[n]; if (Z.fahrten[j].bsp) { delete Z.fahrten[j].bsp; $("legend span", feld).textContent = `Fahrt ${fahrtNr(j)}`; }
    Z.fahrten[j][n] = max ? Math.min(max, Math.max(0, parseFloat(ev.target.value.replace(",", ".")) || 0)) : ev.target.value || { zeit: "08:00", ende: "18:00" }[n]; neu(); };
  $("#fahrten").onclick = (ev) => { const b = ev.target.closest("[data-fahrtweg]"); if (b) { Z.fahrten.splice(+b.dataset.fahrtweg, 1); liste(); neu(); $("#fahrtNeu").focus(); } };
  $("#fahrtNeu").onclick = () => { Z.fahrten.push(neueFahrt()); liste(); neu(); $(`#km${Z.fahrten.length - 1}`)?.select(); };
  $("#zielNeu").onclick = () => { Z.fahrten.push(neuesZiel()); liste(); neu(); $(`#ziel${Z.fahrten.length - 1}`)?.select(); };
  $$("input[name=weise]").forEach((r) => (r.onchange = () => { f.weise = r.value; neu(); }));
  $("#satz").oninput = (ev) => {
    const v = R.versteheFahrten(ev.target.value, jetztSek), da = freieTage(), text = (x) => `${tagName(x.tag)}${x.zeit ? ` ${x.zeit} Uhr` : ""} ${x.ziel != null ? `Ladeziel ${x.ziel} %` : `${nf(x.km, 0)} km`}${x.ende ? `, zurück ${x.ende} Uhr` : ""}`, t = [], neue = [], ok = [];
    let l = heute(); v.fahrten.forEach((x) => { x.tag ??= da.find((d) => d > l) ?? da[da.length - 1]; if (x.ziel == null) l = x.tag; const n = x.ziel != null ? { ...x } : neueFahrt(x); if (da.includes(x.tag) && R.zeiten(n).bis > jetztSek) { neue.push(n); ok.push(x.tag === heute() ? { ...x, zeit: n.zeit } : x); } });      // ohne Tag: der nächste nach der vorigen Fahrt
    // Vorhandenes bleibt stehen. Nur was sich mit dem Neuen überschneidet, wird ersetzt.
    const weg = v.fahrten.length - ok.length, raus = Z.fahrten.filter((d) => !d.bsp && neue.some((n) => R.ersetzt(n, d))), bleibt = Z.fahrten.filter((d) => !d.bsp && !raus.includes(d)).length;
    if (v.soc != null) t.push(v.soc + " % Akku"); ok.forEach((x) => t.push(text(x)));
    erkannt = t.length ? { soc: v.soc, neue, raus } : null; $("#satzOk").hidden = !erkannt;
    $("#satzInfo").textContent = [t.length ? "Verstanden: " + t.join("; ") + "." : ev.target.value ? (v.ohneZeit != null || weg ? "" : "Nenne Kilometer und Tag, den Akkustand oder ein Ladeziel mit Uhrzeit.") : "Du kannst auch das Mikrofon deiner Tastatur nutzen.",
      v.ohneZeit != null ? `Bis wann soll der Akku ${v.ohneZeit} % haben? Nenne Tag und Uhrzeit.` : "", raus.length ? `Ersetzt: ${raus.map((x) => text({ ...x, ende: null })).join("; ")}.` : "", neue.length && bleibt ? (bleibt === 1 ? "Der andere Eintrag bleibt." : `Die anderen ${bleibt} Einträge bleiben.`) : "",
      weg ? `${weg === 1 ? "Ein Eintrag ist" : weg + " Einträge sind"} schon vorbei oder außerhalb der Vorschau.` : ""].filter(Boolean).join(" ");
  };
  $("#satzOk").onclick = () => { if (!erkannt) return; const { soc, neue, raus } = erkannt; if (soc != null) setzeSoc(soc); if (neue.length) Z.fahrten = ordne([...Z.fahrten.filter((d) => !d.bsp && !raus.includes(d)), ...neue]); $("#satz").value = ""; $("#satzOk").hidden = true; $("#satzInfo").textContent = "Übernommen."; erkannt = null; liste(); neu(); };
  beobachte($("#autoBild"), () => autoBild()); autoZeigen();
}
const radio = (name, v, l, ist, vorn = "") => `<label><input type="radio" name="${name}" id="${name}-${esc(v)}" value="${esc(v)}" ${String(ist) === String(v) ? "checked" : ""}><span>${vorn}${esc(l)}</span></label>`;
let AR;
const kwText = (k) => nf(k, k % 1 ? 1 : 0) + " kW", uhr1 = (i) => (i >= N ? "nach der Vorschau" : `${tagName(S[i].tag)}, ${hm(i)} Uhr`);
// Was eigene Sonne in den geplanten Ladezeiten kostet und warum
function sonnenText(e, stuecke) {
  const g = umsonst(), alles = AR.vomDach(stuecke), frei = AR.vomDach(stuecke, g), minus = AR.vomDach(stuecke, g.map((x, i) => (negativ(i) ? x : 0)));
  const insNetz = AR.vomDach(stuecke, AR.s.netz), statt = alles - insNetz, w = speicherWert();       // statt = kWh, die sonst in den Speicher gingen
  const fehlt = statt > 0.05 ? `${nf(statt)} kWh ${insNetz > 0.05 ? "davon " : "eigene Sonne "}gingen sonst in den Speicher und fehlen später im Haus. Sie zählen deshalb mit ${ct(stuecke.reduce((x, y) => x + y.kwh * (X.sonnenanteil(AR.s.rest[y.i], ladeKW(e)) - X.sonnenanteil(AR.s.netz[y.i], ladeKW(e))) * (w[y.i] ?? 0), 0) / statt)} je kWh.` : "";
  if (insNetz <= 0.05) return fehlt;
  const bezahlt = `Eigene Sonne zählt mit ${ct(e.einspeisung)} je kWh, denn diese Einspeisevergütung entgeht dir.`; if (frei <= 0.05) return `${bezahlt} ${fehlt}`.trim();
  const ueber = `liegt über deiner Einspeisegrenze von ${nf(X.grenze(e), 0)} % und ginge sonst verloren`, neg = "bekommt keine Einspeisevergütung, weil der Börsenpreis negativ ist";
  const grund = minus <= 0.05 ? ueber : frei - minus <= 0.05 ? neg : `${ueber}, oder er ${neg}`;
  return alles - frei <= 0.05 ? `Eigene Sonne kostet in diesen Ladezeiten nichts: Der Strom ${grund}.` : `${insNetz - frei > 0.05 ? bezahlt + " " : ""}${nf(frei)} kWh ${insNetz - frei > 0.05 ? "davon" : "eigene Sonne"} kosten nichts: Dieser Strom ${grund}. ${fehlt}`.trim();
}
function autoZeigen() {
  AR = autoRechnung(); const { e, F, fehler, bei, abschnitte, kosten, sofort, sicher, stuecke } = AR, k = $("#autoKopf"), hin = notizBox() + hinweise(), T = [], nz = F.filter((f) => f.ziel != null).length, nfa = F.length - nz;
  const alles = nz && nfa ? "alle Fahrten und Ladeziele" : nz ? (nz === 1 ? "das Ladeziel" : `alle ${nz} Ladeziele`) : nfa === 1 ? "die Fahrt" : `alle ${nfa} Fahrten`;
  $("#autoGrafik").hidden = !abschnitte || !F.length;
  if (!F.length) k.innerHTML = `<h1>Plane deine nächste Fahrt.</h1><p>Schreib unten, was du vorhast, oder füge eine Fahrt hinzu.</p>${hin}`;
  else if (fehler === "ueberschneidung" && F[bei].ziel != null) k.innerHTML = `<h1>Ladeziel während einer Fahrt</h1><p>${uhr1(F[bei].ab)} ist das Auto noch unterwegs. Ändere das Ladeziel oder die Fahrt.</p>${hin}`;
  else if (fehler === "ueberschneidung") k.innerHTML = `<h1>Zwei Fahrten überschneiden sich.</h1><p>Die Fahrt ${mitten(uhr1(F[bei].ab))} beginnt, bevor das Auto von der vorigen zurück ist. Ändere Abfahrt oder Rückkehr.</p>${hin}`;
  else if (fehler) k.innerHTML = `<h1>Die Ladezeit reicht nicht.</h1><p>Für ${F[bei].ziel != null ? "das Ladeziel" : "die Fahrt"} ${mitten(uhr1(F[bei].ab))} brauchst du ${nf(AR.noetig, 0)} % Akku. Bis dahin sind mit ${kwText(AR.kw)} nur ${nf(AR.moeglich, 0)} % möglich. ${F[bei].ziel != null ? "Wähle ein kleineres Ziel oder mehr Zeit," : "Fahr später los, lade unterwegs"} oder prüfe die Ladezeiten unter „Angaben“.</p>${hin}`;
  else if (!stuecke.length) k.innerHTML = `<h1>Du musst nicht laden.</h1><p>Für ${alles} reicht dein Akku. Am Ende bleiben ${nf(abschnitte.at(-1).socNach, 0)} %.</p>${hin}`;
  else {
    const bl = R.bloecke(stuecke), spart = sofort != null ? sofort - kosten : 0, kwh = stuecke.reduce((s, x) => s + x.kwh, 0);
    k.innerHTML = `<p>${bl.length > 1 ? "Lade dein Auto zuerst" : "Lade dein Auto"}</p><h1>${spanne(bl[0].von, bl[0].bis)}</h1>
    <div class="zahlen" style="margin:18px 0 0"><div><b>${euro(kosten)}</b><span>${F.length > 1 ? `für ${alles}` : "Ladekosten"}</span></div>${spart > 0.005 ? `<div><b>${euro(spart)}</b><span>gespart gegenüber sofort laden</span></div>` : ""}<div><b>${nf(kwh)} kWh</b><span>in ${bl.length === 1 ? "einer Ladung" : `${bl.length} Ladungen`}, zusammen ${dauer(kwh / AR.kw)}</span></div>${AR.vomDach(stuecke) > 0.5 ? `<div><b>${nf(AR.vomDach(stuecke))} kWh</b><span>davon eigene Sonne</span></div>` : ""}</div>${hin}`;
  }
  const L = AR.lauf.map((f) => [-1, `<li><b>Gerade unterwegs</b><strong>${nf(f.km, 0)} km</strong><span>Rückkehr ${f.zurueck >= N ? "" : mitten(uhr1(f.zurueck)) + " "}mit etwa ${nf(AR.socRueck, 0)} %</span></li>`]);
  F.forEach((f, j) => {
    const a = abschnitte?.[j];
    if (a?.stuecke.length) { let v = a.socVon; const bl = R.bloecke(a.stuecke); for (const b of bl) { const st = a.stuecke.filter((x) => x.i >= b.von && x.i < b.bis), g = st.reduce((s, x) => s + x.kwh, 0), n = b === bl.at(-1) ? a.socBis : Math.min(100, v + ((g * (1 - e.verlust / 100)) / e.akku) * 100); L.push([b.von, `<li><b><i class="f1 marke"></i>Laden: ${mitten(spanne(b.von, b.bis))}</b><strong>${euro(R.kostenVon(st, AR.p))}</strong><span>von ${nf(v, 0)} auf ${nf(n, 0)} %, ${nf(g)} kWh für je ${ct((R.kostenVon(st, AR.p) / g) * 100)}${S[b.von].prognose ? " (Prognose)" : ""}${AR.vomDach(st) > 0.05 ? `, davon ${nf(AR.vomDach(st))} kWh eigene Sonne` : ""}</span></li>`]); v = n; } }
    if (f.ziel != null) L.push([f.ab, `<li><b>Ladeziel: ${mitten(uhr1(f.ab))}</b><strong>${nf(f.ziel, 0)} %</strong><span>${a ? `Akkustand dann ${nf(a.socBis, 0)} %` : "noch nicht erreichbar"}</span></li>`]);
    else L.push([f.ab, `<li><b>Fahrt: ${mitten(uhr1(f.ab))}</b><strong>${nf(f.km, 0)} km</strong><span>${a ? `Start mit ${nf(a.socBis, 0)} %, Rückkehr ${f.zurueck >= N ? "" : `${S[f.zurueck].tag === S[f.ab].tag ? "" : mitten(tagName(S[f.zurueck].tag)) + " "}${hm(f.zurueck)} Uhr `}mit ${nf(a.socNach, 0)} %` : `braucht ${nf(f.fahrt, 0)} kWh`}${f.unterwegs > 0.5 ? `. Unterwegs etwa ${nf(f.unterwegs, 0)} kWh nachladen` : ""}</span></li>`]);
  });
  $("#fahrplan").innerHTML = L.map((x) => x[1]).join("") || `<li><span>Noch keine Fahrt geplant.</span></li>`;
  if (AR.ausweich) T.push(`<div class="hinweis"><b>Am Stück passt es nicht</b><p>Die Ladezeiten sind dafür zu kurz. Der Plan verteilt das Laden deshalb auf mehrere Blöcke.</p></div>`);
  if (sicher?.abschnitte && sicher.kosten - kosten > 0.05) {
    const lo = R.kostenVon(stuecke, ladepreis("tief")), hi = R.kostenVon(stuecke, ladepreis("hoch")), sb = R.bloecke(sicher.abschnitte[0].stuecke);
    T.push(`<div class="hinweis"><b>Warten lohnt sich wahrscheinlich</b><p>Die erste Ladezeit beruht auf der Prognose. Alle Ladungen kosten wahrscheinlich zwischen ${euro(lo)} und ${euro(hi)}. Wenn du ${F[0].ziel != null ? "bis zum ersten Ladeziel" : "vor der ersten Fahrt"} nur feste Börsenpreise nutzen willst, lade ${sb.length === 1 ? mitten(spanne(sb[0].von, sb[0].bis)) : `in ${sb.length} Blöcken ab ${mitten(uhr1(sb[0].von))}`}. Dann kostet alles zusammen etwa ${euro(sicher.kosten)}. Neue Börsenpreise kommen meist zwischen 13:15 und 14:30 Uhr.</p></div>`);
  }
  if (abschnitte?.some((a) => a.stuecke.length && a.socBis > 80.5)) T.push(`<p class="klein leise">Du lädst über 80 %. Für den Akku ist es besser, wenn das Auto danach nicht lange voll steht.</p>`);
  if (e.hatPV === "ja" && abschnitte && F.length) T.push(`<p class="klein leise" id="sonneText">${!(e.pvKWp > 0) ? `Trag unter <a href="#angaben" style="color:var(--akzent)">Angaben</a> die Größe deiner Photovoltaikanlage ein, dann rechnet die App die eigene Sonne mit.` : wallboxGetrennt(e) ? "Deine Wallbox hat einen eigenen Zähler. Strom vom Dach kommt dort meist nicht an und zählt deshalb nicht mit."
    : !AR.s ? "Die Sonnenvorhersage fehlt gerade. Gerechnet ist nur mit Netzstrom." : `${AR.vomDach(stuecke) > 0.05 ? sonnenText(e, stuecke) : "Eigene Sonne ist eingerechnet, bringt in diesen Ladezeiten aber nichts fürs Auto."} Den Ertrag schätzt die App aus dem Wetter, sie misst ihn nicht.${AR.s.stand && e.speicherZuerst !== "auto" ? " Was dein Speicher vorher aufnimmt, ist schon abgezogen." : ""}`}</p>`);
  if (AR.vorbei) T.push(`<p class="klein leise">${AR.vorbei === 1 ? "Ein Eintrag liegt" : `${AR.vorbei} Einträge liegen`} in der Vergangenheit und zählt nicht mit. Prüfe Tag und Uhrzeit.</p>`.replace(/(liegen in der Vergangenheit und) zählt/, "$1 zählen"));
  if (F.length) T.push(`<p class="klein leise">Gerechnet mit ${nfa ? `${[...new Set(F.filter((f) => f.ziel == null).map((f) => nf(f.verbrauch)))].join(" / ")} kWh/100 km je nach Temperatur und Strecke, ` : ""}${nf(e.akku, 0)} kWh Akku, ${nf(e.reserve, 0)} % Reserve, ${kwText(AR.kw ?? Math.min(e.wallbox, e.autoKW))} und ${nf(e.verlust, 0)} % Ladeverlust. <a href="#angaben" style="color:var(--akzent)">Ändern</a></p>`);
  $("#zielLegende").hidden = !nz; $("#autoTexte").innerHTML = T.join(""); autoBild();
}
const dauer = (h) => { const m = Math.round((h * 60) / 5) * 5; return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ""}`; };
function autoBild(ziel) {
  const svg = $("#autoBild"); if (!svg || !AR?.abschnitte || !AR.F.length) return; const { p, F, stuecke, abschnitte, e } = AR, a = jetztI, bis = Math.min(N, Math.max(a + 8, F.at(-1).zurueck)), n = bis - a, B = svg.clientWidth || 340, H = 230, L = 34, U = 24, O = 14;
  const lo = ladepreis("tief"), hi = ladepreis("hoch"), sl = (r) => r.slice(a, bis), max = Math.ceil(Math.max(...sl(hi)) / 10) * 10, min = Math.min(0, Math.floor(Math.min(...sl(lo)) / 10) * 10);
  const x = (i) => L + ((i - a) / n) * (B - L), y = (v) => O + (H - O - U) * (1 - (v - min) / (max - min)), weg = (r, von = a) => { let d = ""; for (let i = von; i < bis; i++) d += `${i === von ? "M" : "L"}${x(i).toFixed(1)},${y(r[i]).toFixed(1)}H${x(i + 1).toFixed(1)}`; return d; };
  const fahrtBand = (h) => [...AR.lauf.map((f) => ({ ...f, ab: a })), ...F.filter((f) => f.ziel == null)].map((f) => `<rect x="${x(Math.min(f.ab, bis))}" y="${O}" width="${Math.max(2, x(Math.min(f.zurueck, bis)) - x(Math.min(f.ab, bis)))}" height="${h - O - U}" fill="var(--linie)" fill-opacity=".75"/>`).join("");
  const gitter = (werte, yy) => werte.map((v) => `<line x1="${L}" x2="${B}" y1="${yy(v)}" y2="${yy(v)}" stroke="var(--linie)"/><text x="${L - 6}" y="${yy(v) + 4}" text-anchor="end">${v}</text>`).join("");
  let tagS = "", letzte = -99; for (let i = a; i < bis; i++) if (S[i].min === 0 || i === a) { const px = x(i); tagS += i !== a ? `<line x1="${px}" x2="${px}" y1="${O}" y2="HH" stroke="var(--linie)"/>` : ""; const platz = (i === a ? x(Math.min(bis, a + 96 - (a % 96))) : B) - px; if (px - letzte > 52 && platz > 44) { tagS += `<text x="${px + (i === a ? 0 : 3)}" y="TT">${tagName(S[i].tag, true)}</text>`; letzte = px; } }
  const tagLinien = (h) => tagS.replaceAll("HH", h - U).replaceAll("TT", h - 6), stufenW = []; for (let v = min; v <= max; v += max - min > 50 ? 20 : 10) stufenW.push(v);
  let s = fahrtBand(H) + gitter(stufenW, y); const pa = S.findIndex((q) => q.prognose);
  if (pa >= 0 && pa < bis) { const v = Math.max(pa, a); let r = weg(hi, v); for (let i = bis - 1; i >= v; i--) r += `L${x(i + 1).toFixed(1)},${y(lo[i]).toFixed(1)}H${x(i).toFixed(1)}`; s += `<path d="${r}z" fill="var(--normal)" fill-opacity=".2"/>`; }
  R.bloecke(stuecke).forEach((b) => { let d = `M${x(b.von)},${y(min)}`; for (let i = b.von; i < b.bis; i++) d += `V${y(p[i])}H${x(i + 1)}`; s += `<path d="${d}V${y(min)}z" fill="var(--billig)"/>`; });
  s += `<path d="${weg(p)}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>` + tagLinien(H);
  if (ziel != null) s += `<line x1="${x(ziel + 0.5)}" x2="${x(ziel + 0.5)}" y1="${O}" y2="${H - U}" stroke="var(--ink)"/><circle cx="${x(ziel + 0.5)}" cy="${y(p[ziel])}" r="5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/>`;
  svg.setAttribute("viewBox", `0 0 ${B} ${H}`); svg.style.height = H + "px"; svg.innerHTML = s;
  svg.setAttribute("aria-label", "Preisverlauf mit Ladezeiten und Fahrten. Pfeiltasten zeigen einzelne Werte.");
  // Akkustand am Ende jeder Viertelstunde
  const lad = new Map(stuecke.map((q) => [q.i, q.kwh])), akku = [Z.fahrt.soc]; for (let i = a; i < bis; i++) { let v = akku.at(-1) + (((lad.get(i) ?? 0) * (1 - e.verlust / 100)) / e.akku) * 100; for (const f of F) if (i >= f.ab && i < f.zurueck) v -= ((f.ausAkku / e.akku) * 100) / (f.zurueck - f.ab); for (const f of AR.lauf) if (i < f.zurueck) v -= f.rest / (f.zurueck - a); akku.push(Math.min(100, Math.max(0, v))); }
  const g = $("#akkuBild"), h2 = 140, yy = (v) => O + (h2 - O - U) * (1 - v / 100), linie = akku.map((v, i) => `${i ? "L" : "M"}${x(a + i).toFixed(1)},${yy(v).toFixed(1)}`).join("");
  g.innerHTML = fahrtBand(h2) + gitter([0, 50, 100], yy) + `<path d="${linie}V${yy(0)}H${x(a)}z" fill="var(--billig)" fill-opacity=".12"/><path d="${linie}" fill="none" stroke="var(--billig)" stroke-width="2" stroke-linejoin="round"/>${e.reserve ? `<line x1="${L}" x2="${B}" y1="${yy(e.reserve)}" y2="${yy(e.reserve)}" stroke="var(--leise)" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${B - 2}" y="${yy(e.reserve) - 5}" text-anchor="end">Reserve ${nf(e.reserve, 0)} %</text>` : ""}${F.filter((f) => f.ziel != null && f.ab <= bis).map((f) => `<circle cx="${x(f.ab)}" cy="${yy(f.ziel)}" r="4.5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/>`).join("")}` + tagLinien(h2) + (ziel != null ? `<circle cx="${x(ziel + 0.5)}" cy="${yy(akku[ziel - a])}" r="5" fill="var(--billig)" stroke="var(--bg)" stroke-width="2"/>` : "");
  g.setAttribute("viewBox", `0 0 ${B} ${h2}`); g.style.height = h2 + "px"; g.setAttribute("aria-label", `Akkustand in Prozent: jetzt ${nf(Z.fahrt.soc, 0)}, ${F.map((f, j) => (f.ziel != null ? `${mitten(uhr1(f.ab))} Ladeziel ${nf(f.ziel, 0)}, erreicht ${nf(abschnitte[j].socBis, 0)}` : `vor der Fahrt ${mitten(uhr1(f.ab))} ${nf(abschnitte[j].socBis, 0)}, danach ${nf(abschnitte[j].socNach, 0)}`)).join(", ")}`);
  $("#autoAblese").innerHTML = ziel != null ? `<b>${ct(p[ziel])}</b><span>${tagName(S[ziel].tag)}, ${hm(ziel)} Uhr, Akku ${nf(akku[ziel - a], 0)} %<br>${S[ziel].prognose ? `wahrscheinlich ${nf(lo[ziel], 0)} bis ${nf(hi[ziel], 0)} ct` : "fester Börsenpreis"}${AR.s?.rest[ziel] > 0.05 ? `, ${nf(X.sonnenanteil(AR.s.rest[ziel], ladeKW(e)) * 100, 0)} % eigene Sonne` : ""}</span>` : `<span class="leise">${AR.s ? "Preis beim Laden in ct/kWh, eigene Sonne eingerechnet." : "Endpreis in ct/kWh."} Fahr mit Finger oder Maus über die Grafik, um einzelne Werte zu sehen.</span>`;
  wischen(svg, L, (q) => autoBild(a + Math.floor(q * n)));
  svg.onkeydown = (ev) => { const d = { ArrowLeft: -4, ArrowRight: 4 }[ev.key]; if (d) { ev.preventDefault(); autoBild(Math.max(a, Math.min(bis - 1, (ziel ?? a) + d))); } };
}

/* ---------- Seite Prognosequalität: Prognose gegen echte Preise ---------- */
let vorlauf = 1, blickTag = null, startTag = null;
const VORNAME = { 1: "1 Tag vorher", 3: "3 Tage vorher", 5: "5 Tage vorher" };
const datumW = (tag) => `${WT[new Date(tag + "T12:00Z").getUTCDay()]} ${datum(tag)}`;
async function ladeArchiv() { try { const r = await fetch("daten/archiv.json", { cache: "no-cache" }); if (r.ok) ARCHIV = (await r.json()).tage; } catch {} ARCHIV ??= {}; if (ort() === "prognose") seitePrognose(); }
function bilanz(v) { const T = R.rueckblick(E(), ARCHIV, v), g = T.filter((t) => t.best != null), m = (k) => R.mittel(g.map((t) => t[k])); return { T, g, fehler: T.length ? R.mittel(T.map((t) => t.fehler)) : 0, drin: T.reduce((s, t) => s + t.drin, 0) / Math.max(1, T.reduce((s, t) => s + t.stunden, 0)), echt: T.filter((t) => t.echt).length, folgt: g.length ? m("folgt") : 0, best: g.length ? m("best") : 0, schnitt: g.length ? m("schnitt") : 0 }; }
function seitePrognose() {
  if (!ARCHIV) { seite.innerHTML = `<p class="innen lade">Der Abgleich wird geladen …</p>`; return; }
  const b = bilanz(vorlauf), { T, g } = b, G = R.signal(E(), ARCHIV), k = G.reihen.find((r) => r.T.length), wahl = R.tageswahl(E(), ARCHIV);
  if (!g.length || !G.fest) { seite.innerHTML = `<section class="kopf"><h1>Der Abgleich ist gerade nicht verfügbar.</h1><p>Prüfe die Internetverbindung und öffne die App neu.</p></section>`; return; }
  if (!T.some((t) => t.tag === blickTag)) blickTag = T.at(-1).tag;
  const erstEcht = Object.keys(ARCHIV).find((t) => Object.values(ARCHIV[t].v).some((v) => v.a === "e")), top = Math.max(b.schnitt, b.folgt), nach = T.filter((t) => !t.echt);
  seite.innerHTML = `<section class="kopf"><p>Prognosequalität</p><h1>An ${k.zahl[2]} von ${k.T.length} Tagen hat die App ${k.v === 1 ? "am Vortag" : VORNAME[k.v]} die günstigste Zeit getroffen.</h1><p>${((t) => (t ? `Mit ${t}.` : ""))(G.reihen.filter((r) => r !== k && r.T.length).map((r, j) => `${r.v} Tagen Vorlauf ${j ? "" : "waren es "}${r.zahl[2]}${r.T.length === k.T.length ? "" : ` von ${r.T.length}`}`).join(", mit "))}</p></section>
  <section class="innen zwei"><div><h2>Wurde die günstigste Zeit erkannt?</h2><p class="leise klein" style="margin:6px 0 4px">Die drei Stunden, die die App empfohlen hat, gegen die wirklich günstigsten drei Stunden des Tages. Gerechnet mit deinem Endpreis.</p>
  ${G.reihen.filter((r) => r.T.length).map((r) => `<div class="signal"><div class="kopfzeile"><b>${VORNAME[r.v]}</b><span class="klein">${nf(r.anteil * 100, 0)} % der möglichen Ersparnis</span></div><div class="anteile">${[2, 1, 0].map((n) => (r.zahl[n] ? `<i class="s${n}" style="flex:${r.zahl[n]}"></i>` : "")).join("")}</div><span class="klein leise">${[2, 1, 0].map((n) => `${r.zahl[n]} ${STUFE[n]}`).join(", ")}</span></div>`).join("")}
  <ul class="stufen klein"><li><i class="s2"></i><span><b>getroffen:</b> höchstens 1 ct/kWh teurer als die beste Zeit</span></li><li><i class="s1"></i><span><b>teilweise:</b> mindestens die halbe mögliche Ersparnis</span></li><li><i class="s0"></i><span><b>verfehlt:</b> weniger als die halbe Ersparnis</span></li></ul></div>
  <div><h2 id="sigTitel"></h2><div id="sigSpuren" class="spuren"></div><h3 style="margin:18px 0 2px">Alle Tage</h3><p class="leise klein" style="margin:0 0 8px">Fahr mit Finger oder Maus über die Tage. Je höher das Feld, desto besser der Treffer.</p><svg class="bild" id="sigBild" role="img" tabindex="0"></svg></div></section>
  <section class="innen"><div class="hinweis"><b>Lohnt sich die Prognose gegenüber einer festen Uhrzeit?</b><p>Wer jeden Tag von ${G.fest.h} bis ${G.fest.h + 3} Uhr lädt, trifft an ${G.fest.getroffen} von ${G.fest.n} Tagen und zahlt im Schnitt ${ct(G.fest.mehr)}/kWh mehr als zur besten Zeit. Mit der Prognose sind es ${G.reihen.filter((r) => r.T.length).map((r) => `${ct(r.mehr)} (${VORNAME[r.v]})`).join(", ").replace(/, ([^,]*,[^,]*)$/, " und $1")}. ${G.fest.h} Uhr war dabei die beste feste Startzeit, das weiß man aber erst hinterher.</p></div>
  ${G.reihen.some((r) => r.v > 1 && r.T.filter((t) => t.art === "n").length > r.T.length / 2) ? `<p class="klein leise" style="margin-top:12px;max-width:75ch">Vorsicht bei 3 und 5 Tagen: Die meisten Tage sind nachgerechnet, und das Modell kannte dabei schon das tatsächliche Wetter. Echte Vorhersagen werden hier schlechter abschneiden.</p>` : ""}</section>
  ${wahl.F.length ? tageswahlHtml(wahl) : ""}
  <section class="innen"><h2 style="margin-bottom:12px">Preise im Vergleich</h2><fieldset class="feld"><legend>Wann wurde die Prognose erstellt?</legend><div class="wahl">${Object.entries(VORNAME).map(([v, l]) => radio("vorlauf", v, l, vorlauf)).join("")}</div></fieldset></section>
  <section class="innen zwei"><div><h2>Was es gekostet hätte</h2><p class="leise klein" style="margin:6px 0 14px">Drei Stunden Verbrauch pro Tag, Endpreis mit deinem Tarif in ct/kWh, Mittel aus ${g.length} Tagen</p>
  <dl class="teile">${[["Beste Zeit, im Nachhinein", b.best], ["Der Prognose gefolgt", b.folgt], ["Ohne Planung, Tagesdurchschnitt", b.schnitt]].map(([n, v]) => `<div><dt>${n}</dt><dd>${nf(v)}</dd><i style="width:${(v / top) * 100}%"></i></div>`).join("")}</dl></div>
  <div><h2>Wie genau sie war</h2><div class="zahlen" style="margin-top:14px"><div><b>${ct(b.fehler)}</b><span>mittlere Abweichung vom Börsenpreis je Stunde</span></div><div><b>${nf(b.drin * 100, 0)} %</b><span>der Stunden lagen in der angezeigten Spanne</span></div></div></div></section>
  <section class="innen"><div class="kopfzeile" style="align-items:center"><h2 id="wocheTitel"></h2><div style="display:flex;gap:8px;flex:none"><button type="button" class="weg" id="frueher" aria-label="Frühere Tage">‹</button><button type="button" class="weg" id="spaeter" aria-label="Spätere Tage">›</button></div></div><div class="ablese fest" id="wocheAblese"></div><svg class="bild" id="wocheBild" role="img" tabindex="0"></svg>
  <div class="legende"><span><i class="strich" style="background:var(--ink)"></i>echter Börsenpreis&ensp;</span><span><i class="strich" style="background:var(--prog)"></i>Prognose&ensp;</span><span>helles Band: Spanne der Prognose</span></div></section>
  <section class="innen"><h2>Abweichung je Tag</h2><p class="leise klein" style="margin:6px 0 10px">Mittlere Abweichung in ct/kWh. Tippe auf einen Tag, um ihn oben zu sehen.</p><svg class="bild" id="tageBild" role="img"></svg>
  <details style="margin-top:16px"><summary><b>Alle Tage als Tabelle</b></summary><p class="klein leise" style="margin:4px 0 10px;max-width:65ch">„Empfohlen“ sind die drei Stunden, die laut Prognose am ganzen Tag am günstigsten waren. „Fast gleich“ heißt: Die Prognose sah dort höchstens 0,5 ct/kWh mehr. Dein Ladeplan kann eine andere Zeit nennen, weil dein Auto vor der Abfahrt geladen sein muss.</p><div class="scroll"><table class="tage"><tr><th>Tag</th><th>Abwei&shy;chung</th><th>Empfohlen</th><th>Beste Zeit</th><th>Mehrpreis</th></tr>${[...T].reverse().map((t) => `<tr><td>${datumW(t.tag)}${t.echt ? "" : "*"}</td><td>${nf(t.fehler)}</td>${t.best != null ? `<td>${vonBis(t.aProg)}${t.aAuch != null ? `<br><span class="klein leise">fast gleich:<br>${vonBis(t.aAuch)}</span>` : ""}</td><td>${vonBis(t.aBest)}</td><td>${nf(t.folgt - t.best)}<br><span class="klein leise">${STUFE[R.trefferStufe(t)]}</span></td>` : "<td></td><td></td><td></td>"}</tr>`).join("")}</table></div></details>
  <p class="klein leise" style="margin-top:16px;max-width:75ch">${nach.length ? `Die ${nach.length === T.length ? "" : "mit * markierten "}Tage bis ${datum(nach.at(-1).tag)} sind nachgerechnet. ${nach.some((t) => t.art === "n") ? "Das Modell kannte dabei nur die Preise von damals, aber schon das tatsächliche Wetter. Eine echte Vorhersage ist deshalb meist ungenauer." : "Das Modell kannte dabei nur die Preise und Wettervorhersagen, die es damals schon gab (Open-Meteo, CC BY 4.0)."} ` : ""}${erstEcht ? `Ab ${datum(erstEcht)} vergleicht die App Prognosen, die sie wirklich ausgegeben hat${b.echt ? `, bisher ${b.echt === 1 ? "eine" : b.echt}` : ""}.` : ""}</p></section>`;
  $$("input[name=vorlauf]").forEach((r) => (r.onchange = () => { vorlauf = +r.value; const y = scrollY; seitePrognose(); scrollTo(0, y); $(`#vorlauf-${vorlauf}`).focus({ preventScroll: true }); }));
  const male = () => { signalBild(G, male); wahlBild(wahl); wocheBild(T); tageBild(T, male); }, schritt = (d) => { const i = T.findIndex((t) => t.tag === blickTag); blickTag = T[Math.max(0, Math.min(T.length - 1, i + d))].tag; male(); };
  $("#frueher").onclick = () => schritt(-WOCHE); $("#spaeter").onclick = () => schritt(WOCHE); beobachte($("#wocheBild"), male);
}
const WOCHE = 5, vonBis = (h) => { const z = (x) => { const m = Math.round(x * 60) % 1440; return `${Math.floor(m / 60)}${m % 60 ? ":" + String(m % 60).padStart(2, "0") : ""}`; }; return `${z(h)}–${h + 3 >= 24 ? 24 : z(h + 3)}`; };
const fenster5 = (T) => { const i = T.findIndex((t) => t.tag === blickTag), e = i < 0 ? T.length : Math.min(T.length, Math.max(WOCHE, i + 1)); return [Math.max(0, e - WOCHE), e]; };
function wocheBild(T, ziel) {
  const svg = $("#wocheBild"); if (!svg) return; const [von, bis] = fenster5(T), W = T.slice(von, bis), n = W.length * 24, B = svg.clientWidth || 340, H = 240, L = 34, U = 24, O = 12;
  const w = (k) => W.flatMap((t) => t[k]), ist = w("ist"), p = w("p"), l = w("l"), h = w("h"), da = (a) => a.filter((v) => v != null), max = Math.ceil(Math.max(...da(ist), ...da(h)) / 5) * 5, min = Math.min(0, Math.floor(Math.min(...da(ist), ...da(l)) / 5) * 5), st = max - min > 60 ? 20 : max - min > 25 ? 10 : 5;
  const x = (i) => L + (i / n) * (B - L), y = (v) => O + (H - O - U) * (1 - (v - min) / (max - min)), weg = (a) => { let d = "", an = false; a.forEach((v, i) => { if (v == null) { an = false; return; } d += `${an ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}H${x(i + 1).toFixed(1)}`; an = true; }); return d; };
  let s = ""; for (let v = Math.ceil(min / st) * st; v <= max; v += st) s += `<line x1="${L}" x2="${B}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linie)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  h.forEach((v, i) => { if (v != null && l[i] != null) s += `<rect x="${x(i).toFixed(1)}" y="${y(v).toFixed(1)}" width="${((B - L) / n + 0.3).toFixed(2)}" height="${(y(l[i]) - y(v)).toFixed(1)}" fill="var(--prog)" fill-opacity=".16"/>`; });
  W.forEach((t, j) => { const px = x(j * 24); if (j) s += `<line x1="${px}" x2="${px}" y1="${O}" y2="${H - U}" stroke="var(--linie)"/>`; s += `<text x="${px + 3}" y="${H - 6}" class="${t.tag === blickTag ? "stark" : ""}">${datumW(t.tag)}</text>`; });
  s += `<path d="${weg(p)}" fill="none" stroke="var(--prog)" stroke-width="2" stroke-linejoin="round"/><path d="${weg(ist)}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>`;
  if (ziel != null) s += `<line x1="${x(ziel + 0.5)}" x2="${x(ziel + 0.5)}" y1="${O}" y2="${H - U}" stroke="var(--ink)"/>${[[p, "--prog"], [ist, "--ink"]].map(([a, c]) => (a[ziel] != null ? `<circle cx="${x(ziel + 0.5)}" cy="${y(a[ziel])}" r="5" fill="var(${c})" stroke="var(--bg)" stroke-width="2"/>` : "")).join("")}`;
  svg.setAttribute("viewBox", `0 0 ${B} ${H}`); svg.style.height = H + "px"; svg.innerHTML = s; svg.setAttribute("aria-label", `Börsenpreis und Prognose von ${datumW(W[0].tag)} bis ${datumW(W.at(-1).tag)}. Pfeiltasten zeigen einzelne Stunden.`);
  $("#wocheTitel").textContent = `${datum(W[0].tag)} bis ${datum(W.at(-1).tag)}`; $("#frueher").disabled = von === 0; $("#spaeter").disabled = bis === T.length;
  $("#wocheAblese").innerHTML = ziel != null ? `<b>${ist[ziel] == null ? "–" : ct(ist[ziel])}</b><span>${datumW(W[Math.floor(ziel / 24)].tag)} ${ziel % 24} bis ${(ziel % 24) + 1} Uhr<br>Prognose ${p[ziel] == null ? "–" : ct(p[ziel])}</span>` : `<span class="leise">Börsenpreis ohne Steuern und Netzentgelt in ct/kWh. Fahr mit Finger oder Maus über die Grafik.</span>`;
  wischen(svg, L, (q) => wocheBild(T, Math.floor(q * n)));
  svg.onkeydown = (ev) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); wocheBild(T, Math.max(0, Math.min(n - 1, (ziel ?? 0) + d))); } };
}
const STUFE = ["verfehlt", "teilweise", "getroffen"], HOCH = [0.25, 0.6, 1], KURZ = { 1: "1 Tag", 3: "3 Tage", 5: "5 Tage" };
// Leiste mit einem Feld je Tag: zeilen = [{ name, stufe(tag) → 0, 1, 2 oder nichts }]. Farbe und Höhe zeigen die Stufe.
function leiste(svg, zeilen, alle, gewaehlt, L, setze) {
  const B = svg.clientWidth || 340, Z = 28, U = 22, H = zeilen.length * Z + U, tage = alle.slice(-Math.floor((B - L) / 4.5)), b = Math.min(24, (B - L) / tage.length), wo = tage.indexOf(gewaehlt);
  let s = "", letzte = -99;
  zeilen.forEach(({ name, stufe }, z) => {
    const u = (z + 1) * Z - 4; if (name) s += `<text x="0" y="${u - 5}">${name}</text>`;
    tage.forEach((t, j) => { const n = stufe(t); if (n != null) { const h = (Z - 8) * HOCH[n]; s += `<rect x="${(L + j * b).toFixed(1)}" y="${u - h}" width="${Math.max(2, b - (b > 6 ? 2 : 1)).toFixed(1)}" height="${h}" rx="1" fill="var(--s${n})"/>`; } });
  });
  tage.forEach((t, j) => { const px = L + j * b; if (new Date(t + "T12:00Z").getUTCDay() === 1 && px - letzte > 58 && B - px > 40) { s += `<text x="${px}" y="${H - 4}">${datum(t)}</text>`; letzte = px; } });
  if (wo >= 0) s += `<rect x="${L + wo * b - 2}" y="1" width="${b + 3}" height="${zeilen.length * Z}" rx="3" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
  svg.setAttribute("viewBox", `0 0 ${B} ${H}`); svg.style.height = H + "px"; svg.innerHTML = s;
  const gehe = (j) => { const t = tage[Math.max(0, Math.min(tage.length - 1, j))]; if (t !== gewaehlt) setze(t); };
  wischen(svg, L, (q) => gehe(Math.floor((q * (B - L)) / b)));
  svg.onkeydown = (ev) => { const r = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (r) { ev.preventDefault(); gehe((wo < 0 ? tage.length : wo) + r); } };
}
function signalBild({ reihen }, nach) {
  const svg = $("#sigBild"); if (!svg) return;
  const je = reihen.map((r) => new Map(r.T.map((t) => [t.tag, t]))), alle = [...new Set(reihen.flatMap((r) => r.T.map((t) => t.tag)))].sort();
  leiste(svg, reihen.map((r, z) => ({ name: KURZ[r.v], stufe: (t) => je[z].get(t)?.stufe })), alle, blickTag, 52, (t) => { blickTag = t; nach(); });
  svg.setAttribute("aria-label", "Treffer je Tag für Prognosen von 1, 3 und 5 Tagen vorher. Pfeiltasten wählen einen Tag, die Werte stehen auch in der Tabelle weiter unten.");
  const satz = je.map((m) => m.get(blickTag)), d = satz.find(Boolean), ort = (a) => `left:${(a / 24) * 100}%;width:${(3 / 24) * 100}%`;
  $("#sigTitel").textContent = `${datumW(blickTag)} im Detail`;
  $("#sigSpuren").innerHTML = !d ? "" : `<span>Beste Zeit</span><div class="spur"><i class="best" style="${ort(d.aBest)}"></i></div><span><b>${vonBis(d.aBest)} Uhr</b></span>${reihen.map((r, z) => { const t = satz[z], mehr = t && nf(t.folgt - t.best); return `<span>${VORNAME[r.v]}</span><div class="spur"><u style="${ort(d.aBest)}"></u>${t ? `<i class="s${t.stufe}" style="${ort(t.aProg)}"></i>` : ""}</div><span>${t ? `<b>${vonBis(t.aProg)} Uhr</b><br>${STUFE[t.stufe]}${mehr === "0,0" ? "" : `, +${mehr} ct`}` : "keine Prognose"}</span>`; }).join("")}<span></span><div class="skala">${[0, 6, 12, 18, 24].map((h) => `<em style="left:${(h / 24) * 100}%">${h}</em>`).join("")}</div><span class="leise">Uhr</span>`;
}

// Günstigster Tag der nächsten 5 Tage
const rangStufe = (r) => (r === 1 ? 2 : r === 2 ? 1 : 0);
function tageswahlHtml(w) {
  const n = w.F.length, top = Math.max(w.mehr, w.morgen, w.zufall, 0.1);
  if (!w.F.some((f) => f.start === startTag)) startTag = w.F.at(-1).start;
  return `<section class="innen zwei" id="tageswahl"><div><h2>Wurde der günstigste Tag erkannt?</h2><p class="leise klein" style="margin:6px 0 4px">Du willst in den nächsten 5 Tagen einmal drei Stunden laden. Welchen Tag hat die App empfohlen, und welcher war wirklich am günstigsten?</p>
  <div class="signal"><div class="kopfzeile"><b>Empfohlener Tag</b><span class="klein">${n} Starttage</span></div><div class="anteile">${[2, 1, 0].map((i) => (w.zahl[i] ? `<i class="s${i}" style="flex:${w.zahl[i]}"></i>` : "")).join("")}</div></div>
  <ul class="stufen klein" style="margin-top:10px"><li><i class="s2"></i><span><b>${w.zahl[2]}-mal der beste</b> der 5 Tage</span></li><li><i class="s1"></i><span><b>${w.zahl[1]}-mal der zweitbeste</b></span></li><li><i class="s0"></i><span><b>${w.zahl[0]}-mal ein schlechterer</b>, Platz 3 bis 5</span></li></ul>
  <h3 style="margin:24px 0 2px">Was die Wahl des Tages ausmacht</h3><p class="leise klein" style="margin:0 0 12px">Mehrpreis gegenüber der besten Gelegenheit der 5 Tage in ct/kWh, im Mittel</p>
  <dl class="teile">${[["Tag nach Prognose", w.mehr], ["Immer gleich der nächste Tag", w.morgen], ["Irgendein Tag", w.zufall]].map(([t, v]) => `<div><dt>${t}</dt><dd>${nf(v)}</dd><i style="width:${(v / top) * 100}%"></i></div>`).join("")}</dl></div>
  <div><h2 id="wahlTitel"></h2><p class="leise klein" style="margin:6px 0 0">Preis der günstigsten drei Stunden je Tag, Endpreis in ct/kWh</p><div id="wahlSpuren" class="spuren"></div>
  <div class="legende"><span><i class="kugel" style="background:var(--prog)"></i>Prognose an diesem Tag&ensp; <i class="kugel" style="background:var(--ink)"></i>echt</span></div>
  <h3 style="margin:18px 0 2px">Alle Starttage</h3><p class="leise klein" style="margin:0 0 8px">Fahr mit Finger oder Maus darüber. Volle Höhe: der beste Tag wurde empfohlen.</p><svg class="bild" id="wahlBild" role="img" tabindex="0"></svg></div></section>
  <section class="innen"><details><summary><b>Alle Starttage als Tabelle</b></summary><div class="scroll"><table class="tage"><tr><th>Stand</th><th>Emp&shy;fohlen</th><th>Bester Tag</th><th>Platz</th><th>Mehrpreis</th></tr>${[...w.F].reverse().map((f) => `<tr><td>${datumW(f.start)}${f.echt ? "" : "*"}</td><td>${datumW(f.tage[f.w].tag)}</td><td>${datumW(f.tage[f.g].tag)}</td><td>${f.rang}</td><td>${nf(f.mehr)}</td></tr>`).join("")}</table></div></details></section>`;
}
function wahlBild(w) {
  const svg = $("#wahlBild"); if (!svg) return; const je = new Map(w.F.map((f) => [f.start, f])), f = je.get(startTag);
  leiste(svg, [{ name: "", stufe: (t) => (je.has(t) ? rangStufe(je.get(t).rang) : null) }], [...je.keys()], startTag, 0, (t) => { startTag = t; wahlBild(w); });
  svg.setAttribute("aria-label", "Je Starttag, ob der günstigste der nächsten 5 Tage empfohlen wurde. Pfeiltasten wählen einen Starttag, die Werte stehen auch in der Tabelle darunter.");
  const v = f.tage.flatMap((t) => [t.erwartet, t.best]), min = Math.floor(Math.min(...v) / 5) * 5, max = Math.max(min + 10, Math.ceil(Math.max(...v) / 5) * 5), x = (a) => ((a - min) / (max - min)) * 100, st = max - min > 40 ? 20 : max - min > 15 ? 10 : 5;
  const skala = []; for (let a = Math.ceil(min / st) * st; a <= max; a += st) skala.push(a);
  $("#wahlTitel").textContent = `Blick vom ${datumW(startTag)} nach vorn`;
  $("#wahlSpuren").innerHTML = f.tage.map((t, i) => `<span>${datumW(t.tag)}</span><div class="spur${i === f.w ? " gewaehlt" : ""}"><s style="left:${x(Math.min(t.erwartet, t.best))}%;width:${Math.abs(x(t.erwartet) - x(t.best))}%"></s><b style="left:${x(t.erwartet)}%;background:var(--prog)"></b><b style="left:${x(t.best)}%;background:var(--ink)"></b></div><span><b>${ct(t.best)}</b><br>${i === f.w ? `empfohlen${i === f.g ? ", bester" : ""}` : i === f.g ? "bester Tag" : ""}</span>`).join("") + `<span></span><div class="skala mitte">${skala.map((a) => `<em style="left:${x(a)}%">${a}</em>`).join("")}</div><span class="leise">ct/kWh</span>`;
}
function tageBild(T, nach) {
  const svg = $("#tageBild"); if (!svg) return; const B = svg.clientWidth || 340, H = 170, L = 34, U = 24, O = 10, max = Math.ceil(Math.max(...T.map((t) => t.fehler)) / 5) * 5, b = (B - L) / T.length, y = (v) => O + (H - O - U) * (1 - v / max), [von, bis] = fenster5(T); let s = "", letzte = -99;
  for (let v = 0; v <= max; v += max > 15 ? 10 : 5) s += `<line x1="${L}" x2="${B}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linie)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  T.forEach((t, j) => { const px = L + j * b, br = Math.max(1.5, Math.min(24, b - (b > 6 ? 2 : 1))), h = y(0) - y(t.fehler), r = Math.min(4, br / 2, h); s += `<path d="M${px},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${br - 2 * r}q${r},0 ${r},${r}v${h - r}z" fill="var(--akzent)" fill-opacity="${j >= von && j < bis ? 1 : 0.4}"/>`; if (new Date(t.tag + "T12:00Z").getUTCDay() === 1 && px - letzte > 58 && B - px > 40) { s += `<text x="${px}" y="${H - 6}">${datum(t.tag)}</text>`; letzte = px; } });
  svg.setAttribute("viewBox", `0 0 ${B} ${H}`); svg.style.height = H + "px"; svg.innerHTML = s; svg.setAttribute("aria-label", "Mittlere Abweichung je Tag. Alle Werte stehen in der Tabelle darunter.");
  wischen(svg, L, (q) => { const t = T[Math.floor(q * T.length)].tag; if (t !== blickTag) { blickTag = t; nach(); } });
}

/* ---------- Seite Angaben ---------- */
let auf = null;
const teilStatus = (t) => { const e = E(), f = t.felder.filter((x) => x.wichtig && (!x.wenn || x.wenn(e, Z.werte))), o = f.filter((x) => !beantwortet(x)).length, u = f.filter((x) => Z.werte[x.id] === "?").length; return !f.length ? ["freiwillig", ""] : o ? [o === 1 ? "1 offen" : `${o} offen`, "offen"] : u ? ["mit Beispielwerten", ""] : ["fertig", ""]; };
function feldHtml(f) {
  const w = Z.werte, v = w[f.id], b = R.BEISPIEL[f.id], id = "f-" + f.id, h = f.hilfe ? `<p class="hilfe">${esc(typeof f.hilfe === "function" ? f.hilfe(w) : f.hilfe)}</p>` : "", zu = `data-feld="${f.id}"`;
  if (f.typ === "wahl") return `<fieldset class="feld" ${zu}><legend>${esc(f.name)}</legend><div class="wahl">${f.opt.map(([o, l]) => radio(id, o, l, v)).join("")}</div>${h}</fieldset>`;
  if (f.typ === "text" || f.typ === "zahl") {
    const u = v === "?", bsp = f.typ === "zahl" && !f.ohne ? R.mitBeispiel({ ...w, [f.id]: undefined })[f.id] : null, ph = u ? (f.typ === "zahl" ? "rechnet mit Beispielwert" : "unbekannt") : (typeof f.muster === "function" ? f.muster(w) : f.muster) ?? (bsp != null ? `Beispiel: ${roh(bsp)}` : "");
    return `<div class="feld" ${zu}><label for="${id}">${esc(f.name)}</label><span class="${f.einheit ? "mitein" : ""}"><input id="${id}" type="text" inputmode="${f.typ === "zahl" ? "decimal" : f.art ?? "text"}" ${f.max ? `maxlength="${f.max}"` : ""} autocomplete="off" placeholder="${esc(ph)}" value="${esc(u ? "" : f.typ === "zahl" ? roh(v) : v)}">${f.einheit ? `<em>${f.einheit}</em>` : ""}</span>${f.unbekannt ? `<button type="button" class="weiss" data-weiss="${f.id}" aria-pressed="${u}">${u ? "Doch selbst eintragen" : "Weiß ich nicht"}</button>` : ""}<p class="hilfe" role="alert" id="${id}-f" hidden></p>${h}</div>`;
  }
  if (f.typ === "auto") return `<div class="feld" ${zu}><label for="${id}">${esc(f.name)}</label><select id="${id}"><option value="">Bitte wählen</option>${AUTOS.map((a) => `<option ${v === a[0] ? "selected" : ""}>${esc(a[0])}</option>`).join("")}<option value="anderes" ${v === "anderes" ? "selected" : ""}>Anderes Auto</option><option value="keins" ${v === "keins" ? "selected" : ""}>Ich habe kein Elektroauto</option></select></div>`;
  if (f.typ === "netz") { const o = (x, n) => `<option value="${x}" ${v === x ? "selected" : ""}>${esc(n)}</option>`, gruppe = (g) => Object.entries(NETZBETREIBER).filter(([, x]) => x.g === g).map(([k, x]) => o(k, x.n)).join("");
    return `<div class="feld" ${zu}><label for="${id}">${esc(f.name)}</label><select id="${id}"><option value="">Bitte wählen</option>${o("?", "Weiß ich nicht")}${o("anderer", "Nicht in der Liste")}<optgroup label="Regionen">${gruppe("r")}</optgroup><optgroup label="Städte">${gruppe("s")}</optgroup></select><p class="hilfe" id="netzMeldung" role="status">${netzMeldung()}</p>${h}<p class="hilfe">Nachschauen kannst du mit deiner Adresse auf <a href="https://www.vnbdigital.de" target="_blank" rel="noopener noreferrer">vnbdigital.de</a>, der Seite der Netzbetreiber.</p></div>`; }
  if (f.typ === "netzinfo") return `<div class="feld" ${zu}>${netzTabelle()}</div>`;
  if (f.typ === "zeiten") return `<fieldset class="feld" ${zu}><legend>${esc(f.name)}</legend><div class="nebenein">${f.ids.map((k, j) => `<label for="f-${k}" class="klein">${j ? "bis" : "von"}<input id="f-${k}" data-wert="${k}" type="time" step="900" value="${esc(w[k] ?? R.BEISPIEL[k])}"></label>`).join("")}</div>${h}</fieldset>`;
  if (f.typ === "quartale") return `<fieldset class="feld" ${zu}><legend>${esc(f.name)}</legend><div class="nebenein drei">${[1, 2, 3, 4].map((q) => `<label class="haken"><input type="checkbox" id="f-q${q}" data-q="${q}" ${(w.quartale ?? b).includes(q) ? "checked" : ""}>${["Jan–Mrz", "Apr–Jun", "Jul–Sep", "Okt–Dez"][q - 1]}</label>`).join("")}</div></fieldset>`;
  if (f.typ === "fenster") return `<fieldset class="feld" ${zu}><legend>${esc(f.name)}</legend><div style="margin-top:8px">${(w.fenster ?? b).map((x, j) => `<div class="zeile"><label for="f-fa${j}">Art<select id="f-fa${j}" data-fz="${j}.art"><option ${x.art === "HT" ? "selected" : ""}>HT</option><option ${x.art === "NT" ? "selected" : ""}>NT</option></select></label><label for="f-fv${j}">von<input id="f-fv${j}" type="time" step="900" data-fz="${j}.von" value="${esc(x.von)}"></label><label for="f-fb${j}">bis<input id="f-fb${j}" type="time" step="900" data-fz="${j}.bis" value="${esc(x.bis)}"></label><button type="button" class="weg" data-fweg="${j}" aria-label="Zeitfenster entfernen">×</button></div>`).join("")}</div><button type="button" class="weiss" data-fneu>Zeitfenster hinzufügen</button>${h}</fieldset>`;
  return "";
}
const jahrJetzt = () => R.ortszeit(Date.now() / 1000).jahr;   // nicht jetztSek: das bleibt bei einer abgelaufenen Vorschau stehen
function netzMeldung() {
  const v = Z.werte.netzbetreiber; if (v === "anderer") return "Dann trägst du die Werte weiter unten bei „Netzentgelt und § 14a“ selbst ein."; if (v === "?") return "Bis du ihn kennst, rechnet die App mit Beispielwerten.";
  if (!R.inListe(v)) return ""; if (!E().netzListe) return "Es gelten deine eigenen Werte bei „Netzentgelt und § 14a“."; const n = R.netzwerte(E(), jahrJetzt());
  return `Die Netzentgelte sind eingetragen: ${nf(n.netzAP, 2)} ct/kWh netto für ${n.jahr}.`;
}
// Die Werte aus der Liste zum Nachprüfen: laufendes Jahr und, wenn bekannt, das nächste
function netzTabelle() {
  const e = E(); if (!e.netzListe) return ""; const b = NETZBETREIBER[e.netzListe], j0 = jahrJetzt(), J = [...new Set([j0, j0 + 1].map((j) => R.netzwerte(e, j)))], m3 = e.modul === "3";
  const uhr = (t) => t.replace(/^0/, "").replace(":00", ""), zeiten = (n, art) => n.fenster.filter((f) => f.art === art).map((f) => `${uhr(f.von)}–${f.bis === "00:00" ? 24 : uhr(f.bis)}`).join(",<br>") + " Uhr";
  const quart = (n) => (n.quartale.length === 4 ? "ganzes Jahr" : n.quartale.map((q) => ["Jan–Mrz", "Apr–Jun", "Jul–Sep", "Okt–Dez"][q - 1]).join(", ")), reihe = (t, w) => `<tr><th scope="row">${t}</th>${J.map((n) => `<td>${w(n)}</td>`).join("")}</tr>`, stufe = (k, art) => (n) => `<b>${nf(n[k], 2)}</b><br>${zeiten(n, art)}`;
  return `<table class="netz"><caption>${esc(b.n)}, netto in ct/kWh</caption><tr><td></td>${J.map((n) => `<th scope="col">${n.jahr}${n.vorlaeufig ? "<br>vorläufig" : ""}</th>`).join("")}</tr>${reihe(m3 ? "Standardtarif" : "Arbeitspreis", (n) => `<b>${nf(n.netzAP, 2)}</b>`)}${m3 ? reihe("Hochtarif", stufe("netzHT", "HT")) + reihe("Niedertarif", stufe("netzNT", "NT")) + reihe("Zeitfenster gelten", quart) : ""}${e.modul === "2" ? reihe("Mit Modul 2", (n) => `<b>${nf(n.netzAP * 0.4, 2)}</b>`) : ""}</table>
  <p class="hilfe">Die App wechselt zum Jahresanfang selbst auf die neuen Werte. ${J.some((n) => n.vorlaeufig) ? "Vorläufige Werte können sich noch ändern. " : ""}Stand der Liste: ${datum(NETZ_STAND)}${NETZ_STAND.slice(0, 4)}, ohne Gewähr. Vergleiche die Werte bitte einmal mit dem <a href="${esc(b.u)}" target="_blank" rel="noopener noreferrer">Preisblatt</a>.</p>`;
}
function seiteAngaben() {
  auf ??= TEILE.find((t) => teilStatus(t)[1])?.id ?? "";
  seite.innerHTML = `<section class="kopf"><h1>Deine Angaben</h1><p id="fort"></p><div class="balken"><i id="fortB"></i></div><p class="klein" style="margin-top:14px">${A.verbunden() ? "Deine Angaben werden verschlüsselt mit deinen anderen Geräten abgeglichen." : "Deine Angaben bleiben auf diesem Gerät. Niemand sonst kann sie sehen."} <a href="#datenschutz">Mehr zum Datenschutz</a></p></section>
  <section class="innen">${TEILE.map((t, j) => `<details id="t-${t.id}" ${auf === t.id ? "open" : ""}><summary><h2>${esc(t.titel)}</h2><span></span></summary><div><p>${esc(t.text)}</p>${t.felder.map(feldHtml).join("")}<p style="margin-top:22px"><button type="button" class="knopf" data-weiter="${j}">${j < TEILE.length - 1 ? "Weiter zu " + esc(TEILE[j + 1].titel) : "Fertig, Preise ansehen"}</button></p></div></details>`).join("")}
  ${geraeteHtml()}<div class="stapel" style="margin-top:26px"><button type="button" class="knopf zart" id="kopieren">Angaben kopieren</button> <button type="button" class="knopf zart" id="einfuegen" aria-expanded="false">Angaben einfügen</button> <button type="button" class="knopf zart" id="loeschen">Alle Angaben löschen</button>
  <div id="einfuegeFeld" hidden><label for="einText">Kopierte Angaben hier einfügen</label><textarea id="einText" placeholder="Meine Angaben für den Strom-Berater: …"></textarea><button type="button" class="knopf" id="einOk" style="margin-top:10px">Angaben übernehmen</button></div>
  <p class="klein" id="einInfo" role="status"></p><p class="klein leise">Mit „Angaben kopieren“ und „Angaben einfügen“ bringst du deine Werte ${A.SPEICHER ? "einmalig auf ein anderes Gerät, zum Beispiel für jemanden in deinem Haushalt. Fahrten und Akkustand sind nicht dabei." : "auf ein anderes Gerät. Fahrten und Akkustand gibst du dort neu ein."}</p></div></section>`;
  fortschritt();
}
/* Auf mehreren Geräten: erscheint nur, wenn in abgleich.js ein Speicher eingetragen ist */
const ABFEHLER = { offline: "Gerade keine Verbindung zum Online-Speicher. Deine Änderungen werden nachgeholt.", gesperrt: "Der Online-Speicher lehnt den Zugriff ab. Versuch es später noch einmal.", unlesbar: "Die Daten im Online-Speicher lassen sich nicht lesen. Schließ die App und öffne sie neu." };
function abText() {
  const v = A.verbunden(); if (!v) return Z.abgleichBeendet ? "Der Abgleich wurde auf einem anderen Gerät beendet. Deine Angaben auf diesem Gerät sind noch da." : "";
  const s = v.zuletzt, z = s ? `Zuletzt abgeglichen: ${mitten(tagName(R.ortszeit(s).tag))}, ${uhrzeit(s)} Uhr.` : ""; return [ABFEHLER[A.stoerung], z].filter(Boolean).join(" ");
}
function geraeteHtml() {
  if (!A.SPEICHER) return ""; const v = A.verbunden(), info = `<p class="hilfe" id="abInfo" role="status">${abText()}</p>`;
  return `<section id="geraete" data-an="${!!v}"><h2>Auf mehreren Geräten</h2>${v ? `${info}<p style="margin-top:14px">Code für deine anderen Geräte:</p><p class="code" id="abZeigt">${A.zeigeCode(v.code)}</p><p class="hilfe">Öffne dort „Angaben“, tippe auf „Ich habe einen Code“ und gib ihn ein. Wer den Code kennt, kann deine Angaben lesen und ändern. Bewahre ihn auf, falls du dein Gerät verlierst.</p>
  <div class="stapel" style="margin-top:16px"><button type="button" class="knopf" id="abKopieren">Code kopieren</button> <button type="button" class="knopf zart" id="abJetzt">Jetzt abgleichen</button> <button type="button" class="knopf zart" id="abTrennen">Dieses Gerät trennen</button> <button type="button" class="knopf zart" id="abEnde">Überall beenden und online löschen</button></div>`
  : `<p style="margin-top:8px">Gleiche Angaben, Fahrten und Akkustand zwischen iPhone und Browser ab. Alles wird schon auf deinem Gerät verschlüsselt.</p>
  <div class="stapel" style="margin-top:16px"><button type="button" class="knopf" id="abAn">Abgleich einschalten</button> <button type="button" class="knopf zart" id="abCode" aria-expanded="false">Ich habe einen Code</button>
  <div class="feld" id="abFeld" hidden><label for="abEin">Code vom anderen Gerät</label><input id="abEin" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="40" placeholder="16 Zeichen"><p class="hilfe">Die Angaben und Fahrten von dort ersetzen alles, was auf diesem Gerät eingetragen ist.</p><button type="button" class="knopf" id="abOk" style="margin-top:12px">Verbinden</button></div></div>${info}`}</section>`;
}
function melde() {
  const g = $("#geraete"); if (!g) return;
  if (g.dataset.an !== String(!!A.verbunden())) zeigen(); else $("#abInfo").textContent = abText();
}
async function klickGeraete(b) {
  const info = (t) => ($("#abInfo").textContent = t), hin = () => { seiteAngaben(); $("#geraete").scrollIntoView({ block: "start" }); }, name = b.textContent;
  const versuche = async (warte, fn) => { b.disabled = true; b.textContent = warte; info(""); try { await fn(); } catch (f) { info(ABFEHLER[f.art] ? ABFEHLER[f.art].replace(" Deine Änderungen werden nachgeholt.", " Prüfe das Internet und versuch es noch einmal.") : "Das hat nicht geklappt. Versuch es noch einmal."); } if (b.isConnected) { b.disabled = false; b.textContent = name; } };
  if (b.id === "abAn") await versuche("Wird eingeschaltet …", async () => { await A.einschalten(); hin(); });
  if (b.id === "abCode") { const zu = !$("#abFeld").hidden; $("#abFeld").hidden = zu; b.setAttribute("aria-expanded", !zu); info(""); if (!zu) $("#abEin").focus(); }
  if (b.id === "abOk") {
    const code = A.liesCode($("#abEin").value); if (!code) { info("Der Code besteht aus 16 Buchstaben und Ziffern. Schau noch einmal auf dem anderen Gerät nach."); return; }
    await versuche("Wird verbunden …", async () => { if (await A.verbinde(code)) hin(); else info("Zu diesem Code gibt es keine Daten. Prüfe ihn auf dem anderen Gerät."); });
  }
  if (b.id === "abKopieren") { try { await navigator.clipboard.writeText($("#abZeigt").textContent); b.textContent = "Kopiert"; } catch { b.textContent = "Kopieren nicht möglich"; } setTimeout(() => (b.textContent = name), 2500); }
  if (b.id === "abJetzt") await versuche("Wird abgeglichen …", async () => { await A.gleicheAb("start"); melde(); });
  if (b.id === "abTrennen") { A.trenne(); hin(); info("Dieses Gerät ist getrennt. Die Angaben hier bleiben, werden aber nicht mehr abgeglichen."); }
  if (b.id === "abEnde") {
    if (Date.now() - sicherEnde > 5000) { sicherEnde = Date.now(); b.textContent = "Wirklich beenden? Noch einmal tippen"; setTimeout(() => { if (b.isConnected && !b.disabled) b.textContent = "Überall beenden und online löschen"; }, 5000); return; }
    sicherEnde = 0; await versuche("Wird beendet …", async () => { await A.ueberallBeenden(); hin(); info("Beendet. Die Daten im Online-Speicher sind gelöscht, die Angaben auf deinen Geräten bleiben."); });
  }
}
// Ein neuerer Stand von einem anderen Gerät
function uebernimm(m, ts) {
  const satz = $("#satz")?.value, y = scrollY; A.aufbauen(Z, m); Z.ts = ts; ablegen(); punkt(); if (!D) return;
  stelleUhr(); if (ort() !== "auto" && !alt && Z.werte.auto !== "keins") { nachfuehren(); autoRechnung(); }
  zeigen(); scrollTo(0, y); if (satz && $("#satz")) { $("#satz").value = satz; $("#satz").dispatchEvent(new Event("input")); }
}
let getippt = 0, sicherEnde = 0; for (const e of ["input", "focusin"]) seite.addEventListener(e, () => (getippt = Date.now()));
const tippt = () => { const a = document.activeElement; return seite.contains(a) && a.matches("input:not([type=radio],[type=checkbox],[type=range]),textarea,select") && Date.now() - getippt < 60000; };
function fortschritt() {
  const a = wichtige(), n = a.filter(beantwortet).length; if (!$("#fort")) return;
  $("#fort").textContent = n === a.length ? "Alle wichtigen Angaben sind da." : `${n} von ${a.length} wichtigen Angaben sind da. Den Rest ersetzt die App durch Beispielwerte.`; $("#fortB").style.width = (n / a.length) * 100 + "%";
  if ($("#netzMeldung")) $("#netzMeldung").textContent = netzMeldung();
  const e = E(); TEILE.forEach((t) => { const [x, k] = teilStatus(t), s = $(`#t-${t.id} summary span`); s.textContent = x; s.className = k; t.felder.forEach((f) => { const el = $(`[data-feld="${f.id}"]`); if (el && f.wenn) el.hidden = !f.wenn(e, Z.werte); }); });
}
const regelHilfe = () => { $("[data-feld=pvRegel] .hilfe").textContent = TEILE.flatMap((t) => t.felder).find((x) => x.id === "pvRegel").hilfe(Z.werte); };
const neuZeichnen = (id) => { const f = TEILE.flatMap((t) => t.felder).find((x) => x.id === id), el = $(`[data-feld="${id}"]`); if (el) el.outerHTML = feldHtml(f); };
const setze = (k, v) => { if (v === undefined || v === "") delete Z.werte[k]; else Z.werte[k] = v; speichern(); fortschritt(); };
const zahlAus = (s) => { const t = s.trim().replace(/\s/g, ""), x = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return t === "" ? undefined : Number.isFinite(x) && x >= 0 ? x : NaN; };
const NETZFELDER = ["netzInfo", "netzAP", "netzHT", "netzNT", "fenster", "quartale"];
function eingabe(ev) {
  const el = ev.target, d = el.dataset, id = (el.id || "").replace(/^f-/, "");
  if (!el.closest("details")) return;
  if (d.fz) { const [j, n] = d.fz.split("."), l = structuredClone(Z.werte.fenster ?? R.BEISPIEL.fenster); l[j][n] = el.value; return setze("fenster", l); }
  if (d.q) return setze("quartale", $$("[data-q]:checked").map((x) => +x.dataset.q));
  if (d.wert) { Z.werte[d.wert] = el.value; return speichern(); }
  if (el.type === "radio") { const k = el.name.slice(2), f = TEILE.flatMap((t) => t.felder).find((x) => x.id === k), v = el.value; setze(k, f.zahl ? +v : v === "true" ? true : v === "false" ? false : v); if (k === "pvRegel") { regelHilfe(); neuZeichnen("pvGrenze"); fortschritt(); } if (k === "netzQuelle" && v === "selbst" && typeof Z.werte.netzAP !== "number") { const { netzAP, netzHT, netzNT, fenster, quartale } = R.netzwerte({ netzListe: Z.werte.netzbetreiber }, jahrJetzt()); Object.assign(Z.werte, structuredClone({ netzAP, netzHT, netzNT, fenster, quartale })); speichern(); } if (["modul", "netzQuelle"].includes(k)) NETZFELDER.forEach(neuZeichnen); return fortschritt(); }
  if (id === "netzbetreiber") { if (R.inListe(el.value)) Z.werte.netzQuelle = "liste"; setze(id, el.value); ["netzQuelle", ...NETZFELDER].forEach(neuZeichnen); return fortschritt(); }
  if (id === "auto") { const a = AUTOS.find((x) => x[0] === el.value); if (a) Object.assign(Z.werte, { akku: a[1], verbrauch: a[2], autoKW: a[3] }); setze("auto", el.value); ["akku", "verbrauch", "autoKW"].forEach(neuZeichnen); return fortschritt(); }
  const f = TEILE.flatMap((t) => t.felder).find((x) => x.id === id); if (!f) return;
  if (f.typ === "zahl") {
    const g = GRENZE[id], v = zahlAus(g?.[0] >= 100 ? el.value.replace(/\.(?=\d{3}(\D|$))/g, "") : el.value), schlecht = Number.isNaN(v) || (v !== undefined && g && (v < g[0] || v > g[1])), m = $(`#f-${id}-f`);
    m.hidden = !schlecht; m.textContent = schlecht ? `Bitte eine Zahl zwischen ${roh(g?.[0] ?? 0)} und ${roh(g?.[1] ?? 1000)} eintragen.` : ""; if (schlecht) return; return setze(id, v);
  }
  if (id === "plz") el.value = el.value.replace(/\D/g, "");
  setze(id, el.value.trim() || undefined);
}
let sicherLoeschen = 0;
async function klickAngaben(ev) {
  const b = ev.target.closest("button"); if (!b) return; const d = b.dataset; if (b.closest("#geraete")) return klickGeraete(b);
  if (d.weiss) { const v = Z.werte[d.weiss] === "?" ? undefined : "?"; setze(d.weiss, v); neuZeichnen(d.weiss); fortschritt(); $(v ? `[data-weiss=${d.weiss}]` : `#f-${d.weiss}`)?.focus(); }
  if (d.fneu !== undefined) { setze("fenster", [...(Z.werte.fenster ?? R.BEISPIEL.fenster), { art: "NT", von: "", bis: "" }]); neuZeichnen("fenster"); }
  if (d.fweg) { setze("fenster", (Z.werte.fenster ?? R.BEISPIEL.fenster).filter((_, j) => j !== +d.fweg)); neuZeichnen("fenster"); }
  if (d.weiter) { const n = TEILE[+d.weiter + 1]; if (!n) { location.hash = "preise"; return; } $$("details", seite).forEach((x) => (x.open = x.id === "t-" + n.id)); auf = n.id; $("#t-" + n.id).scrollIntoView({ block: "start" }); $(`#t-${n.id} summary`).focus({ preventScroll: true }); }
  if (b.id === "kopieren") { const t = "Meine Angaben für den Strom-Berater:\n" + JSON.stringify(Z.werte, null, 1); try { await navigator.clipboard.writeText(t); b.textContent = "Kopiert"; } catch { b.textContent = "Kopieren nicht möglich"; } setTimeout(() => (b.textContent = "Angaben kopieren"), 2500); }
  if (b.id === "einfuegen") { const zu = !$("#einfuegeFeld").hidden; $("#einfuegeFeld").hidden = zu; b.setAttribute("aria-expanded", !zu); $("#einInfo").textContent = ""; if (!zu) $("#einText").focus(); }
  if (b.id === "einOk") {
    const w = pruefeAngaben($("#einText").value); if (!w) { $("#einInfo").textContent = "Darin habe ich keine Angaben gefunden. Tippe auf dem anderen Gerät auf „Angaben kopieren“ und füge den ganzen Text ein."; return; }
    Z.werte = w; auf = ""; speichern(); seiteAngaben(); $("#einInfo").textContent = `${Object.keys(w).length} Angaben übernommen.`;
  }
  if (b.id === "loeschen") { if (Date.now() - sicherLoeschen > 5000) { sicherLoeschen = Date.now(); b.textContent = "Wirklich löschen? Noch einmal tippen"; setTimeout(() => { if (b.isConnected) b.textContent = "Alle Angaben löschen"; }, 5000); } else { const an = A.verbunden(); sicherLoeschen = 0; A.trenne(); Z = anfang(); umziehen(); auf = null; speichern(); seiteAngaben(); $("#einInfo").textContent = an ? "Alles auf diesem Gerät ist gelöscht, der Abgleich ist hier getrennt. Auf deinen anderen Geräten bleibt alles." : "Alles gelöscht."; } }
}

/* ---------- Rahmen ---------- */
let waechter;
function beobachte(el, fn) { waechter?.disconnect(); let b = 0; waechter = new ResizeObserver(() => { if (el.clientWidth !== b) { b = el.clientWidth; fn(); } }); waechter.observe(el); }
let BETREIBER = null, ohnePreise = "";
const RECHT = { impressum, datenschutz }, SEITEN = { preise: seitePreise, auto: seiteAuto, prognose: seitePrognose, angaben: seiteAngaben, impressum: null, datenschutz: null };
const ort = () => { const h = location.hash.slice(1); return h === "rueckblick" ? "prognose" : h === "impressum" && BETREIBER && !hatKontakt(BETREIBER) ? "preise" : Object.hasOwn(SEITEN, h) ? h : "preise"; };   // #rueckblick hieß die Seite früher
function zeigen() {
  const o = ort(); seite.onclick = o === "angaben" ? klickAngaben : null; waechter?.disconnect();
  if (RECHT[o]) seite.innerHTML = RECHT[o](BETREIBER);      // geht auch, wenn keine Preise da sind
  else if (!D) seite.innerHTML = `<p class="innen lade">${ohnePreise || "Preise und Wetter werden geladen …"}</p>`;
  else { stelleUhr(); gezeigt = jetztI; SEITEN[o](); }
  punkt();
  $$("nav a").forEach((a) => (a.hash === "#" + o ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
}
addEventListener("hashchange", () => { zeigen(); scrollTo(0, 0); });
seite.addEventListener("input", (ev) => ort() === "angaben" && eingabe(ev));
seite.addEventListener("toggle", (ev) => { if (ort() === "angaben" && ev.target.open) auf = ev.target.id.slice(2); }, true);
// Die App bleibt auf dem iPhone oft tagelang geöffnet. Beim Zurückkehren holt sie deshalb neue Preise.
let geholt = 0;
async function holePreise() {
  const r = await fetch("daten/preise.json", { cache: "no-cache" }); if (!r.ok) throw 0;
  const neu = await r.json(); geholt = Date.now(); if (D && neu.stand === D.stand) return false;
  D = neu; S = R.raster(D); N = S.length; gemerkt.clear(); stelleUhr(); wahlH = jetztI >> 2;
  const s = R.ortszeit(D.stand); $("#stand").textContent = `Stand ${datum(s.tag)} ${String(s.h).padStart(2, "0")}:${String(s.min % 60).padStart(2, "0")} Uhr`;
  return true;
}
/* Immer auf der aktuellen Stunde. Das iPhone friert die App im Hintergrund ein und meldet die Rückkehr nicht immer.
   Deshalb sieht sie zusätzlich alle 10 Sekunden nach: Kam lange kein Takt, war sie eingefroren. */
let takt = Date.now(), gezeigt = -1;
const schreibt = () => { const a = document.activeElement; return seite.contains(a) && a.matches("textarea,select,input:not([type=range],[type=radio],[type=checkbox])") || !!$("#satz")?.value; };
async function auffrischen(zurueck, holen) {
  if (document.hidden) return; zurueck ||= Date.now() - takt > 60000; takt = Date.now(); if (!D) return;
  const mitgehen = zurueck || wahlH === jetztI >> 2; stelleUhr(); if (mitgehen) wahlH = jetztI >> 2;      // eine selbst gewählte Stunde bleibt, solange die App offen ist
  const ruhig = () => ort() !== "angaben" && !RECHT[ort()] && !schreibt() && (zurueck || ort() === "preise" || !seite.contains(document.activeElement));
  if ((zurueck || jetztI !== gezeigt) && ruhig()) zeigen(); else if ($("#uhr")) $("#uhr").textContent = uhrText();
  // Bleibt die App offen, kommen neue Preise alle halbe Stunde. Ohne Internet wartet der nächste Versuch fünf Minuten.
  if (holen || (Date.now() - geholt > (zurueck ? 10 : 30) * 60000 && mitgehen)) { const neu = await holePreise().catch(() => { geholt = Date.now() - 25 * 60000; return null; }); if (neu) { ladeArchiv(); if (ruhig()) zeigen(); } if (zurueck) A.gleicheAb("start"); return neu !== null; }
  if (zurueck) A.gleicheAb("start");
}
document.addEventListener("visibilitychange", () => auffrischen(true)); addEventListener("pageshow", (ev) => ev.persisted && auffrischen(true)); addEventListener("focus", () => auffrischen()); setInterval(auffrischen, 10000);
/* Runterziehen am Seitenanfang. Nur in der App vom Home-Bildschirm, denn im Browser gibt es das schon. */
if (navigator.standalone) {
  const z = $("#ziehen"); let y0 = null, x0, weit = 0, laeuft = false; const zeige = (text, an) => { z.textContent = text; z.classList.toggle("an", an); };
  addEventListener("touchstart", (ev) => { y0 = !laeuft && scrollY <= 0 && ev.touches.length === 1 ? ev.touches[0].clientY : null; x0 = ev.touches[0].clientX; weit = 0; }, { passive: true });
  addEventListener("touchmove", (ev) => { if (y0 == null) return; const d = ev.touches[0].clientY - y0; if (d < 0 || (weit < 20 && Math.abs(ev.touches[0].clientX - x0) > Math.max(12, d))) { y0 = null; return zeige("", false); } weit = d; if (d > 20) zeige(d > 90 ? "Loslassen zum Aktualisieren" : "Zum Aktualisieren weiter ziehen", true); }, { passive: true });
  const los = async (ev) => {
    if (y0 == null) return; y0 = null; if (weit <= 90 || ev.type === "touchcancel") return zeige("", false);
    laeuft = true; zeige("Wird aktualisiert …", true); const gut = await auffrischen(true, true); zeige(gut ? `Aktualisiert um ${uhrzeit(Date.now() / 1000)} Uhr` : "Keine Verbindung, Preise vom letzten Stand", true); setTimeout(() => { laeuft = false; zeige("", false); }, 1800);
  };
  addEventListener("touchend", los); addEventListener("touchcancel", los);
}
fetch("betreiber.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => ({})).then((b) => { const da = RECHT[ort()]; BETREIBER = b; $('footer a[href="#impressum"]').hidden = !hatKontakt(b); if (da) zeigen(); });
A.starte({ Z: () => Z, sichere: ablegen, uebernimm, tippt, melde });
if (RECHT[ort()]) zeigen();
try {
  await holePreise(); zeigen(); ladeArchiv(); A.gleicheAb("start");
} catch { ohnePreise = "Die Preise konnten nicht geladen werden. Prüfe die Internetverbindung und öffne die App neu."; $("#stand").textContent = ""; zeigen(); }
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});   // zeigt ohne Internet den letzten Stand
