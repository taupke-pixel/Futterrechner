// Test Freigabe Fritz 03.12.2026: Zeile der Mischung ohne Futtermittel, aber GENAU EIN ähnliches Futter → Frage im Kasten
// „Ohne Nährwerte“ („Gras 0525“ = „Gras 05-25/Dairy“? Ja/Nein). Ja → fmCfg.tsZuordnung, Nein → nicht mehr fragen.
// Bild nach tests/.tmp/bilder/hand-frage.png.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-zuordnung.js"
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5100;
const BILDER = path.join(__dirname, ".tmp", "bilder");

async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily: { time: [], temperature_2m_max: [], relative_humidity_2m_mean: [], precipitation_sum: [] } }) }));
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
  const fragen = () => page.evaluate(() => [...document.querySelectorAll("#fm-ohne-werte .fm-zuordnung-frage")].map(d => d.dataset.zeile + "=" + d.dataset.futter));
  const kasten = () => page.evaluate(() => { const b = document.getElementById("fm-ohne-werte"); return b ? b.innerText : ""; });

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(() => {
      fmCfg.an = true; delete fmCfg.tsZuordnung; delete fmCfg.tsZuordnungNein;
      fmCfg.komponenten = {
        Maissilage: [{ ab: "2026-11-05", ts: 35, nel: 2.3, rp: 28, nxp: 46, rnb: -3, ca: 0.6, p: 0.7, preis: 45 }],
        "Gras 05-25/Dairy": [{ ab: "2026-11-05", ts: 38, nel: 2.4, rp: 60, nxp: 52, rnb: -1, ca: 2, p: 1, preis: 40 }],
        "Stroh/Weizen": [{ ab: "2026-11-05", ts: 86, nel: 3.1, rp: 30, nxp: 70, rnb: -6, ca: 2.5, p: 0.8, preis: 90 }],
        "Gras 1. Schnitt": [{ ab: "2026-11-05", ts: 33, nel: 2.1, rp: 55, nxp: 45, rnb: 1, ca: 2, p: 1, preis: 40 }],
        "Gras 1/Dairy": [{ ab: "2026-11-05", ts: 36, nel: 2.2, rp: 58, nxp: 48, rnb: 1, ca: 2, p: 1, preis: 40 }],
        agf: [{ ab: "2026-11-05", ts: 89, nel: 6.9, rp: 287, nxp: 202, rnb: 14, ca: 21, p: 8, preis: 370 }]
      };
      const k = data.kuehe.items.filter(i => !i.type); data.kuehe.items.forEach(i => i.kg = 0);
      k[0].name = "Maissilage"; k[0].kg = 30; k[1].name = "Gras 0525"; k[1].kg = 20; k[2].name = "Stroh"; k[2].kg = 1; k[3].name = "Gras 1"; k[3].kg = 5;
      data.kuehe.items.find(i => i.type === "agf").kg = 3;
      fmSpeichern(); showTab("fressmenge"); fmBauen(); window.scrollTo(0, 0);
    });

    await pruefe("Kasten fragt bei genau einem ähnlichen Futter (Gras 0525, Stroh), nicht bei zwei Treffern (Gras 1); Bild hand-frage.png", async () => {
      assert.deepStrictEqual(await fragen(), ["Gras 0525=Gras 05-25/Dairy", "Stroh=Stroh/Weizen"]);
      const t = await kasten();
      assert(t.includes("„Gras 0525“ = „Gras 05-25/Dairy“?") && t.includes("Gras 1"), t);
      // nichts still verbunden
      assert.deepStrictEqual(await page.evaluate(() => fmRationVon("kuehe").fehlt), ["Gras 0525", "Stroh", "Gras 1"]);
      await page.locator("#fm-ohne-werte").screenshot({ path: path.join(BILDER, "hand-frage.png") });
    });

    await pruefe("Ja → Zuordnung gespeichert, Zeile rechnet mit den Werten von „Gras 05-25/Dairy“, Frage/Zeile weg", async () => {
      await page.click('#fm-ohne-werte .fm-zuordnung-frage[data-zeile="Gras 0525"] button:has-text("Ja")');
      const r = await page.evaluate(() => ({ z: fmCfg.tsZuordnung, r: fmRationVon("kuehe") }));
      assert.strictEqual(r.z["Gras 0525"], "Gras 05-25/Dairy");
      assert.deepStrictEqual(r.r.fehlt, ["Stroh", "Gras 1"]);
      nah(r.r.total.nel, 30 * 2.3 + 20 * 2.4 + 3 * 6.9, 1e-9, "NEL der Ration");
      nah(r.r.total.tm, 30 * 0.35 + 20 * 0.38 + 3 * 0.89, 1e-9, "TM der Ration");
      assert.deepStrictEqual(await fragen(), ["Stroh=Stroh/Weizen"]);
      assert(!(await kasten()).includes("Gras 0525"));
    });

    await pruefe("Nein → gemerkt (geht mit fmCfg auf die anderen Geräte), keine Frage mehr, Zeile bleibt im Kasten, nichts verbunden", async () => {
      await page.click('#fm-ohne-werte .fm-zuordnung-frage[data-zeile="Stroh"] button:has-text("Nein")');
      const r = await page.evaluate(() => ({ nein: fmCfg.tsZuordnungNein, teil: fmTeile(fmCfg).tsZuordnungNein, z: fmCfg.tsZuordnung.Stroh, fehlt: fmRationVon("kuehe").fehlt }));
      assert.deepStrictEqual(r.nein, { Stroh: "Stroh/Weizen" }); assert.strictEqual(r.teil, JSON.stringify({ Stroh: "Stroh/Weizen" }));
      assert.strictEqual(r.z, undefined); assert.deepStrictEqual(r.fehlt, ["Stroh", "Gras 1"]);
      assert.deepStrictEqual(await fragen(), []);
      await page.evaluate(() => fmBauen());
      assert.deepStrictEqual(await fragen(), []);
      assert((await kasten()).includes("Stroh"));
    });

    assert(!meldungen.some(m => m.startsWith("SEITENFEHLER")), meldungen.filter(m => m.startsWith("SEITENFEHLER")).join(" | "));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.message); }
  await browser.close(); server.close();
  console.log(fehler ? `FRESSMENGE-ZUORDNUNG ROT (${fehler})` : "FRESSMENGE-ZUORDNUNG GRÜN");
  process.exit(fehler ? 1 : 0);
}
main();
