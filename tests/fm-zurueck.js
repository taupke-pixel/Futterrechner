// Test Wunsch Fritz 13.12.2026 – Zurück-Taste des Handys (die Android-App ruft zuerst zurueckTaste() auf):
//  offenes Unterfenster schließen → anderer Reiter: zum Rechner → weit unten: nach oben → sonst false (App in den Hintergrund).
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fm-zurueck.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5127;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 20).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
  const meldungen = [];
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 700 });
  page.on("dialog", d => d.accept());
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.neueRechnung(context);   // gehört zum neuen Aussehen (4a, 25.12.)
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(`http://localhost:${PORT}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");
  const aktiv = () => page.evaluate(() => document.querySelector(".tab.active").getAttribute("onclick"));
  try {
    await pruefe("Unterfenster offen → Zurück schließt es, Reiter bleibt", async () => {
      const r = await page.evaluate(() => { showTab("history");
        const d = document.createElement("div"); d.id = "fm-anders"; document.body.appendChild(d);
        const z = zurueckTaste(); return { z, da: !!document.getElementById("fm-anders") }; });
      assert.deepStrictEqual(r, { z: true, da: false });
      assert.match(await aktiv(), /'history'/);
    });
    await pruefe("Taschenrechner-Fenster offen (ANSICHT 14.12.) → Zurück schließt erst nur das Fenster, Reiter bleibt", async () => {
      const r = await page.evaluate(() => { tsFensterAuf(); const vorher = tsFensterOffen(); const z = zurueckTaste();
        return { vorher, z, offen: tsFensterOffen(), sichtbar: getComputedStyle(document.getElementById("ts-fenster")).display !== "none" }; });
      assert.deepStrictEqual(r, { vorher: true, z: true, offen: false, sichtbar: false });
      assert.match(await aktiv(), /'history'/);
      // Unterfenster über dem offenen Taschenrechner → zuerst das Unterfenster, dann der Taschenrechner
      const r2 = await page.evaluate(() => { tsFensterAuf(); const d = document.createElement("div"); d.id = "fm-hand"; document.body.appendChild(d);
        const z1 = zurueckTaste(), nachEins = { hand: !!document.getElementById("fm-hand"), ts: tsFensterOffen() }; const z2 = zurueckTaste();
        return { z1, nachEins, z2, ts: tsFensterOffen() }; });
      assert.deepStrictEqual(r2, { z1: true, nachEins: { hand: false, ts: true }, z2: true, ts: false });
      assert.match(await aktiv(), /'history'/);
    });
    await pruefe("Anderer Reiter → Zurück springt zum Rechner (oben)", async () => {
      assert.strictEqual(await page.evaluate(() => zurueckTaste()), true);
      assert.match(await aktiv(), /'calc'/);
      assert.strictEqual(await page.evaluate(() => document.getElementById("calc").classList.contains("hidden")), false);
    });
    await pruefe("Rechner weit unten → Zurück scrollt nach oben; ganz oben → false (App geht in den Hintergrund)", async () => {
      await page.evaluate(() => { ALLE_KATEGORIEN.forEach(c => { if (data[c]) data[c].collapsed = false; }); buildCalc(); document.body.style.minHeight = "5000px"; window.scrollTo(0, 2000); });
      await page.waitForTimeout(200);
      assert.strictEqual(await page.evaluate(() => zurueckTaste()), true);
      await page.waitForFunction(() => window.scrollY < 5, null, { timeout: 5000 });
      assert.strictEqual(await page.evaluate(() => zurueckTaste()), false);
    });
    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
