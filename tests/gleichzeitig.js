// Test (Gegenprüfung 25.12.2026): Zwei Geräte arbeiten gleichzeitig mit denselben Daten – nichts geht still verloren, das Lager stimmt,
// es wird nicht endlos hin und her geschickt. Dazu: Gerätespeicher voll, beschädigte Backups, Backup von einem Regentag. Nur gegen den Emulator.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/gleichzeitig.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5150;
const URL = `http://localhost:${PORT}/?emulator=1`;
const SCHREIBEN = /Write\/channel/;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  const tmp = path.join(__dirname, ".tmp", "gleichzeitig"); fs.mkdirSync(tmp, { recursive: true });
  let fehler = 0; const meldungen = []; let antworten = [];
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 12).join("\n   ")); }
  };
  const seite = async (context, name) => {
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(name + ": " + d.message()); const nein = antworten.some(t => d.message().includes(t)); if (nein) d.dismiss(); else d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER " + name + ": " + e.message));
    page.schreiben = 0; page.on("request", r => { if (r.method() === "POST" && SCHREIBEN.test(r.url())) page.schreiben++; });
    return page;
  };
  const geraet = async (betrieb, name) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" }));
    const page = await seite(context, name);
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(URL);
    if (betrieb) { await zugang.geraetEintragenOeffentlich(betrieb, await zugang.warteAufUid(page), name); await page.reload(); await zugang.warteAufApp(page, "emulator", true); }
    else await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv);
    return page;
  };
  const fertig = p => p.evaluate(() => cloudSyncFertig());
  const netz = (p, an) => p.context().setOffline(!an);
  const kern = p => p.evaluate(() => ({ kuehe: data.kuehe.items.slice(0, 5).map(i => [i.name || i.type, i.kg]), anz: data.kuehe.anz, faersen: data.faersen.items.slice(0, 4).map(i => [i.name || i.type, i.kg]),
    rest: data.restRation ? data.restRation.items.slice(0, 3).map(i => [i.name || i.type, i.kg]) : null, agf: Math.round(lagerData.agf.bestand * 100) / 100, history: historyData.map(e => e.id).sort(), lieferungen: lieferungen.map(l => l.id).sort() }));
  const alleGleich = async (...geraete) => {
    let letzter = "", s = [];
    for (let i = 0; i < 100; i++) {
      s = []; for (const g of geraete) s.push(JSON.stringify(await kern(g)));
      if (new Set(s).size === 1 && s[0] === letzter) return JSON.parse(s[0]);
      letzter = new Set(s).size === 1 ? s[0] : ""; await geraete[0].waitForTimeout(400);
    }
    throw new Error("Geräte zeigen Verschiedenes:\n" + s.join("\n"));
  };
  const ruhig = async (...geraete) => { await geraete[0].waitForTimeout(1500); const vor = geraete.map(g => g.schreiben); await geraete[0].waitForTimeout(4000); assert.deepStrictEqual(geraete.map(g => g.schreiben), vor, "es wird weiter geschrieben, obwohl niemand etwas ändert"); };
  const laden = async (page, backup) => { const f = path.join(tmp, "backup.json"); fs.writeFileSync(f, JSON.stringify(backup)); const n = meldungen.length; await page.setInputFiles("#backupFile", f); for (let i = 0; i < 100 && !meldungen.slice(n).some(m => /Backup geladen|nichts geändert/.test(m)); i++) await page.waitForTimeout(100); await page.waitForTimeout(500); return meldungen.slice(n); };

  try {
    const M = await geraet(null, "M"), betrieb = await M.evaluate(() => betriebId);
    await M.evaluate(() => {
      data.kuehe.anz = 50; [["Gras", 15], ["Mais", 20], ["Stroh", 1], ["Heu", 2]].forEach(([name, kg], i) => { data.kuehe.items[i] = { name, kg }; }); data.kuehe.items.find(i => i.type === "agf").kg = 2;
      data.faersen.anz = 10; data.faersen.items[0] = { name: "Gras", kg: 8 }; data.faersen.items[1] = { name: "Mais", kg: 3 }; data.trocken.anz = 0;
      lagerData.agf.bestand = 5000; lagerData.mlf.bestand = 3000; save(); saveGlobal(); saveLagerStorage(); buildSettings(); buildCalc();
    });
    await fertig(M);
    const N = await geraet(betrieb, "N"); await alleGleich(M, N);

    await pruefe("Zwei Geräte ändern verschiedene Futter derselben Karte (eins ohne Netz): beide Änderungen bleiben", async () => {
      await netz(M, false); await M.evaluate(() => { data.kuehe.items[0].kg = 17; save(); }); await M.waitForTimeout(700);
      await N.evaluate(() => { data.kuehe.items[1].kg = 25; save(); }); await fertig(N); await N.waitForTimeout(500);
      await netz(M, true); await fertig(M);
      const s = await alleGleich(M, N); assert.deepStrictEqual(s.kuehe.slice(0, 2), [["Gras", 17], ["Mais", 25]]);
      await ruhig(M, N);
      for (const g of [M, N]) assert.strictEqual(await g.evaluate(() => !!document.getElementById("neuere-werte")), false, "Hinweis ohne Grund");
    });

    await pruefe("Dasselbe fast gleichzeitig mit Netz, 8 Runden (Kühe und Färsen): nichts geht verloren", async () => {
      for (let i = 0; i < 8; i++) {
        await Promise.all([
          M.evaluate(async i => { await new Promise(f => setTimeout(f, (i % 4) * 120)); data.kuehe.items[0].kg = 10 + i; data.faersen.items[1].kg = 3 + i; save(); }, i),
          N.evaluate(async i => { await new Promise(f => setTimeout(f, i > 3 ? 180 : 0)); data.kuehe.items[1].kg = 20 + i; data.faersen.items[0].kg = 8 + i; save(); }, i)
        ]);
        await fertig(M); await fertig(N); await N.waitForTimeout(500);
        const s = await alleGleich(M, N);
        assert.deepStrictEqual([s.kuehe[0][1], s.kuehe[1][1], s.faersen[0][1], s.faersen[1][1]], [10 + i, 20 + i, 8 + i, 3 + i], "Runde " + i);
      }
      await ruhig(M, N);
    });

    await pruefe("Dieselbe Zeile auf beiden geändert: überall gilt derselbe Wert; ein drittes, neu geöffnetes Gerät sieht ihn auch", async () => {
      await netz(M, false); await M.evaluate(() => { data.kuehe.items[2].kg = 1.5; save(); }); await M.waitForTimeout(600);
      await N.evaluate(() => { data.kuehe.items[2].kg = 1.2; save(); }); await fertig(N); await netz(M, true); await fertig(M);
      const s = await alleGleich(M, N); assert([1.5, 1.2].includes(s.kuehe[2][1]), JSON.stringify(s.kuehe));
      await N.reload(); await zugang.warteAufApp(N, "emulator", true); await N.waitForFunction(() => cloud.aktiv); assert.deepStrictEqual((await alleGleich(M, N)).kuehe, s.kuehe); await ruhig(M, N);
    });

    await pruefe("Ein Gerät sortiert um, das andere ändert gleichzeitig ein Futter: kein Futter doppelt, keins weg", async () => {
      await netz(M, false); await M.evaluate(() => { const l = data.kuehe.items; [l[0], l[1]] = [l[1], l[0]]; save(); }); await M.waitForTimeout(600);
      await N.evaluate(() => { data.kuehe.items[3].kg = 4; save(); }); await fertig(N); await netz(M, true); await fertig(M);
      const s = await alleGleich(M, N); assert.deepStrictEqual(s.kuehe.slice(0, 4).map(x => x[0]).sort(), ["Gras", "Heu", "Mais", "Stroh"], JSON.stringify(s.kuehe)); assert.strictEqual(s.kuehe.find(x => x[0] === "Heu")[1], 4);
      await netz(M, false); await M.evaluate(() => { const l = data.kuehe.items; [l[0], l[1]] = [l[1], l[0]]; save(); }); await M.waitForTimeout(600);
      await N.evaluate(() => { data.kuehe.items[0].kg = 33; save(); }); await fertig(N); await netz(M, true); await fertig(M);
      const t = await alleGleich(M, N); assert.deepStrictEqual(t.kuehe.slice(0, 4).map(x => x[0]).sort(), ["Gras", "Heu", "Mais", "Stroh"], JSON.stringify(t.kuehe)); await ruhig(M, N);
    });

    await pruefe("Zwei Geräte löschen denselben Eintrag (eins ohne Netz): Futter kommt genau einmal zurück", async () => {
      await M.evaluate(() => saveHistory("kuehe")); await fertig(M);
      const vor = await alleGleich(M, N), id = vor.history[0], agf = await M.evaluate(() => historyData[0].agf); assert(agf > 0);
      await netz(M, false); await M.evaluate(i => deleteHistory(i), id); await N.evaluate(i => deleteHistory(i), id); await fertig(N); await M.waitForTimeout(500); await netz(M, true); await fertig(M);
      const s = await alleGleich(M, N); assert.strictEqual(s.history.length, 0); assert.strictEqual(s.agf, Math.round((vor.agf + agf) * 100) / 100);
    });

    await pruefe("Zwei Geräte löschen dieselbe Lieferung zur selben Zeit: Bestand stimmt; auch nach dem Neuladen", async () => {
      const vor = (await alleGleich(M, N)).agf;
      await M.evaluate(() => { lieferungen.unshift({ id: "l1", produkt: "agf", datum: getToday(), menge: 3000 }); lagerData.agf.bestand += 3000; saveLieferungen(); saveLagerStorage(); }); await fertig(M);
      assert.strictEqual((await alleGleich(M, N)).agf, vor + 3000);
      await Promise.all([M.evaluate(() => deleteLieferung("l1")), N.evaluate(() => deleteLieferung("l1"))]); await fertig(M); await fertig(N);
      assert.strictEqual((await alleGleich(M, N)).agf, vor);
      await M.reload(); await zugang.warteAufApp(M, "emulator", true); await M.waitForFunction(() => cloud.aktiv);
      const s = await alleGleich(M, N); assert.strictEqual(s.agf, vor); assert.deepStrictEqual(s.lieferungen, []);
      assert.deepStrictEqual(await M.evaluate(() => JSON.parse(localStorage.getItem("lagerEigene")).extra), {}, "Rückbuchung bleibt im Gerät liegen");
    });

    await pruefe("Gelöschter Eintrag kommt mit einem Backup zurück und wird noch einmal gelöscht: Futter kommt wieder zurück", async () => {
      await M.evaluate(() => saveHistory("kuehe")); await fertig(M); const s0 = await alleGleich(M, N);
      const backup = await M.evaluate(() => JSON.parse(JSON.stringify({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed }))), id = s0.history[0], agf = backup.historyData[0].agf;
      await M.evaluate(i => deleteHistory(i), id); await fertig(M); assert.strictEqual((await alleGleich(M, N)).agf, Math.round((s0.agf + agf) * 100) / 100);
      await laden(M, backup); await fertig(M); assert.deepStrictEqual(await alleGleich(M, N), s0);
      await N.evaluate(i => deleteHistory(i), id); await fertig(N);
      const s = await alleGleich(M, N); assert.strictEqual(s.history.length, 0); assert.strictEqual(s.agf, Math.round((s0.agf + agf) * 100) / 100);
    });

    await pruefe("App zweimal im selben Browser offen: beide Fenster buchen ins Lager, nichts geht verloren", async () => {
      const vor = (await alleGleich(M, N)).agf, Z = await seite(M.context(), "M2");
      await Z.goto(URL); await zugang.warteAufApp(Z, "emulator", true); await Z.waitForFunction(() => cloud.aktiv);
      for (const [p, kg] of [[M, 100], [Z, 20], [M, 7]]) { await p.evaluate(kg => { lagerData.agf.bestand -= kg; saveLagerStorage(); }, kg); await p.waitForTimeout(600); }
      await fertig(M); await fertig(Z); assert.strictEqual((await alleGleich(M, N, Z)).agf, Math.round((vor - 127) * 100) / 100);
      await Z.close();
    });

    await pruefe("Uhr eines Geräts geht 2 Tage vor: kein Hin und Her, die Einstellung gilt überall – und die nächste Änderung eines anderen Geräts auch", async () => {
      for (const p of [M, N]) await p.evaluate(() => { fmWetterHolen = async () => { }; fmStallzahlenHolen = async () => { }; });
      await M.evaluate(() => { fmHauptschalter(true); einfOffen = null; einfMerken("milch"); einfBauen(); }); await fertig(M); await N.waitForFunction(() => fmAn(), null, { timeout: 20000 });
      await M.evaluate(() => { fmCfg.werte = { ...(fmCfg.werte || {}), regenMm: 3 }; fmSpeichern(); }); await N.waitForFunction(() => fmWert("regenMm") === 3, null, { timeout: 20000 }); await N.waitForTimeout(1500);
      await N.evaluate(() => { const D = Date, jetzt = D.now.bind(D), vor = 2 * 86400000; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt() + vor); } static now() { return jetzt() + vor; } }; });
      await N.evaluate(() => { fmCfg.werte = { ...(fmCfg.werte || {}), regenMm: 5 }; fmSpeichern(); });
      await M.waitForFunction(() => fmWert("regenMm") === 5, null, { timeout: 20000 }); await ruhig(M, N); assert.strictEqual(await N.evaluate(() => fmWert("regenMm")), 5);
      await M.evaluate(() => { fmCfg.werte = { ...(fmCfg.werte || {}), regenMm: 4 }; fmSpeichern(); });
      await N.waitForFunction(() => fmWert("regenMm") === 4, null, { timeout: 20000 }); await ruhig(M, N); assert.strictEqual(await M.evaluate(() => fmWert("regenMm")), 4);
      await N.reload(); await zugang.warteAufApp(N, "emulator", true); await N.waitForFunction(() => cloud.aktiv);
    });

    await pruefe("Eigene Ration der Restmischung: verschiedene Futter gleichzeitig geändert – beide bleiben", async () => {
      await M.evaluate(() => { restRationStarten(); data.restRation.items[0] = { name: "Gras", kg: 5 }; data.restRation.items[1] = { name: "Mais", kg: 6 }; save(); }).catch(async () => { await M.evaluate(() => { data.restRation = data.restRation || JSON.parse(JSON.stringify(data.faersen)); data.restRation.items[0] = { name: "Gras", kg: 5 }; data.restRation.items[1] = { name: "Mais", kg: 6 }; save(); }); });
      await fertig(M); await N.waitForFunction(() => data.restRation && data.restRation.items[1].kg === 6, null, { timeout: 20000 });
      await Promise.all([M.evaluate(() => { data.restRation.items[0].kg = 7; save(); }), N.evaluate(() => { data.restRation.items[1].kg = 9; save(); })]); await fertig(M); await fertig(N);
      const s = await alleGleich(M, N); assert.deepStrictEqual(s.rest.slice(0, 2), [["Gras", 7], ["Mais", 9]]); await ruhig(M, N);
    });

    await pruefe("Backup von einem Regentag, Fressmenge-Einstellungen nicht übernommen: die normalen Mengen gelten, nicht die nassen", async () => {
      const backup = await M.evaluate(() => {
        const b = JSON.parse(JSON.stringify({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed })); b.data.kuehe.items[0] = { name: "Gras", kg: 21 }; b.data.kuehe.items[1] = { name: "Mais", kg: 15.08 };
        const fm = JSON.parse(JSON.stringify(fmCfg)); fm.tagesZuschlag = { datum: "2026-12-20", art: "regen", prozent: 5, karten: { kuehe: [{ i: 0, typ: null, name: "Gras", vorher: 20, nachher: 21, p: 5 }, { i: 1, typ: null, name: "Mais", vorher: 15, nachher: 15.08, p: 0.5 }] } };
        return { ...b, zusatz: { fressmenge: fm } };
      });
      antworten = ["Fressmenge-Einstellungen aus dem Backup"]; const m = await laden(M, backup); antworten = []; assert(m.some(x => x.includes("Fressmenge-Einstellungen aus dem Backup")), JSON.stringify(m)); await fertig(M);
      const s = await alleGleich(M, N); assert.deepStrictEqual(s.kuehe.slice(0, 2), [["Gras", 20], ["Mais", 15]]);
    });

    await pruefe("Beschädigtes Backup (leeres Futterfeld, Lieferung ohne Angaben): wird abgelehnt, nichts geändert; fehlende Restmischung stört nicht", async () => {
      const gut = await M.evaluate(() => JSON.parse(JSON.stringify({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed }))), vor = await kern(M);
      const a = JSON.parse(JSON.stringify(gut)); a.data.kuehe.items[2] = null; const b = JSON.parse(JSON.stringify(gut)); b.lieferungen = [{}]; const c = JSON.parse(JSON.stringify(gut)); c.data.restRation = { items: [null] };
      for (const x of [a, b, c]) { assert((await laden(M, x)).some(m => m.includes("nichts geändert")), "nicht abgelehnt"); assert.deepStrictEqual(await kern(M), vor); }
      const d = JSON.parse(JSON.stringify(gut)); delete d.data.restbullen; assert((await laden(M, d)).some(m => m.includes("Backup geladen"))); assert.deepStrictEqual(await kern(M), vor); assert(await M.evaluate(() => !!data.restbullen));
    });

    await pruefe("Text aus Backup oder von anderen Geräten läuft nie als Seitencode (Rechner-Verlauf, Warnstufen, Name der Restmischung)", async () => {
      const boese = `<img src=x onerror="window.boese=1">`;
      const b = await M.evaluate(t => JSON.parse(JSON.stringify({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed, zusatz: { calcHist: [t, "1+1 = 2"] } })), boese);
      await laden(M, b); await M.evaluate(() => { renderHist(); }); await M.waitForTimeout(300);
      assert.strictEqual(await M.evaluate(() => window.boese), undefined); assert((await M.textContent("#hist")).includes("1+1 = 2"));
      const { dokument } = await M.evaluate(async t => { const d = db.doc("betriebe/" + betriebId + "/daten/lager"); await d.set({ inhalt: { agf: { orange: `"><img src=x onerror="window.boese=1">` } } }, { merge: true }); return { dokument: 1 }; }, boese); assert(dokument);
      await N.waitForTimeout(1500); await N.evaluate(() => { showTab("history"); buildHistory(); }); await N.waitForTimeout(500); assert.strictEqual(await N.evaluate(() => window.boese), undefined);
      await M.evaluate(() => { lagerData.agf.orange = 5; saveLagerStorage(); }); await fertig(M);
      await M.evaluate(t => { globalCfg.restbullenName = nameSauber(t); }, "Rest <b>x</b>"); assert(!(await M.evaluate(() => globalCfg.restbullenName)).includes("<"));
    });

    await pruefe("Gerätespeicher voll: Die Meldung bleibt stehen, bis genau dieser Teil wieder gespeichert ist", async () => {
      await M.evaluate(() => { window.__echt = Storage.prototype.setItem; Storage.prototype.setItem = function (n, v) { if (n === "history") { const e = new Error("voll"); e.name = "QuotaExceededError"; throw e; } return window.__echt.call(this, n, v); }; saveHistory("kuehe"); });
      assert(await M.locator("#geraet-voll").isVisible(), "Meldung schon wieder weg"); await fertig(M);
      const s = await alleGleich(M, N); assert.strictEqual(s.history.length, 1);
      await M.evaluate(() => { Storage.prototype.setItem = window.__echt; saveHistoryStorage(); }); assert.strictEqual(await M.locator("#geraet-voll").count(), 0);
    });

    await pruefe("Neue Fassung lädt auch bei eingeschalteter Fressmenge von selbst, wartet aber bei halb ausgefülltem „Stall hinzufügen“; „5abc“ und „1.000“ sind kein Prozentwert", async () => {
      await fertig(M); await M.waitForFunction(() => !Object.keys(cloud.offen).length && !cloud.unterwegs);
      const r = await M.evaluate(() => { fmNeuStallOffen = true; const a = geradeRuhig(-1); fmNeuStallOffen = false; if (document.activeElement) document.activeElement.blur(); return { a, b: geradeRuhig(-1), z: ["5abc", "1.000", "", "-1", "5", "2,5 %", "0,5"].map(rzLesen).map(x => Number.isNaN(x) ? null : x) }; });
      assert.deepStrictEqual(r, { a: false, b: true, z: [null, null, null, null, 5, 2.5, 0.5] });
    });

    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\nGLEICHZEITIG-TEST ROT (${fehler} Fehler)` : "\nGLEICHZEITIG-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
