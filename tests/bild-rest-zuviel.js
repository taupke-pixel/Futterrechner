// Bildschirmfotos Restmischungs-Karte und „zu viel / zu wenig geladen“ (Wunsch Fritz 04.12.), Handy und normal.
// Aufruf: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/bild-rest-zuviel.js vorher"
//         … "node tests/bild-rest-zuviel.js nachher"   → tests/.tmp/bilder/rest-<art>[-handy].png, zuviel-1/2[-handy].png
const path = require("path");
const fs = require("fs");
const { chromium, devices } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const ART = process.argv[2] || "nachher";
const ORDNER = path.join(__dirname, ".tmp", "bilder");
const PORT = 5091;

// Betrieb wie bei Fritz: Kühe Stall 1 + Gruppe 2 zusammen gemischt, Restmischung ohne Reste-Auswertung aus zwei Ställen
async function einrichten(page) {
  await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
  await page.waitForFunction(() => historyData.length > 10);
  await page.evaluate(() => {
    const gr = (art, alter, anzahl) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl });
    fmStall = { geholt: new Date().toISOString(), eintraege: {
      stall1: { id: "stall1", name: "Stall 1", typ: "stall", stall: null, anzahl: 60, gruppen: [gr("kuh", "1500–1529", 60)] },
      stroh: { id: "stroh", name: "Strohstall", typ: "stall", stall: null, anzahl: 20, gruppen: [gr("kuh", "1500–1529", 20)] },
      stall2: { id: "stall2", name: "Stall 2", typ: "stall", stall: null, anzahl: 40, gruppen: [gr("kuh", "1500–1529", 40)] },
      scheune: { id: "scheune", name: "Scheune", typ: "stall", stall: null, anzahl: 30, gruppen: [gr("bulle", "390–419", 30)] }
    } };
    fmCfg.an = true; fmCfg.kopplung = "X.Y"; fmCfg.standardTm = { bulle3: 8.5 };
    fmCfg.gruppen = [
      { id: "g1", name: "Kühe Stall 1", karte: "kuehe", art: "rest", staelle: ["stall1"], auswerten: true },
      { id: "g2", name: "Kühe Gruppe 2", karte: "kuehe2", art: "rest", staelle: ["stroh", "stall2"], auswerten: true },
      { id: "gb", name: "Restmischung", karte: "restbullen", art: "ohne", staelle: ["scheune"], auswerten: true }
    ];
    fmCfg.lern = { gb: { faktor: 2.2, seit: fmIso(new Date()), quelle: "start" } };
    fmCfg.milchpreisMlp = "x";
    globalCfg.kuehe2Modus = "zusammen"; globalCfg.restQuellen = ["kuehe", "kuehe2"];
    data.kuehe2.items = kopie(data.kuehe.items); data.kuehe2.anz = 60; data.kuehe.anz = 60;
    data.restRation = { items: kopie(data.bullen.items) };
    data.restbullen.collapsed = false; data.kuehe.collapsed = false;
    saveGlobal(); save(); fmSpeichern(); showTab("calc"); buildCalc();
  });
  const feld = (name) => page.locator("#calc .category", { has: page.locator(".cat-header.cat-restbullen") }).locator(".fm-rest-kompakt > div", { hasText: name }).locator("input");
  await feld("Stall 1").fill("180"); await feld("Stall 1").blur();
  await feld("Strohstall").fill("95"); await feld("Strohstall").blur();
}

async function foto(page, sel, datei) {
  // die Karte kann gerade neu gezeichnet werden (Abgleich mit dem Betrieb) – dann noch einmal versuchen
  for (let i = 0; ; i++) {
    try { const el = page.locator(sel).first(); await el.scrollIntoViewIfNeeded({ timeout: 5000 }); await el.screenshot({ path: path.join(ORDNER, datei), timeout: 5000 }); break; }
    catch (e) { if (i >= 3) throw e; await page.waitForTimeout(1000); }
  }
  console.log("  " + datei);
}

(async () => {
  fs.mkdirSync(ORDNER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  for (const [zusatz, opt] of [["-handy", devices["Pixel 7"]], ["", { viewport: { width: 1100, height: 1400 } }]]) {
    const context = await browser.newContext({ ...opt, locale: "de-DE", timezoneId: "Europe/Berlin" });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage();
    page.on("dialog", d => d.accept());
    page.on("pageerror", e => console.log("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await einrichten(page);
    const rest = "#calc .category:has(.cat-header.cat-restbullen)";
    await foto(page, rest, `rest-${ART}${zusatz}.png`);
    if (ART === "nachher") {
      // „zu viel / zu wenig geladen“ an der Karte Kühe Stall 1 + Gruppe 2 (Gruppe 2): Liste öffnen, Mais +50 kg
      await page.locator(".zusammen-karte .fm-korr-knopf").last().click();
      await page.locator("#fm-korr .fm-korr-zutat", { hasText: "Maissilage" }).click();
      await page.fill("#fm-korr-kg", "50");
      await page.locator("#fm-korr").screenshot({ path: path.join(ORDNER, `zuviel-1${zusatz}.png`) });
      console.log(`  zuviel-1${zusatz}.png`);
      await page.click("#fm-korr .fm-korr-plus");
      await page.locator("#fm-korr").screenshot({ path: path.join(ORDNER, `zuviel-2${zusatz}.png`) });
      console.log(`  zuviel-2${zusatz}.png`);
      await page.click("#fm-korr .fm-korr-zu");
      await page.waitForTimeout(1500);   // Abgleich mit dem Betrieb zeichnet die Karte evtl. neu
      await foto(page, ".zusammen-karte", `zuviel-karte${zusatz}.png`);
    }
    await context.close();
  }
  await browser.close(); server.close();
  console.log("Bilder gespeichert in " + ORDNER);
})().catch(e => { console.error(e); process.exit(1); });
