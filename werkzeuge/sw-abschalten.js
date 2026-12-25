// NOTFALL: schaltet den Dienst „Start ohne Internet“ (sw.js) auf allen Geräten wieder ab.
// Diese Datei als sw.js in den Ordner der App hochladen. Beim nächsten Öffnen mit Internet löscht jedes Gerät seine Ablage
// (nur die eigene, nicht die der anderen App-Fassung) und lädt danach wieder wie früher direkt aus dem Internet. Daten und Zugang bleiben.
const VORSILBE = "futterrechner|" + new URL("./", self.location).pathname + "|";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith(VORSILBE)) await caches.delete(n);
  await self.registration.unregister();
})()));
