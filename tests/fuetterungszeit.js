// Test Uhrzeit der letzten Fütterung im Kartenkopf (Wunsch Fritz 27.12.2026): steht neben dem Haken und bleibt am nächsten Tag stehen, bis die
// nächste Mischung gespeichert ist. Einzelne Karten, „zusammen mischen“ (Stall 1 · Stall 2), Restmischung, Bullen-Bereich, zweites Gerät,
// Uhrzeit in der History geändert, Eintrag gelöscht, Fressmenge aus = nichts davon, schmales Handy mit großer Schrift.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fuetterungszeit.js"
const path = require("path"), assert = require("assert"); const { chromium } = require("playwright"); const { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5155, URL = `http://localhost:${PORT}/?emulator=1`;
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0, antwort = null; const meldungen = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); } };
  const geraet = async (betrieb, zeit) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 375, height: 800 } });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
    const page = await context.newPage(); page.on("dialog", d => { meldungen.push(d.message()); d.type() === "prompt" && antwort !== null ? d.accept(antwort) : d.accept(); }); page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator"); await context.addInitScript(() => { window.rechnerUebersichtTestAus = false; });
    await page.clock.setFixedTime(new Date(zeit));
    await page.goto(URL);
    if (betrieb) { const uid = await zugang.warteAufUid(page); await zugang.geraetEintragenOeffentlich(betrieb, uid, "Zweites"); await page.reload(); await zugang.warteAufApp(page, "emulator", true); }
    else await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter && !fmSync.erst); return { context, page };
  };
  const zeiten = p => p.evaluate(() => { const r = {}; document.querySelectorAll("#calc > .category").forEach(c => { if (c.style.display === "none") return; const k = c.classList.contains("zusammen-karte") ? "zusammen" : (c.querySelector(".cat-header").className.match(/cat-(\w+)$/) || [])[1]; const z = c.querySelector(":scope > .cat-header .ru-zeit"), h = c.querySelector(":scope > .cat-header .ru-haken"); if (z || h) r[k] = (h ? "✓ " : "") + (z ? z.textContent : ""); }); return r; });
  const uhr = async (p, z) => { await p.clock.setFixedTime(new Date(z)); await p.evaluate(() => buildCalc()); };
  try {
    const A = await geraet(null, "2026-12-08T10:18:00+01:00"), p = A.page;   // Dienstag
    await p.evaluate(() => {
      fmHauptschalter(true); globalCfg.kuehe2Modus = "normal"; saveGlobal(); fmCfg.tierzahlHM = false; fmSpeichern();
      ["kuehe", "kuehe2", "faersen"].forEach((k, n) => { data[k].items[0].name = "Mais"; data[k].items[0].kg = 20 + n; data[k].anz = 30; }); restRation(); data.restRation.items[0].kg = 12; data.restbullen.anz = 9; save(); showTab("calc"); buildCalc();
    });
    await pruefe("Vor dem ersten Speichern steht nirgends eine Uhrzeit", async () => { assert.deepStrictEqual(await zeiten(p), {}); });
    await pruefe("Gespeichert um 10:18 → „✓ 10:18“ im Kopf dieser Karte, sonst nirgends", async () => {
      await p.evaluate(() => saveHistory("kuehe")); assert.deepStrictEqual(await zeiten(p), { kuehe: "✓ 10:18" });
      await uhr(p, "2026-12-08T11:05:00+01:00"); await p.evaluate(() => saveRestBullenHistory()); assert.deepStrictEqual(await zeiten(p), { kuehe: "✓ 10:18", restbullen: "✓ 11:05" });
    });
    await pruefe("Am nächsten Tag: Haken weg, „gestern 10:18“ bleibt stehen, bis die nächste Mischung gespeichert ist – dann die neue Uhrzeit", async () => {
      await uhr(p, "2026-12-09T09:55:00+01:00"); assert.deepStrictEqual(await zeiten(p), { kuehe: "gestern 10:18", restbullen: "gestern 11:05" });
      await p.evaluate(() => saveHistory("kuehe")); assert.deepStrictEqual(await zeiten(p), { kuehe: "✓ 09:55", restbullen: "gestern 11:05" });
    });
    await pruefe("Einige Tage später der Wochentag, danach das Datum, im anderen Jahr mit Jahr", async () => {
      await uhr(p, "2026-12-12T08:00:00+01:00"); assert.deepStrictEqual(await zeiten(p), { kuehe: "Mi. 09:55", restbullen: "Di. 11:05" });
      await uhr(p, "2026-12-15T08:00:00+01:00"); assert.deepStrictEqual(await zeiten(p), { kuehe: "Mi. 09:55", restbullen: "08.12. 11:05" });
      await uhr(p, "2027-12-20T08:00:00+01:00"); assert.deepStrictEqual(await zeiten(p), { kuehe: "09.12.26 09:55", restbullen: "08.12.26 11:05" });
    });
    await pruefe("Uhrzeit in der History geändert → im Rechner sofort die neue; Eintrag gelöscht → wieder die Fütterung davor", async () => {
      await uhr(p, "2026-12-10T08:00:00+01:00"); antwort = "7:05"; await p.evaluate(() => fmZeitAendern(historyData.find(e => e.kategorie === "kuehe" && e.datum === "09.12.2026").id)); antwort = null;
      assert.strictEqual((await zeiten(p)).kuehe, "gestern 07:05");
      await p.evaluate(() => deleteHistory(historyData.find(e => e.kategorie === "kuehe" && e.datum === "09.12.2026").id)); assert.strictEqual((await zeiten(p)).kuehe, "Di. 10:18");
    });
    await pruefe("„Zusammen mischen“: Stall 1 · Stall 2, auch wenn erst einer gefüttert ist; schmale Zeile von Stall 1 mit Uhrzeit", async () => {
      await p.evaluate(() => { globalCfg.kuehe2Modus = "zusammen"; saveGlobal(); buildCalc(); });
      await p.evaluate(() => zusammenSpeichern(1)); assert.strictEqual((await zeiten(p)).zusammen, "08:00"); assert(/gespeichert · 600 kg · 08:00/.test(await p.locator(".ru-stall1").innerText()), await p.locator(".ru-stall1").innerText());
      await uhr(p, "2026-12-10T08:40:00+01:00"); await p.evaluate(() => zusammenSpeichern(2)); assert.strictEqual((await zeiten(p)).zusammen, "✓ 08:00 · 08:40");
      await uhr(p, "2026-12-11T08:10:00+01:00"); assert.strictEqual((await zeiten(p)).zusammen, "gestern 08:00 · 08:40");
      await p.evaluate(() => zusammenSpeichern(1)); assert.strictEqual((await zeiten(p)).zusammen, "08:10 · gestern 08:40");
    });
    await pruefe("Zweites Gerät im Betrieb sieht dieselben Zeiten", async () => {
      await p.evaluate(() => cloudSyncFertig()); const b = await p.evaluate(() => betriebId), B = await geraet(b, "2026-12-11T08:15:00+01:00");
      await B.page.waitForFunction(() => document.querySelector(".zusammen-karte .ru-zeit")); assert.deepStrictEqual(await zeiten(B.page), await zeiten(p)); await B.context.close();
    });
    await pruefe("Schmales Handy, große Schrift, lange Namen: nichts ragt heraus, Uhrzeit sichtbar", async () => {
      await p.evaluate(() => { globalCfg.kueheName = "Kühe Stall 1 vorne links"; globalCfg.kuehe2Name = "Strohstall und Stall 2 hinten"; saveGlobal(); ansichtGrossSetzen(true); buildCalc(); });
      for (const w of [320, 375]) { await p.setViewportSize({ width: w, height: 740 }); const r = await p.evaluate(() => { const k = document.querySelector(".zusammen-karte .cat-header"), z = k.querySelector(".ru-zeit"), a = z.getBoundingClientRect(), b = k.getBoundingClientRect(), pf = k.lastElementChild.getBoundingClientRect(); return { seite: document.documentElement.scrollWidth, drin: a.right <= pf.left + 1 && a.left >= b.left && a.bottom <= b.bottom + 1, breit: a.width, pfeil: pf.right <= b.right }; }); assert(r.seite <= w && r.drin && r.pfeil && r.breit > 30, w + " px: " + JSON.stringify(r)); }
      await p.evaluate(() => { ansichtGrossSetzen(false); globalCfg.kueheName = "Kühe"; globalCfg.kuehe2Name = "Kühe Gruppe 2"; saveGlobal(); });
    });
    await pruefe("Fressmenge aus: Kartenköpfe wie in der bisherigen App (keine Uhrzeit, kein Haken)", async () => { await p.evaluate(() => { fmHauptschalter(false); buildCalc(); }); assert.deepStrictEqual(await zeiten(p), {}); await p.evaluate(() => { fmHauptschalter(true); buildCalc(); }); assert((await zeiten(p)).restbullen); });
    await pruefe("Bullen-Bereich: eigene Zeiten, die der Milchkühe tauchen dort nicht auf", async () => {
      await p.evaluate(() => cloudSyncFertig()); await Promise.all([p.waitForEvent("load", { timeout: 45000 }), p.evaluate(() => { bereichWechseln("bullen"); })]); await zugang.warteAufApp(p, "emulator", true); await p.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter);
      assert.deepStrictEqual(await zeiten(p), {}); await p.evaluate(() => { data.kuehe.items[0].kg = 15; data.kuehe.anz = 20; save(); saveHistory("kuehe"); }); assert.deepStrictEqual(await zeiten(p), { kuehe: "✓ 08:10" });
    });
    await pruefe("Keine Seitenfehler", async () => { assert.deepStrictEqual(meldungen.filter(m => m.includes("SEITENFEHLER")), []); });
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `FUETTERUNGSZEIT ROT (${fehler})` : "FUETTERUNGSZEIT GRÜN"); process.exit(fehler ? 1 : 0);
}
main();
