// Speichert den letzten Stand auf dem Gerät, damit die App auch ohne Internet öffnet. Mit Internet gewinnt immer die neueste Fassung.
const LAGER = "strom-berater-4";
const DATEIEN = ["./", "stil.css", "app.js", "rechnen.js", "sonne.js", "angaben.js", "netzbetreiber.js", "rechtliches.js", "abgleich.js", "farben.js", "betreiber.json", "manifest.webmanifest", "daten/preise.json", "daten/archiv.json",
  "schrift/red-hat-text-latin-wght-normal.woff2", "schrift/red-hat-display-latin-wght-normal.woff2", "symbole/symbol-192.png"];

self.addEventListener("install", (ev) => { self.skipWaiting(); ev.waitUntil(caches.open(LAGER).then((c) => c.addAll(DATEIEN))); });
self.addEventListener("activate", (ev) => ev.waitUntil(caches.keys().then((alle) => Promise.all(alle.filter((k) => k.startsWith("strom-berater-") && k !== LAGER).map((k) => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener("fetch", (ev) => {
  const r = ev.request;
  if (r.method !== "GET" || !r.url.startsWith(self.registration.scope)) return;
  ev.respondWith((async () => {
    const lager = await caches.open(LAGER);
    try {
      const a = await fetch(r.url, { cache: "no-cache" });
      if (a.ok) ev.waitUntil(lager.put(r.url, a.clone()));
      return a;
    } catch (fehler) {
      const alt = await lager.match(r.url, { ignoreSearch: true });
      if (alt) return alt;
      throw fehler;
    }
  })());
});
