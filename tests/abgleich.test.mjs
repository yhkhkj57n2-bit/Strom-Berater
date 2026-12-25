import test from "node:test"; import assert from "node:assert/strict";
import * as A from "../abgleich.js"; import { datenschutz } from "../rechtliches.js";
const ZU = () => ({ ts: 100, werte: { plz: "70173", akku: 77 }, fahrt: { soc: 50, socTs: 10, eingabe: 10, weise: "stueck" }, fahrten: [{ id: "a", km: 100, tag: "2026-12-24", zeit: "08:00", ende: "18:00", p: 28 }, { id: "z", ziel: 70, tag: "2026-12-25", zeit: "08:00" }], plan: [[900, 1.5]], notiz: null });
test("Code: lesbar, fehlertolerant, eindeutig", () => {
  const c = A.neuerCode(); assert.match(c, /^[0-9A-HJKMNP-TV-Z]{16}$/); assert.equal(A.liesCode(A.zeigeCode(c)), c); assert.equal(A.liesCode(" " + A.zeigeCode(c).toLowerCase() + "\n"), c);
  assert.equal(A.liesCode("OIL0-1111-2222-3333"), "0110111122223333"); assert.equal(A.liesCode("ABCD-EFGH"), null); assert.equal(A.liesCode("UUUU-UUUU-UUUU-UUUU"), null); assert.notEqual(A.neuerCode(), A.neuerCode());
});
test("Verschlüsselung: nur mit dem richtigen Code lesbar", async () => {
  const [v, w] = await Promise.all([A.ausCode("ABCDEFGH12345678"), A.ausCode("ABCDEFGH12345679")]); assert.match(v.id, /^[0-9a-f]{64}$/); assert.notEqual(v.id, w.id); assert.deepEqual(await A.ausCode("ABCDEFGH12345678"), v);
  const t = await A.verschliesse(v, { plz: "70173", ä: "€" }); assert.doesNotMatch(Buffer.from(t, "base64").toString("latin1"), /70173|plz/); assert.deepEqual(await A.oeffne(v, t), { plz: "70173", ä: "€" }); assert.notEqual(await A.verschliesse(v, { plz: "70173", ä: "€" }), t);
  await assert.rejects(A.oeffne(w, t)); await assert.rejects(A.oeffne({ id: w.id, key: v.key }, t)); await assert.rejects(A.oeffne(v, "A" + t.slice(1, -8) + "AAAAAAAA"));
});
test("Stand hin und zurück", () => {
  const Z = ZU(), m = A.flach(Z), N = { werte: { alt: 1 }, fahrt: { soc: 1, km: 200 }, fahrten: [] }; A.aufbauen(N, m); assert.deepEqual(N.werte, Z.werte); assert.deepEqual(N.fahrten.map(({ id, ...f }) => f), Z.fahrten.map(({ id, ...f }) => f)); assert.deepEqual([N.fahrt.soc, N.fahrt.eingabe, N.plan], [50, 10, [[900, 1.5]]]); assert.ok(A.gleich(A.flach(N), m));
});
test("Zusammenführen: Änderungen beider Geräte bleiben erhalten", () => {
  const b = A.flach(ZU()), L = ZU(), F = ZU(); L.ts = 200; F.ts = 300;
  L.werte.akku = 60; L.fahrten.push({ id: "neu1", km: 20, tag: "2026-12-26" }); F.werte.plz = "20095"; delete F.werte.akku; F.werte.reserve = 15; F.fahrten = [F.fahrten[0], { id: "neu2", km: 30, tag: "2026-12-27" }];
  const m = (l = L, f = F) => A.mische(b, { ts: l.ts, m: A.flach(l) }, { ts: f.ts, m: A.flach(f) }), r = m();
  assert.equal(r["w.plz"], "20095"); assert.equal(r["w.reserve"], 15); assert.ok(!("w.akku" in r)); assert.deepEqual(Object.keys(r).filter((k) => k.startsWith("f.")).sort(), ["f.a", "f.neu1", "f.neu2"]);     // akku: beide geändert, das spätere Gerät gewinnt; f.z wurde dort gelöscht
  L.ts = 400; assert.equal(m()["w.akku"], 60);
  assert.ok(A.gleich(m(L, ZU()), A.flach(L))); assert.ok(A.gleich(m(ZU(), F), A.flach(F))); assert.ok(A.gleich(m(L, L), A.flach(L)));
});
test("Zusammenführen: beim Akkustand zählt die spätere Eingabe von Hand", () => {
  const b = A.flach(ZU()), L = ZU(), F = ZU(); Object.assign(L.fahrt, { soc: 33, socTs: 900 }); L.ts = 900; Object.assign(F.fahrt, { soc: 61, socTs: 500, eingabe: 500 }); F.ts = 500;
  assert.equal(A.mische(b, { ts: 900, m: A.flach(L) }, { ts: 500, m: A.flach(F) }).akku.soc, 61); assert.equal(A.mische(b, { ts: 500, m: A.flach(F) }, { ts: 900, m: A.flach(L) }).akku.soc, 61);
});
test("Datenschutz nennt den Abgleich nur, wenn es ihn gibt", () => { assert.doesNotMatch(datenschutz({}, false), /Firebase|Abgleich|false|undefined/); assert.match(datenschutz({}, true), /Firebase Realtime Database[^]*Belgien/); assert.doesNotMatch(datenschutz({}, true), /false|undefined/); });
