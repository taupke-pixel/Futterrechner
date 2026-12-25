// Test Paket 8 (Fritz 25.12.2026): E2 Backup von selbst jede Woche mit „Stand von … zurückholen“, E4 Bestelltag in den Kalender.
// Beides nur bei eingeschalteter Fressmenge. Dazu: Bullen-Teil eines Backups löscht bei gemeinsamem Lager keine Lieferungen.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/sicherung.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5139;
const BILDER = path.join(__dirname, ".tmp", "bilder");
const TAG = 86400000;

async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 12).join("\n   ")); }
  };
  const meldungen = [], antwort = { ja: true };
  const geraet = async android => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 360, height: 780 }, acceptDownloads: true,
      ...(android ? { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" } : {}) });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
    await context.route(/calendar\.google\.com/, r => r.fulfill({ status: 200, contentType: "text/html", body: "Kalender" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); antwort.ja ? d.accept() : d.dismiss(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    return page;
  };
  const bis = (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms });
  const staende = p => p.evaluate(async () => { await sicherListeHolen(); return sicherListe.map(x => [x.art, x.bereich, Math.round((Date.now() - x.zeit) / 86400000)]); });
  // alle Stände im Gerät um Tage älter machen (statt eine Woche zu warten)
  const aelter = (p, tage) => p.evaluate(async ms => { await sicherTun("readwrite", st => { st.openCursor().onsuccess = e => { const c = e.target.result; if (c) { c.update({ ...c.value, zeit: c.value.zeit - ms }); c.continue(); } }; }); await sicherListeHolen(); }, tage * TAG);
  const knoepfe = p => p.evaluate(() => [...document.querySelectorAll("#sicherungen button")].map(b => b.textContent));

  try {
    const A = await geraet(true);
    await zugang.warteAufApp(A, "emulator"); await bis(A, () => cloud.aktiv);
    await A.evaluate(() => {
      const heute = n => { const d = new Date(Date.now() - n * 86400000); return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }); };
      data.kuehe.items[0].name = "Mais"; data.kuehe.items[0].kg = 20; data.kuehe.anz = 50; globalCfg.agfName = "AGF"; globalCfg.mlfName = "MLF";
      historyData = [1, 2, 3].map(n => ({ id: Date.now() - n, datum: heute(n), kategorie: "kuehe", tiere: 50, gesamt: 1100, agf: 50, mlf: 50, wasser: 0, items: [] }));
      lagerData.agf.bestand = 1500; lagerData.mlf.bestand = 60; lagerData.agf.lieferzeit = 2;
      lieferungen = [{ id: "l1", produkt: "agf", datum: heute(5), menge: 1500 }];
      saveGlobal(); save(); saveHistoryStorage(); saveLagerStorage(); saveLieferungen(); buildCalc(); buildHistory();
    });
    await A.evaluate(() => cloudSyncFertig());

    await pruefe("Fressmenge aus: nichts gesichert, keine Liste, kein Kalender-Knopf", async () => {
      await A.evaluate(async () => { if (fmAn()) fmHauptschalter(false); await sicherTakt(); showTab("history"); buildHistory(); });
      assert.strictEqual(await A.evaluate(() => sicherBereit()), false);
      assert.deepStrictEqual(await staende(A), []);
      assert.strictEqual(await A.evaluate(() => document.querySelectorAll("#sicherungen, .kalender-knopf").length), 0);
    });

    await pruefe("Fressmenge an: gleich eine Sicherung, danach erst nach 7 Tagen die nächste", async () => {
      await A.evaluate(async () => { fmHauptschalter(true); fmWetterHolen = async () => { }; fmStallzahlenHolen = async () => { }; einfOffen = null; einfMerken("milch"); einfBauen(); await sicherTakt(); await sicherTakt(); showTab("history"); buildHistory(); });
      assert.deepStrictEqual(await staende(A), [["woche", "milch", 0]]);
      assert.strictEqual((await knoepfe(A)).length, 1);
      await aelter(A, 6); await A.evaluate(() => sicherTakt()); assert.strictEqual((await staende(A)).length, 1, "nach 6 Tagen schon wieder");
      await aelter(A, 1.1); await A.evaluate(() => sicherTakt()); assert.deepStrictEqual((await staende(A)).map(x => x[2]), [0, 7]);
    });

    let B;
    await pruefe("Stand zurückholen: eine Frage, alles wie damals – auch auf dem zweiten Gerät; der Stand von jetzt ist vorher gesichert", async () => {
      B = await geraet(false); const uid = await zugang.warteAufUid(B);
      await zugang.geraetEintragenOeffentlich(await A.evaluate(() => betriebId), uid, "Gerät B");
      await B.reload(); await zugang.warteAufApp(B, "emulator", true); await bis(B, () => cloud.aktiv);
      const vorher = await A.evaluate(() => JSON.stringify([data.kuehe, historyData.length, lagerData.agf.bestand, lieferungen.length, globalCfg.agfName]));
      await A.evaluate(() => { data.kuehe.anz = 12; data.kuehe.items[0].kg = 3; globalCfg.agfName = "Falsch"; historyData = historyData.slice(0, 1); lagerData.agf.bestand = 7; lieferungen = []; fmCfg.agbTest = 1;
        saveGlobal(); save(); saveHistoryStorage(); saveLagerStorage(); saveLieferungen(); buildHistory(); });
      await A.evaluate(() => cloudSyncFertig()); await bis(B, () => data.kuehe.anz === 12 && lagerData.agf.bestand === 7 && historyData.length === 1);
      const n = meldungen.length;
      await A.locator("#sicherungen button").first().click();
      await bis(A, () => data.kuehe.anz === 50 && globalCfg.agfName === "AGF");
      assert.strictEqual(await A.evaluate(() => JSON.stringify([data.kuehe, historyData.length, lagerData.agf.bestand, lieferungen.length, globalCfg.agfName])), vorher);
      assert.deepStrictEqual(meldungen.slice(n).map(m => m.split("\n")[0].replace(/Stand von .* zurück/, "Stand von … zurück")), ["Stand von … zurückholen?", "Der alte Stand ist wieder da."]);
      await A.evaluate(() => cloudSyncFertig());
      await bis(B, () => data.kuehe.anz === 50 && data.kuehe.items[0].kg === 20 && historyData.length === 3 && Math.abs(lagerData.agf.bestand - 1500) < 1e-6 && lieferungen.length === 1 && globalCfg.agfName === "AGF");
      assert.deepStrictEqual((await staende(A)).map(x => x[0]), ["vorher", "woche", "woche"]);
      assert(/, \d\d:\d\d Uhr zurückholen/.test((await knoepfe(A))[0]), (await knoepfe(A)).join(" | "));
    });

    await pruefe("„Vorher“-Stand holt das Zurückholen selbst wieder zurück; Abbrechen ändert nichts", async () => {
      antwort.ja = false; await A.locator("#sicherungen button").first().click(); await A.waitForTimeout(400); antwort.ja = true;
      assert.strictEqual(await A.evaluate(() => data.kuehe.anz), 50); assert.strictEqual((await staende(A)).length, 3);
      await A.locator("#sicherungen button").first().click(); await bis(A, () => data.kuehe.anz === 12 && historyData.length === 1);
      await A.locator("#sicherungen button").nth(2).click(); await bis(A, () => data.kuehe.anz === 50 && historyData.length === 3);
    });

    await pruefe("Es bleiben höchstens 8 Wochen- und 3 Vorher-Stände; „ältere zeigen“", async () => {
      for (let i = 0; i < 9; i++) { await aelter(A, 7.01); await A.evaluate(() => sicherTakt()); }
      await A.evaluate(async () => { for (let i = 0; i < 3; i++) await sicherAblegen("vorher"); });
      const l = await staende(A); assert.strictEqual(l.filter(x => x[0] === "woche").length, 8); assert.strictEqual(l.filter(x => x[0] === "vorher").length, 3);
      assert.strictEqual((await knoepfe(A)).length, 4); await A.locator("#sicherungen button").last().click(); assert.strictEqual((await knoepfe(A)).length, 11);
      assert.strictEqual(await A.evaluate(() => sicherTun("readonly", (st, i, f) => { i.count().onsuccess = e => f(e.target.result); })), 11, "Inhalte alter Stände bleiben liegen");
      await A.evaluate(() => { sicherAlle = false; buildHistory(); });
    });

    await pruefe("Ohne Internet: Sicherung und Zurückholen gehen, später abgeglichen", async () => {
      await A.context().setOffline(true);
      await A.evaluate(async () => { data.kuehe.anz = 33; save(); await sicherAblegen("vorher"); });
      await A.evaluate(() => { data.kuehe.anz = 34; save(); buildHistory(); });
      await A.locator("#sicherungen button").first().click(); await bis(A, () => data.kuehe.anz === 33);
      await A.context().setOffline(false); await A.evaluate(() => cloudSyncFertig()); await bis(B, () => data.kuehe.anz === 33);
    });

    await pruefe("Kalender auf Android: fertiger Termin am richtigen Tag um 7 Uhr", async () => {
      await A.evaluate(() => { lagerData.agf.bestand = 1500; saveLagerStorage(); buildHistory(); });
      const soll = await A.evaluate(() => { const d = getBestellDatum("agf"), z = n => String(n).padStart(2, "0"); return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()); });
      const knopf = A.locator(".kalender-knopf"); assert.strictEqual(await knopf.count(), 1, "nur für Futter mit Termin, der noch nicht vorbei ist");
      const auf = A.context().waitForEvent("page"); await knopf.click(); const k = await auf; await k.waitForLoadState();
      const u = new URL(k.url()); await k.close();
      assert.strictEqual(u.host, "calendar.google.com"); assert.strictEqual(u.searchParams.get("text"), "AGF bestellen"); assert.strictEqual(u.searchParams.get("dates"), `${soll}T070000/${soll}T073000`);
      assert(/^Reicht ungefähr bis \S+, \d\d\.\d\d\.\d{4}\.$/.test(u.searchParams.get("details")), u.searchParams.get("details"));
      await A.screenshot({ path: path.join(BILDER, "sich-1.png"), fullPage: true });
    });

    await pruefe("Kalender auf anderen Geräten: Kalender-Datei", async () => {
      await B.evaluate(() => { globalCfg.agfName = "AGF; 18,5"; showTab("history"); buildHistory(); });
      const dl = B.waitForEvent("download"); await B.locator(".kalender-knopf").first().click(); const d = await dl;
      assert.strictEqual(d.suggestedFilename(), "bestellen-agf.ics");
      const t = fs.readFileSync(await d.path(), "utf8");
      const soll = await B.evaluate(() => { const d = getBestellDatum("agf"), z = n => String(n).padStart(2, "0"); return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()); });
      assert(t.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n") && t.endsWith("END:VCALENDAR\r\n"), t);
      assert(t.includes(`DTSTART:${soll}T070000\r\n`) && t.includes("SUMMARY:AGF\\; 18\\,5 bestellen\r\n") && /DTSTAMP:\d{8}T\d{6}Z\r\n/.test(t), t);
    });

    await pruefe("Bullen-Teil ohne eigenes Lager laden: Lager und Lieferungen des Betriebs bleiben", async () => {
      const r = await B.evaluate(async () => {
        const vor = [lieferungen.length, lagerData.agf.bestand], teil = JSON.parse(JSON.stringify({ bereich: "bullen", data, globalCfg, historyData, zusatz: {} }));
        _importBackupVorBereiche({ target: { files: [bmAlsDatei(teil)] } }); await new Promise(f => setTimeout(f, 600));
        return [vor, [lieferungen.length, lagerData.agf.bestand]];
      });
      assert.deepStrictEqual(r[1], r[0]); assert.strictEqual(r[0][0], 1);
    });

    await pruefe("Gerät aus dem Betrieb entfernt: Sicherungen auf dem Gerät weg", async () => {
      const da = await B.evaluate(async () => { await sicherAblegen("woche"); return (await indexedDB.databases()).some(d => d.name === SICHER_NAME); }); assert(da);
      await B.evaluate(() => betriebDatenWeg()); await B.waitForTimeout(500);
      assert.strictEqual(await B.evaluate(async () => (await indexedDB.databases()).some(d => d.name === SICHER_NAME)), false);
    });

    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `SICHERUNG-TEST ROT (${fehler} Fehler)` : "SICHERUNG-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
