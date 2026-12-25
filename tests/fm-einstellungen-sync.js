// Test: Fressmenge-Einstellungen (fmCfg, u. a. alle Werte unter „Erweitert“) sind auf allen Geräten eines Betriebs gleich.
// Gespeichert unter test/{betriebId}/daten/fressmenge. Nur gegen den Emulator.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fm-einstellungen-sync.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { execSync } = require("child_process");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5097;
const URL = `http://localhost:${PORT}/?emulator=1`;
const FS_URL = "http://127.0.0.1:8080/v1/projects/demo-futterrechner/databases/(default)/documents";
const ALT_COMMIT = "7afc928";   // letzte Fassung vor diesem Umbau: fmCfg nur im Gerät

// „Tablet“: viele Fressmenge-Daten (Hauptgerät), „Handy“: wenig und teils andere Werte – beide von vor dieser Fassung
const TABLET = {
  an: true, tierzahlHM: true, regen: true, hitze: true, rationsvergleich: true, werte: { wagenRest: 25 },
  gruppen: [{ id: "g_kuehe", name: "Kühe", karte: "kuehe", art: "rest", staelle: ["stall1"], auswerten: true, zuschlag: 5 }],
  komponenten: { Grassilage: [{ ab: "2026-11-01", ts: 35, nel: 2.2, rp: 5.5, nxp: 4.8, rnb: 1, ca: 2, p: 1.2, preis: 40, quelle: "PDF" }] },
  tsZuordnung: { "Grassilage Schnitt 5/2": "Grassilage" },
  antworten: Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["g_kuehe|2026-10-" + String(i % 28 + 1).padStart(2, "0") + "|" + i, "ja"])),
  erledigt: Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["g_kuehe|2026-11-" + String(i % 28 + 1).padStart(2, "0") + "|mlp" + i, "2026-11-20T08:00:00.000Z"])),
  rationStand: { kuehe: { sig: "tablet", datum: "2026-11-01" } }
};
const HANDY = { an: true, tierzahlHM: false, regen: true, hitze: true, rationsvergleich: true, werte: { restZuschlag: 6 }, fvCodes: "7" };

