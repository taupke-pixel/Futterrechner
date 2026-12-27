// Test R17 (27.12.2026): „Rest-Zuschlag beim Mischen (Start)“ unter Erweitert geändert, während schon gefüttert wird.
// Früher: 60 Kühe +4 % (3120 kg), Start-Wert auf 8 %, dann „▼ 2,7 % weniger – übernehmen“ → 3160 kg (mehr!). Richtig: 3040 kg.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/startzuschlag.js"
const path = require("path"), assert = require("assert"); const { chromium } = require("playwright"); const { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5157;
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const meldungen = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 12).join("\n   ")); } };
  const betrieb = async () => {
    const context = await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin", viewport: { width: 400, height: 900 } }), p = await context.newPage(); p.on("dialog", d => d.accept()); p.on("pageerror", e => meldungen.push(e.message));
    await context.route(/api\.open-meteo\.com|herdenmanager/, r => r.fulfill({ status: 503, body: "" })); await zugang.vorbereiten(context, p, "emulator"); await p.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(p, "emulator"); await p.waitForFunction(() => cloud.aktiv && !fmSync.erst);
    await p.evaluate(() => { fmHauptschalter(true); data.kuehe.anz = 0; data.kuehe.items[0].name = "Mais"; data.kuehe.items[0].kg = 50; save(); fmCfg.eigeneStaelle = [{ id: "eigen_1", name: "Kuhstall", anzahl: 60, klasse: "laktierend" }]; fmGruppen().find(g => g.karte === "kuehe").staelle = ["eigen_1"]; fmSpeichern(); showTab("calc"); buildCalc(); });
    const f = p.locator("#calc .fm-tiere-feld").first(); await f.fill("60"); await f.blur(); await p.waitForTimeout(300);
    await p.evaluate(() => { const g = fmTagPlus(fmIso(new Date()), -1); historyData = [{ id: "a1", datum: g.split("-").reverse().join("."), kategorie: "kuehe", tiere: 62.4, gesamt: 3120, agf: 0, mlf: 0, futter: [{ name: "Mais", kg: 3120 }], zeit: g + "T09:00:00.000Z" }]; saveHistoryStorage(); restRation(); data.restRation.items[0].kg = 10; data.restbullen.anz = 20; data.restbullen.rest = 210; save(); saveRestBullenHistory(); buildCalc(); });
    return { context, p };
  };
  const lage = p => p.evaluate(() => ({ anz: data.kuehe.anz, kg: parseFloat(document.getElementById("total-kuehe").dataset.val), plakette: document.querySelector("#calc .fm-prozent").textContent, chip: (document.querySelector("#calc .fm-rest-chip") || {}).textContent || "" }));
  try {
    for (const [name, aendern] of [["Start-Wert nicht geändert", () => {}], ["Start-Wert von 4 auf 8 % geändert", () => fmWertSetzen("restZuschlag", { value: "8" })], ["Start-Wert auf 0 % geändert", () => fmWertSetzen("restZuschlag", { value: "0" })],
      ["Start-Wert 8 %, dann „Standard wiederherstellen“", () => { fmWertSetzen("restZuschlag", { value: "8" }); fmStandard(); }]]) await pruefe(name + ": Karte bleibt bei 3120 kg, „weniger“ macht weniger (3040 kg)", async () => {
      const { context, p } = await betrieb(); await p.evaluate(aendern); await p.evaluate(() => buildCalc());
      assert.deepStrictEqual(await lage(p), { anz: 62.4, kg: 3120, plakette: "+4 %", chip: "▼ 2,7 % weniger – übernehmen" });
      await p.locator("#calc .fm-rest-chip").first().click(); const l = await lage(p); assert.deepStrictEqual([l.anz, l.kg, l.plakette], [60.8, 3040, "+1,3 %"]); await context.close();
    });
    await pruefe("Mischung ohne Tiere bekommt den neuen Start-Wert", async () => {
      const { context, p } = await betrieb(); await p.evaluate(() => { data.kuehe.anz = 0; delete fmGruppen().find(g => g.karte === "kuehe").zuschlag; save(); fmWertSetzen("restZuschlag", { value: "8" }); buildCalc(); });
      const f = p.locator("#calc .fm-tiere-feld").first(); await f.fill("50"); await f.blur(); await p.waitForTimeout(300); const l = await lage(p); assert.deepStrictEqual([l.anz, l.kg, l.plakette], [54, 2700, "+8 %"]); await context.close();
    });
    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `STARTZUSCHLAG ROT (${fehler})` : "STARTZUSCHLAG GRÜN"); process.exit(fehler ? 1 : 0);
}
main();
