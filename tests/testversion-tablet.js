// Test „Tablet ansehen“ (Wunsch Fritz 04.12.2026): Testversion auf dem Handy zeigt genau den Stand, den das Tablet (eigene Kopie)
// nach test/{betriebId}/kopie hochlädt – nur ansehen, nichts speichern, nichts hochladen; Tablet ändert → Handy zieht nach.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/testversion-tablet.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium, devices } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5093;
const FS_URL = "http://127.0.0.1:8080/v1/projects/demo-futterrechner/databases/(default)/documents";
const BILDER = path.join(__dirname, ".tmp", "bilder");

async function rohSammlung(pfad) {
  const r = await fetch(`${FS_URL}/${pfad}?pageSize=300`, { headers: { Authorization: "Bearer owner" } });
  const j = await r.json();
  return JSON.stringify((j.documents || []).map(d => [d.name, d.fields, d.updateTime]));
}
async function rohDok(pfad) {
  const r = await fetch(`${FS_URL}/${pfad}`, { headers: { Authorization: "Bearer owner" } });
  return r.ok ? r.json() : null;
}

async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const meldungen = [];
  const neueSeite = async (opt) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", ...(opt || {}) });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    return page;
  };
  const TV = `http://localhost:${PORT}/?emulator=1&testversion=1`;
  // Testversion per PIN in den Betrieb aufnehmen (wie ein neues Handy)
  const perPin = async (page, bid) => {
    await page.goto(TV);
    await page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
    const pin = String(10000000 + Math.floor(Math.random() * 89999999));
    const r = await fetch(`${FS_URL}/einladungen/${pin}`, {
      method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { betriebId: { stringValue: bid }, betriebName: { stringValue: "Test" }, von: { stringValue: "x" },
        art: { stringValue: "pin" }, erstellt: { timestampValue: new Date().toISOString() } } })
    });
    assert(r.ok, "Einladung anlegen");
    await page.evaluate(() => pinBereichZeigen());
    await page.fill("#pin-eingabe", pin);
    await Promise.all([page.waitForNavigation(), page.evaluate(() => pinEinloesen())]);
    await zugang.warteAufApp(page, "emulator", true);
  };
  // Tablet lädt jetzt hoch; warten, bis _stand neuer ist als vorher
  const hochladen = async (T, bid) => {
    const vor = await rohDok(`test/${bid}/kopie/_stand`), vz = vor && vor.fields.zeit.timestampValue;
    await T.evaluate(() => fmKopieAnstossen(true));
    for (let i = 0; i < 100; i++) {
      const d = await rohDok(`test/${bid}/kopie/_stand`);
      if (d && d.fields.zeit && d.fields.zeit.timestampValue !== vz) return;
      await new Promise(r => setTimeout(r, 300));
    }
    throw new Error("Tablet hat nicht hochgeladen");
  };
  // auf einen Wert in der (evtl. neu ladenden) Seite warten
  const warteWert = async (page, fn, soll, ms = 90000) => {
    const ende = Date.now() + ms; let ist;
    while (Date.now() < ende) {
      try { ist = await page.evaluate(fn); if (ist === soll) return; } catch (e) { }
      await new Promise(r => setTimeout(r, 500));
    }
    throw new Error(`Wert ${ist} statt ${soll}`);
  };

  const A = await neueSeite();                                  // normale App
  const T = await neueSeite();                                  // Tablet (Testversion, eigene Kopie)
  const H = await neueSeite({ ...devices["Pixel 7"] });          // Handy (Testversion)
  await H.context().addInitScript(() => { try { if (!localStorage.getItem("fmtest:nurSpiegelTest")) { localStorage.setItem("fmtest:nurSpiegel", "1"); localStorage.setItem("fmtest:nurSpiegelTest", "1"); } } catch (e) {} });   // Handy 1 bleibt im Spiegel (Ansehen-Test)
  let bid, kopieVorher;
  try {
    await pruefe("Vorbereitung: Betrieb (normale App), Tablet mit eigener Kopie (Kühe 77 Tiere) lädt hoch, Handy im Spiegel", async () => {
      await A.goto(`http://localhost:${PORT}/?emulator=1`);
      await zugang.warteAufApp(A, "emulator");
      await A.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
      await A.waitForFunction(() => historyData.length > 10);
      await A.evaluate(() => cloudSyncFertig());
      bid = await A.evaluate(() => betriebId);
      await perPin(T, bid);
      await T.waitForFunction(() => historyData.length > 10);
      await T.evaluate(() => showTab("fressmenge"));
      await Promise.all([T.waitForNavigation(), T.click("#fm-testdaten >> text=Echte Daten kopieren")]);
      await zugang.warteAufApp(T, "emulator", true);
      await T.evaluate(() => { data.kuehe.anz = 77; globalCfg.kueheName = "Kühe Tablet"; save(); saveGlobal(); });
      await hochladen(T, bid);
      await perPin(H, bid);
      await H.waitForFunction(() => historyData.length > 10);
      assert.strictEqual(await H.evaluate(() => fmNurAnsehen() && !testEigeneDaten()), true);
      assert.notStrictEqual(await H.evaluate(() => data.kuehe.anz), 77);
    });

    await pruefe("Handy (Spiegel) → Fressmenge zeigt „Stand vom Tablet ansehen“; antippen → zeigt den Stand vom Tablet, Hinweisleiste", async () => {
      await H.evaluate(() => showTab("fressmenge"));
      await H.waitForSelector("#fm-testdaten .fm-tablet-ansehen", { timeout: 20000 });
      await Promise.all([H.waitForNavigation(), H.click("#fm-testdaten .fm-tablet-ansehen")]);
      await zugang.warteAufApp(H, "emulator", true);
      const r = await H.evaluate(() => ({ anz: data.kuehe.anz, name: globalCfg.kueheName, tablet: testTabletAnsehen(), nur: fmNurAnsehen(), status: document.getElementById("sync-status").textContent,
        hinweis: document.getElementById("testversion-hinweis").textContent, hist: historyData.length }));
      assert(r.anz === 77 && r.name === "Kühe Tablet" && r.tablet && r.nur && r.status.includes("Stand vom Tablet"), JSON.stringify(r));
      assert(/zeigt den Stand vom Tablet \(zuletzt \d\d\.\d\d\. \d\d:\d\d\)\. Eintragen nur auf dem Tablet\./.test(r.hinweis), r.hinweis);
      await H.evaluate(() => showTab("calc"));
      await H.screenshot({ path: path.join(BILDER, "tablet-ansehen-handy.png") });
      await H.setViewportSize({ width: 1100, height: 900 });
      await H.screenshot({ path: path.join(BILDER, "tablet-ansehen.png") });
      await H.setViewportSize({ width: 412, height: 839 });
    });

    await pruefe("Handy: Speichern ändert nichts (Gerät, Betrieb, Kopie), Hinweisleiste wird rot; nichts wird hochgeladen", async () => {
      // Tablet kurz zu (sonst lädt es selbst nach) – geprüft wird, dass das HANDY nichts schreibt
      await T.goto("about:blank");
      kopieVorher = await rohSammlung(`test/${bid}/kopie`);
      const fmVorher = await rohSammlung(`test/${bid}/daten`);
      await H.click("#calc .category .cat-body input");   // Bedienung (für die rote Leiste)
      const r = await H.evaluate(() => { data.kuehe.anz = 5; save(); saveGlobal(); lagerData.agf.bestand += 99; saveLagerStorage(); fmCfg.an = !fmCfg.an; fmCfgMerken(); fmCfg.an = !fmCfg.an;
        fmKopieAnstossen(true); return { futter: JSON.parse(localStorage.getItem("futter")).kuehe.anz, farbe: document.getElementById("testversion-hinweis").style.background }; });
      await H.evaluate(() => document.activeElement && document.activeElement.blur());
      assert.strictEqual(r.futter, 77, "Gerätespeicher geändert");
      assert(r.farbe.includes("196") || r.farbe.includes("c40000"), "Leiste nicht rot: " + r.farbe);
      await H.waitForTimeout(12000);
      assert.strictEqual(await rohSammlung(`test/${bid}/kopie`), kopieVorher, "Kopie vom Tablet verändert!");
      assert.strictEqual(await rohSammlung(`test/${bid}/daten`), fmVorher, "Fressmenge-Einstellungen verändert!");
      await H.reload(); await zugang.warteAufApp(H, "emulator", true);
      assert.strictEqual(await H.evaluate(() => data.kuehe.anz), 77);
    });

    await pruefe("Tablet ändert (Kühe 66) → Handy zieht nach (nur geänderte Einträge, neu gezeichnet)", async () => {
      await T.goto(TV); await zugang.warteAufApp(T, "emulator", true);
      await T.evaluate(() => { data.kuehe.anz = 66; save(); });
      await hochladen(T, bid);
      await H.evaluate(() => { testTabletZuletzt = 0; });   // im Test nicht eine Minute warten
      await warteWert(H, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 66);
      await warteWert(H, () => data.kuehe.anz, 66);
      assert.strictEqual(await H.evaluate(() => testTabletAnsehen()), true);
      assert.strictEqual(await rohSammlung(`test/${bid}/kopie`) !== kopieVorher, true);
    });

    await pruefe("„Zurück zum Spiegel“ → Handy zeigt wieder die echten Daten", async () => {
      await Promise.all([H.waitForNavigation(), H.click("#testversion-hinweis button")]);
      await zugang.warteAufApp(H, "emulator", true);
      assert.strictEqual(await H.evaluate(() => testTabletAnsehen() || testEigeneDaten()), false);
      const echt = await A.evaluate(() => data.kuehe.anz);
      await warteWert(H, () => data.kuehe.anz, echt, 20000);
      assert.strictEqual(await H.evaluate(() => globalCfg.kueheName === "Kühe Tablet"), false);
    });

    // Gemeinsam mit dem Tablet (Wunsch Fritz 22.12.2026): zweites Handy übernimmt den Stand und darf ändern, beide Richtungen
    const H2 = await neueSeite({ ...devices["Pixel 7"] });
    const anzIn = p => p.evaluate(() => JSON.parse(localStorage.getItem("futter")).kuehe.anz);
    await pruefe("Handy 2 schließt sich beim Öffnen von selbst an (1 zu 1 wie das Tablet) → hat den Stand vom Tablet (66) und darf speichern", async () => {
      await perPin(H2, bid);
      await warteWert(H2, () => testEigeneDaten(), true, 60000);
      await zugang.warteAufApp(H2, "emulator", true);
      const r = await H2.evaluate(() => ({ anz: data.kuehe.anz, name: globalCfg.kueheName, eigen: testEigeneDaten(), ansehen: testTabletAnsehen(), nur: fmNurAnsehen(),
        status: document.getElementById("sync-status").textContent, hist: historyData.length }));
      assert(r.anz === 66 && r.name === "Kühe Tablet" && r.eigen && !r.ansehen && !r.nur && r.status === "📱 Testdaten" && r.hist > 10, JSON.stringify(r));
    });

    await pruefe("Handy 2 ändert (Kühe 55) → Tablet übernimmt; Tablet ändert (44) → Handy 2 übernimmt", async () => {
      await H2.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await H2.evaluate(() => { data.kuehe.anz = 55; save(); fmKopieAnstossen(true); });
      await warteWert(T, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 55);
      await zugang.warteAufApp(T, "emulator", true);
      await warteWert(T, () => data.kuehe.anz, 55);
      await T.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await T.evaluate(() => { data.kuehe.anz = 44; save(); fmKopieAnstossen(true); });
      await warteWert(H2, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 44);
      await zugang.warteAufApp(H2, "emulator", true);
      await warteWert(H2, () => data.kuehe.anz, 44);
    });

    await pruefe("Tablet war zu, Handy 2 ändert (33) → Tablet öffnet: übernimmt 33 und überschreibt es nicht mit seinem alten Stand", async () => {
      await T.goto("about:blank");
      await H2.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await H2.evaluate(() => { data.kuehe.anz = 33; save(); fmKopieAnstossen(true); });
      await warteWert(H2, () => { const m = kopieMerker(); return !!m && m.hoch.futter === kopieMarke("futter", bereichRoh("futter")); }, true, 30000);
      await T.goto(TV); await zugang.warteAufApp(T, "emulator", true);
      await warteWert(T, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 33);
      await zugang.warteAufApp(T, "emulator", true);
      await T.waitForTimeout(15000);
      assert.strictEqual(await anzIn(T), 33); assert.strictEqual(await anzIn(H2), 33);
      const k = await rohDok(`test/${bid}/kopie/k_futter`);
      assert.strictEqual(JSON.parse(k.fields.wert.stringValue).kuehe.anz, 33, "Kopie im Betrieb überschrieben");
    });

    await pruefe("Noch nicht hochgeladene Änderung bleibt (Handy 2 offline: 22, Tablet: 11) → nach dem Wiederverbinden gilt 22 überall; Bereich bleibt je Gerät", async () => {
      await H2.context().setOffline(true);
      await H2.evaluate(() => { data.kuehe.anz = 22; save(); localStorage.setItem("bereich", "bullen"); });
      await T.waitForFunction(() => testGemeinsamBereit, null, { timeout: 30000 });
      await T.evaluate(() => { data.kuehe.anz = 11; save(); fmKopieAnstossen(true); });
      await warteWert(T, () => { const m = kopieMerker(); return !!m && m.hoch.futter === kopieMarke("futter", bereichRoh("futter")); }, true, 30000);
      await H2.waitForTimeout(3000);
      assert.strictEqual(await anzIn(H2), 22, "offline-Änderung überschrieben");
      await H2.context().setOffline(false);
      await H2.evaluate(() => fmKopieAnstossen(true));
      await warteWert(T, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 22);
      await zugang.warteAufApp(T, "emulator", true);
      assert.strictEqual(await T.evaluate(() => localStorage.getItem("bereich")), null, "Bereich vom Handy übernommen");
      await H2.evaluate(() => localStorage.removeItem("bereich"));
    });

    // ---- Zusammenführen statt überschreiben (24.12.) ----
    const bereit = async p => { await zugang.warteAufApp(p, "emulator", true); await p.waitForFunction(() => typeof testGemeinsamBereit !== "undefined" && testGemeinsamBereit && !fmKopieLaeuft && !testGemeinsamLaeuft, null, { timeout: 60000 }); };
    // warten, bis beide Geräte 7 s lang nicht neu geladen haben (alles ausgetauscht)
    const ruhig = async () => {
      for (let i = 0; i < 12; i++) {
        await bereit(T); await bereit(H2);
        try {
          await T.evaluate(() => { window.steht = 1; }); await H2.evaluate(() => { window.steht = 1; }); await T.waitForTimeout(7000);
          if (await T.evaluate(() => window.steht === 1) && await H2.evaluate(() => window.steht === 1)) return;
        } catch (e) { }
      }
      throw new Error("Geräte kommen nicht zur Ruhe (Lade-Schleife)");
    };
    const L = (p, k) => p.evaluate(k => JSON.parse(bereichRoh(k) || "null"), k);
    const beide = async (was, fn, ms = 90000) => {   // warten, bis auf beiden Geräten gilt
      const ende = Date.now() + ms; let a, b;
      while (Date.now() < ende) { try { a = await T.evaluate(fn); b = await H2.evaluate(fn); if (a === true && b === true) return; } catch (e) { } await new Promise(r => setTimeout(r, 500)); }
      throw new Error(was + ": Tablet " + JSON.stringify(a) + ", Handy " + JSON.stringify(b));
    };
    const eintrag = (id, agf) => ({ id, datum: "24.12.2026", kategorie: "faersen", tiere: 10, gesamt: 100, agf, mlf: 0, futter: [], zeit: "07:00" });

    await pruefe("Hochladen klappt auch, während die App offen im Vordergrund bleibt (nichts angestoßen)", async () => {
      await bereit(T); await bereit(H2);
      await T.evaluate(() => { data.kuehe.anz = 91; save(); });
      await warteWert(H2, () => JSON.parse(localStorage.getItem("futter")).kuehe.anz, 91, 60000);
    });

    await pruefe("„Seit wann gilt die Ration“ ist auf Tablet und Handy gleich (R12, 26.12.); die Tage gehen weiter nur mit der Kopie, nichts landet beim Stand der richtigen App", async () => {
      await bereit(T); await bereit(H2); await T.evaluate(() => { if (!fmAn()) fmHauptschalter(true); }); await H2.waitForFunction(() => fmAn(), null, { timeout: 30000 });
      await ruhig(); const vor = await rohSammlung(`test/${bid}/fmTage`);
      await T.evaluate(() => { fmBauen(); fmCfg.rationStand.kuehe.datum = "2026-12-01"; fmCfgMerken(); });
      await H2.waitForFunction(() => fmCfg.rationStand && fmCfg.rationStand.kuehe && fmCfg.rationStand.kuehe.datum === "2026-12-01", null, { timeout: 30000 });
      await H2.waitForTimeout(8000); for (const p of [T, H2]) assert.strictEqual(await p.evaluate(() => fmCfg.rationStand.kuehe.datum), "2026-12-01");
      assert.strictEqual(await rohSammlung(`test/${bid}/fmTage`), vor); assert.strictEqual(vor, "[]"); assert(/ration/.test(await rohSammlung(`test/${bid}/fmTageTestversion`)));
      assert(!(await rohSammlung(`test/${bid}/fmTageTestversion`)).includes("|tiere"), "Tage gehen doppelt (Kopie und Abgleich)");
    });

    await pruefe("Beide ohne Netz: jedes Gerät speichert einen anderen History-Eintrag und zieht Lager ab (1000 − 15 − 10), jedes ändert eine andere Karte → danach ist auf beiden alles da", async () => {
      await bereit(T); await bereit(H2);
      await T.evaluate(() => { lagerData.agf.bestand = 1000; saveLagerStorage(); });
      await beide("Lager 1000", () => JSON.parse(localStorage.getItem("lager")).agf.bestand === 1000);
      await bereit(T); await bereit(H2);
      await T.context().setOffline(true); await H2.context().setOffline(true);
      await T.evaluate(e => { historyData.unshift(e); saveHistoryStorage(); lagerData.agf.bestand -= 15; saveLagerStorage(); data.faersen.anz = 31; save(); }, eintrag("tablet1", 15));
      await H2.evaluate(e => { historyData.unshift(e); saveHistoryStorage(); lagerData.agf.bestand -= 10; saveLagerStorage(); data.trocken.anz = 17; save(); }, eintrag("handy1", 10));
      await T.waitForTimeout(7000);
      await T.context().setOffline(false); await H2.context().setOffline(false);
      await T.evaluate(() => fmKopieAnstossen(true)); await H2.evaluate(() => fmKopieAnstossen(true));
      await beide("beide Änderungen", () => { const h = JSON.parse(localStorage.getItem("history")), f = JSON.parse(localStorage.getItem("futter")), l = JSON.parse(localStorage.getItem("lager"));
        const r = { t: h.filter(x => x.id === "tablet1").length, h: h.filter(x => x.id === "handy1").length, agf: l.agf.bestand, f: f.faersen.anz, tr: f.trocken.anz };
        return r.t === 1 && r.h === 1 && r.agf === 975 && r.f === 31 && r.tr === 17 ? true : r; });
    });

    await pruefe("App mitten im Hochladen geschlossen (Betrieb hat die Änderung, Gerät weiß es nicht) → Lager wird nicht doppelt abgezogen", async () => {
      await bereit(T); await bereit(H2);
      await T.evaluate(() => { const echt = testKopieTransaktion; window.testKopieTransaktion = fn => echt(fn).then(() => new Promise(() => {}));   // Antwort kommt nie an
        lagerData.agf.bestand -= 100; saveLagerStorage(); fmKopieAnstossen(true); });
      await warteWert(H2, () => JSON.parse(localStorage.getItem("lager")).agf.bestand, 875, 60000);
      await T.reload(); await bereit(T); await T.waitForTimeout(8000); await bereit(T); await bereit(H2);
      assert.strictEqual((await L(T, "lager")).agf.bestand, 875); assert.strictEqual((await L(H2, "lager")).agf.bestand, 875);
    });

    await pruefe("Löschen auf dem einen, Neues auf dem anderen Gerät → Gelöschtes bleibt weg, Neues bleibt da", async () => {
      await bereit(T); await bereit(H2);
      await H2.context().setOffline(true);
      await H2.evaluate(() => { historyData = historyData.filter(x => x.id !== "tablet1"); saveHistoryStorage(); });
      await T.evaluate(e => { historyData.unshift(e); saveHistoryStorage(); fmKopieAnstossen(true); }, eintrag("tablet2", 0));
      await T.waitForTimeout(6000);
      await H2.context().setOffline(false); await H2.evaluate(() => fmKopieAnstossen(true));
      await beide("History", () => { const h = JSON.parse(localStorage.getItem("history")).map(x => x.id); return !h.includes("tablet1") && h.includes("tablet2") && h.includes("handy1"); });
    });

    await pruefe("Während auf dem Handy getippt wird, kommt nichts dazwischen; danach wird übernommen", async () => {
      await bereit(T); await bereit(H2);
      await H2.evaluate(() => { showTab("calc"); window.nichtNeuGeladen = true; });
      const feld = H2.locator("#calc input:visible").first();
      if (!(await feld.count())) { await H2.evaluate(() => { data.kuehe.collapsed = false; buildCalc(); }); }
      await H2.evaluate(() => { const i = [...document.querySelectorAll("#calc input")].find(x => x.offsetParent); i.focus(); });
      await T.evaluate(() => { data.kaelber.anz = 23; save(); fmKopieAnstossen(true); });
      await H2.waitForTimeout(12000);
      assert.strictEqual(await H2.evaluate(() => window.nichtNeuGeladen === true), true, "mitten im Tippen neu geladen");
      await H2.evaluate(() => document.activeElement.blur());
      await warteWert(H2, () => JSON.parse(localStorage.getItem("futter")).kaelber.anz, 23, 30000);
    });

    await pruefe("Ruhe: Karte auf-/zuklappen und Wetter lösen auf dem anderen Gerät kein Neuladen aus, keine Lade-Schleife", async () => {
      await ruhig();
      await T.evaluate(() => { window.ruhe = 1; data.kuehe.collapsed = !data.kuehe.collapsed; save(); fmTag(fmIso(new Date())).wetter = { tmax: 1, rh: 2, regen: 3 }; fmTageMerken(); });
      await H2.evaluate(() => { window.ruhe = 1; fmTag(fmIso(new Date())).wetter = { tmax: 9, rh: 8, regen: 7 }; fmTageMerken(); });
      await T.waitForTimeout(15000);
      assert.deepStrictEqual([await T.evaluate(() => window.ruhe), await H2.evaluate(() => window.ruhe)], [1, 1], "neu geladen");
    });

    await pruefe("Halb Eingetragenes bleibt: Liefermenge, noch nicht gespeicherter Rest und offener Reiter überstehen die Übernahme", async () => {
      await bereit(T); await bereit(H2);
      await H2.evaluate(() => { showTab("history"); document.getElementById("liefer-menge").value = "4321"; data.restbullen.rest = 222; window.alteSeite = 1; });
      await T.evaluate(() => { data.kaelber.anz = 24; save(); fmKopieAnstossen(true); });
      await warteWert(H2, () => JSON.parse(localStorage.getItem("futter")).kaelber.anz, 24, 30000);
      await bereit(H2);
      const r = await H2.evaluate(() => [window.alteSeite || 0, document.getElementById("history").classList.contains("hidden"), document.getElementById("liefer-menge").value, data.restbullen.rest]);
      assert.deepStrictEqual(r, [0, false, "4321", 222]);
      await H2.evaluate(() => showTab("calc"));
    });

    await pruefe("Milchvieh und Bullen bleiben getrennt: Tablet in Bullen, Handy in Milchvieh – jeder Bereich behält seine Daten", async () => {
      await ruhig();
      const milch = await H2.evaluate(() => { const f = JSON.parse(bereichRoh("futter")); return [f.kuehe.anz, f.faersen.anz, JSON.parse(bereichRoh("history")).length]; });
      await Promise.all([T.waitForNavigation(), T.evaluate(() => { bereichWechseln("bullen"); })]);
      await bereit(T);
      await T.evaluate(e => { einfOffen = null; einfBauen(); data.bullen.anz = 210; save(); historyData.unshift(e); saveHistoryStorage(); fmKopieAnstossen(true); }, { ...eintrag("bulle1", 0), kategorie: "bullen" });
      await warteWert(H2, () => { const f = JSON.parse(bereichRoh("futter~bullen") || "{}"), h = JSON.parse(bereichRoh("history~bullen") || "[]"); return !!f.bullen && f.bullen.anz === 210 && h.length === 1 && h[0].id === "bulle1"; }, true, 60000);
      await ruhig();
      assert.deepStrictEqual(await H2.evaluate(() => { const f = JSON.parse(bereichRoh("futter")); return [f.kuehe.anz, f.faersen.anz, JSON.parse(bereichRoh("history")).length]; }), milch, "Milchvieh auf dem Handy verändert");
      await H2.evaluate(() => { data.kuehe.anz = 99; save(); fmKopieAnstossen(true); });
      await warteWert(T, () => JSON.parse(bereichRoh("futter")).kuehe.anz, 99, 60000);
      await bereit(T);
      assert.deepStrictEqual(await T.evaluate(() => [data.bullen.anz, historyData.length, BEREICH]), [210, 1, "bullen"], "Bullen auf dem Tablet verändert");
      await Promise.all([T.waitForNavigation(), T.evaluate(() => { bereichWechseln("milch"); })]);
      await bereit(T);
      assert.deepStrictEqual(await T.evaluate(() => [data.kuehe.anz, historyData.length]), [99, milch[2]]);
    });

    await pruefe("Zusammenführen einzeln: Lager als Zu-/Abgang, gelöschte und neue Karten ganz, kaputte Einträge erkannt, Wetter/Auf-Zu bleiben", async () => {
      const r = await T.evaluate(() => {
        const z = (k, hier, fern, war) => JSON.parse(kopieZusammen(k, JSON.stringify(hier), JSON.stringify(fern), kopieBasis(k, JSON.stringify(war))));
        const L = (a, w) => ({ agf: { bestand: a, rot: 2 }, ...(w === undefined ? {} : { wasser: { bestand: w, rot: 2 } }) });
        return {
          lager: z("lager", L(90, 5), L(80, 5), L(100, 5)),                    // −10 und −20 → 70
          nurHier: z("lager", L(0.1 + 0.2), L(100), L(100)).agf.bestand === 0.1 + 0.2,   // kein Rundungsrest
          altesBackup: z("lager", L(500), L(80, 3), L(100, 5)),               // hier Wasser weg (altes Backup), dort gebucht → keine leere Hülle
          buchungGegenBackup: z("lager", L(100, 3), L(500), L(100, 5)),       // dort Wasser weg, hier gebucht → ganzes Wasser
          karteNull: z("futter", { restRation: { items: [1] }, kuehe: { anz: 1, collapsed: true } }, { restRation: null, kuehe: { anz: 2, collapsed: false } }, { restRation: null, kuehe: { anz: 1 } }),
          tageVerloren: z("fmTage", { e: { rest: 9 } }, { a: { rest: 1 }, b: { rest: 2 }, c: { rest: 3 }, d: { rest: 4 } }, { a: { rest: 1 }, b: { rest: 2 }, c: { rest: 3 }, d: { rest: 4 } }),
          tagWeg: z("fmTage", {}, { a: { rest: 1, wetter: { t: 1 } } }, { a: { rest: 1 } }),
          tagFeld: z("fmTage", { a: { rest: 1, wetter: { t: 5 } } }, { a: { rest: 1, heu: 2, wetter: { t: 1 } } }, { a: { rest: 1 } }),
          gut: [kopieGut("history", "[]"), kopieGut("history", "null"), kopieGut("history", '[{"id":'), kopieGut("history", "{}"), kopieGut("lager~bullen~x1", ""), kopieGut("futter~bullen", "{}")],
        };
      });
      assert.strictEqual(r.lager.agf.bestand, 70); assert.strictEqual(r.nurHier, true, "Rundungsrest");
      assert.deepStrictEqual(r.altesBackup, { agf: { bestand: 480, rot: 2 } });
      assert.deepStrictEqual(r.buchungGegenBackup.wasser, { bestand: 3, rot: 2 }); assert.strictEqual(r.buchungGegenBackup.agf.bestand, 500);
      assert.deepStrictEqual(r.karteNull, { restRation: { items: [1] }, kuehe: { anz: 2, collapsed: true } });
      assert.deepStrictEqual(r.tagWeg, {}); assert.deepStrictEqual(Object.keys(r.tageVerloren).sort().join(""), "abcde");
      assert.deepStrictEqual(r.tagFeld, { a: { rest: 1, heu: 2, wetter: { t: 5 } } });
      assert.deepStrictEqual(r.gut, [true, false, false, false, false, true]);
    });

    await pruefe("Speichern, während die Seite gerade neu lädt: der Eintrag vom anderen Gerät geht nicht verloren", async () => {
      await ruhig();
      const vor = await T.evaluate(() => [historyData.length, lagerData.agf.bestand]);
      // Neuladen dauert 3 s; sofort nach Beginn speichert die alte Seite noch einmal ihren alten Stand
      await T.context().route(u => u.pathname === "/" && u.searchParams.has("testversion"), async x => { await new Promise(f => setTimeout(f, 3000)); await x.continue(); });
      await T.evaluate(() => { const id = setInterval(() => { if (testGemeinsamLaedt) { clearInterval(id); sessionStorage.setItem("probeVorhang", document.getElementById("gemeinsam-vorhang") ? "ja" : "nein"); historyData.unshift({ id: "zuSpaet" }); saveHistoryStorage(); lagerData.agf.bestand -= 1; saveLagerStorage(); } }, 20); });
      await H2.evaluate(e => { historyData.unshift(e); saveHistoryStorage(); lagerData.agf.bestand -= 20; saveLagerStorage(); fmKopieAnstossen(true); }, eintrag("handyNeu", 20));
      await warteWert(T, () => sessionStorage.getItem("probeVorhang"), "ja", 60000);
      await T.waitForTimeout(4000); await T.context().unroute(() => true).catch(() => {}); await T.context().unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
      await T.context().route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, x => x.fulfill({ status: 404, body: "{}" }));
      await ruhig();
      for (const p of [T, H2]) assert.deepStrictEqual(await p.evaluate(() => [historyData.length, historyData[0].id, lagerData.agf.bestand]), [vor[0] + 1, "handyNeu", vor[1] - 20]);
    });

    await pruefe("Cursor steht im Feld: es wird nicht ständig gelesen; nach 2 Minuten ohne Tippen verlässt die App das Feld", async () => {
      await ruhig();
      await T.evaluate(() => { showTab("calc"); window.gelesen = 0; const alt = testKopieLesen; testKopieLesen = function () { window.gelesen++; return alt.apply(this, arguments); };
        const i = [...document.querySelectorAll("#calc input")].find(x => x.offsetParent); i.focus(); testGemeinsamBeruehrt = Date.now(); });
      await H2.evaluate(() => { data.kaelber.anz = 25; save(); fmKopieAnstossen(true); });
      await T.waitForTimeout(12000);
      assert.deepStrictEqual(await T.evaluate(() => [window.gelesen, document.activeElement.tagName, testGemeinsamLaedt]), [0, "INPUT", false]);
      await T.evaluate(() => { testGemeinsamBeruehrt = Date.now() - 121000; });
      await warteWert(T, () => JSON.parse(localStorage.getItem("futter")).kaelber.anz, 25, 30000);
    });

    await pruefe("Gerätespeicher voll: Stand bleibt wie er war, Lager wird nicht mehrfach abgezogen, Anzeige „Speicher voll“; danach geht es weiter", async () => {
      await ruhig();
      const vor = await T.evaluate(() => { const echt = bereichRohSetzen; window.vollEcht = echt; bereichRohSetzen = (n, v) => { if (n === "lager" && !window.vollWeg) { window.vollWeg = 1; throw new DOMException("voll", "QuotaExceededError"); } echt(n, v); }; return lagerData.agf.bestand; });
      await H2.evaluate(() => { lagerData.agf.bestand -= 100; saveLagerStorage(); fmKopieAnstossen(true); });
      await warteWert(T, () => document.getElementById("sync-status").textContent, "⚠️ Speicher voll", 30000);
      assert.strictEqual((await L(T, "lager")).agf.bestand, vor);
      await T.evaluate(() => { testGemeinsamBeruehrt = 0; testGemeinsamHolen(); });
      await warteWert(T, () => JSON.parse(localStorage.getItem("lager")).agf.bestand, vor - 100, 30000);
      await ruhig(); assert.strictEqual((await L(H2, "lager")).agf.bestand, vor - 100);
    });

    await pruefe("Kaputter Eintrag im Betrieb: beide Geräte behalten ihre gute History, der Rechner bleibt da, der Betrieb wird geheilt", async () => {
      await ruhig();
      const n = await T.evaluate(() => historyData.length);
      await fetch(`${FS_URL}/test/${bid}/kopie/k_history`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { schluessel: { stringValue: "history" }, teil: { integerValue: "0" }, teile: { integerValue: "1" }, wert: { stringValue: '[{"id":"ab' }, zeit: { timestampValue: new Date(Date.now() + 1000).toISOString() }, fassung: { stringValue: "kaputt" } } }) });
      await T.waitForTimeout(1500); await T.reload(); await H2.reload(); await ruhig();
      for (const p of [T, H2]) assert.deepStrictEqual(await p.evaluate(() => [historyData.length, !!document.querySelector("#calc .category")]), [n, true]);
      const k = await rohDok(`test/${bid}/kopie/k_history`); assert.strictEqual(JSON.parse(k.fields.wert.stringValue).length, n);
    });

    await pruefe("Zwei Geräte mit eigener Kopie: Frage mit zwei Knöpfen (auch bei offener Einführung nur einmal), Verworfenes wird gesichert, gewählter Stand gilt", async () => {
      await ruhig();
      const H3 = await neueSeite({ ...devices["Pixel 7"] });
      await H3.context().addInitScript(() => { try { if (!localStorage.getItem("fmtest:probeSpiegel")) { localStorage.setItem("fmtest:nurSpiegel", "1"); localStorage.setItem("fmtest:probeSpiegel", "1"); } } catch (e) {} });
      await perPin(H3, bid);
      await H3.waitForFunction(() => historyData.length > 10);
      const soll = await T.evaluate(() => [data.kuehe.anz, historyData.length, lagerData.agf.bestand]);
      await Promise.all([H3.waitForNavigation(), H3.evaluate(() => { historyData = historyData.slice(0, 5); data.kuehe.anz = 7; testDatenKopieren(); })]);
      await H3.waitForSelector("#gemeinsam-wahl", { timeout: 60000 });
      await H3.waitForTimeout(500); await H3.screenshot({ path: path.join(BILDER, "zwei-geraete-frage.png") });
      await H3.evaluate(() => { window.fragen = 0; const alt = testGemeinsamFragen; testGemeinsamFragen = function () { window.fragen++; return alt.apply(this, arguments); }; });
      assert(/viel weniger/.test(await H3.textContent("#gemeinsam-hier")));
      await H3.click("#gemeinsam-dort");
      await warteWert(H3, () => JSON.parse(bereichRoh("history")).length, soll[1], 60000);
      await bereit(H3); await H3.waitForTimeout(3000); await bereit(H3);
      assert.strictEqual(await H3.locator("#gemeinsam-wahl").count(), 0);
      assert.deepStrictEqual(await H3.evaluate(() => [data.kuehe.anz, historyData.length, lagerData.agf.bestand]), soll);
      assert.deepStrictEqual(await T.evaluate(() => [data.kuehe.anz, historyData.length, lagerData.agf.bestand]), soll, "Tablet verändert");
      const s = JSON.parse(await rohSammlung(`test/${bid}/kopieSicherung`));
      const h = s.filter(d => d[1].schluessel.stringValue === "history"); assert.strictEqual(h.length, 1, "Sicherungen: " + h.length);
      assert.strictEqual(JSON.parse(h[0][1].wert.stringValue).length, 5);
      await H3.close();
    });

    await pruefe("Handy schließt sich an, und genau beim Neuladen speichert die alte Seite noch etwas (Wetter, Speichern) → auf dem Tablet geht nichts verloren", async () => {
      await ruhig();
      await T.evaluate(() => { for (let i = 1; i <= 8; i++) fmTag("2026-11-0" + i).rest = { kuehe: 100 + i }; fmTageMerken(); fmKopieAnstossen(true); });
      await warteWert(H2, () => { const t = JSON.parse(localStorage.getItem("fmTage") || "{}"); return !!t["2026-11-08"]; }, true, 60000); await ruhig();
      const soll = await T.evaluate(() => [historyData.length, lagerData.agf.bestand, Object.values(fmTage).filter(x => x.rest).length]);
      const H4 = await neueSeite({ ...devices["Pixel 7"] });
      await H4.context().addInitScript(() => { try { if (!localStorage.getItem("fmtest:probeSpiegel")) { localStorage.setItem("fmtest:nurSpiegel", "1"); localStorage.setItem("fmtest:probeSpiegel", "1"); } } catch (e) {} });
      await perPin(H4, bid); await H4.waitForFunction(() => historyData.length > 10);
      await H4.context().route(u => u.pathname === "/" && u.searchParams.has("testversion"), async x => { await new Promise(f => setTimeout(f, 2500)); await x.continue(); });
      await H4.evaluate(() => { setInterval(() => { if (!localStorage.getItem("eigeneDaten")) return; localStorage.setItem("fmTage", JSON.stringify({ x: { wetter: { regen: 1 } } })); historyData = historyData.slice(2); saveHistoryStorage(); lagerData.agf.bestand = 1; saveLagerStorage(); }, 50); testGemeinsamStarten(); });
      await H4.waitForFunction(() => { try { return testEigeneDaten() && testGemeinsamBereit; } catch (e) { return false; } }, null, { timeout: 60000 });
      await H4.waitForTimeout(8000); await bereit(H4); await ruhig();
      for (const p of [T, H2, H4]) assert.deepStrictEqual(await p.evaluate(() => [historyData.length, lagerData.agf.bestand, Object.values(fmTage).filter(x => x.rest).length]), soll);
      await H4.close();
    });

    await pruefe("Gemerkte Tage auf dem Handy verloren (leer, unlesbar) → kommen vom Betrieb zurück, auf dem Tablet bleibt alles", async () => {
      await ruhig();
      const tage = p => p.evaluate(() => Object.values(fmTage).filter(x => x.rest).length), soll = await tage(T);
      assert(soll >= 8, "zu wenige Tage: " + soll);
      for (const kaputt of ["{}", '{"2026-1']) {
        await H2.evaluate(w => { localStorage.setItem("fmTage", w); testGemeinsamLaedt = true; }, kaputt); await H2.reload(); await ruhig();
        assert.deepStrictEqual([await tage(H2), await tage(T)], [soll, soll], kaputt);
      }
    });

    await pruefe("Sperre: Transaktionen gehen nur in die Testkopie, nie in den echten Betrieb", async () => {
      await ruhig();
      const r = await T.evaluate(async bid => { const v = async f => { try { await f(); return "GING"; } catch (e) { return "gesperrt"; } };
        const ref = db.doc("betriebe/" + bid + "/daten/futter");
        return [await v(() => db.runTransaction(async tx => { tx.set(ref, { x: 1 }); })), await v(() => testKopieTransaktion(async tx => { tx.set(ref, { x: 1 }); })),
          await v(() => testKopieTransaktion(async tx => { tx.set(db.doc("test/" + bid + "/daten/fressmenge"), { x: 1 }); }))]; }, bid);
      assert.deepStrictEqual(r, ["gesperrt", "gesperrt", "gesperrt"]);
    });

    await pruefe("Keine Seitenfehler", async () => {
      const f = meldungen.filter(x => x.startsWith("SEITENFEHLER")); if (f.length) console.log("   " + f.join(" | "));
      assert.deepStrictEqual(f, []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nTABLET-TEST ROT (${fehler} Fehler)` : "\nTABLET-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
