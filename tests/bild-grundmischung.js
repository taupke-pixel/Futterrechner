// Bildschirmfotos (Wunsch Fritz 10.12.): Wahl „Genau nach Ration“ / „Volle Grundmischung“ in den Einstellungen statt in der Karte
// Aufruf: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/bild-grundmischung.js" → tests/.tmp/bilder/grundmischung-karte/-einst[-handy].png
const path = require("path");
const fs = require("fs");
const { chromium, devices } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");


const ORDNER = path.join(__dirname, ".tmp", "bilder");
const PORT = 5093;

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
    data.kuehe2.items = kopie(data.kuehe.items); data.kuehe2.anz = 87.3; data.kuehe.anz = 60;   // Gruppe 2: 87,3 × 37,25 kg ≈ 3252 kg wie bei Fritz
    data.restRation = { items: kopie(data.bullen.items) };
    data.restbullen.collapsed = false; data.kuehe.collapsed = false;
    const h = getToday(); for (let i = historyData.length - 1; i >= 0; i--) if (historyData[i].datum === h) historyData.splice(i, 1);   // heute noch nichts gespeichert
    saveHistoryStorage(); saveGlobal(); save(); fmSpeichern(); showTab("calc"); buildCalc();
  });
  const feld = (name) => page.locator("#calc .category", { has: page.locator(".cat-header.cat-restbullen") }).locator(".fm-rest-kompakt > div", { hasText: name }).locator("input");
  await feld("Stall 1").fill("180"); await feld("Stall 1").blur();
  await feld("Strohstall").fill("95"); await feld("Strohstall").blur();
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
    await page.evaluate(() => { const s2 = data.kuehe2.items.find(i => i.kg > 1 && !i.type); if (s2) s2.kg = Math.round(s2.kg * 0.7 * 10) / 10; save(); buildCalc(); });
    const karte = page.locator("#calc .zusammen-karte").first();
    await karte.scrollIntoViewIfNeeded();
    const b = await karte.boundingBox();
    await page.screenshot({ path: path.join(ORDNER, "grundmischung-karte" + zusatz + ".png"), clip: { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, 380) } });
    console.log("  grundmischung-karte" + zusatz + ".png");
    await page.evaluate(() => { showTab("settings"); buildSettings(); });
    const box = page.locator("#kuehe2-modus").first();
    await box.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await box.screenshot({ path: path.join(ORDNER, "grundmischung-einst" + zusatz + ".png") });
    console.log("  grundmischung-einst" + zusatz + ".png");
    await context.close();
  }
  await browser.close(); server.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