async function neuesGeraet(browser, url = URL) {
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1280, height: 1600 } });
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  page.on("console", m => meldungen.push("KONSOLE: " + m.text()));
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(url);
  return { context, page, meldungen };
}
const uidVon = page => page.evaluate(async () => { while (!geraeteUid) await new Promise(r => setTimeout(r, 50)); return geraeteUid; });
const warteBis = (page, fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms });
const abgeglichen = page => warteBis(page, () => typeof fmSync !== "undefined" && !fmSync.erst && !!fmSync.stand, null, 30000);
const fertig = page => page.evaluate(async () => { if (typeof fmSendenJetzt === "function") fmSendenJetzt(); await db.waitForPendingWrites(); });
const wert = (page, k) => page.evaluate(k => fmWert(k), k);
const setzen = (page, k, v) => page.evaluate(([k, v]) => { const f = { value: v }; fmWertSetzen(k, f); return f.value; }, [k, v]);
async function cloudDok(betrieb) {
  const r = await fetch(`${FS_URL}/test/${betrieb}/daten/fressmenge`, { headers: { Authorization: "Bearer owner" } });
  if (r.status === 404) return null;
  const d = await r.json();
  const f = d.fields || {}, m = x => (x && x.mapValue && x.mapValue.fields) || {};
  const teile = Object.fromEntries(Object.entries(m(f.teile)).map(([k, v]) => [k, v.stringValue]));
  return { teile, zeiten: m(f.zeiten), umfang: f.umfang };
}
// Gerät in den Betrieb eintragen, gespeicherte Fressmenge-Daten von vor dieser Fassung ins Gerät legen, neu laden
async function geraetMitAltdaten(browser, betrieb, name, cfg) {
  const g = await neuesGeraet(browser);
  const uid = await uidVon(g.page);
  await g.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
  if (cfg) await g.page.evaluate(c => localStorage.setItem("fressmenge", JSON.stringify(c)), cfg);
  await zugang.geraetEintragenOeffentlich(betrieb, uid, name);
  await g.page.reload();
  await zugang.warteAufApp(g.page, "emulator", true);
  return g;
}

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 4).join("\n   ")); }
  };
  const betrieb = `fm-sync-${Date.now()}`;
  await zugang.adminSchreiben(`betriebe/${betrieb}`, { name: "Fressmenge-Sync" });
  let A, B, C;
  try {
    await pruefe("Erster Abgleich: Handy zuerst, dann Tablet – die Tablet-Einstellungen gehen nicht verloren", async () => {
      B = await geraetMitAltdaten(browser, betrieb, "Handy", HANDY);
      await abgeglichen(B.page); await fertig(B.page);
      const d1 = await cloudDok(betrieb);
      assert(d1, "Handy hat seine Einstellungen nicht hochgeladen (Betrieb hatte noch nichts)");
      assert.strictEqual(d1.teile.w_restZuschlag, "6");
      A = await geraetMitAltdaten(browser, betrieb, "Tablet", TABLET);
      await abgeglichen(A.page); await fertig(A.page);
      // Tablet behält alles; nur was es nicht hatte (fvCodes vom Handy), kommt dazu
      const a = await A.page.evaluate(() => ({ werte: fmCfg.werte, hm: fmCfg.tierzahlHM, fv: fmCfg.fvCodes, gr: fmCfg.gruppen.map(g => g.id + ":" + (g.staelle || []).join("+") + ":" + g.zuschlag), komp: Object.keys(fmCfg.komponenten || {}), vor: !!fmVorAbgleich() }));
      assert.deepStrictEqual(a.werte, { wagenRest: 25 }, "Tablet-Werte (Erweitert) verändert: " + JSON.stringify(a.werte));
      assert.strictEqual(a.hm, true); assert.strictEqual(a.fv, "7");
      assert(a.gr.includes("g_kuehe:stall1:5"), "Tablet-Futtergruppe verändert: " + a.gr);
      assert.deepStrictEqual(a.komp, ["Grassilage"]);
      assert.strictEqual(a.vor, false, "Tablet zeigt unnötig den Hinweis „vorher eigene Einstellungen“");
      // Handy bekommt die Tablet-Werte, sein alter Stand bleibt gesichert
      await warteBis(B.page, () => fmWert("restZuschlag") === 4 && fmWert("wagenRest") === 25 && fmCfg.tierzahlHM === true && (fmCfg.gruppen || []).some(g => g.zuschlag === 5));
      const b = await B.page.evaluate(() => ({ fv: fmCfg.fvCodes, vor: fmVorAbgleich() }));
      assert.strictEqual(b.fv, "7");
      assert(b.vor && b.vor.cfg && b.vor.cfg.werte.restZuschlag === 6, "alter Handy-Stand nicht gesichert");
      const d2 = await cloudDok(betrieb);
      assert(!("rationStand" in d2.teile), "gerätelokaler Teil im Betrieb gelandet");
    });

    await pruefe("Wert unter „Erweitert“ auf Gerät A ändern → erscheint auf Gerät B (auch im Eingabefeld)", async () => {
      assert.strictEqual(await setzen(A.page, "restZielBis", "5,5"), "5,5");
      await warteBis(B.page, () => fmWert("restZielBis") === 5.5);
      await B.page.evaluate(() => { showTab("fressmenge"); fmEinrichtungZu = false; fmErweitertZu = false; fmErwOffen = "Reste und Mischen"; fmBauen(); });
      assert.strictEqual(await B.page.inputValue("#fm-restZielBis"), "5,5");
      // Schalter und Standard wiederherstellen gehen genauso
      await A.page.evaluate(() => fmSchalter("regen", false));
      await warteBis(B.page, () => fmCfg.regen === false);
    });

    await pruefe("Gerät B ändert offline (auch nach Neuladen ohne Netz) → kommt nach, A ändert gleichzeitig einen anderen Wert", async () => {
      await B.context.setOffline(true);
      await setzen(B.page, "restZielVon", "2,5");
      await setzen(A.page, "leerTage", "3");
      await B.page.waitForTimeout(1000);
      // App ohne Datenbank-Verbindung neu laden: die offline geänderte Einstellung muss noch da sein
      await B.context.setOffline(false);
      await B.context.route(/:(8080|9099)\//, r => r.abort());
      await B.page.reload();
      await zugang.warteAufApp(B.page, "emulator", true);
      assert.strictEqual(await wert(B.page, "restZielVon"), 2.5, "Offline-Änderung nach Neuladen weg");
      await B.context.unroute(/:(8080|9099)\//);
      await warteBis(A.page, () => fmWert("restZielVon") === 2.5, null, 40000);
      await warteBis(B.page, () => fmWert("leerTage") === 3 && fmWert("restZielBis") === 5.5, null, 40000);
    });

    await pruefe("Gleicher Wert auf beiden Geräten geändert (B offline zuerst, A danach) → der neuere (A) gilt überall", async () => {
      await B.context.setOffline(true);
      await setzen(B.page, "restZuschlag", "7");
      await B.page.waitForTimeout(300);
      await setzen(A.page, "restZuschlag", "8");
      await fertig(A.page);
      await B.context.setOffline(false);
      await warteBis(B.page, () => fmWert("restZuschlag") === 8, null, 40000);
      await B.page.waitForTimeout(2000);
      assert.strictEqual(await wert(A.page, "restZuschlag"), 8);
      assert.strictEqual(await wert(B.page, "restZuschlag"), 8);
      const d = await cloudDok(betrieb);
      assert.strictEqual(d.teile.w_restZuschlag, "8");
    });

    await pruefe("Standard wiederherstellen auf B → auf A wieder Standard", async () => {
      await B.page.evaluate(() => fmStandard());
      await warteBis(A.page, () => Object.keys(fmCfg.werte || {}).length === 0 && fmWert("restZuschlag") === 4, null, 30000);
    });

    // Seit 04.12. geht die Regen-/Hitze-Anpassung (tagesZuschlag) in der normalen App mit dem Betrieb (Test: fm-aufraeumen.js)
    await pruefe("Bleibt im Gerät: rationStand, Zuklappen (fmZu), Ansicht – tagesZuschlag kommt auf B an", async () => {
      await A.page.evaluate(() => { fmCfg.tagesZuschlag = { datum: fmIso(new Date()), art: "regen", karten: {} }; fmZuUmschalten("futtermittel"); fmCfgMerken(); });
      await fertig(A.page);
      await warteBis(B.page, () => !!fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.art === "regen");
      const b = await B.page.evaluate(() => ({ zu: fmZu.futtermittel, rs: fmCfg.rationStand && fmCfg.rationStand.kuehe && fmCfg.rationStand.kuehe.sig }));
      assert.notStrictEqual(b.zu, true, "Zuklappen kam auf B an");
      assert.notStrictEqual(b.rs, "tablet", "rationStand kam auf B an");
    });

    await pruefe("Ältere Fassung auf Gerät C: zerstört nichts; nach dem Update bekommt C die Einstellungen des Betriebs", async () => {
      const ordner = path.join(__dirname, ".tmp", "fm-alt");
      fs.mkdirSync(ordner, { recursive: true });
      fs.writeFileSync(path.join(ordner, "index.html"), execSync(`git show ${ALT_COMMIT}:index.html`, { cwd: path.join(__dirname, ".."), maxBuffer: 64 << 20 }).toString()
        .split("80" + "80").join("8080").split("90" + "99").join("9099"));   // Ports wie in diesem Teststand
      const vorher = await cloudDok(betrieb);
      C = await neuesGeraet(browser, `http://localhost:${PORT}/tests/.tmp/fm-alt/index.html?emulator=1`);
      const uid = await uidVon(C.page);
      await C.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Altes Gerät");
      await C.page.reload();
      await zugang.warteAufApp(C.page, "emulator", true);
      assert.strictEqual(await C.page.evaluate(() => typeof fmSync), "undefined", "C ist nicht die alte Fassung");
      await C.page.evaluate(() => { fmCfg.an = true; fmCfg.werte = { restZuschlag: 12, ausreisserQuote: 3 }; fmSpeichern(); data.kuehe.anz = 55; save(); });
      await C.page.evaluate(() => cloudSyncFertig());
      await C.page.waitForTimeout(1000);
      assert.deepStrictEqual(await cloudDok(betrieb), vorher, "alte Fassung hat die Einstellungen im Betrieb verändert");
      assert.strictEqual(await wert(A.page, "restZuschlag"), 4);
      // Update: dasselbe Gerät (gleiche Adresse/Anmeldung) öffnet die neue Fassung
      await C.page.goto(URL);
      await zugang.warteAufApp(C.page, "emulator", true);
      await abgeglichen(C.page);
      const c = await C.page.evaluate(() => ({ w: fmCfg.werte, vor: !!fmVorAbgleich() }));
      assert.deepStrictEqual(c.w, {}, "C hat die Einstellungen des Betriebs nicht übernommen: " + JSON.stringify(c.w));
      assert.strictEqual(c.vor, true, "alter Stand von C nicht gesichert");
      await C.page.waitForTimeout(1500);
      assert.strictEqual(await wert(A.page, "restZuschlag"), 4, "Altwerte von C haben das Tablet überschrieben");
      // Hinweis unter Erweitert, und auf Wunsch C's alten Stand für alle übernehmen
      await C.page.evaluate(() => { showTab("fressmenge"); fmEinrichtungZu = false; fmErweitertZu = false; fmBauen(); });
      assert(await C.page.locator(".fm-vor-abgleich").isVisible(), "Hinweis „vorher eigene Einstellungen“ fehlt");
      await C.page.click(".fm-vor-abgleich .save-btn");
      await warteBis(A.page, () => fmWert("restZuschlag") === 12 && fmWert("ausreisserQuote") === 3, null, 30000);
      await warteBis(B.page, () => fmWert("restZuschlag") === 12, null, 30000);
      assert.strictEqual(await C.page.locator(".fm-vor-abgleich").count(), 0);
    });

    await pruefe("Keine Seitenfehler", async () => {
      const alle = [A, B, C].filter(Boolean).flatMap(g => g.meldungen).filter(m => m.startsWith("SEITENFEHLER") || m.includes("Fressmenge-Einstellungen nicht"));
      assert.deepStrictEqual(alle, []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
