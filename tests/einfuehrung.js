// Test Einführung (Wunsch Fritz 22.12.2026): einmal Schritt für Schritt durch, mit „OK, verstanden“ weg, je Bereich getrennt.
// Milchvieh nur bei neuem Betrieb (ohne History/Lieferungen), Bullen beim ersten Öffnen; offener Schritt übersteht Neuladen;
// „Einführung ansehen“ unter Einstellungen › Sonstiges; Bullenmast-Kasten in den Einstellungen als zuklappbare Gruppe (Standard zu).
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/einfuehrung.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5147;
const URL = `http://localhost:${PORT}/?emulator=1`;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); }
  };
  const meldungen = [];
  const neueSeite = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await context.addInitScript(() => { window.einfuehrungTestAus = false; window.einstGruppenTestOffen = false;   // wie beim Landwirt
      // Bereich Fressmenge an (nur dann gibt es die Einführung)
      if (localStorage.getItem("fressmenge") === null) localStorage.setItem("fressmenge", JSON.stringify({ an: true, tierzahlHM: true, regen: true, hitze: true, rationsvergleich: true, werte: {} })); });
    return page;
  };
  const da = p => p.locator("#einfuehrung").count();
  const schritt = p => p.locator("#einfuehrung").innerText();
  const bisOk = async p => { let n = 1; while (await p.locator("#einfuehrung .einf-weiter").count()) { await p.click("#einfuehrung .einf-weiter"); n++; } await p.click("#einfuehrung .einf-ok"); return n; };
  const P = await neueSeite();
  try {
    await pruefe("Neuer Betrieb: Einführung Milchvieh kommt von selbst, 9 Schritte mit Weiter/Zurück, „OK, verstanden“ → weg", async () => {
      await P.goto(URL); await zugang.warteAufApp(P, "emulator");
      await P.waitForSelector("#einfuehrung", { timeout: 15000 });
      let t = await schritt(P);
      assert(/Einführung Milchvieh · Schritt 1 von 9/.test(t) && /Willkommen/.test(t) && !/Zurück/.test(t), t);
      await P.click("#einfuehrung .einf-weiter"); t = await schritt(P);
      assert(/Schritt 2 von 9/.test(t) && /Rationen/.test(t) && /Zurück/.test(t), t);
      await P.click("#einfuehrung .einf-zurueck"); assert(/Schritt 1 von 9/.test(await schritt(P)));
      assert.strictEqual(await bisOk(P), 9);
      assert.strictEqual(await da(P), 0);
      assert(await P.evaluate(() => !!einfStand().milch && !einfStand().bullen && localStorage.getItem("einfuehrungSchritt") === null));
    });

    await pruefe("Nach Neuladen nicht wieder; „Einführung ansehen“ unter Einstellungen › Sonstiges öffnet sie wieder", async () => {
      await P.reload(); await zugang.warteAufApp(P, "emulator"); await P.waitForTimeout(1500);
      assert.strictEqual(await da(P), 0);
      await P.evaluate(() => { showTab("settings"); einstGruppeUmklappen("sonstiges"); });
      await P.click("#einf-knopf");
      assert(/Einführung Milchvieh · Schritt 1 von 9/.test(await schritt(P)));
      await bisOk(P); assert.strictEqual(await da(P), 0);
    });

    await pruefe("Bullen beim ersten Öffnen: Einführung Bullen mit Lager-Wahl; Neuladen mitten drin → geht beim selben Schritt weiter", async () => {
      await Promise.all([P.waitForEvent("load"), P.evaluate(() => bereichWechseln("bullen"))]);
      await zugang.warteAufApp(P, "emulator", true);
      await P.waitForSelector("#einfuehrung", { timeout: 15000 });
      assert(/Einführung Bullen · Schritt 1 von 7/.test(await schritt(P)));
      await P.click("#einfuehrung .einf-weiter");
      const t = await schritt(P);
      assert(/Lager/.test(t) && /gemeinsam mit Milchvieh/.test(t) && /getrennt/.test(t), t);
      assert.strictEqual(await P.locator('#einfuehrung input[name="einf-lager"]:checked').evaluate(e => e.parentElement.innerText.trim()), "gemeinsam mit Milchvieh");
      await P.click("#einfuehrung .einf-weiter");
      await P.reload(); await zugang.warteAufApp(P, "emulator", true);
      await P.waitForSelector("#einfuehrung", { timeout: 15000 });
      assert(/Schritt 3 von 7/.test(await schritt(P)) && /Rationen/.test(await schritt(P)));
      assert.strictEqual(await bisOk(P), 5);
      assert(await P.evaluate(() => !!einfStand().bullen));
      await P.reload(); await zugang.warteAufApp(P, "emulator", true); await P.waitForTimeout(1500);
      assert.strictEqual(await da(P), 0);
    });

    await pruefe("Lager „getrennt“ direkt in der Einführung: stellt um (wie in den Einstellungen) und die Einführung geht danach weiter", async () => {
      await P.evaluate(() => einfZeigen("bullen", 1));
      await Promise.all([P.waitForEvent("load", { timeout: 30000 }), P.locator('#einfuehrung input[name="einf-lager"]').nth(1).check()]);
      await zugang.warteAufApp(P, "emulator", true);
      await P.waitForSelector("#einfuehrung", { timeout: 15000 });
      assert(await P.evaluate(() => bereichLagerGetrennt()), "nicht getrennt");
      assert(/Schritt 2 von 7/.test(await schritt(P)));
      await bisOk(P);
    });

    await pruefe("Einstellungen im Bullen-Bereich: „🐂 Bullenmast“ nur als zugeklappte Gruppe, aufklappen zeigt Lager-Wahl", async () => {
      await P.evaluate(() => showTab("settings"));
      assert.strictEqual(await P.locator('.einst-kopf[data-gruppe="bullenmast"]').count(), 1);
      assert.strictEqual(await P.locator("#bm-lager-gemeinsam").isVisible(), false);
      await P.click('.einst-kopf[data-gruppe="bullenmast"]');
      assert.strictEqual(await P.locator("#bm-lager-gemeinsam").isVisible(), true);
      await P.click('.einst-kopf[data-gruppe="bullenmast"]');
      assert.strictEqual(await P.locator("#bm-lager-gemeinsam").isVisible(), false);
      assert(/Bullen/.test(await P.evaluate(() => { einstGruppeUmklappen("sonstiges"); document.getElementById("einf-knopf").click(); return document.getElementById("einfuehrung").innerText; })));
      await bisOk(P);
    });

    await pruefe("Betrieb mit History (schon eingerichtet): keine Einführung Milchvieh, dafür einmal „Neu im Futterrechner“", async () => {
      const Q = await neueSeite();
      await Q.goto(URL); await zugang.warteAufApp(Q, "emulator");
      await Q.waitForSelector("#einfuehrung", { timeout: 15000 });   // neuer Betrieb – Einführung schließen, erst Daten laden
      await Q.evaluate(() => { einfOffen = null; einfBauen(); localStorage.removeItem("einfuehrungSchritt"); });
      await Q.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
      await Q.waitForFunction(() => historyData.length > 10);
      await Q.evaluate(async () => { await cloudSyncFertig(); localStorage.removeItem("einfuehrung"); });
      await Q.reload(); await zugang.warteAufApp(Q, "emulator"); await Q.waitForTimeout(1500);
      assert(/Neu im Futterrechner/.test(await schritt(Q)), await schritt(Q)); assert(await Q.evaluate(() => !!einfStand().milch), "nicht als erledigt gemerkt");
      await Q.click("#einfuehrung .einf-ok"); await Q.reload(); await zugang.warteAufApp(Q, "emulator"); await Q.waitForTimeout(1500); assert.strictEqual(await da(Q), 0);
      await Q.context().close();
    });

    await pruefe("Bereich Fressmenge aus: kein Knopf, keine Einführung von selbst – wie die normale App; wieder an: Knopf da", async () => {
      const Q = await neueSeite();
      await Q.goto(URL); await zugang.warteAufApp(Q, "emulator");
      await Q.waitForSelector("#einfuehrung", { timeout: 15000 });
      await Q.evaluate(() => { einfOffen = null; einfBauen(); localStorage.removeItem("einfuehrungSchritt"); fmHauptschalter(false); showTab("settings"); });
      assert.strictEqual(await Q.locator("#einf-knopf").count(), 0, "Knopf noch da");
      await Q.evaluate(async () => { await cloudSyncFertig(); });
      await Q.reload(); await zugang.warteAufApp(Q, "emulator"); await Q.waitForTimeout(2500);
      assert.strictEqual(await Q.evaluate(() => fmAn()), false);
      assert.strictEqual(await da(Q), 0, "Einführung kam von selbst");
      assert.strictEqual(await Q.locator("#einf-knopf").count(), 0);
      await Q.evaluate(() => { fmHauptschalter(true); showTab("settings"); });
      assert.strictEqual(await Q.locator("#einf-knopf").count(), 1, "Knopf fehlt nach dem Einschalten");
      await Q.context().close();
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nEINFÜHRUNG ROT (${fehler} Fehler)` : "\nEINFÜHRUNG GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
