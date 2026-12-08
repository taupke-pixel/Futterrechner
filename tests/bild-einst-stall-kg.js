// Bildschirmfotos (Wunsch Fritz 08.12.): Fressmenge → ⚙ Einrichtung → Futtergruppe „Restmischung“ aufgeklappt – je Stall/Bucht ein Feld
// „kg am Tag“ (leer = Schätzung der App, grau im Feld; von Hand: 35 / 35 / 20 kg für die drei Buchten).
// → tests/.tmp/bilder/einst-stall-kg.png und einst-stall-kg-handy.png
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/bild-einst-stall-kg.js"
const path = require("path");
const fs = require("fs");
const { chromium, devices } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5120;

async function foto(browser, optionen, datei) {
  const context = await browser.newContext({ ...optionen, timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
  const page = await context.newPage();
  const fehler = []; page.on("pageerror", e => fehler.push(e.message));
  page.on("dialog", d => d.accept());
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(`http://localhost:${PORT}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");
  await page.evaluate(() => {
    fmWetterHolen = async () => {}; fmStallzahlenHolen = async () => {};
    const gr = (art, alter, anzahl) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl });
    const pl = (id, name, typ, stall, gruppen) => ({ id, name, typ, stall, anzahl: gruppen.reduce((s, g) => s + g.anzahl, 0), gruppen });
    fmStall = { geholt: new Date().toISOString(), eintraege: {
      scheune: pl("scheune", "Scheune", "stall", null, [gr("bulle", "510–539", 3), gr("bulle", "600–629", 6), gr("jungrind", "450–479", 7)]),
      schwein: pl("schwein", "Schweinestall", "stall", null, [gr("jungrind", "270–299", 7), gr("jungrind", "390–419", 6), gr("kalb", "120–149", 6)]),
      diele: pl("diele", "Diele", "stall", null, []),
      mitte: pl("mitte", "Mitte", "bucht", "diele", [gr("jungrind", "510–539", 2)]),
      rechts: pl("rechts", "Rechts", "bucht", "diele", [gr("bulle", "420–449", 2)]),
      kstall: pl("kstall", "Scheune Kälber", "stall", null, []),
      kaelber: pl("kaelber", "Rechts", "bucht", "kstall", [gr("kalb", "30–59", 2), gr("kalb", "60–89", 3), gr("kalb", "90–119", 2)])
    } };
    fmCfg.an = true; fmCfg.tierzahlHM = true; fmCfg.kopplung = "X.Y"; fmCfg.milchpreisMlp = "x";
    globalCfg.restbullenName = "Restmischung"; globalCfg.restNameGeprueft = true; saveGlobal();
    fmCfg.gruppen = [{ id: "gb", name: "Restmischung", karte: "restbullen", art: "ohne", staelle: ["scheune", "schwein", "mitte", "rechts", "kaelber"], auswerten: true }];
    delete fmCfg.lern; fmSpeichern();
    fmStartwertSetzen("gb", { value: "840" });
    fmStallKgSetzen("gb", "mitte", { value: "35" }); fmStallKgSetzen("gb", "rechts", { value: "35" }); fmStallKgSetzen("gb", "kaelber", { value: "20" });
    showTab("fressmenge"); fmEinrichtungZu = false; Object.keys(fmZu).forEach(k => delete fmZu[k]); fmZu["k:restbullen"] = false; fmBauen();
  });
  await page.waitForTimeout(600);
  const box = page.locator('#fressmenge .fm-gruppe[data-karte="restbullen"]');
  await box.scrollIntoViewIfNeeded();
  await box.screenshot({ path: datei });
  await context.close();
  return fehler;
}

(async () => {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  const ordner = path.join(__dirname, ".tmp", "bilder"); fs.mkdirSync(ordner, { recursive: true });
  const f1 = await foto(browser, { viewport: { width: 900, height: 900 } }, path.join(ordner, "einst-stall-kg.png"));
  const f2 = await foto(browser, devices["Pixel 7"], path.join(ordner, "einst-stall-kg-handy.png"));
  await browser.close(); server.close();
  console.log("Bilder gespeichert in", ordner, "; Seitenfehler:", JSON.stringify([...f1, ...f2]));
})();
