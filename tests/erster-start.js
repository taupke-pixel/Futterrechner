// Erster Start eines neuen Betriebs (Auftrag Fritz 26.12.2026: „einfach direkt starten können“): leere Karte zeigt „+ Futter eintragen“ und führt zur
// richtigen Ration, dort steht die Einheit; Bullenmast öffnet gleich mit dem Reiter Fressmenge, den die Einführung erklärt. Fressmenge aus = wie die bisherige App.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/erster-start.js"
const path = require("path"), assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const PORT = 5152;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0;
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 5).join("\n   ")); } };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true }), page = await context.newPage(), meldungen = [];
  await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" }));
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); }); page.on("pageerror", e => meldungen.push("SEITENFEHLER " + e.message));
  await zugang.vorbereiten(context, page, "emulator"); await context.addInitScript(() => { window.einstGruppenTestOffen = false; window.rechnerUebersichtTestAus = false; });
  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(page, "emulator"); await page.waitForFunction(() => cloud.aktiv); await page.waitForTimeout(800);
    await pruefe("Fressmenge aus: kein neuer Knopf, keine Einheit – wie die bisherige App", async () => {
      assert.strictEqual(await page.locator(".karte-leer").count(), 0);
      assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector("#settings .sort-row > div:last-child"), "::after").content), "none");
    });
    await page.evaluate(() => fmHauptschalter(true)); await page.waitForTimeout(1200); await page.evaluate(() => showTab("calc"));
    await pruefe("Jede leere Karte zeigt „+ Futter eintragen“; Speichern ohne Futter sagt, was fehlt", async () => {
      assert.strictEqual(await page.locator(".karte-leer").count(), 7);
      await page.evaluate(() => saveHistory("kuehe")); assert(meldungen.some(m => m.includes("Nichts zu speichern"))); assert.strictEqual(await page.evaluate(() => historyData.length), 0);
    });
    for (const k of ["kuehe", "trocken"]) await pruefe(`Knopf führt zur Ration (${k}), eine leere Zeile ist offen, Einheit steht dahinter`, async () => {
      await page.evaluate(() => showTab("calc")); await page.locator(`.karte-leer[onclick*="'${k}'"]`).tap(); await page.waitForTimeout(400);
      const r = await page.evaluate(k => { const h = document.querySelector("#settings h3#edit-" + k), z = h.nextElementSibling.classList.contains("sort-row") ? h.nextElementSibling : [...document.querySelectorAll("#settings .sort-row")].find(x => x.getBoundingClientRect().top > h.getBoundingClientRect().top && x.offsetParent), a = h.getBoundingClientRect(); return { oben: a.top, da: !!h.offsetParent, zeile: !!z.offsetParent, einheit: getComputedStyle(z.querySelector("div:last-child"), "::after").content, breit: document.documentElement.scrollWidth - innerWidth }; }, k);
      assert(r.da && r.oben >= 0 && r.oben < 700, "Überschrift nicht im Bild: " + r.oben); assert(r.zeile, "keine Eingabezeile"); assert.strictEqual(r.einheit, "\"kg/Tier\""); assert(r.breit <= 0);
    });
    await pruefe("Futter eingetragen: Knopf weg, Menge gerechnet (100 Kühe × 12 kg)", async () => {
      await page.evaluate(() => { data.kuehe.items[0] = { name: "Mais", kg: 12 }; data.kuehe.collapsed = false; save(); buildCalc(); showTab("calc"); });
      assert.strictEqual(await page.locator(".karte-leer").count(), 5); assert.strictEqual(await page.evaluate(() => document.getElementById("total-kuehe").dataset.val), "1200.0");
    });
    await pruefe("Futtername mit Leerzeichen am Ende (Handy-Tastatur): fällt beim Verlassen des Felds weg", async () => {
      await page.evaluate(() => rationOeffnen("faersen")); const feld = page.locator('#settings input[oninput*="faersen"][oninput*=".name="]').first(); await feld.fill("Gras  Silage "); await feld.blur(); await page.waitForTimeout(200);
      assert.strictEqual(await page.evaluate(() => data.faersen.items[0].name), "Gras Silage"); await page.evaluate(() => showTab("calc"));
    });
    await pruefe("Bullenmast beim ersten Öffnen: Reiter Fressmenge ist da (die Einführung erklärt ihn), Milchvieh bleibt an", async () => {
      await Promise.all([page.waitForEvent("load"), page.evaluate(() => { bereichWechseln("bullen"); })]); await zugang.warteAufApp(page, "emulator", true); await page.waitForTimeout(1500);
      assert(await page.locator(".tab[onclick*=fressmenge]").isVisible()); await page.evaluate(() => showTab("fressmenge")); assert((await page.innerText("#fressmenge")).includes("Ställe anlegen"));
      assert.strictEqual(await page.evaluate(() => JSON.parse(bereichRoh("fressmenge")).an), true);
    });
    await pruefe("Bullen: Fressmenge ausgeschaltet bleibt aus (auch nach dem Neuladen)", async () => {
      await page.evaluate(async () => { fmHauptschalter(false); await cloudSyncFertig(); }); await page.waitForTimeout(2500); await page.reload(); await zugang.warteAufApp(page, "emulator", true); await page.waitForTimeout(1500);
      assert.deepStrictEqual(await page.evaluate(() => [BEREICH, fmAn()]), ["bullen", false]);
    });
    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `ROT (${fehler})` : "ALLES GRÜN"); process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
