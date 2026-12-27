// R21 (27.12.2026): Zwei Änderungen kurz hintereinander, die Antwort des Betriebs auf die erste kommt erst nach der zweiten an. Früher nahm dieser
// ältere Stand die zweite Eingabe zurück (neuer Bullen-Bereich, gleich die erste Ration eingetragen: Wasser fiel in etwa jedem zehnten Lauf auf 0).
// Der Ablauf wird darum mehrfach gleichzeitig und mit gebremstem Prozessor wiederholt.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/spaeter-stand.js"
const path = require("path"), { chromium } = require("playwright"), { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5166, RUNDEN = +process.env.RUNDEN || 4, GLEICH = +process.env.GLEICH || 5;
(async () => {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let rot = 0, gruen = 0;
  const lauf = async nr => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
    await context.route(/open-meteo|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "{}" }));
    const page = await context.newPage(); const spur = []; page.on("dialog", d => { spur.push("DIALOG " + d.message().slice(0, 80)); d.accept(); }); page.on("pageerror", e => spur.push("FEHLER " + e.message));
    page.on("console", m => { if (m.text().startsWith("SPUR")) spur.push(m.text()); });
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
      await page.evaluate(() => { fmHauptschalter(true); einfOffen = null; einfMerken("bullen"); einfBauen(); data.bullen.anz = 70; data.bullen.collapsed = false; data.bullen.items = [{ name: "Maissilage", kg: 16 }, { name: "Grassilage", kg: 4 }, { name: "Rapsschrot", kg: 1.5 }, { type: "wasser", kg: 3 }]; save(); buildCalc(); });
      const soll = await mengen();
      await page.waitForTimeout([0, 100, 420, 900, 2500][nr % 5]);
      if (nr % 2) { await page.evaluate(() => { data.bullen.items[0].kg = 16.8; data.bullen.items[3].kg = 2; save(); }); }
      const erwartet = nr % 2 ? await mengen() : soll;
      if (nr % 3) await page.evaluate(() => cloudSyncFertig());
      const dok = () => page.evaluate(async () => { const d = await datenDok("futter").get(); const x = d.data() || {}; return JSON.stringify({ items: ((x.inhalt || {}).bullen || {}).items, gesetzt: Object.fromEntries(Object.entries(x.gesetzt || {}).filter(([k]) => k.startsWith("bullen"))) }); });
      const vorher = await dok(); await wechseln("milch"); await wechseln("bullen"); const da = await mengen();
      if (da !== erwartet) { rot++; console.log(`✘ Lauf ${nr}: erwartet „${erwartet}“, da „${da}“\n  Dok vorher ${vorher}\n  Dok jetzt ${await dok()}\n  Gerät ${await page.evaluate(() => JSON.stringify([localStorage.getItem("neueWerte"), localStorage.getItem("nochOffen")]))}\n  ${spur.slice(-40).join("\n  ")}`); } else gruen++;
    } catch (e) { rot++; console.log("✘ ABBRUCH " + nr + " " + e.message.split("\n")[0]); }
    await context.close();
  };
  for (let r = 0; r < RUNDEN; r++) { await Promise.all([...Array(GLEICH).keys()].map(i => lauf(r * GLEICH + i))); console.log(`nach Runde ${r + 1}: gruen ${gruen}, rot ${rot}`); }
  await browser.close(); server.close(); console.log(rot ? `SPAETER-STAND-TEST ROT (${rot} Fehler)` : `✔ ${gruen} Läufe: Ration vollständig\nSPAETER-STAND-TEST GRÜN`); process.exit(rot ? 1 : 0);
})();
