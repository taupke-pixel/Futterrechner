// Test „Tablet ansehen“ (Wunsch Fritz 04.12.2026): Testversion auf dem Handy zeigt genau den Stand, den das Tablet (eigene Kopie)
// nach test/{betriebId}/kopie hochlädt – nur ansehen, nichts speichern, nichts hochladen; Tablet ändert → Handy zieht nach.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/testversion-tablet.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium, devices } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5093;
const FS_URL = "http://127.0.0.1:8080/v1/projects/demo-futterrechner/databases/(default)/documents";
const BILDER = path.join(__dirname, ".tmp", "bilder");

async function rohSammlung(pfad) {
  const r = await fetch(`${FS_URL}/${pfad}?pageSize=300`, { headers: { Authorization: "Bearer owner" } });
  const j = await r.json();
  return JSON.stringify((j.documents || []).map(d => [d.name, d.fields, d.updateTime]));
}
async function rohDok(pfad) {
  const r = await fetch(`${FS_URL}/${pfad}`, { headers: { Authorization: "Bearer owner" } });
  return r.ok ? r.json() : null;
}

async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const meldungen = [];
  const neueSeite = async (opt) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", ...(opt || {}) });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    return page;
  };
  const TV = `http://localhost:${PORT}/?emulator=1&testversion=1`;
  // Testversion per PIN in den Betrieb aufnehmen (wie ein neues Handy)
  const perPin = async (page, bid) => {
    await page.goto(TV);
    await page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
    const pin = String(10000000 + Math.floor(Math.random() * 89999999));
    const r = await fetch(`${FS_URL}/einladungen/${pin}`, {
      method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { betriebId: { stringValue: bid }, betriebName: { stringValue: "Test" }, von: { stringValue: "x" },
        art: { stringValue: "pin" }, erstellt: { timestampValue: new Date().toISOString() } } })
    });
    assert(r.ok, "Einladung anlegen");
    await page.evaluate(() => pinBereichZeigen());
    await page.fill("#pin-eingabe", pin);
    await Promise.all([page.waitForNavigation(), page.evaluate(() => pinEinloesen())]);
    await zugang.warteAufApp(page, "emulator", true);
  };
  // Tablet lädt jetzt hoch; warten, bis _stand neuer ist als vorher
  const hochladen = async (T, bid) => {
    const vor = await rohDok(`test/${bid}/kopie/_stand`), vz = vor && vor.fields.zeit.timestampValue;
    await T.evaluate(() => fmKopieAnstossen(true));
    for (let i = 0; i < 100; i++) {
      const d = await rohDok(`test/${bid}/kopie/_stand`);
      if (d && d.fields.zeit && d.fields.zeit.timestampValue !== vz) return;
      await new Promise(r => setTimeout(r, 300));
    }
    throw new Error("Tablet hat nicht hochgeladen");
  };
  // auf einen Wert in der (evtl. neu ladenden) Seite warten
  const warteWert = async (page, fn, soll, ms = 90000) => {
    const ende = Date.now() + ms; let ist;
    while (Date.now() < ende) {
      try { ist = await page.evaluate(fn); if (ist === soll) return; } catch (e) { }
      await new Promise(r => setTimeout(r, 500));
    }
    throw new Error(`Wert ${ist} statt ${soll}`);
  };

  const A = await neueSeite();                                  // normale App
  const T = await neueSeite();                                  // Tablet (Testversion, eigene Kopie)
  const H = await neueSeite({ ...devices["Pixel 7"] });          // Handy (Testversion)
  await H.context().addInitScript(() => { try { if (!localStorage.getItem("fmtest:nurSpiegelTest")) { localStorage.setItem("fmtest:nurSpiegel", "1"); localStorage.setItem("fmtest:nurSpiegelTest", "1"); } } catch (e) {} });   // Handy 1 bleibt im Spiegel (Ansehen-Test)
  let bid, kopieVorher;
  try {
    await pruefe("Vorbereitung: Betrieb (normale App), Tablet mit eigener Kopie (Kühe 77 Tiere) lädt hoch, Handy im Spiegel", async () => {
      await A.goto(`http://localhost:${PORT}/?emulator=1`);
      await zugang.warteAufApp(A, "emulator");
      await A.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
      await A.waitForFunction(() => historyData.length > 10);
      await A.evaluate(() => cloudSyncFertig());
      bid = await A.evaluate(() => betriebId);
      await perPin(T, bid);
      await T.waitForFunction(() => historyData.length > 10);
      await T.evaluate(() => showTab("fressmenge"));
      await Promise.all([T.waitForNavigation(), T.click("#fm-testdaten >> text=Echte Daten kopieren")]);
      await zugang.warteAufApp(T, "emulator", true);
      await T.evaluate(() => { data.kuehe.anz = 77; globalCfg.kueheName = "Kühe Tablet"; save(); saveGlobal(); });
      await hochladen(T, bid);
      await perPin(H, bid);
      await H.waitForFunction(() => historyData.length > 10);
      assert.strictEqual(await H.evaluate(() => fmNurAnsehen() && !testEigeneDaten()), true);
      assert.notStrictEqual(await H.evaluate(() => data.kuehe.anz), 77);
    });

    await pruefe("Handy (Spiegel) → Fressmenge zeigt „Stand vom Tablet ansehen“; antippen → zeigt den Stand vom Tablet, Hinweisleiste", async () => {
      await H.evaluate(() => showTab("fressmenge"));
      await H.waitForSelector("#fm-testdaten .fm-tablet-ansehen", { timeout: 20000 });
      await Promise.all([H.waitForNavigation(), H.click("#fm-testdaten .fm-tablet-ansehen")]);
      await zugang.warteAufApp(H, "emulator", true);
      const r = await H.evaluate(() => ({ anz: data.kuehe.anz, name: globalCfg.kueheName, tablet: testTabletAnsehen(), nur: fmNurAnsehen(), status: document.getElementById("sync-status").textContent,
        hinweis: document.getElementById("testversion-hinweis").textContent, hist: historyData.length }));
      assert(r.anz === 77 && r.name === "Kühe Tablet" && r.tablet && r.nur && r.status.includes("Stand vom Tablet"), JSON.stringify(r));
      assert(/zeigt den Stand vom Tablet \(zuletzt \d\d\.\d\d\. \d\d:\d\d\)\. Eintragen nur auf dem Tablet\./.test(r.hinweis), r.hinweis);
      await H.evaluate(() => showTab("calc"));
      await H.screenshot({ path: path.join(BILDER, "tablet-ansehen-handy.png") });
      await H.setViewportSize({ width: 1100, height: 900 });
      await H.screenshot({ path: path.join(BILDER, "tablet-ansehen.png") });
      await H.setViewportSize({ width: 412, height: 839 });
    });

    await pruefe("Handy: Speichern ändert nichts (Gerät, Betrieb, Kopie), Hinweisleiste wird rot; nichts wird hochgeladen", async () => {
      // Tablet kurz zu (sonst lädt es selbst nach) – geprüft wird, dass das HANDY nichts schreibt
      await T.goto("about:blank");
      kopieVorher = await rohSammlung(`test/${bid}/kopie`);
      const fmVorher = await rohSammlung(`test/${bid}/daten`);
      await H.click("#calc .category .cat-body input");   // Bedienung (für die rote Leiste)
      const r = await H.evaluate(() => { data.kuehe.anz = 5; save(); saveGlobal(); lagerData.agf.bestand += 99; saveLagerStorage(); fmCfg.an = !fmCfg.an; fmCfgMerken(); fmCfg.an = !fmCfg.an;
        fmKopieAnstossen(true); return { futter: JSON.parse(localStorage.getItem("futter")).kuehe.anz, farbe: document.getElementById("testversion-hinweis").style.background }; });
      await H.evaluate(() => document.activeElement && document.activeElement.blur());
      assert.strictEqual(r.futter, 77, "Gerätespeicher geändert");
      assert(r.farbe.includes("196") || r.farbe.includes("c40000"), "Leiste nicht rot: " + r.farbe);
      await H.waitForTimeout(12000);
      assert.strictEqual(await rohSammlung(`test/${bid}/kopie`), kopieVorher, "Kopie vom Tablet verändert!");
      assert.strictEqual(await rohSammlung(`test/${bid}/daten`), fmVorher, "Fressmenge-Einstellungen verändert!");
      await H.reload(); await zugang.warteAufApp(H, "emulator", true);
      assert.strictEqual(await H.evaluate(() => data.kuehe.anz), 77);
    });

    await pruefe("Tablet ändert (Kühe 66) → Handy zieht nach (nur geänderte Einträge, neu gezeichnet)", async () => {
      await T.goto(TV); await zugang.warteAufApp(T, "emulator", true);
      await T.evaluate(() => { data.kuehe.anz = 66; save(); });
      await hochladen(T, bid);
      await H.evaluate(() => { testTabletZuletzt = 0; });   // im Test nicht eine Minute warten
      await warteWert(H, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 66);
      await warteWert(H, () => data.kuehe.anz, 66);
      assert.strictEqual(await H.evaluate(() => testTabletAnsehen()), true);
      assert.strictEqual(await rohSammlung(`test/${bid}/kopie`) !== kopieVorher, true);
    });

    await pruefe("„Zurück zum Spiegel“ → Handy zeigt wieder die echten Daten", async () => {
      await Promise.all([H.waitForNavigation(), H.click("#testversion-hinweis button")]);
      await zugang.warteAufApp(H, "emulator", true);
      assert.strictEqual(await H.evaluate(() => testTabletAnsehen() || testEigeneDaten()), false);
      const echt = await A.evaluate(() => data.kuehe.anz);
      await warteWert(H, () => data.kuehe.anz, echt, 20000);
      assert.strictEqual(await H.evaluate(() => globalCfg.kueheName === "Kühe Tablet"), false);
    });

    // Gemeinsam mit dem Tablet (Wunsch Fritz 22.12.2026): zweites Handy übernimmt den Stand und darf ändern, beide Richtungen
    const H2 = await neueSeite({ ...devices["Pixel 7"] });
    const anzIn = p => p.evaluate(() => JSON.parse(localStorage.getItem("futter")).kuehe.anz);
    await pruefe("Handy 2 schließt sich beim Öffnen von selbst an (1 zu 1 wie das Tablet) → hat den Stand vom Tablet (66) und darf speichern", async () => {
      await perPin(H2, bid);
      await warteWert(H2, () => testEigeneDaten(), true, 60000);
      await zugang.warteAufApp(H2, "emulator", true);
      const r = await H2.evaluate(() => ({ anz: data.kuehe.anz, name: globalCfg.kueheName, eigen: testEigeneDaten(), ansehen: testTabletAnsehen(), nur: fmNurAnsehen(),
        status: document.getElementById("sync-status").textContent, hist: historyData.length }));
      assert(r.anz === 66 && r.name === "Kühe Tablet" && r.eigen && !r.ansehen && !r.nur && r.status === "📱 Testdaten" && r.hist > 10, JSON.stringify(r));
    });

    await pruefe("Handy 2 ändert (Kühe 55) → Tablet übernimmt; Tablet ändert (44) → Handy 2 übernimmt", async () => {
      await H2.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await H2.evaluate(() => { data.kuehe.anz = 55; save(); fmKopieAnstossen(true); });
      await warteWert(T, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 55);
      await zugang.warteAufApp(T, "emulator", true);
      await warteWert(T, () => data.kuehe.anz, 55);
      await T.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await T.evaluate(() => { data.kuehe.anz = 44; save(); fmKopieAnstossen(true); });
      await warteWert(H2, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 44);
      await zugang.warteAufApp(H2, "emulator", true);
      await warteWert(H2, () => data.kuehe.anz, 44);
    });

    await pruefe("Tablet war zu, Handy 2 ändert (33) → Tablet öffnet: übernimmt 33 und überschreibt es nicht mit seinem alten Stand", async () => {
      await T.goto("about:blank");
      await H2.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await H2.evaluate(() => { data.kuehe.anz = 33; save(); fmKopieAnstossen(true); });
      await warteWert(H2, () => { const s = kopieHochgeladen(); return s.futter === kopieHash(localStorage.getItem("futter")); }, true, 30000);
      await T.goto(TV); await zugang.warteAufApp(T, "emulator", true);
      await warteWert(T, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 33);
      await zugang.warteAufApp(T, "emulator", true);
      await T.waitForTimeout(15000);
      assert.strictEqual(await anzIn(T), 33); assert.strictEqual(await anzIn(H2), 33);
      const k = await rohDok(`test/${bid}/kopie/k_futter`);
      assert.strictEqual(JSON.parse(k.fields.wert.stringValue).kuehe.anz, 33, "Kopie im Betrieb überschrieben");
    });

    await pruefe("Noch nicht hochgeladene Änderung bleibt (Handy 2 offline: 22, Tablet: 11) → nach dem Wiederverbinden gilt 22 überall; Bereich bleibt je Gerät", async () => {
      await H2.context().setOffline(true);
      await H2.evaluate(() => { data.kuehe.anz = 22; save(); localStorage.setItem("bereich", "bullen"); });
      await T.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await T.evaluate(() => { data.kuehe.anz = 11; save(); fmKopieAnstossen(true); });
      await warteWert(T, () => { const s = kopieHochgeladen(); return s.futter === kopieHash(localStorage.getItem("futter")); }, true, 30000);
      await H2.waitForTimeout(3000);
      assert.strictEqual(await anzIn(H2), 22, "offline-Änderung überschrieben");
      await H2.context().setOffline(false);
      await H2.evaluate(() => fmKopieAnstossen(true));
      await warteWert(T, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 22);
      await zugang.warteAufApp(T, "emulator", true);
      assert.strictEqual(await T.evaluate(() => localStorage.getItem("bereich")), null, "Bereich vom Handy übernommen");
      await H2.evaluate(() => localStorage.removeItem("bereich"));
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nTABLET-TEST ROT (${fehler} Fehler)` : "\nTABLET-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
