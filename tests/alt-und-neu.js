// Test (Fritz 24.12.2026): die jetzige App (main, 9310ae2) und die neue Fassung arbeiten gleichzeitig mit denselben Daten eines Betriebs.
// Die alte Fassung schickt Rationen und Einstellungen immer im Ganzen – die neue muss dafür sorgen, dass nichts still verloren geht.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/alt-und-neu.js"
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { execSync } = require("child_process");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const JETZIGE_APP = "9310ae2";
const PORT_ALT = 5140, PORT_NEU = 5141;
const PORTS = { fs: "8080", auth: "9099" };           // Emulator-Ports (die alte Fassung bekommt dieselben)
const ALT = path.join(__dirname, ".tmp", "alt-und-neu"), BILDER = path.join(__dirname, ".tmp", "bilder");

async function main() {
  fs.mkdirSync(ALT, { recursive: true }); fs.mkdirSync(BILDER, { recursive: true });
  const html = execSync(`git show ${JETZIGE_APP}:index.html`, { cwd: path.join(__dirname, ".."), maxBuffer: 64 << 20 }).toString();
  fs.writeFileSync(path.join(ALT, "index.html"), html.split("80" + "80").join(PORTS.fs).split("90" + "99").join(PORTS.auth));
  const sAlt = await starteServer(ALT, PORT_ALT), sNeu = await starteServer(path.join(__dirname, ".."), PORT_NEU);
  const browser = await chromium.launch();
  let fehler = 0;
  const meldungen = [];
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 14).join("\n   ")); }
  };
  const geraet = async (port, betrieb, name) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 } });
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(name + ": " + d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER " + name + ": " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(`http://localhost:${port}/?emulator=1`);
    if (betrieb) {
      await zugang.geraetEintragenOeffentlich(betrieb, await zugang.warteAufUid(page), name);
      await page.reload(); await zugang.warteAufApp(page, "emulator", true);
    } else await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv);
    return page;
  };
  const fertig = p => p.evaluate(() => cloudSyncFertig());
  const kern = p => p.evaluate(() => ({ kuehe: [data.kuehe.anz, data.kuehe.items.slice(0, 3).map(i => [i.name, i.kg])], faersen: data.faersen.anz, trocken: data.trocken.anz, agf: globalCfg.agfName, kg: globalCfg.mlfKg,
    history: historyData.map(e => [e.id, e.gesamt]).sort(), lager: Math.round(lagerData.agf.bestand * 100) / 100, lieferungen: lieferungen.map(x => x.id).sort() }));
  // warten, bis alle Geräte dasselbe zeigen und es so bleibt; dann den Stand liefern
  const alleGleich = async (...geraete) => {
    let letzter = "";
    for (let i = 0; i < 120; i++) {
      const s = []; for (const g of geraete) s.push(JSON.stringify(await kern(g)));
      if (new Set(s).size === 1 && s[0] === letzter) return JSON.parse(s[0]);
      letzter = new Set(s).size === 1 ? s[0] : ""; await geraete[0].waitForTimeout(500);
    }
    const s = []; for (const g of geraete) s.push(JSON.stringify(await kern(g)));
    throw new Error("Geräte zeigen Verschiedenes:\n" + s.join("\n"));
  };
  const netz = (p, an) => p.context().setOffline(!an);
  const hinweis = p => p.evaluate(() => { const e = document.getElementById("neuere-werte"); return e ? [...e.children].map(x => x.textContent) : null; });

  try {
    const A = await geraet(PORT_ALT, null, "Alt");
    const betrieb = await A.evaluate(() => betriebId);
    await A.evaluate(() => {
      Object.assign(data.kuehe, { anz: 50 }); data.kuehe.items[0] = { name: "Mais", kg: 20 }; data.kuehe.items[1] = { name: "Gras", kg: 15 }; data.kuehe.items[2] = { name: "Stroh", kg: 1 }; data.kuehe.items.find(i => i.type === "agf").kg = 2;
      data.faersen.anz = 30; data.faersen.items[0] = { name: "Mais", kg: 5 }; data.faersen.items.find(i => i.type === "agf").kg = 1; data.trocken.anz = 5; data.trocken.items[0] = { name: "Heu", kg: 6 }; data.trocken.items.find(i => i.type === "agf").kg = 0.5;
      globalCfg.agfName = "AGF"; lagerData.agf.bestand = 5000; save(); saveGlobal(); saveLagerStorage(); buildSettings(); buildCalc();
    });
    await fertig(A);
    const N = await geraet(PORT_NEU, betrieb, "Neu 1"), M = await geraet(PORT_NEU, betrieb, "Neu 2");

    await pruefe("Alte und neue Fassung sehen dieselben Daten; Änderungen gehen hin und her", async () => {
      await alleGleich(A, N, M);
      await N.evaluate(() => { data.kuehe.anz = 51; save(); }); await A.waitForFunction(() => data.kuehe.anz === 51);
      await A.evaluate(() => { data.kuehe.anz = 52; save(); }); await N.waitForFunction(() => data.kuehe.anz === 52);
      const s = await alleGleich(A, N, M); assert.strictEqual(s.kuehe[0], 52); assert.strictEqual(await hinweis(N), null);
    });

    await pruefe("Im selben Augenblick verschiedene Karten geändert (alt: Färsen, neu: Trockensteher) – beide Zahlen bleiben, ohne Nachfrage", async () => {
      for (let i = 0; i < 6; i++) {
        await Promise.all([
          A.evaluate(async i => { await new Promise(f => setTimeout(f, (i % 3) * 150)); data.faersen.anz = 40 + i; save(); }, i),
          N.evaluate(async i => { await new Promise(f => setTimeout(f, i >= 3 ? 200 : 0)); data.trocken.anz = 10 + i; save(); }, i)
        ]);
        await fertig(A); await fertig(N); await N.waitForTimeout(700);
        const s = await alleGleich(A, N, M);
        assert.deepStrictEqual([s.faersen, s.trocken], [40 + i, 10 + i], "Runde " + i);
      }
      assert.strictEqual(await hinweis(N), null); assert.strictEqual(await hinweis(M), null);
    });

    await pruefe("Altes Gerät war offline und schickt später seinen alten Stand: Hinweis auf den neuen Geräten, „Neuere Werte zurückholen“ stellt alles her – auch die Eingabe des alten Geräts bleibt", async () => {
      await netz(A, false);
      await N.evaluate(() => { data.kuehe.anz = 60; data.kuehe.items[1].kg = 17; save(); globalCfg.agfName = "AGF Neu"; saveGlobal(); }); await fertig(N);
      await M.waitForFunction(() => data.kuehe.anz === 60 && globalCfg.agfName === "AGF Neu");
      await N.evaluate(() => { const l = neueWerte(); l.forEach(x => { x.t -= 60000; }); neueWerteSichern(l); });   // nicht „eben erst“ geändert
      await M.evaluate(() => { neueWerte().forEach(x => { x.t -= 60000; }); neueWerteSichern(neueWerte()); });
      await A.evaluate(() => { data.faersen.anz = 77; data.kuehe.items[0].kg = 21; save(); saveGlobal(); });
      await A.waitForTimeout(700); await netz(A, true);
      await N.waitForFunction(() => data.faersen.anz === 77, null, { timeout: 60000 });
      await M.waitForFunction(() => document.getElementById("neuere-werte"), null, { timeout: 20000 });
      await N.waitForFunction(() => { const e = document.getElementById("neuere-werte"); return e && /Einstellung/.test(e.textContent) && /Tiere/.test(e.textContent); }, null, { timeout: 20000 });
      const h = await hinweis(N); assert.deepStrictEqual(h.slice(1, -3).sort(), ["Einstellung: AGF Neu → AGF", "Kühe · Gras: 17 → 15 kg", "Kühe · Tiere: 60 → 52"], JSON.stringify(h));
      await N.screenshot({ path: path.join(BILDER, "altneu-1.png") });
      await N.click("#neuere-werte button >> nth=0"); await fertig(N);
      const s = await alleGleich(A, N, M);
      assert.deepStrictEqual(s.kuehe, [60, [["Mais", 21], ["Gras", 17], ["Stroh", 1]]]); assert.strictEqual(s.faersen, 77); assert.strictEqual(s.agf, "AGF Neu");
      await M.waitForTimeout(500); assert.strictEqual(await hinweis(N), null); assert.strictEqual(await hinweis(M), null);
    });

    await pruefe("Neues Gerät war dabei zu: Hinweis kommt beim Öffnen; „So lassen“ lässt den Wert und fragt nicht wieder", async () => {
      await netz(A, false);
      await N.evaluate(() => { data.kuehe.anz = 64; save(); }); await fertig(N); await M.waitForFunction(() => data.kuehe.anz === 64);
      await M.evaluate(() => { neueWerte().forEach(x => { x.t -= 60000; }); neueWerteSichern(neueWerte()); }); await M.goto("about:blank");
      await N.evaluate(() => { neueWerte().forEach(x => { x.t -= 60000; }); neueWerteSichern(neueWerte()); }); await N.goto("about:blank");
      await A.evaluate(() => { data.faersen.anz = 78; save(); }); await A.waitForTimeout(600); await netz(A, true); await fertig(A);
      await M.goto(`http://localhost:${PORT_NEU}/?emulator=1`); await zugang.warteAufApp(M, "emulator", true);
      await M.waitForFunction(() => document.getElementById("neuere-werte"), null, { timeout: 30000 });
      assert((await hinweis(M)).includes("Kühe · Tiere: 64 → 60"), JSON.stringify(await hinweis(M)));
      await M.click("#neuere-werte button >> nth=1"); assert.strictEqual(await hinweis(M), null); assert.strictEqual(await M.evaluate(() => data.kuehe.anz), 60);
      await M.reload(); await zugang.warteAufApp(M, "emulator", true); await M.waitForTimeout(1500); assert.strictEqual(await hinweis(M), null);
      await N.goto(`http://localhost:${PORT_NEU}/?emulator=1`); await zugang.warteAufApp(N, "emulator", true); await N.waitForFunction(() => cloud.aktiv); await N.waitForTimeout(1500);
      assert.strictEqual(await hinweis(N), null, "„So lassen“ auf einem Gerät gilt für alle"); assert.strictEqual(await N.evaluate(() => data.kuehe.anz), 60);
    });

    await pruefe("Altes Gerät ändert einen Wert ganz normal (auf eine neue Zahl): kein Hinweis", async () => {
      await A.evaluate(() => { data.kuehe.anz = 59; data.kuehe.items[1].kg = 16; save(); });
      const s = await alleGleich(A, N, M); assert.strictEqual(s.kuehe[0], 59); assert.strictEqual(await hinweis(N), null); assert.strictEqual(await hinweis(M), null);
    });

    const aelter = p => p.evaluate(() => { neueWerte().forEach(x => { x.t -= 60000; }); neueWerteSichern(neueWerte()); });
    await pruefe("Langsam getippt (100 → 10 → 105) und zweimal geändert (21 → 22): Das alte Gerät dreht auf den ersten Wert zurück → Hinweis, Zurückholen stellt den letzten her", async () => {
      await N.evaluate(() => { data.kuehe.anz = 100; data.kuehe.items[0].kg = 20; save(); }); await fertig(N); await alleGleich(A, N, M);
      await netz(A, false);
      for (const [anz, kg] of [[10, 20.1], [11, 20.2], [12, 20.3], [13, 20.4], [14, 20.5], [15, 20.6], [16, 20.7], [17, 20.8], [18, 20.9], [19, 21], [105, 22]]) { await N.evaluate(([anz, kg]) => { data.kuehe.anz = anz; data.kuehe.items[0].kg = kg; save(); }, [anz, kg]); await fertig(N); await M.waitForFunction(a => data.kuehe.anz === a, anz); }
      await aelter(N); await aelter(M);
      await A.evaluate(() => { data.faersen.anz = 71; save(); }); await A.waitForTimeout(600); await netz(A, true); await fertig(A);
      for (const g of [N, M]) await g.waitForFunction(() => document.getElementById("neuere-werte"), null, { timeout: 30000 });
      const h = await hinweis(M); assert(h.includes("Kühe · Tiere: 105 → 100") && h.includes("Kühe · Mais: 22 → 20 kg"), JSON.stringify(h));
      await M.click("#neuere-werte button >> nth=0"); await fertig(M);
      const s = await alleGleich(A, N, M); assert.strictEqual(s.kuehe[0], 105); assert.strictEqual(s.kuehe[1][0][1], 22); assert.strictEqual(s.faersen, 71);
      await N.waitForFunction(() => !document.getElementById("neuere-werte"), null, { timeout: 15000 });
    });

    await pruefe("Zurückgedreht, während ein anderes neues Gerät inzwischen etwas anderes gespeichert hat: Das später geöffnete Gerät meldet es trotzdem", async () => {
      await netz(A, false); await N.evaluate(() => { data.kuehe.anz = 120; save(); }); await fertig(N); await aelter(N); await N.goto("about:blank");
      await M.waitForFunction(() => data.kuehe.anz === 120); await M.goto("about:blank");
      await A.evaluate(() => { data.faersen.anz = 72; save(); }); await A.waitForTimeout(600); await netz(A, true); await fertig(A);
      const D = await geraet(PORT_NEU, betrieb, "Neu 3"); await D.waitForFunction(() => data.kuehe.anz === 105); await D.evaluate(() => { data.kaelber.anz = 13; save(); }); await fertig(D);
      await N.goto(`http://localhost:${PORT_NEU}/?emulator=1`); await zugang.warteAufApp(N, "emulator", true);
      await N.waitForFunction(() => document.getElementById("neuere-werte"), null, { timeout: 30000 }); assert((await hinweis(N)).includes("Kühe · Tiere: 120 → 105"), JSON.stringify(await hinweis(N)));
      await N.click("#neuere-werte button >> nth=0"); await fertig(N); await M.goto(`http://localhost:${PORT_NEU}/?emulator=1`); await zugang.warteAufApp(M, "emulator", true); await M.waitForFunction(() => cloud.aktiv);
      const s = await alleGleich(A, N, M, D); assert.strictEqual(s.kuehe[0], 120); assert.strictEqual(s.faersen, 72); await D.context().close();
    });

    await pruefe("Liste in den Einstellungen wieder geleert (Karte eingeblendet), das alte Gerät dreht sie zurück → Hinweis", async () => {
      await N.evaluate(() => { globalCfg.kategorienAus = ["bullen"]; saveGlobal(); }); await fertig(N); await A.waitForFunction(() => (globalCfg.kategorienAus || []).length === 1); await M.waitForFunction(() => (globalCfg.kategorienAus || []).length === 1);
      await netz(A, false); await N.evaluate(() => { globalCfg.kategorienAus = []; saveGlobal(); }); await fertig(N); await aelter(N); await M.waitForFunction(() => globalCfg.kategorienAus.length === 0); await aelter(M);
      await A.evaluate(() => { globalCfg.agfKg = 1234; saveGlobal(); }); await A.waitForTimeout(600); await netz(A, true); await fertig(A);
      await M.waitForFunction(() => document.getElementById("neuere-werte"), null, { timeout: 30000 }); await M.click("#neuere-werte button >> nth=0"); await fertig(M); await alleGleich(A, N, M);
      for (const g of [N, M, A]) await g.waitForFunction(() => globalCfg.kategorienAus.length === 0 && globalCfg.agfKg === 1234, null, { timeout: 15000 });
    });

    await pruefe("Das alte Gerät stellt gleich danach bewusst wieder den alten Wert ein: höchstens einmal von selbst zurück, dann wird gefragt", async () => {
      await N.evaluate(() => { data.trocken.anz = 9; save(); }); await fertig(N); await alleGleich(A, N, M);
      await N.evaluate(() => { data.trocken.anz = 15; save(); }); await fertig(N); await A.waitForFunction(() => data.trocken.anz === 15);
      for (let i = 0; i < 2; i++) { await A.evaluate(() => { data.trocken.anz = 9; save(); }); await fertig(A); await A.waitForTimeout(2500); if ((await A.evaluate(() => data.trocken.anz)) === 9) break; }
      await A.waitForTimeout(1500); assert.strictEqual(await A.evaluate(() => data.trocken.anz), 9, "die bewusste Eingabe wurde zweimal überschrieben");
      const da = (await hinweis(N)) ? N : M; await da.waitForFunction(() => document.getElementById("neuere-werte"), null, { timeout: 15000 }); await da.click("#neuere-werte button >> nth=1"); await fertig(da);
      const s = await alleGleich(A, N, M); assert.strictEqual(s.trocken, 9); await A.waitForTimeout(1000); for (const g of [N, M]) assert.strictEqual(await hinweis(g), null);
    });

    await pruefe("Speichern und Lieferung auf beiden zur selben Zeit: alles genau einmal da, Lager stimmt", async () => {
      const vor = (await alleGleich(A, N, M)).lager;
      await Promise.all([A.evaluate(() => saveHistory("faersen")), N.evaluate(() => { saveHistory("kuehe"); lieferungen.unshift({ id: "n1", produkt: "agf", datum: getToday(), menge: 1000 }); lagerData.agf.bestand += 1000; saveLieferungen(); saveLagerStorage(); }),
        M.evaluate(() => saveHistory("trocken"))]);
      const s = await alleGleich(A, N, M);
      const soll = await N.evaluate(() => historyData.reduce((x, e) => x + e.agf, 0));
      assert.strictEqual(s.history.length, 3); assert.deepStrictEqual(s.lieferungen, ["n1"]); assert.strictEqual(s.lager, Math.round((vor + 1000 - soll) * 100) / 100);
    });

    await pruefe("Uhrzeit auf dem neuen Gerät berichtigt, danach löscht das alte Gerät den Eintrag: überall weg, Futter genau einmal zurück", async () => {
      const vor = await alleGleich(A, N, M);
      const e = await N.evaluate(() => { const e = historyData.find(x => x.kategorie === "kuehe"); e.zeit = "2026-12-25T05:10:00.000Z"; saveHistoryStorage(); return { id: e.id, agf: e.agf }; });
      await fertig(N); await A.waitForFunction(() => historyData.some(x => x.zeit === "2026-12-25T05:10:00.000Z"), null, { timeout: 20000 });
      await A.evaluate(id => deleteHistory(id), e.id); await fertig(A); await A.waitForTimeout(1500);
      await A.reload(); await zugang.warteAufApp(A, "emulator", true); await A.waitForFunction(() => cloud.aktiv); await A.waitForTimeout(1000);
      const s = await alleGleich(A, N, M);
      assert.strictEqual(s.history.length, vor.history.length - 1); assert(!s.history.some(x => x[0] === e.id)); assert.strictEqual(s.lager, Math.round((vor.lager + e.agf) * 100) / 100);
    });

    await pruefe("Beide offline gespeichert: nach dem Verbinden alles da, Lager stimmt", async () => {
      const vor = await alleGleich(A, N, M);
      await netz(A, false); await netz(N, false);
      await A.evaluate(() => { data.kuehe.anz = 41; save(); saveHistory("kuehe"); }); await N.evaluate(() => { lieferungen.unshift({ id: "n2", produkt: "agf", datum: getToday(), menge: 500 }); lagerData.agf.bestand += 500; saveLieferungen(); saveLagerStorage(); data.trocken.anz = 9; save(); });
      await A.waitForTimeout(700); await netz(N, true); await fertig(N); await netz(A, true); await fertig(A);
      const s = await alleGleich(A, N, M);
      assert.strictEqual(s.history.length, vor.history.length + 1); assert(s.lieferungen.includes("n2")); assert.strictEqual(s.kuehe[0], 41); assert.strictEqual(s.trocken, 9);
      assert.strictEqual(s.lager, Math.round((vor.lager + 500 - 82) * 100) / 100);
    });

    await pruefe("Schalter Fressmenge auf dem neuen Gerät an: das alte rechnet und speichert unverändert weiter", async () => {
      const vor = await kern(A);
      await N.evaluate(() => { fmWetterHolen = async () => { }; fmStallzahlenHolen = async () => { }; fmHauptschalter(true); einfOffen = null; einfMerken("milch"); einfBauen(); buildCalc(); }); await fertig(N); await A.waitForTimeout(1500);
      assert.deepStrictEqual(await kern(A), vor);
      await A.evaluate(() => { data.faersen.anz = 81; save(); }); const s = await alleGleich(A, N, M); assert.strictEqual(s.faersen, 81);
      await M.waitForFunction(() => fmAn(), null, { timeout: 15000 });
      assert(await N.evaluate(() => !!data.restRation), "eigene Ration der Restmischung fehlt");
    });

    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } finally {
    await browser.close(); sAlt.close(); sNeu.close();
  }
  console.log(fehler ? `ALT-UND-NEU-TEST ROT (${fehler} Fehler)` : "ALT-UND-NEU-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
