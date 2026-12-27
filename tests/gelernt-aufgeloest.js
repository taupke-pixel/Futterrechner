// Test: Feld „Was die App gelernt hat“ aufgelöst (Freigabe Fritz 27.12.2026). Die Teile stehen jetzt dort, wo man sie braucht:
// Futter-Auswahl bei den Futtermitteln, Futter von draußen unter Regenzuschlag (auch wenn die App vorschlägt), Hitze unter Einstellungen › Regen und Hitze.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/gelernt-aufgeloest.js"
const path = require("path"), assert = require("assert"), fs = require("fs"); const { chromium } = require("playwright"); const { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5162, URL = `http://localhost:${PORT}/?emulator=1`;
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const meldungen = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); } };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 360, height: 760 } });
  await context.route(/open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
  const page = await context.newPage(); page.on("dialog", d => { meldungen.push(d.message()); d.accept(); }); page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  const bilder = path.join(__dirname, ".tmp"); fs.mkdirSync(bilder, { recursive: true });
  const passt = async was => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), was + " breiter als der Bildschirm");
  try {
    await zugang.vorbereiten(context, page, "emulator"); await page.goto(URL); await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter && !fmSync.erst && fmSync.vomServer);
    // wie bei Fritz: Namen der Ration und des Beraters verschieden, App schlägt den Regenzuschlag selbst vor
    await page.evaluate(() => {
      fmHauptschalter(true); einfOffen = null; einfMerken("milch");
      data.kuehe.items = [{ name: "Schnitt 5 ", kg: 14 }, { name: "Mais", kg: 18 }, { name: "Stroh", kg: 0.5 }, { name: "Viehsalz", kg: 0.05 }, { type: "wasser", kg: 3 }]; data.kuehe.anz = 60; save();
      const f = (ts, nel) => [{ ab: "2026-12-01", ts, nel, rp: 80, nxp: 60, rnb: 1, ca: 2, p: 1 }];
      fmCfg.komponenten = { "Gras 05-25/Dairy": f(35, 2.2), "Mais": f(33, 2.2), "Weizenstroh gehäckselt lang": f(86, 3) }; fmCfg.draussen = "Schnitt,Mais"; fmCfg.regenZuschlag = { lernen: true };
      fmCfg.regenLernen = { proben: [1, 2, 3, 4, 5].map(i => ({ d: fmTagPlus(fmIso(new Date()), -10 - i), mm: 10, nass: 1, p: 10, f: { "Schnitt 5": 5, "Mais": 10 } })) };
      fmTag(fmIso(new Date())).wetter = { tmax: 9, rh: 85, regen: 10 }; fmTag(fmTagPlus(fmIso(new Date()), -1)).wetter = { tmax: 9, rh: 85, regen: 0 }; data.kuehe.collapsed = false; fmSpeichern(); buildSettings(); buildCalc();
      fmZu.futtermittel = false; showTab("fressmenge");
    });
    const zeile = n => page.locator("#fm-rationen .fm-ts-zeile").filter({ has: page.getByLabel("Futter für " + n, { exact: true }) });
    await pruefe("Futtermittel: für jeden Namen ohne eigene Werte eine Auswahl (nicht für Mais, Salz, Wasser), auch wenn das Futter nicht draußen liegt", async () => {
      assert.deepStrictEqual(await page.locator("#fm-rationen .fm-ts-zeile span").allInnerTexts(), ["Schnitt 5 =", "Stroh ="]); assert(/ohne Werte/.test(await zeile("Schnitt 5").innerText()));
      assert(/Unter „Futtermittel“ auswählen/.test(await page.locator("#fm-ohne-werte").innerText())); await passt("Futtermittel"); await page.locator("#fm-rationen").screenshot({ path: path.join(bilder, "futter-gemeint.png") });
    });
    await pruefe("Auswählen: Werte gelten sofort in der Mischung, gelber Kasten geht weg; bleibt nach Neuladen; „auswählen“ nimmt es zurück", async () => {
      await zeile("Schnitt 5").locator("select").selectOption("Gras 05-25/Dairy"); assert(/TS 35 %/.test(await zeile("Schnitt 5").innerText())); assert.deepStrictEqual(await page.evaluate(() => [fmCfg.tsZuordnung["Schnitt 5 "], fmCfg.tsZuordnung["Schnitt 5"], fmTsFutter("Schnitt 5")]), ["Gras 05-25/Dairy", "Gras 05-25/Dairy", 35], "mit und ohne Leerzeichen am Ende");
      await zeile("Stroh").locator("select").selectOption("Weizenstroh gehäckselt lang"); assert.strictEqual(await page.locator("#fm-ohne-werte").count(), 0);
      const nel = await page.evaluate(() => fmRationVon("kuehe").total.nel); assert(Math.abs(nel - (14 * 2.2 + 18 * 2.2 + 0.5 * 3)) < 1e-6, nel); await passt("Futtermittel nach Auswahl");
      await page.evaluate(() => cloudSyncFertig()); await page.waitForTimeout(1500); await page.reload(); await zugang.warteAufApp(page, "emulator", true); await page.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter && fmSync.vomServer);
      await page.evaluate(() => { fmZu.futtermittel = false; showTab("fressmenge"); }); assert.strictEqual(await zeile("Schnitt 5").locator("select").inputValue(), "Gras 05-25/Dairy");
      await zeile("Stroh").locator("select").selectOption(""); assert.strictEqual(await page.locator("#fm-ohne-werte").count(), 1);
    });
    await pruefe("Erweitert: Feld ist weg; der Lernstand Hitze steht unter „Regen und Hitze“", async () => {
      await page.evaluate(() => { fmEinrichtungZu = false; fmErweitertZu = false; fmErwOffen = FM_ERW_GRUPPEN.find(x => /^Wetter/.test(x[0]))[0]; fmBauen(); }); const t = await page.locator("#fm-erweitert").innerText();
      assert(!/gelernt hat|Draußen vorgelagert/.test(t), t); assert(!/lernt noch/.test(t), t); const h = await page.evaluate(() => { const alt = fmCfg.hitzeZuschlag; fmCfg.hitzeZuschlag = { lernen: true }; const x = hzHtml(); if (alt) fmCfg.hitzeZuschlag = alt; else delete fmCfg.hitzeZuschlag; return x; }); assert(/lernt noch/.test(h), h); await passt("Erweitert");
    });
    const karte = n => page.locator(`#rz-inhalt .rz-karte[data-name="${n}"]`), prozent = () => page.evaluate(() => { const v = fmWetterVorschlag(); return v && v.art === "regen" ? data.kuehe.items.filter(v.passt).map(it => [fmSilageName(it), v.prozentFuer(it)]) : null; });
    await pruefe("Regenzuschlag, App schlägt vor: Futter von draußen sichtbar, eins dazunehmen geht, keine Prozent-Knöpfe", async () => {
      await page.evaluate(() => { fmTag(fmIso(new Date())).wetter = { tmax: 9, rh: 85, regen: 10 }; fmTag(fmTagPlus(fmIso(new Date()), -1)).wetter = { tmax: 9, rh: 85, regen: 0 }; });   // nach dem Neuladen nicht mehr da
      assert.deepStrictEqual(await prozent(), [["Schnitt 5", 5], ["Mais", 10]]); await page.evaluate(() => rzOeffnen());
      assert.deepStrictEqual(await page.locator("#rz-inhalt .rz-karte[data-name] b").allInnerTexts(), ["Schnitt 5", "Mais"]); assert.strictEqual(await page.locator("#rz-inhalt .rz-wert, #rz-inhalt .rz-schnell").count(), 0);
      await page.locator(".rz-dazu").selectOption("Stroh"); assert.strictEqual(await karte("Stroh").count(), 1); assert(await page.evaluate(() => fmDraussen(data.kuehe.items[2]))); await passt("Regenzuschlag"); await page.locator("#rz-inhalt").screenshot({ path: path.join(bilder, "regen-app-schlaegt-vor.png") });
    });
    await pruefe("„Aus“ gilt auch, wenn die App vorschlägt (Vorschlag im Rechner, nasse Reste, Text); an = wie vorher", async () => {
      await karte("Stroh").locator("input[type=checkbox]").evaluate(e => e.click()); await karte("Mais").locator("input[type=checkbox]").evaluate(e => e.click());
      assert.deepStrictEqual(await prozent(), [["Schnitt 5", 5]]); assert(!/Mais|Stroh/.test(await page.evaluate(() => fmRegenLernText()))); assert.strictEqual(await page.evaluate(() => fmRegenProzentAm(fmIso(new Date()), "Mais")), 0);
      await karte("Mais").locator("input[type=checkbox]").evaluate(e => e.click()); assert.deepStrictEqual(await prozent(), [["Schnitt 5", 5], ["Mais", 10]]);
    });
    await pruefe("Kein Futter eingetragen: keine Auswahl, kein Fehler", async () => { await page.evaluate(() => { fmCfg.komponenten = {}; showTab("fressmenge"); }); assert.strictEqual(await page.locator(".fm-ts-zeile").count(), 0); });
    await pruefe("Keine Seitenfehler", async () => { assert.deepStrictEqual(meldungen.filter(m => m.includes("SEITENFEHLER")), []); });
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `GELERNT-AUFGELÖST ROT (${fehler})` : "GELERNT-AUFGELÖST GRÜN"); process.exit(fehler ? 1 : 0);
}
main();
