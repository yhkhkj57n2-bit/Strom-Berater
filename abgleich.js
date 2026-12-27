/* Abgleich zwischen den eigenen Geräten.
   Aus einem Code mit 16 Zeichen entstehen auf dem Gerät eine Ablagenummer und ein Schlüssel. Online liegt unter der Nummer
   nur ein verschlüsselter Text (AES-GCM). Weder Code noch Schlüssel verlassen das Gerät.
   Zusammengeführt wird mit dem letzten gemeinsamen Stand (basis): Was nur ein Gerät geändert hat, gilt. */
export const SPEICHER = "https://strom-berater-default-rtdb.europe-west1.firebasedatabase.app";      // Adresse der Firebase Realtime Database ohne Schrägstrich am Ende. Leer: Der Abgleich ist ausgeblendet.

/* ---------- Code und Verschlüsselung ---------- */
const ZEICHEN = "0123456789ABCDEFGHJKMNPQRSTVWXYZ", RUNDEN = 300000, TEXT = new TextEncoder();
export const neuerCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => ZEICHEN[b & 31]).join("");
export const zeigeCode = (c) => c.match(/.{4}/g).join("-");
export function liesCode(text) {
  const c = String(text).toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return c.length === 16 && [...c].every((z) => ZEICHEN.includes(z)) ? c : null;
}
const alsText = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const alsBytes = (text) => Uint8Array.from(atob(text), (z) => z.charCodeAt(0));
export async function ausCode(code) {
  const roh = await crypto.subtle.importKey("raw", TEXT.encode(code), "PBKDF2", false, ["deriveBits"]);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: TEXT.encode("strom-berater-abgleich-1"), iterations: RUNDEN }, roh, 512));
  return { id: [...b.slice(0, 32)].map((x) => x.toString(16).padStart(2, "0")).join(""), key: alsText(b.slice(32)) };
}
const schluessel = (key) => crypto.subtle.importKey("raw", alsBytes(key), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function verschliesse({ id, key }, inhalt) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), d = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: TEXT.encode(id) }, await schluessel(key), TEXT.encode(JSON.stringify(inhalt))));
  const alles = new Uint8Array(12 + d.length); alles.set(iv); alles.set(d, 12); return alsText(alles);
}
export async function oeffne({ id, key }, text) {
  const b = alsBytes(text);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12), additionalData: TEXT.encode(id) }, await schluessel(key), b.slice(12))));
}

/* ---------- Stand der App als flache Liste und Zusammenführen ---------- */
const geordnet = (x) => JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
export const gleich = (a, b) => geordnet(a) === geordnet(b);
// w.… = Angaben, f.… = Fahrten und Ladeziele, akku = Akkustand mit allem, was die App dazu berechnet
export function flach(Z) {
  const m = { weise: Z.fahrt.weise }, p = {};
  for (const [k, v] of Object.entries(Z.werte)) if (v !== undefined) m["w." + k] = v;
  for (const x of Z.fahrten) { x.id ??= neuerCode().slice(0, 8); const { id, p: anteil, ...f } = x; m["f." + id] = f; if (anteil != null) p[id] = anteil; }
  const { soc, socTs = null, eingabe = null } = Z.fahrt; m.akku = { soc, socTs, eingabe, plan: Z.plan ?? null, notiz: Z.notiz ?? null, p };
  return JSON.parse(JSON.stringify(m));
}
export function aufbauen(Z, m) {
  const { soc, socTs, eingabe, plan, notiz, p } = m.akku, teil = (a) => Object.entries(m).filter(([k]) => k.startsWith(a)).map(([k, v]) => [k.slice(2), structuredClone(v)]);
  Z.werte = Object.fromEntries(teil("w.")); Object.assign(Z.fahrt, { soc, socTs, eingabe, weise: m.weise }); Z.plan = plan; Z.notiz = notiz;
  Z.fahrten = teil("f.").map(([id, f]) => ({ ...f, id, ...(p[id] != null ? { p: p[id] } : {}) }));
}
// Beide geändert: beim Akkustand gilt die spätere Eingabe von Hand, sonst das Gerät, an dem zuletzt etwas geändert wurde
export function mische(basis, lokal, fern) {
  const aus = {}, neuer = lokal.ts > fern.ts ? lokal.m : fern.m;
  for (const k of new Set([...Object.keys(fern.m), ...Object.keys(lokal.m)])) {
    const b = basis[k], l = lokal.m[k], f = fern.m[k]; let v;
    if (gleich(l, b)) v = f; else if (gleich(f, b)) v = l;
    else if (k === "akku" && (l.eingabe ?? 0) !== (f.eingabe ?? 0)) v = (l.eingabe ?? 0) > (f.eingabe ?? 0) ? l : f;
    else v = neuer[k];
    if (v !== undefined) aus[k] = v;
  }
  return aus;
}

