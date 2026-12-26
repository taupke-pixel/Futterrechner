// Backup in der Testversion mit eigenen Daten (Fund 26.12.2026): beide Bereiche kommen aus dem Speicher des Geräts, nie aus dem Betrieb der
// normalen App. Geprüft in beide Richtungen, mit gemeinsamem und getrenntem Lager, und zurückgespielt.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/testversion-backup.js"
const path = require("path"), fs = require("fs"), assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const PORT = 5150, TMP = path.join(__dirname, ".tmp");

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0;
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 5).join("\n   ")); } };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" }), page = await context.newPage(), seitenfehler = [];
  await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" }));
  page.on("dialog", d => d.accept()); page.on("pageerror", e => seitenfehler.push(e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const fertig = () => zugang.warteAufApp(page, "emulator", true);
  const backup = async name => { const dl = page.waitForEvent("download", { timeout: 30000 }); await page.evaluate(() => { exportBackup(); }); const f = path.join(TMP, name); await (await dl).saveAs(f); return JSON.parse(fs.readFileSync(f, "utf8")); };
  const wechseln = async b => { await Promise.all([page.waitForEvent("load", { timeout: 45000 }), page.evaluate(x => { bereichWechseln(x); }, b)]); await fertig(); await page.waitForFunction(x => BEREICH === x, b); await page.waitForTimeout(800); };
  try {
    await pruefe("Normale App hat andere Zahlen; Testversion mit eigenen Daten und Bullen-Bereich eingerichtet", async () => {
      await page.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(page, "emulator"); await page.waitForFunction(() => cloud.aktiv);
      await page.evaluate(async () => { data.kuehe.anz = 11; globalCfg.kueheName = "Normale App"; lagerData.agf.bestand = 1; save(); saveGlobal(); saveLagerStorage(); await cloudSyncFertig(); });
      const gemerkt = await page.evaluate(() => betriebId);
      await page.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
      await zugang.warteAufUid(page); await page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(gemerkt, await page.evaluate(() => geraeteUid), "Testversion"); await page.reload(); await fertig(); await page.waitForFunction(() => cloud.aktiv && data.kuehe.anz === 11, null, { timeout: 30000 });
      await Promise.all([page.waitForEvent("load"), page.evaluate(() => { testDatenKopieren(); })]); await fertig(); await page.waitForFunction(() => testEigeneDaten());
      await page.evaluate(() => { fmHauptschalter(true); data.kuehe.anz = 58; globalCfg.kueheName = "Testkühe"; lagerData.agf.bestand = 700; save(); saveGlobal(); saveLagerStorage(); });
      await wechseln("bullen");
      await page.evaluate(() => { data.bullen.items = [{ name: "Mais", kg: 9 }]; data.bullen.anz = 70; globalCfg.kueheName = "Endmast"; save(); saveGlobal(); data.bullen.collapsed = false; buildCalc(); saveHistory("bullen"); });
    });
    await pruefe("Bullen offen: oben die Milchvieh-Zahlen der Testversion (nicht die der normalen App), dazu der Bullen-Bereich", async () => {
      const b = await backup("tv-bullen.json");
      assert.strictEqual(b.data.kuehe.anz, 58); assert.strictEqual(b.globalCfg.kueheName, "Testkühe"); assert.strictEqual(b.lagerData.agf.bestand, 700);
      assert.strictEqual(b.bereichBullen.data.bullen.anz, 70); assert.strictEqual(b.bereichBullen.historyData.length, 1); assert(b.zusatz.fressmenge.an, "Fressmenge-Einrichtung fehlt");
    });
    await pruefe("Bullen mit eigenem Lager: beide Lager stehen getrennt im Backup", async () => {
      await Promise.all([page.waitForEvent("load", { timeout: 45000 }), page.evaluate(() => { bmLagerUmstellen(true); })]); await fertig(); await page.waitForFunction(() => bereichLagerGetrennt());
      await page.evaluate(() => { lagerData.agf.bestand = 123; saveLagerStorage(); });
      const b = await backup("tv-getrennt.json"); assert.strictEqual(b.lagerData.agf.bestand, 700); assert.strictEqual(b.bereichBullen.lagerData.agf.bestand, 123);
    });
    await pruefe("Milchvieh offen: der Bullen-Bereich ist mit drin (auch sein eigenes Lager)", async () => {
      await wechseln("milch"); const b = await backup("tv-milch.json");
      assert.strictEqual(b.data.kuehe.anz, 58); assert(b.bereichBullen, "Bullen-Bereich fehlt im Backup"); assert.strictEqual(b.bereichBullen.data.bullen.anz, 70); assert.strictEqual(b.bereichBullen.lagerData.agf.bestand, 123); assert.strictEqual(b.bereichBullen.globalCfg.kueheName, "Endmast");
    });
    await pruefe("Backup laden: Milchvieh sofort, Bullen beim nächsten Öffnen – beides wieder da", async () => {
      await page.evaluate(() => { data.kuehe.anz = 5; save(); }); await page.setInputFiles("#backupFile", path.join(TMP, "tv-milch.json")); await page.waitForFunction(() => data.kuehe.anz === 58, null, { timeout: 20000 });
      await page.waitForFunction(() => !!localStorage.getItem("bereichImport"), null, { timeout: 10000 });
      await page.evaluate(() => { const f = JSON.parse(bereichRoh("futter~bullen")); f.bullen.anz = 3; bereichRohSetzen("futter~bullen", JSON.stringify(f)); });
      await wechseln("bullen"); await page.waitForFunction(() => data.bullen.anz === 70 && historyData.length === 1, null, { timeout: 20000 }); assert.strictEqual(await page.evaluate(() => lagerData.agf.bestand), 123);
    });
    await pruefe("Altes Backup (ohne das dritte Futter): Name „Wasser“ ist gleich da, nirgends steht undefined", async () => {
      const alt = require("./szenarien")[0].backup; assert(!("wasserName" in alt.globalCfg)); const f = path.join(TMP, "tv-alt.json"); fs.writeFileSync(f, JSON.stringify(alt));
      await wechseln("milch"); await page.setInputFiles("#backupFile", f); await page.waitForFunction(() => data.kuehe.anz === 119 || historyData.some(e => e.id === "t0001abcde"), null, { timeout: 20000 });
      const da = await page.evaluate(() => { showTab("history"); buildHistory(); buildSettings(); buildCalc(); return [globalCfg.wasserName, ["history", "settings", "calc"].filter(x => /undefined/.test(document.getElementById(x).innerHTML)).join()]; }); assert.deepStrictEqual(da, ["Wasser", ""]);
    });
    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(seitenfehler, []));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `ROT (${fehler})` : "ALLES GRÜN"); process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
