// Test „Ort fürs Wetter“ (Freigabe Fritz 27.12.2026): Neue Betriebe werden unter „Einrichten“ nach ihrem Ort gefragt (sonst käme das Wetter aus der
// Gegend von Fritz). Fertig eingerichtete Betriebe werden nicht gefragt. Der Bullen-Bereich übernimmt den Ort vom Milchvieh, wenn dort keiner steht.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/ort-fragen.js"
const path = require("path"), assert = require("assert"), fs = require("fs"); const { chromium } = require("playwright"); const { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5161, URL = `http://localhost:${PORT}/?emulator=1`;
const ORTE = { results: [
  { name: "Straubing", latitude: 48.8813, longitude: 12.5735, postcodes: ["94315"], admin3: "Kreisfreie Stadt Straubing", admin1: "Bayern" },
  { name: "Straubing <b>x</b>", latitude: 48.9, longitude: 12.6, admin1: "Bayern" }] };
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const meldungen = [], wetter = []; let suche = "ja";
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); } };
  const geraet = async (betrieb, vorher) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 375, height: 760 } });
    await context.route(/firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
    await context.route(/\/\/api\.open-meteo\.com/, r => { wetter.push(r.request().url()); r.fulfill({ status: 503, body: "" }); });
    await context.route(/geocoding-api\.open-meteo\.com/, r => suche === "weg" ? r.abort() : r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(suche === "leer" ? {} : ORTE) }));
    const page = await context.newPage(); page.on("dialog", d => { meldungen.push(d.message()); d.accept(); }); page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator"); if (vorher) await context.addInitScript(vorher);
    await page.goto(URL);
    if (betrieb) { const uid = await zugang.warteAufUid(page); await zugang.geraetEintragenOeffentlich(betrieb, uid, "Zweites"); await page.reload(); await zugang.warteAufApp(page, "emulator", true); }
    else await zugang.warteAufApp(page, "emulator");
    await bereit(page); return { context, page };
  };
  const bereit = p => p.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter && !fmSync.erst && fmSync.vomServer, null, { timeout: 30000 });
  const kasten = p => p.locator("#fm-erste-schritte"), warten = p => p.waitForTimeout(1500);
  const einrichten = p => p.evaluate(() => {
    fmCfg.eigeneStaelle = [{ id: "e1", name: "Stall A", typ: "stall", anzahl: 40, tierart: "laktierend" }]; fmGruppeZuKarte("kuehe").staelle = [fmPlaetze()[0].id];
    fmCfg.komponenten = { Mais: [{ ab: "2026-12-01", ts: 35, nel: 6.5, xp: 80, nxp: 130 }] }; fmSpeichern();
  });
  const wetterFuer = (lat, lon) => wetter.some(u => u.includes(`latitude=${lat}&longitude=${lon}&`));
  try {
    const A = await geraet(null, () => { window.neuerBetriebTestAus = false; }), a = A.page; let betrieb;
    await pruefe("Neuer Betrieb: unter „Einrichten“ steht „Ort fürs Wetter eintragen“; Antippen öffnet das Feld im Kasten, nochmal schließt es", async () => {
      await a.waitForFunction(() => fmAn(), null, { timeout: 20000 }); betrieb = await a.evaluate(() => betriebId); await a.evaluate(() => showTab("fressmenge"));
      const zeile = kasten(a).locator(".fm-schritt").nth(3); assert(/○ Ort fürs Wetter eintragen/.test(await zeile.innerText()), await kasten(a).innerText());
      assert.strictEqual(await a.locator("#fm-ort-kasten").count(), 0); await zeile.click(); assert(await a.locator("#fm-ort-kasten").isVisible());
      await zeile.click(); assert.strictEqual(await a.locator("#fm-ort-kasten").count(), 0); await zeile.click();
    });
    await pruefe("Suche: leer, nichts gefunden und ohne Internet geben eine klare Meldung", async () => {
      const los = async (wort, art, regel) => { suche = art; await a.fill("#fm-ort-kasten", wort); await kasten(a).getByRole("button", { name: "suchen" }).click(); await a.waitForFunction(r => new RegExp(r).test(document.getElementById("fm-erste-schritte").innerText), regel, { timeout: 8000 }); assert.strictEqual(await a.locator("#fm-ort-kasten").inputValue(), wort); };
      await los("", "ja", "Bitte einen Ort"); await los("Xyz", "leer", "Nichts gefunden"); await los("Straubing", "weg", "braucht Internet"); suche = "ja";
    });
    await pruefe("Getippter Ort bleibt stehen, wenn die Seite dabei neu gezeichnet wird; Kasten passt aufs Handy", async () => {
      await a.fill("#fm-ort-kasten", "Straub"); await a.evaluate(() => fmBauen()); assert.strictEqual(await a.locator("#fm-ort-kasten").inputValue(), "Straub");
      await a.fill("#fm-ort-kasten", "Straubing"); await a.press("#fm-ort-kasten", "Enter"); await kasten(a).locator(".fm-ort-treffer").first().waitFor();
      assert.strictEqual(await kasten(a).locator(".fm-ort-treffer b").count(), 0, "Name aus dem Internet als HTML eingesetzt");
      assert(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "breiter als der Bildschirm");
      const ziel = path.join(__dirname, ".tmp"); fs.mkdirSync(ziel, { recursive: true }); await kasten(a).screenshot({ path: path.join(ziel, "ort-kasten.png") });
    });
    await pruefe("Ort antippen: gespeichert, ✓ mit Namen, Wetter wird für diesen Ort geholt", async () => {
      await kasten(a).locator(".fm-ort-treffer").first().click(); assert(/✓ Ort fürs Wetter: Straubing, 94315/.test(await kasten(a).innerText()), await kasten(a).innerText());
      assert.deepStrictEqual(await a.evaluate(() => [fmWert("wetterLat"), fmWert("wetterLon"), document.getElementById("fm-ort-kasten")]), [48.88, 12.57, null]); await a.waitForTimeout(500); assert(wetterFuer(48.88, 12.57), wetter.join("\n"));
      const ziel = path.join(__dirname, ".tmp"); await kasten(a).screenshot({ path: path.join(ziel, "ort-fertig.png") });
    });
    await pruefe("Zweites Gerät desselben Betriebs: Ort ist da, keine Frage", async () => {
      await a.evaluate(() => cloudSyncFertig()); await warten(a); const B = await geraet(betrieb); await B.page.evaluate(() => showTab("fressmenge"));
      assert.deepStrictEqual(await B.page.evaluate(() => [fmWert("wetterLat"), fmOrtDa()]), [48.88, true]); assert(/✓ Ort fürs Wetter/.test(await kasten(B.page).innerText())); await B.context.close();
    });
    await pruefe("Bullen-Bereich übernimmt den Ort vom Milchvieh; ein eigener Ort dort bleibt", async () => {
      await Promise.all([a.waitForEvent("load", { timeout: 45000 }), a.evaluate(() => { bereichWechseln("bullen"); })]); await zugang.warteAufApp(a, "emulator", true); await bereit(a);
      await a.waitForFunction(() => BEREICH === "bullen" && fmCfg.wetterOrt && fmWert("wetterLat") === 48.88 && fmWert("wetterLon") === 12.57, null, { timeout: 20000 });
      await a.evaluate(() => { fmCfg.werte = { ...fmCfg.werte, wetterLat: 50, wetterLon: 9 }; fmCfg.wetterOrt = "Woanders"; fmSpeichern(); }); await a.evaluate(() => cloudSyncFertig()); await warten(a);
      await a.reload(); await zugang.warteAufApp(a, "emulator", true); await bereit(a); await a.waitForTimeout(2500); assert.deepStrictEqual(await a.evaluate(() => [fmCfg.wetterOrt, fmWert("wetterLat")]), ["Woanders", 50]);
      await Promise.all([a.waitForEvent("load", { timeout: 45000 }), a.evaluate(() => { bereichWechseln("milch"); })]); await zugang.warteAufApp(a, "emulator", true); await bereit(a); assert.strictEqual(await a.evaluate(() => fmWert("wetterLat")), 48.88); await A.context.close();
    });

    const C = await geraet(null, () => { window.neuerBetriebTestAus = false; }), c = C.page;
    await pruefe("Alles andere eingerichtet, nur der Ort fehlt: „Einrichten“ bleibt stehen, bis er eingetragen ist (auch nach Neuladen)", async () => {
      await c.waitForFunction(() => fmAn(), null, { timeout: 20000 }); await einrichten(c); await c.evaluate(() => cloudSyncFertig()); await warten(c); await c.reload(); await zugang.warteAufApp(c, "emulator", true); await bereit(c); await c.evaluate(() => showTab("fressmenge"));
      const t = await kasten(c).innerText(); assert.strictEqual((t.match(/✓/g) || []).length, 3, t); assert(/○ Ort fürs Wetter eintragen/.test(t), t);
      await kasten(c).locator(".fm-schritt").nth(3).click(); await c.fill("#fm-ort-kasten", "94315"); await c.press("#fm-ort-kasten", "Enter"); await kasten(c).locator(".fm-ort-treffer").first().click(); assert.strictEqual(await kasten(c).count(), 0); await C.context.close();
    });
    await pruefe("Betrieb hat Ställe und Futter schon eingerichtet (wie Fritz): keine Frage, auch nicht nach Aus- und Einschalten", async () => {
      const D = await geraet(), d = D.page; await d.evaluate(() => { fmCfg.an = true; }); await einrichten(d); await d.evaluate(() => { showTab("fressmenge"); }); assert.strictEqual(await kasten(d).count(), 0);
      await d.evaluate(() => { fmHauptschalter(false); fmHauptschalter(true); showTab("fressmenge"); }); assert.deepStrictEqual(await d.evaluate(() => [!!fmCfg.ortFragen, !!document.getElementById("fm-erste-schritte")]), [false, false]); await D.context.close();
    });
    await pruefe("Ortssuche unter „Erweitert“ geht weiter wie bisher", async () => {
      const E = await geraet(), e = E.page; await e.evaluate(() => { fmHauptschalter(true); showTab("fressmenge"); fmEinrichtungZu = false; fmErweitertZu = false; fmErwOffen = FM_ERW_GRUPPEN.find(x => /^Wetter/.test(x[0]))[0]; fmBauen(); });
      await e.fill("#fm-ort", "Straubing"); await e.locator("#fm-erweitert .fm-ort button", { hasText: "suchen" }).click(); await e.locator("#fm-erweitert .fm-ort-treffer").first().click(); assert.strictEqual(await e.evaluate(() => fmWert("wetterLat")), 48.88);
      await e.evaluate(() => { fmCfg.werte.regenMm = 9; fmStandard(); }); assert.deepStrictEqual(await e.evaluate(() => [fmCfg.werte.regenMm === undefined, fmWert("wetterLat"), fmWert("wetterLon"), fmCfg.wetterOrt.slice(0, 9)]), [true, 48.88, 12.57, "Straubing"], "„Standard wiederherstellen“ löscht den Ort"); await E.context.close();
    });
    await pruefe("Keine Seitenfehler", async () => { assert.deepStrictEqual(meldungen.filter(m => m.includes("SEITENFEHLER")), []); });
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `ORT-FRAGEN ROT (${fehler})` : "ORT-FRAGEN GRÜN"); process.exit(fehler ? 1 : 0);
}
main();
