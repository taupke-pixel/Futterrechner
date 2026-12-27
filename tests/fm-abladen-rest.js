// Test R18 (27.12.2026): „Anders abgeladen?“ bei einer Mischung mit Resten (Kühe) und zwei Ställen – vorher stand dort „Gerechnet: 0 kg“ und
//  „Übernehmen“ wurde abgelehnt. Jetzt dieselbe Menge wie in der grünen Zeile. Dazu: Reihenfolge ▲▼, Rücknahme, Gruppe ohne Reste unverändert.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fm-abladen-rest.js"
const path = require("path"), assert = require("assert"); const { chromium } = require("playwright"); const { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5159;
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const meldungen = [], dialoge = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 14).join("\n   ")); } };
  const context = await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin", viewport: { width: 390, height: 780 } }), p = await context.newPage();
  p.on("dialog", d => { dialoge.push(d.message()); d.accept(); }); p.on("pageerror", e => meldungen.push(e.message)); await context.route(/api\.open-meteo\.com|herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
  const zeilen = k => p.locator(`#calc .category:has(.cat-header.cat-${k}) .fm-abladen-zeile`), text = async k => (await zeilen(k).allTextContents()).map(t => t.replace(/\s+/g, " ").trim());
  const auf = async (k, stall) => { await zeilen(k).first().click(); await p.locator("#fm-anders .fm-anders-knopf").nth(stall).click(); await p.waitForSelector("#fm-anders-kg"); return (await p.locator("#fm-anders").textContent()).replace(/\s+/g, " "); };
  try {
    await zugang.vorbereiten(context, p, "emulator"); await p.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(p, "emulator"); await p.waitForFunction(() => cloud.aktiv && !fmSync.erst);
    await p.evaluate(() => {
      fmHauptschalter(true); globalCfg.kategorienAus = []; saveGlobal(); [["kuehe", 50], ["trocken", 20]].forEach(([k, kg]) => { data[k].items[0].name = "Mais"; data[k].items[0].kg = kg; });
      fmCfg.eigeneStaelle = [["eigen_1", "Kuhstall", 40, "laktierend"], ["eigen_2", "Laufstall", 20, "laktierend"], ["eigen_3", "Trocken A", 6, "trocken"], ["eigen_4", "Trocken B", 4, "trocken"]].map(x => ({ id: x[0], name: x[1], anzahl: x[2], klasse: x[3] }));
      [["kuehe", ["eigen_1", "eigen_2"], 60], ["trocken", ["eigen_3", "eigen_4"], 10]].forEach(([k, s, n]) => { const g = fmGruppeZuKarte(k); g.staelle = s; g.auswerten = true; g.hmBasis = n; if (g.art === "rest") g.zuschlag = 4; fmAnzAnwenden(k, n * (g.art === "rest" ? 1.04 : 1)); });
      fmSpeichern(); ["kuehe", "trocken"].forEach(k => { data[k].collapsed = false; }); save(); showTab("calc"); buildCalc();
    });
    await pruefe("Kühe, zwei Ställe: 62,4 × 50 = 3120 kg → Kuhstall 2080 kg, abladen bis 1040, Rest Laufstall 1040", async () => { const t = await text("kuehe"); assert(/Kuhstall abladen bis 1040 kg \(2080 kg/.test(t[0]), t[0]); assert(/Rest: Laufstall 1040 kg/.test(t[1]), t[1]); });
    await pruefe("„Anders abgeladen?“ zeigt dieselbe Menge wie die grüne Zeile (Kuhstall 2080, Laufstall 1040), nicht 0", async () => {
      assert(/Gerechnet: 2080 kg/.test(await auf("kuehe", 0))); await p.evaluate(() => fmAndersZu()); assert(/Gerechnet: 1040 kg/.test(await auf("kuehe", 1))); await p.evaluate(() => fmAndersZu());
    });
    await pruefe("2200 kg eintragen und übernehmen: keine Fehlermeldung, für den Laufstall bleiben 920 kg, Mischung und Tierzahl unverändert", async () => {
      const vor = await p.evaluate(() => [data.kuehe.anz, document.getElementById("total-kuehe").dataset.val, fmGruppen().find(g => g.karte === "kuehe").zuschlag]); await auf("kuehe", 0); await p.fill("#fm-anders-kg", "2200"); await p.locator("#fm-anders .save-btn").first().click(); await p.waitForTimeout(300);
      assert.deepStrictEqual(dialoge, []); const t = await text("kuehe"); assert(/abladen bis 920 kg \(2200 kg/.test(t[0]), t[0]); assert(/Laufstall 920 kg/.test(t[1]), t[1]);
      assert.deepStrictEqual(await p.evaluate(() => [data.kuehe.anz, document.getElementById("total-kuehe").dataset.val, fmGruppen().find(g => g.karte === "kuehe").zuschlag]), vor);
    });
    await pruefe("Reihenfolge: ▼ beim ersten Stall → Laufstall zuerst", async () => { await zeilen("kuehe").first().click(); await p.locator("#fm-anders .fm-runter").first().click(); await p.evaluate(() => fmAndersZu()); assert(/Laufstall abladen bis/.test((await text("kuehe"))[0]), (await text("kuehe"))[0]); });
    await pruefe("Ohne Reste und noch keine Schätzung (Trockensteher): „Gerechnet“ = grüne Zeile, nur „Übernehmen“ für heute, nichts wird gelernt", async () => {
      const kg = Number((/\((\d+) kg/.exec((await text("trocken"))[0]) || [])[1]); assert(kg > 0); assert((await auf("trocken", 0)).includes(`Gerechnet: ${kg} kg`)); assert.strictEqual(await p.locator("#fm-anders button", { hasText: "Ab jetzt so" }).count(), 0);
      await p.fill("#fm-anders-kg", "150"); await p.locator("#fm-anders .save-btn").first().click(); await p.waitForTimeout(300); assert.deepStrictEqual(dialoge, []); assert(/\(150 kg/.test((await text("trocken"))[0]), (await text("trocken"))[0]); assert(/ 50 kg/.test((await text("trocken"))[1]), (await text("trocken"))[1]);
      assert.deepStrictEqual(await p.evaluate(() => [Object.keys(fmCfg.lern || {}).length, (fmCfg.korrekturen || []).length]), [0, 0]);
    });
    await pruefe("Ohne Reste mit Schätzung: „Gerechnet“ = grüne Zeile der Karte (200 kg), nicht die Schätzung (240 kg, R20); „Ab jetzt so“ lernt wie bisher", async () => {
      const soll = await p.evaluate(() => { const g = fmGruppen().find(x => x.karte === "trocken"); delete fmTag(fmIso(new Date())).abladen; fmCfg.lern = { [g.id]: { faktor: 240 / fmGruppeBedarf(g).tm, seit: "2026-01-01", quelle: "start", std: FM_STANDARD_STAND } }; fmSpeichern(); buildCalc(); const s = fmGruppeMenge(g).kg, st = fmStallBedarf(fmPlatz(g.staelle[0])).tm / fmGruppeBedarf(g).tm; return [Math.round(s), Math.round(200 * st), fmLern(g).faktor]; });
      assert.strictEqual(soll[0], 240); assert((await auf("trocken", 0)).includes(`Gerechnet: ${soll[1]} kg`), await p.locator("#fm-anders").textContent()); await p.fill("#fm-anders-kg", String(soll[1] * 1.1)); await p.locator("#fm-anders .save-btn", { hasText: "Ab jetzt so" }).click(); await p.waitForTimeout(300);
      const neu = await p.evaluate(() => fmLern(fmGruppen().find(x => x.karte === "trocken")).faktor); assert(Math.abs(neu / soll[2] - 1.1) < .005, neu + " / " + soll[2]);
    });
    await pruefe("Keine Fehlermeldungen in der Seite", async () => assert.deepStrictEqual(meldungen, []));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `${fehler} Fehler` : "Alles grün"); process.exit(fehler ? 1 : 0);
}
main();