/* ---------- Ablauf ---------- */
// app: { Z(), sichere(), uebernimm(m, ts), tippt(), melde() }. Die Verbindung steht in Z.abgleich, damit sie immer zum gespeicherten Stand passt.
let app, laeuft = null, nochmal = null, warten = 0, vorher = null, zaehler = 0;
export let stoerung = null;      // null, "offline", "gesperrt", "unlesbar" oder "tippt"
export const verbunden = () => (SPEICHER ? app?.Z().abgleich ?? null : null);
const stand = () => ({ ts: app.Z().ts, m: flach(app.Z()) });

async function rufe(id, art = "GET", inhalt) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 10000);
  try {
    const r = await fetch(`${SPEICHER}/raum/${id}.json${art === "PUT" ? "?print=silent" : ""}`, { method: art, body: inhalt && JSON.stringify(inhalt), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", keepalive: art === "PUT", signal: c.signal });
    if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { art: "gesperrt" });
    return art === "GET" ? await r.json() : null;
  } catch (f) { throw f.art ? f : Object.assign(new Error("Keine Verbindung"), { art: "offline" }); } finally { clearTimeout(t); }
}
async function hole(v) {
  const x = await rufe(v.id); if (x === null) return null;
  try { const s = await oeffne(v, x.d); if (s.v !== 1) throw 0; return s; } catch { throw Object.assign(new Error("Nicht lesbar"), { art: "unlesbar" }); }
}
const sende = async (v, s) => rufe(v.id, "PUT", { t: { ".sv": "timestamp" }, d: await verschliesse(v, { v: 1, ...s }) });

async function runde(grund) {
  const v = verbunden(), gilt = () => app.Z().abgleich === v, fern = await hole(v); if (!gilt()) return;
  if (!fern) { delete app.Z().abgleich; app.Z().abgleichBeendet = true; return; }      // auf einem anderen Gerät beendet, die Angaben bleiben hier
  if (!gleich(fern.m, v.basis)) {
    if (app.tippt()) { stoerung = "tippt"; return; }                          // nicht unter der Hand die Seite neu zeichnen
    const l = vorher ?? stand(), m = mische(v.basis, l, fern); v.basis = fern.m; vorher = null; app.uebernimm(m, Math.max(l.ts, fern.ts));
  }
  const s = stand();
  if ((v.offen || grund !== "takt") && !gleich(s.m, v.basis)) { const n = zaehler; await sende(v, s); if (!gilt()) return; v.basis = s.m; vorher = null; if (n === zaehler) v.offen = false; }
  else if (gleich(s.m, v.basis)) v.offen = false;
  v.zuletzt = Math.round(Date.now() / 1000); stoerung = null;
}
// grund "takt": regelmäßiges Nachsehen, sendet nur eigene Änderungen. Sonst wird auch der fortgeschriebene Akkustand gesendet.
export function gleicheAb(grund = "takt") {
  if (!verbunden()) return Promise.resolve();
  if (laeuft) { if (grund !== "takt") nochmal = grund; return laeuft; }
  return (laeuft = runde(grund).catch((f) => { stoerung = f.art ?? "offline"; }).then(() => {
    laeuft = null; app.sichere(); app.melde(); if (nochmal) { const g = nochmal; nochmal = null; return gleicheAb(g); }
  }));
}
// Die Person hat etwas geändert
export function geaendert() {
  const v = verbunden(); if (!v) return; vorher = null; zaehler++; v.offen = true;
  clearTimeout(warten); warten = setTimeout(() => gleicheAb("aenderung"), 1500);
}
// Vor dem automatischen Fortschreiben: Kommt gleich ein neuerer Stand, wird von hier aus zusammengeführt
export const vorAutomatik = () => { if (verbunden()) vorher ??= stand(); };

export function starte(a) {
  app = a; if (!SPEICHER) return;
  setInterval(() => document.hidden || gleicheAb("takt"), 30000);
  addEventListener("online", () => gleicheAb("start"));
  document.addEventListener("visibilitychange", () => { if (document.hidden && verbunden()?.offen) gleicheAb("aenderung"); });
  document.addEventListener("focusout", () => { if (stoerung === "tippt") setTimeout(() => gleicheAb("takt"), 300); });
}
export async function einschalten() {
  const code = neuerCode(), v = { code, ...(await ausCode(code)), offen: false }, s = stand(); await sende(v, s);
  v.basis = s.m; v.zuletzt = Math.round(Date.now() / 1000); app.Z().abgleich = v; delete app.Z().abgleichBeendet; vorher = null; stoerung = null; app.sichere();
}
// true, wenn es zu dem Code Daten gibt. Sie ersetzen alles auf diesem Gerät.
export async function verbinde(code) {
  const v = { code, ...(await ausCode(code)), offen: false }, fern = await hole(v); if (!fern) return false;
  v.basis = fern.m; v.zuletzt = Math.round(Date.now() / 1000); app.Z().abgleich = v; delete app.Z().abgleichBeendet; vorher = null; stoerung = null; app.uebernimm(fern.m, fern.ts); return true;
}
export function trenne() { delete app.Z().abgleich; delete app.Z().abgleichBeendet; vorher = null; stoerung = null; clearTimeout(warten); app.sichere(); }
export async function ueberallBeenden() { const v = verbunden(); await rufe(v.id, "DELETE"); if (app.Z().abgleich === v) trenne(); }
