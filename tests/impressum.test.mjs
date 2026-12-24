import test from "node:test"; import assert from "node:assert/strict"; import { spawnSync } from "node:child_process"; import { mkdtempSync, readFileSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
import { impressum, datenschutz, vollstaendig, hatKontakt } from "../rechtliches.js";
const SKRIPT = fileURLToPath(new URL("../werkzeuge/impressum.py", import.meta.url));
function lies(text) {
  const o = mkdtempSync(join(tmpdir(), "impressum-")), z = join(o, "b.json"), r = spawnSync("python3", [SKRIPT, z], { env: { ...process.env, IMPRESSUM: text }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr); const d = JSON.parse(readFileSync(z, "utf8")); rmSync(o, { recursive: true }); return { d, aus: r.stdout + r.stderr };
}
const ERIKA = { name: "Erika Mustermann", anschrift: ["Beispielweg 12a", "01234 Musterstadt"], email: "erika@example.org", telefon: "", fehlt: [] };
test("Impressum: Angaben werden erkannt, egal in welcher Form", () => {
  for (const t of ["Erika Mustermann\nBeispielweg 12a\n01234 Musterstadt\nerika@example.org", "Name: Erika Mustermann\r\nStraße: Beispielweg 12a\r\n\r\nOrt: 01234 Musterstadt\r\nE-Mail: erika@example.org\r\n", "erika@example.org\n Erika Mustermann,\n Beispielweg 12a,\n 01234 Musterstadt "]) assert.deepEqual(lies(t).d, ERIKA);
  const m = lies("Erika Mustermann\nc/o Muster GmbH\nBeispielweg 12a\n01234 Musterstadt\nerika@example.org\nTelefon: +49 30 123456").d; assert.deepEqual(m.anschrift, ["c/o Muster GmbH", "Beispielweg 12a", "01234 Musterstadt"]); assert.equal(m.telefon, "+49 30 123456"); assert.ok(vollstaendig(m));
});
test("Impressum: Fehlendes wird gemeldet, aber nichts Persönliches ausgegeben", () => {
  assert.deepEqual(lies("").d.fehlt, ["Name", "Straße und Hausnummer", "Postleitzahl und Ort", "E-Mail"]); assert.deepEqual(lies("Erika Mustermann\nPostfach 1234\n01234 Musterstadt\nerika@example.org").d.fehlt, ["Straße und Hausnummer"]);
  for (const t of ["Erika Mustermann\nBeispielweg 12a\n01234 Musterstadt\nerika@example.org", "Erika Mustermann\nBeispielweg 12a"]) assert.doesNotMatch(lies(t).aus, /Erika|Beispielweg|Musterstadt|example/);
});
test("Impressum und Datenschutz: Entwurf, vollständig, sicher", () => {
  assert.doesNotMatch(datenschutz({}), /entwurf|verantwortlich ist|Wenn du mir schreibst|Adresse oben|undefined|false/); assert.match(datenschutz(ERIKA), /verantwortlich ist[^]*Wenn du mir schreibst[^]*Adresse oben/); assert.deepEqual([null, {}, lies("").d, lies("Erika").d, ERIKA].map(hatKontakt), [false, false, false, true, true]);
  for (const s of [impressum, datenschutz]) {
    assert.match(s(lies("Erika Mustermann").d), /id="entwurf"[^]*Straße und Hausnummer, Postleitzahl und Ort, E-Mail/); assert.doesNotMatch(s(null), /entwurf/); assert.doesNotMatch(s(ERIKA), /entwurf|undefined|null/); assert.match(s(ERIKA), /Erika Mustermann<br>Beispielweg 12a<br>01234 Musterstadt/); assert.match(s(ERIKA), /mailto:erika@example\.org/);
    assert.doesNotMatch(s({ ...ERIKA, name: "<img src=x onerror=1>", email: '"><script>' }), /<img|<script/);
  }
});
