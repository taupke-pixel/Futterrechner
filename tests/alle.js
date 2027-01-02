// Lässt ALLE prüfenden Tests nacheinander laufen (je Test ein eigener Emulator-Lauf über tests/emulator.ps1)
// und gibt am Ende eine Übersicht grün/rot aus. Endet mit Fehler, wenn ein Test rot ist.
// Aufruf: cd tests; npm run alle    oder    node tests/alle.js [Suchwort …]   (z. B. "node tests/alle.js fressmenge" nur passende)
// Keine Bildschirmfoto-Skripte (bild-*, bilder) und keine Android-Tests.
// Nur ein Emulator gleichzeitig: vor jedem Lauf wird tests/.tmp/emulator-lock angelegt (wartet, falls schon da) und danach wieder entfernt.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const HIER = __dirname;
const LOCK = path.join(HIER, ".tmp", "emulator-lock");

// Grundtests (wie npm test) + weitere prüfende Tests; fressmenge-*.js und fm-*.js kommen automatisch dazu
const GRUND = ["regeln.test.js", "vergleich.js", "sync.js", "freigabe.js", "geraete.js", "fehler.js", "handy.js", "uebernahme.js", "funktionen.js"];
const WEITERE = ["nachrechnen.js", "dauertest.js", "erster-start.js", "testversion-backup.js", "schlechtes-netz.js", "breite.js", "systemlauf.js", "zusammen.js", "testversion.js", "timer.js", "kategorien.js", "kuehe2.js", "restziel.js", "restmischung.js",
  "restmischung-eigen.js", "testversion-tablet.js", "wasser.js", "fehler-abcd.js", "f12.js", "f14.js", "regen-rest.js", "hitze-rest.js", "lager-speichern.js", "einfuehrung.js", "daten-sicher.js", "rechenfehler.js",
  "klassisch.js", "offline.js", "regenzuschlag.js", "bedienung.js", "sicherung.js", "alt-und-neu.js", "gleichzeitig.js", "gemerkte-tage.js",
  "fuetterungszeit.js", "neuer-betrieb.js", "startzuschlag.js",
  "erster-abgleich.js", "gelernt-aufgeloest.js", "hitze-je-futter.js", "kg-am-tag.js", "lager-zusammen.js", "ort-fragen.js", "spaeter-stand.js", "stall-name.js", "umbenennen-regen.js", "viele-reste.js", "zahlen-komma.js"];
const MUSTER = fs.readdirSync(HIER).filter(f => /^(fressmenge|fm)-.*\.js$/.test(f)).sort();

const filter = process.argv.slice(2);
const liste = [...new Set([...GRUND, ...WEITERE, ...MUSTER])]
  .filter(f => fs.existsSync(path.join(HIER, f)))
  .filter(f => !filter.length || filter.some(w => f.includes(w)));

const schlafen = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function lockNehmen() {
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  let gemeldet = false;
  for (;;) {
    try { fs.mkdirSync(LOCK); return; } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (!gemeldet) { console.log("  … Emulator belegt (tests/.tmp/emulator-lock), warte"); gemeldet = true; }
      schlafen(5000);
    }
  }
}
let lockGehalten = false;
function lockFrei() { if (lockGehalten) { try { fs.rmdirSync(LOCK); } catch (e) { } lockGehalten = false; } }
process.on("exit", lockFrei);
process.on("SIGINT", () => { lockFrei(); process.exit(130); });

const ergebnisse = [];
const start = Date.now();

// selbstcheck braucht keinen Emulator
{
  const t = Date.now();
  const r = spawnSync(process.execPath, [path.join(HIER, "selbstcheck.js")], { stdio: "inherit", cwd: HIER });
  ergebnisse.push({ name: "selbstcheck.js", ok: r.status === 0, s: (Date.now() - t) / 1000 });
}

liste.forEach((datei, i) => {
  const befehl = datei.endsWith(".test.js") ? `node --test --test-reporter=spec tests/${datei}` : `node tests/${datei}`;
  console.log(`\n=== [${i + 1}/${liste.length}] ${datei} ===`);
  lockNehmen(); lockGehalten = true;
  const t = Date.now();
  let r;
  try {
    r = spawnSync("powershell", ["-ExecutionPolicy", "Bypass", "-NoProfile", "-File", path.join(HIER, "emulator.ps1"), befehl],
      { stdio: "inherit", cwd: path.join(HIER, "..") });
  } finally { lockFrei(); }
  const ok = r.status === 0;
  ergebnisse.push({ name: datei, ok, s: (Date.now() - t) / 1000 });
  console.log(`=== ${datei}: ${ok ? "GRÜN" : "ROT (Exit " + r.status + ")"} ===`);
});

const rot = ergebnisse.filter(e => !e.ok);
console.log("\n================ Übersicht ================");
ergebnisse.forEach(e => console.log(`${e.ok ? "GRÜN" : "ROT "}  ${e.name.padEnd(30)} ${e.s.toFixed(0).padStart(5)} s`));
console.log(`${ergebnisse.length - rot.length} grün, ${rot.length} rot – Dauer ${((Date.now() - start) / 60000).toFixed(1)} min`);
if (rot.length) console.log("Rot: " + rot.map(e => e.name).join(", "));
process.exit(rot.length ? 1 : 0);
