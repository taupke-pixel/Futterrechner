// R22 (27.12.2026): Bullen-Lager getrennt und gleich wieder gemeinsam. Die gelöschte Einstellung trug sich früher von selbst wieder ein (sah aus wie
// ein Rückdreher durch ein altes Gerät): Das Lager sprang auf „getrennt“ zurück. Geprüft: ein Neuladen, Lager gemeinsam, Bestand + 500, kein Hinweis.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/lager-zusammen.js"
const path = require("path"), { chromium } = require("playwright"), { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5167, RUNDEN = +process.env.RUNDEN || 2, GLEICH = +process.env.GLEICH || 5;
(async () => {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let rot = 0, gruen = 0;
  const lauf = async nr => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
    await context.route(/open-meteo|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "{}" }));
    const page = await context.newPage(); const spur = []; page.on("dialog", d => { spur.push("DIALOG " + d.message().slice(0, 80)); d.accept(); }); page.on("pageerror", e => spur.push("FEHLER " + e.message));
    page.on("console", m => { if (m.text().startsWith("SPUR") && !/^SPUR \d/.test(m.text())) spur.push(m.text()); });
    try {
      await zugang.vorbereiten(context, page, "emulator");
      await context.addInitScript(() => { let v = ""; setInterval(() => { try { const w = BEREICH + " aktiv=" + cloud.aktiv + " server=" + !!cloud.vomServer.futter + " unklar=" + !!cloud.unklar.futter + " offen=" + !!cloud.offen.futter + " " + data.bullen.items.filter(i => i.type === "wasser" || i.kg > 0).map(i => (i.type || i.name.slice(0, 4)) + i.kg).join(","); if (w !== v) { v = w; console.log("SPUR " + Math.round(performance.now()) + " " + w); } } catch (e) { } }, 3); });
      const cdp = await context.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 + nr % 5 });
      const bereit = () => page.waitForFunction(() => typeof cloud !== "undefined" && cloud.aktiv && document.querySelector("html:not(.laedt) #calc .category") && typeof fmSync !== "undefined" && !fmSync.erst && !!fmSync.stand, null, { timeout: 90000 });
      const wechseln = async z => { await Promise.all([page.waitForEvent("load", { timeout: 90000 }), page.evaluate(x => { bereichWechseln(x); }, z)]); await zugang.warteAufApp(page, "emulator", true); await bereit(); };
      const mengen = () => page.evaluate(() => data.bullen.items.filter(i => i.kg > 0).map(i => (i.name || i.type) + i.kg).join(" "));
      await page.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(page, "emulator"); await page.waitForFunction(() => cloud.aktiv);
      await page.evaluate(() => { fmHauptschalter(true); einfOffen = null; einfMerken("milch"); einfBauen(); }); await bereit();
      await page.evaluate(() => { data.kuehe.anz = 50; data.kuehe.items = [{ name: "Maissilage", kg: 28 }, { type: "wasser", kg: 2 }]; save(); }); await page.evaluate(() => cloudSyncFertig());
      await wechseln("bullen");
      await page.evaluate(() => { fmHauptschalter(true); einfOffen = null; einfMerken("bullen"); einfBauen(); showTab("settings"); });
      await page.evaluate(() => cloudSyncFertig()); page.on("load", () => spur.push("LOAD"));
      const vor = await page.evaluate(() => lagerData.agf.bestand);
      await Promise.all([page.waitForEvent("load", { timeout: 90000 }), page.evaluate(() => { bmLagerUmstellen(true); })]); await zugang.warteAufApp(page, "emulator", true); await bereit();
      await page.evaluate(() => { lagerData.agf.bestand = 500; saveLagerStorage(); globalCfg.lagerStart = BEREICH_LAGER; saveGlobal(); }); await page.evaluate(() => cloudSyncFertig());
      spur.length = 0; await Promise.all([page.waitForEvent("load", { timeout: 90000 }), page.evaluate(() => { bmLagerUmstellen(false); })]); await zugang.warteAufApp(page, "emulator", true); await bereit();
      await page.waitForTimeout(4000); await bereit(); const r = await page.evaluate(() => [BEREICH_LAGER, lagerData.agf.bestand, localStorage.getItem("bereichLagerZusammen") || neueWerteOffen().length || 0]), l = spur.filter(x => x === "LOAD").length;
      if (l !== 1 || r[0] !== "" || r[1] !== vor + 500 || r[2]) { rot++; console.log("✘ Lauf " + nr + " Ladevorgänge " + l + " " + JSON.stringify(r) + "\n  " + spur.filter(x => !/^SPUR \d/.test(x)).join("\n  ")); } else gruen++;
    } catch (e) { rot++; console.log("✘ ABBRUCH " + nr + " " + e.message.split("\n")[0]); }
    await context.close();
  };
  for (let r = 0; r < RUNDEN; r++) { await Promise.all([...Array(GLEICH).keys()].map(i => lauf(r * GLEICH + i))); console.log(`nach Runde ${r + 1}: gruen ${gruen}, rot ${rot}`); }
  await browser.close(); server.close(); console.log(rot ? `LAGER-ZUSAMMEN-TEST ROT (${rot} Fehler)` : `✔ ${gruen} Läufe: gemeinsam, Bestand stimmt, kein falscher Hinweis\nLAGER-ZUSAMMEN-TEST GRÜN`); process.exit(rot ? 1 : 0);
})();
