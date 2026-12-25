// Futterrechner – Start ohne Internet (Fritz 25.12.2026, Paket 5)
// Legt die Seite und die Bibliotheken auf dem Gerät ab. Mit Internet kommt immer die neueste Fassung der Seite; ohne Internet
// (oder wenn nach 2,5 Sekunden nichts kommt) die zuletzt geladene. Datenbank, Anmeldung, Wetter und Herdenmanager laufen hier
// NICHT durch. Jede Fassung der App (richtige App, Testversion) hat ihren eigenen Ordner und eigene Namen und fasst nur die an.
// Abschalten im Notfall: werkzeuge/sw-abschalten.js als sw.js hochladen.
const ORDNER = new URL("./", self.location).pathname;            // z. B. /Futterrechner/ oder /futterrechner-test/
const VORSILBE = "futterrechner|" + ORDNER + "|";
const NAME = VORSILBE + "1";                                     // Zahl erhöhen, wenn sich die Liste der Bibliotheken ändert
const SEITE = ORDNER;                                            // unter dieser Adresse liegt die Seite (nie mit ?einladung= oder ?approve=)
const WARTEN = 2500;                                             // so lange darf das Netz brauchen, wenn schon eine Fassung da ist
const DATEIEN = ["agb.html", "datenschutz.html", "download.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-512-maskable.png"];
const PFLICHT = ["app", "auth", "firestore"].map(x => "https://www.gstatic.com/firebasejs/8.10.0/firebase-" + x + ".js");
const BIBLIOTHEKEN = [...PFLICHT,
  "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"];

// Nur ablegen, was wirklich vollständig unsere Seite ist (kein halber Abbruch, keine Anmeldeseite eines fremden WLANs)
async function seiteAblegen(antwort) {
  if (!antwort.ok || antwort.type !== "basic" || antwort.redirected) return;
  const text = await antwort.clone().text();
  if (!text.includes("Futterrechner") || !/<\/html>\s*$/.test(text)) return;
  await (await caches.open(NAME)).put(SEITE, antwort);
}
async function ablegen(url, anfrage) {
  const a = await fetch(anfrage || url);
  if (a.ok) await (await caches.open(NAME)).put(url, a.clone());
  return a;
}

self.addEventListener("install", e => {
  self.skipWaiting();                                            // betrifft nur diesen Dienst, die offene Seite bleibt unverändert
  e.waitUntil((async () => {
    const c = await caches.open(NAME);
    await seiteAblegen(await fetch(SEITE));
    if (!await c.match(SEITE)) throw new Error("Seite nicht geladen");
    await Promise.all(PFLICHT.map(async u => { if (!await c.match(u)) { const a = await ablegen(u); if (!a.ok) throw new Error("fehlt: " + u); } }));
    await Promise.all([...BIBLIOTHEKEN, ...DATEIEN.map(d => ORDNER + d)].map(async u => { try { if (!await c.match(u)) await ablegen(u); } catch (x) { } }));
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const n of await caches.keys()) if (n.startsWith(VORSILBE) && n !== NAME) await caches.delete(n);   // nur eigene alte Ablagen
    await self.clients.claim();
  })());
});

// Zuerst das Netz, aber nur so lange, wie es schnell genug ist – sonst die Fassung vom Gerät
async function netzZuerst(e, url, holen) {
  const da = await (await caches.open(NAME)).match(url);
  const netz = holen();
  e.waitUntil(netz.catch(() => { }));                            // kommt sie später doch noch, liegt sie für das nächste Öffnen bereit
  if (!da) return netz;
  const zuLang = new Promise(f => setTimeout(() => f(null), WARTEN));
  const a = await Promise.race([netz.catch(() => null), zuLang]);
  return a && (a.ok || a.type === "opaqueredirect") ? a : da;
}
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  if (BIBLIOTHEKEN.includes(r.url)) {                            // feste Fassungen: vom Gerät, sonst aus dem Netz
    e.respondWith((async () => {
      const da = await (await caches.open(NAME)).match(r.url);
      if (da) return da;
      try { return await ablegen(r.url); } catch (x) { return fetch(r); }
    })());
    return;
  }
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || !u.pathname.startsWith(ORDNER)) return;
  const datei = u.pathname.slice(ORDNER.length);
  if (datei === "" || datei === "index.html") {
    if (r.mode !== "navigate") return;                           // z. B. die Frage „gibt es eine neue Fassung?“ geht immer ins Netz
    e.respondWith(netzZuerst(e, SEITE, async () => {
      const a = await fetch(r);
      if (a.ok) { const ganz = a.clone(); await a.clone().arrayBuffer(); e.waitUntil(seiteAblegen(ganz).catch(() => { })); }   // erst zeigen, wenn alles da ist
      return a;
    }));
  } else if (DATEIEN.includes(datei)) {
    e.respondWith(netzZuerst(e, ORDNER + datei, () => ablegen(ORDNER + datei, r)));
  }
});
