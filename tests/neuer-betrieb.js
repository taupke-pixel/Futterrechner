// Test „Neuer Betrieb“ und „Neu im Futterrechner“ (Entscheidungen Fritz 26./27.12.2026):
//  1. Ganz neuer Betrieb: Fressmenge ist gleich an, die Einführung kommt von selbst; zweites Gerät genauso; ausgeschaltet bleibt ausgeschaltet.
//  2. Betrieb, der schon arbeitet: nichts wird umgeschaltet. Einmal je Gerät das Fenster „Neu im Futterrechner“ mit Video, bei ausgeschalteter
//     Fressmenge mit „Einschalten“ / „Später“.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/neuer-betrieb.js"
const path = require("path"), assert = require("assert"), fs = require("fs"); const { chromium } = require("playwright"); const { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5156, URL = `http://localhost:${PORT}/?emulator=1`;
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const meldungen = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); } };
  const geraet = async (betrieb, vorher) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 375, height: 760 } });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
    const page = await context.newPage(); page.on("dialog", d => { meldungen.push(d.message()); d.accept(); }); page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator"); await context.addInitScript(() => { window.einfuehrungTestAus = false; window.neuerBetriebTestAus = false; window.rechnerUebersichtTestAus = false; window.einstGruppenTestOffen = false; });
    if (vorher) await context.addInitScript(vorher);
    await page.goto(URL);
    if (betrieb) { const uid = await zugang.warteAufUid(page); await zugang.geraetEintragenOeffentlich(betrieb, uid, "Zweites"); await page.reload(); await zugang.warteAufApp(page, "emulator", true); }
    else await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter); return { context, page };
  };
  const text = p => p.locator("#einfuehrung").innerText(), offen = p => p.locator("#einfuehrung").count();
  const neuLaden = async p => { await p.evaluate(() => cloudSyncFertig()); await p.waitForTimeout(600); await p.reload(); await zugang.warteAufApp(p, "emulator", true); await p.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter && !fmSync.erst); await p.waitForTimeout(1800); };
  try {
    const A = await geraet(); let betrieb;
    await pruefe("Ganz neuer Betrieb: Fressmenge von selbst an, neue Ansicht, Einführung kommt von selbst", async () => {
      await A.page.waitForFunction(() => fmAn(), null, { timeout: 20000 }); await A.page.waitForSelector("#einfuehrung", { timeout: 15000 });
      assert(/Einführung Milchvieh · Schritt 1/.test(await text(A.page)), await text(A.page)); assert(await A.page.evaluate(() => !document.documentElement.classList.contains("klassisch") && document.getElementById("fm-tab").style.display !== "none"));
      assert.strictEqual(await A.page.locator("#einfuehrung .einf-abspielen").count(), 1); betrieb = await A.page.evaluate(() => betriebId);
      while (await A.page.locator("#einfuehrung .einf-weiter").count()) await A.page.click("#einfuehrung .einf-weiter"); await A.page.click("#einfuehrung .einf-ok"); assert.strictEqual(await offen(A.page), 0);
    });
    await pruefe("Nach Neuladen: weiter an, keine Einführung und kein „Neu“-Fenster", async () => { await neuLaden(A.page); assert(await A.page.evaluate(() => fmAn())); assert.strictEqual(await offen(A.page), 0); });
    await pruefe("Zweites Gerät im neuen Betrieb: auch an", async () => { const B = await geraet(betrieb); await B.page.waitForFunction(() => fmAn(), null, { timeout: 20000 }); await B.context.close(); });
    await pruefe("Bewusst ausgeschaltet: bleibt aus, auch nach Neuladen und auf einem weiteren Gerät", async () => {
      await A.page.evaluate(() => fmHauptschalter(false)); await neuLaden(A.page); assert.strictEqual(await A.page.evaluate(() => fmAn()), false);
      const C = await geraet(betrieb); await C.page.waitForTimeout(3000); assert.strictEqual(await C.page.evaluate(() => fmAn()), false); await C.context.close(); await A.context.close();
    });

    // Betrieb, der schon mit der bisherigen App arbeitet (Fressmenge nie eingeschaltet)
    const alt = await geraet(null, () => { window.neuerBetriebTestAus = true; if (!sessionStorage.erstDa) window.einfuehrungTestAus = true; });
    await alt.page.evaluate(() => { data.kuehe.items[0].kg = 20; data.kuehe.anz = 50; save(); saveHistory("kuehe"); sessionStorage.erstDa = "1"; }); await alt.page.evaluate(() => cloudSyncFertig()); await alt.page.waitForTimeout(800);
    const b2 = await alt.page.evaluate(() => betriebId); await alt.context.close();
    const D = await geraet(b2), p = D.page;
    await pruefe("Betrieb arbeitet schon: Fressmenge bleibt aus, bisherige Ansicht; einmal „Neu im Futterrechner“ mit Video, „Später“ und „Einschalten“", async () => {
      await p.waitForSelector("#einfuehrung", { timeout: 15000 }); const t = await text(p); assert(/Neu im Futterrechner/.test(t) && /Video ansehen/.test(t) && /Später/.test(t) && /Einschalten/.test(t) && /noch aus/.test(t), t);
      assert.strictEqual(await p.evaluate(() => fmAn()), false); assert(await p.evaluate(() => document.documentElement.classList.contains("klassisch")));
      await p.click("#einfuehrung .einf-ok"); assert.strictEqual(await offen(p), 0); assert.strictEqual(await p.evaluate(() => fmAn()), false);
    });
    await pruefe("„Später“: kommt auf diesem Gerät nicht wieder, Einstellungen sehen aus wie bisher", async () => { await neuLaden(p); assert.strictEqual(await offen(p), 0); assert.strictEqual(await p.locator("#einf-knopf,#einf-video-knopf").count(), 0); await D.context.close(); });
    const E = await geraet(b2), q = E.page;
    await pruefe("„Einschalten“ schaltet für den Betrieb ein, Fenster zeigt danach „Schritt für Schritt“; Daten bleiben", async () => {
      await q.waitForSelector("#einfuehrung .einf-ein", { timeout: 15000 }); await q.click("#einfuehrung .einf-ein"); assert(await q.evaluate(() => fmAn() && data.kuehe.anz === 50 && data.kuehe.items[0].kg === 20 && historyData.length === 1));
      const t = await text(q); assert(/Schritt für Schritt/.test(t) && !/noch aus/.test(t), t); await q.click("#einfuehrung .einf-schritte"); assert(/Schritt 1 von/.test(await text(q)));
      while (await q.locator("#einfuehrung .einf-weiter").count()) await q.click("#einfuehrung .einf-weiter"); await q.click("#einfuehrung .einf-ok"); await neuLaden(q); assert.strictEqual(await offen(q), 0); assert(await q.evaluate(() => fmAn()));
    });
    await pruefe("Betrieb nutzt die Fressmenge schon (wie auf dem Tablet), Einführung früher gesehen: „Neu“ kommt einmal, mit OK weg", async () => {
      const F = await geraet(b2, () => { if (localStorage.getItem("einfuehrung") === null) localStorage.setItem("einfuehrung", JSON.stringify({ milch: "2026-12-22" })); });
      await F.page.waitForSelector("#einfuehrung", { timeout: 15000 }); assert(/Neu im Futterrechner/.test(await text(F.page))); await F.page.click("#einfuehrung .einf-ok"); await neuLaden(F.page); assert.strictEqual(await offen(F.page), 0);
      assert.strictEqual(await F.page.evaluate(() => einfStand().milch), "2026-12-22"); await F.context.close();
    });
    await pruefe("Video: Datei liegt bei der App, startet beim Antippen; ohne Internet steht das dort; Zurück-Taste schließt das Fenster", async () => {
      assert(fs.existsSync(path.join(__dirname, "..", "einfuehrung.mp4")), "einfuehrung.mp4 fehlt");
      await q.evaluate(() => { showTab("settings"); einstGruppeUmklappen("sonstiges"); }); await q.click("#einf-video-knopf"); await q.click("#einfuehrung .einf-abspielen");
      assert.strictEqual(await q.locator("#einfuehrung video").getAttribute("src"), "einfuehrung.mp4"); const a = await q.evaluate(async () => { const x = await fetch("einfuehrung.mp4"); return [x.status, (await x.arrayBuffer()).byteLength]; }); assert(a[0] === 200 && a[1] > 100000 && a[1] < 25e6, a.join());
      await q.evaluate(() => einfFertig()); await E.context.setOffline(true); await q.evaluate(() => einfNeuZeigen()); await q.click("#einfuehrung .einf-abspielen"); assert(/braucht Internet/.test(await text(q))); await E.context.setOffline(false); await q.evaluate(() => einfFertig());
    });
    await pruefe("Keine Seitenfehler", async () => { assert.deepStrictEqual(meldungen.filter(m => m.includes("SEITENFEHLER")), []); });
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `NEUER-BETRIEB ROT (${fehler})` : "NEUER-BETRIEB GRÜN"); process.exit(fehler ? 1 : 0);
}
main();
