// Bildschirmfotos: Karte „Kühe Stall 1 + Kühe Gruppe 2“ mit Fressmenge (Wunsch Fritz 05.12.)
// → tests/.tmp/bilder/chip-<name>(-handy).png: Stall 1 Zuschlag 4 %, Rest 2 % → „▲ 2 % mehr“, Gruppe 2 Rest 4 % → kein Chip;
//   chip-<name>-hm(-handy).png: dazu neue Herdenmanager-Zahlen (38 / 56).   (Aufruf: node tests/bild-chip.js nachher)
//   „vorher“ (Foto 05.12.): node tests/bild-chip.js vorher foto
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/bild-chip.js nachher"
const path = require("path");
const fs = require("fs");
const { chromium, devices } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5118;
const name = process.argv[2] || "nachher";

// Lage wie im Foto 05.12.: FOTO (Stall 1 37 Tiere, Zuschlag 1 %, Rest 2,1 %, Feld 36; Gruppe 2 55 Tiere, Zuschlag 4 %, Rest 1,0 %, Feld 55)
const FOTO = { hm1: 37, hm2: 55, z1: 1, z2: 4, q1: 2.1, q2: 1.0, anz1: 36, anz2: 55 };
// Standard: Feld = Herdenmanager × (1 + Zuschlag) (Normalfall), Stall 1 Rest 2 % (→ +2 %), Gruppe 2 Rest 4 % (passt)
const NORMAL = { hm1: 37, hm2: 55, z1: 4, z2: 4, q1: 2, q2: 4, anz1: 38.5, anz2: 57.2 };
async function lageAnlegen(page, o = NORMAL) {
  await page.evaluate(o => {
    fmWetterHolen = async () => {}; fmStallzahlenHolen = async () => {};
    globalCfg.kueheName = "Kühe Stall 1"; globalCfg.kuehe2Name = "Kühe Gruppe 2";
    kuehe2ModusSetzen("zusammen"); globalCfg.restQuellen = ["kuehe", "kuehe2"];
    const pl = (id, n, a) => ({ id, name: n, typ: "stall", stall: null, anzahl: a, gruppen: [{ art: "laktierend", anzahl: a }] });
    fmStall = { geholt: new Date().toISOString(), eintraege: { s1: pl("s1", "Stall 1", o.hm1), s2: pl("s2", "Stall 2", o.hm2) } };
    fmCfg.an = true; fmCfg.tierzahlHM = true; fmCfg.erledigt = {}; fmCfg.antworten = {};
    fmCfg.gruppen = [{ id: "g1", name: "Kühe Stall 1", karte: "kuehe", art: "rest", staelle: ["s1"], auswerten: true, zuschlag: o.z1 },
                     { id: "g2", name: "Kühe Gruppe 2", karte: "kuehe2", art: "rest", staelle: ["s2"], auswerten: true, zuschlag: o.z2 }];
    if (o.b1) fmCfg.gruppen[0].hmBasis = o.b1; if (o.b2) fmCfg.gruppen[1].hmBasis = o.b2;   // zuletzt abgestimmt mit (10.12.)
    const heute = new Date(); heute.setHours(12, 0, 0, 0);
    const d = n => { const x = new Date(heute); x.setDate(x.getDate() - n); return x; };
    const tt = x => String(x.getDate()).padStart(2, "0") + "." + String(x.getMonth() + 1).padStart(2, "0") + "." + x.getFullYear();
    Object.keys(fmTage).forEach(k => delete fmTage[k]);
    const e = [];
    [[4, 4, 4], [3, 4, 4], [2, o.q1, o.q2]].forEach(([n, q1, q2]) => {
      e.push({ id: "a" + n, datum: tt(d(n)), kategorie: "kuehe", tiere: 37, gesamt: 1850, agf: 0, mlf: 0, futter: [] });
      e.push({ id: "b" + n, datum: tt(d(n)), kategorie: "kuehe2", tiere: 57, gesamt: 2900, agf: 0, mlf: 0, futter: [] });
      e.push({ id: "r" + n, datum: tt(d(n - 1)), kategorie: "restbullen", tiere: 9, gesamt: 0, agf: 0, mlf: 0, futter: [] });
      fmTag(fmIso(d(n - 1))).rest = { kuehe: 1850 * q1 / 100, kuehe2: 2900 * q2 / 100 };
    });
    historyData = historyData.filter(h => !["kuehe", "kuehe2", "restbullen"].includes(h.kategorie)).concat(e);
    data.kuehe.anz = o.anz1; data.kuehe2.anz = o.anz2;
    ALLE_KATEGORIEN.forEach(c => { if (data[c]) data[c].collapsed = true; }); data.kuehe.collapsed = false;
    fmTageMerken(); fmSpeichern(); save(); showTab("calc"); buildCalc(); window.scrollTo(0, 0);
    const s = document.createElement("style"); s.textContent = ".firebase-emulator-warning{display:none!important}"; document.head.appendChild(s);
  }, o);
}
module.exports = { lageAnlegen, FOTO, NORMAL };

async function foto(browser, opt, datei, lage) {
  const context = await browser.newContext({ ...opt, locale: "de-DE", timezoneId: "Europe/Berlin" });
  await context.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
  const page = await context.newPage();
  const fehler = [];
  page.on("pageerror", e => fehler.push(e.message));
  page.on("dialog", d => d.accept());
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(`http://localhost:${PORT}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");
  await lageAnlegen(page, lage);
  await page.waitForTimeout(800);
  const karte = page.locator(".zusammen-karte");
  await karte.scrollIntoViewIfNeeded();
  // nur der obere Teil der Karte (Tierzahlen + Vorschlag), wie im Foto
  const box = await karte.boundingBox(), tab = await karte.locator("table").first().boundingBox();
  await page.screenshot({ path: datei, fullPage: true, clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, tab.y - box.y + 60) } });
  await context.close();
  return fehler;
}

if (require.main === module) (async () => {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  const ordner = path.join(__dirname, ".tmp", "bilder"); fs.mkdirSync(ordner, { recursive: true });
  const lagen = process.argv[3] === "foto" ? [["", FOTO]] : [["", NORMAL], ["-hm", { ...NORMAL, hm1: 38, hm2: 56, b1: 37, b2: 55 }]];
  const f1 = [], f2 = [];
  for (const [zusatz, lage] of lagen) {
    f1.push(...await foto(browser, { viewport: { width: 900, height: 900 } }, path.join(ordner, `chip-${name}${zusatz}.png`), lage));
    f2.push(...await foto(browser, devices["Pixel 7"], path.join(ordner, `chip-${name}${zusatz}-handy.png`), lage));
  }
  await browser.close(); server.close();
  console.log("Bilder gespeichert in", ordner, "; Seitenfehler:", JSON.stringify([...f1, ...f2]));
})();
