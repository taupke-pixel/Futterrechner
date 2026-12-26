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
  const tmp = path.join(__dirname, ".tmp", "gleichzeitig"); fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(path.join(__dirname, ".tmp", "bilder"), { recursive: true });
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
  // gemerkte Tage gehen gebündelt nach 3 s (R12) → erst 5 s warten, dann muss 9 s lang wirklich Ruhe sein
  const ruhig = async (...geraete) => { await geraete[0].waitForTimeout(5000); const vor = geraete.map(g => g.schreiben); await geraete[0].waitForTimeout(9000); assert.deepStrictEqual(geraete.map(g => g.schreiben), vor, "es wird weiter geschrieben, obwohl niemand etwas ändert"); };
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

    const setze = (p, i, kg) => p.evaluate(([i, kg]) => { data.kuehe.items[i].kg = kg; save(); }, [i, kg]);
    const grund = async () => { await M.evaluate(() => { [["Mais", 20], ["Gras", 15], ["Stroh", 1], ["Heu", 2]].forEach(([name, kg], i) => { data.kuehe.items[i] = { name, kg }; }); save(); }); await fertig(M); await alleGleich(M, N); };
    await pruefe("Die eigene, neuere Eingabe springt nicht zurück, wenn das andere Gerät dazwischen eine andere Zeile ändert (8 Abstände)", async () => {
      await grund();
      for (const [i, ms] of [0, 100, 200, 300, 400, 450, 550, 800].entries()) {
        await Promise.all([M.evaluate(async ([i, ms]) => { data.kuehe.items[0].kg = 21 + i; save(); await new Promise(f => setTimeout(f, ms)); data.kuehe.items[0].kg = 61 + i; save(); }, [i, ms]), N.evaluate(async i => { await new Promise(f => setTimeout(f, 60)); data.kuehe.items[1].kg = 31 + i; save(); }, i)]);
        await fertig(M); await fertig(N); await N.waitForTimeout(600); const t = await alleGleich(M, N); assert.deepStrictEqual([t.kuehe[0][1], t.kuehe[1][1]], [61 + i, 31 + i], "Abstand " + ms + " ms");
      }
      await ruhig(M, N);
    });

    await pruefe("Zwei Leute tippen gleichzeitig Ziffer für Ziffer in derselben Karte, 12 Runden: jede Zahl stimmt am Ende auf beiden Geräten", async () => {
      await grund(); const falsch = [];
      for (const g of [M, N]) await g.evaluate(() => { data.kuehe.collapsed = false; showTab("settings"); buildSettings(); });
      for (let runde = 0; runde < 12; runde++) {
        const soll = {};
        await Promise.all([M, N].map(async (g, i) => {
          const z = runde % 2 ? i + 1 : i, text = (10 + (runde * 13 + i * 29) % 80) + "." + (1 + (runde + i) % 9); soll[z] = Number(text);
          const feld = g.locator(`input[oninput*="data['kuehe'].items[${z}].kg"]`).first(); await g.waitForTimeout((runde * 170 + i * 90) % 500); await feld.click(); await g.keyboard.press("Control+A");
          for (const [n, x] of [...text].entries()) { await g.keyboard.type(x); await g.waitForTimeout(120 + (runde * 97 + n * 211 + i * 53) % 650); }
          await g.evaluate(() => document.activeElement && document.activeElement.blur());
        }));
        await fertig(M); await fertig(N); await N.waitForTimeout(900); const t = await alleGleich(M, N);
        Object.keys(soll).forEach(z => { if (t.kuehe[z][1] !== soll[z]) falsch.push([runde, z, soll[z], t.kuehe[z][1]]); });
      }
      assert.deepStrictEqual(falsch, []); for (const g of [M, N]) await g.evaluate(() => showTab("calc"));
    });

    const foto = async (p, id, datei) => { const g = p.viewportSize(); await p.setViewportSize({ width: 390, height: 600 }); await p.evaluate(id => document.getElementById(id).scrollIntoView({ block: "center" }), id); await p.waitForTimeout(400); await p.screenshot({ path: path.join(__dirname, ".tmp", "bilder", datei) }); await p.setViewportSize(g); };
    const doppelt = p => p.evaluate(() => { const e = document.getElementById("doppelt-geaendert"); return e ? [...e.children].map(x => x.textContent).filter(Boolean).slice(1, -2) : null; });
    await pruefe("Beide ändern denselben Wert, ohne voneinander zu wissen: Es gilt der spätere, und wer den früheren eingetippt hat, bekommt den Hinweis mit beiden Werten", async () => {
      const weg = async () => { for (const g of [M, N]) await g.evaluate(() => { neueWerteSichern(neueWerte().filter(x => x.z !== 3)); neueWerteZeigen(); }); };
      await grund(); await weg();
      // a) M ohne Netz zuerst, N später  b) N mit Netz zuerst, M später ohne Netz  c) beide mit Netz fast gleichzeitig
      await netz(M, false); await setze(M, 1, 31); await M.waitForTimeout(900); await setze(N, 1, 51); await fertig(N); await netz(M, true); await fertig(M); await M.waitForFunction(() => document.getElementById("doppelt-geaendert"), null, { timeout: 20000 });
      assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 51); assert.deepStrictEqual(await doppelt(M), ["Kühe · Gras: 31 → 51 kg"]); assert.strictEqual(await doppelt(N), null); await foto(M, "doppelt-geaendert", "altneu-3.png");
      await M.reload(); await zugang.warteAufApp(M, "emulator", true); await M.waitForFunction(() => document.getElementById("doppelt-geaendert"), null, { timeout: 20000 });
      await M.click("#doppelt-geaendert button >> nth=0"); await fertig(M); assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 31); assert.deepStrictEqual([await doppelt(M), await doppelt(N)], [null, null]);
      await grund(); await weg(); await netz(M, false); await setze(N, 1, 41); await fertig(N); await setze(M, 1, 42); await M.waitForTimeout(700); await netz(M, true); await fertig(M); await N.waitForFunction(() => document.getElementById("doppelt-geaendert"), null, { timeout: 20000 });
      assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 42); assert.deepStrictEqual(await doppelt(N), ["Kühe · Gras: 41 → 42 kg"]); assert.strictEqual(await doppelt(M), null);
      await N.click("#doppelt-geaendert button >> nth=1"); await fertig(N); assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 42); assert.strictEqual(await doppelt(N), null);
      await grund(); await weg(); await Promise.all([setze(M, 1, 61), N.evaluate(async () => { await new Promise(f => setTimeout(f, 40)); data.kuehe.items[1].kg = 62; save(); })]); await fertig(M); await fertig(N); await M.waitForTimeout(1500);
      assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 62); assert.deepStrictEqual(await doppelt(M), ["Kühe · Gras: 61 → 62 kg"]); assert.strictEqual(await doppelt(N), null); await weg(); await ruhig(M, N);
    });

    await pruefe("Nacheinander geändert (auch während das andere Gerät zu war oder schlief): kein Hinweis", async () => {
      await grund(); await setze(M, 1, 31); await fertig(M); await alleGleich(M, N); await setze(N, 1, 32); await fertig(N); await alleGleich(M, N); assert.deepStrictEqual([await doppelt(M), await doppelt(N)], [null, null]);
      await setze(M, 1, 33); await fertig(M); await alleGleich(M, N); await M.goto("about:blank");
      for (const kg of [34, 35, 36]) { await N.evaluate(() => { cloud.tippen = {}; }); await setze(N, 1, kg); await fertig(N); }   // mit langen Pausen dazwischen
      await M.goto(URL); await zugang.warteAufApp(M, "emulator", true); await M.waitForFunction(() => cloud.aktiv); await M.waitForTimeout(1500); assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 36); assert.strictEqual(await doppelt(M), null);
    });

    await pruefe("Umsortiert auf dem einen, ohne Netz geändert auf dem anderen (0 kg, umbenannt): jedes Futter genau einmal, die Änderung bleibt", async () => {
      for (const zuerst of ["M", "N"]) for (const [name, tun, soll] of [
        ["Gras auf 0", l => { l[1].kg = 0; }, { Mais: 20, Gras: 0 }], ["Mais auf 0", l => { l[0].kg = 0; }, { Mais: 0, Gras: 15 }], ["Gras umbenannt", l => { l[1].name = "Gras 2. Schnitt"; l[1].kg = 16; }, { Mais: 20, "Gras 2. Schnitt": 16 }]]) {
        await grund(); await netz(M, false); await netz(N, false);
        await M.evaluate(() => { const l = data.kuehe.items; [l[0], l[1]] = [l[1], l[0]]; save(); }); await N.evaluate(t => { new Function("l", "(" + t + ")(l)")(data.kuehe.items); save(); }, tun.toString()); await N.waitForTimeout(700);
        for (const g of zuerst === "M" ? [M, N] : [N, M]) { await netz(g, true); await fertig(g); await g.waitForTimeout(500); }
        const t = await alleGleich(M, N); assert.deepStrictEqual(Object.fromEntries(t.kuehe.slice(0, 2)), soll, name + ", zuerst verbunden: " + zuerst); assert.deepStrictEqual(t.kuehe.slice(2, 4), [["Stroh", 1], ["Heu", 2]]);
      }
      await ruhig(M, N);
    });

    await pruefe("Name Buchstabe für Buchstabe geändert, das andere Gerät schickt danach seine alte Liste: der neue Name bleibt", async () => {
      for (let runde = 0; runde < 6; runde++) {
        await grund(); await netz(N, false); await setze(N, 0, 22); await N.waitForTimeout(600);
        for (const n of ["Gra", "Gr", "G", "Gp", "Gps", "Gps 2"]) { await M.evaluate(n => { data.kuehe.items[1].name = n; save(); }, n); await fertig(M); }
        if (runde > 1) { await M.evaluate(() => { cloud.tippen = {}; data.kuehe.items[1].kg = 16; save(); }); await fertig(M); }   // später noch die Menge geändert
        await netz(N, true); await fertig(N); const t = await alleGleich(M, N); assert.deepStrictEqual(t.kuehe.slice(0, 4), [["Mais", 22], ["Gps 2", runde > 1 ? 16 : 15], ["Stroh", 1], ["Heu", 2]], "Runde " + runde); assert(!t.kuehe.slice(4).some(x => /^G/.test(x[0] || "")), "Zwischenstand steht noch da: " + JSON.stringify(t.kuehe));
      }
    });

    await pruefe("Futter zieht um (Zeile geleert, gleich danach mit derselben Menge in einer anderen Zeile): bleibt stehen – mit einem Gerät, mit zweien und nach dem Neuladen", async () => {
      for (const zweites of [M, N]) {
        await grund(); await M.evaluate(() => { data.kuehe.items[4] = { name: "", kg: 0 }; save(); }); await fertig(M); await alleGleich(M, N);
        await M.evaluate(() => { data.kuehe.items[0].name = ""; data.kuehe.items[0].kg = 0; save(); }); await fertig(M); await alleGleich(M, N); await M.waitForTimeout(800);
        await zweites.evaluate(() => { data.kuehe.items[4].name = "Mais"; save(); }); await zweites.waitForTimeout(500); await zweites.evaluate(() => { data.kuehe.items[4].kg = 20; save(); }); await fertig(zweites); await M.waitForTimeout(2500);
        const t = await alleGleich(M, N); assert.deepStrictEqual([t.kuehe[0], t.kuehe[4]], [[null, 0], ["Mais", 20]]); assert.deepStrictEqual([await doppelt(M), await doppelt(N)], [null, null]);
        await M.reload(); await zugang.warteAufApp(M, "emulator", true); await M.waitForFunction(() => cloud.aktiv); await M.waitForTimeout(1500); assert.deepStrictEqual((await alleGleich(M, N)).kuehe, t.kuehe);
        await M.evaluate(() => { data.kuehe.items[4] = { name: "", kg: 0 }; save(); }); await fertig(M); await alleGleich(M, N);
      }
      await ruhig(M, N);
    });

    await pruefe("Neues Futter in einer leeren Zeile auf dem einen, das andere war ohne Netz und schickt danach seine alte Liste: das neue Futter bleibt", async () => {
      for (const ohneNetz of [true, false]) {
        await grund(); await M.evaluate(() => { data.kuehe.items[4] = { name: "", kg: 0 }; save(); }); await fertig(M); await alleGleich(M, N);
        if (ohneNetz) await netz(N, false); await M.evaluate(() => { data.kuehe.items[4] = { name: "Soja", kg: 4 }; save(); }); if (ohneNetz) await fertig(M); else await M.waitForTimeout(100);
        await setze(N, 0, 25); await N.waitForTimeout(700); if (ohneNetz) await netz(N, true); await fertig(N); await fertig(M);
        const t = await alleGleich(M, N); assert.deepStrictEqual([t.kuehe[0], t.kuehe[4]], [["Mais", 25], ["Soja", 4]], ohneNetz ? "ohne Netz" : "fast gleichzeitig");
      }
      await M.evaluate(() => { data.kuehe.items[4] = { name: "", kg: 0 }; save(); }); await fertig(M);
    });

    await pruefe("Menge eingetippt und umsortiert auf dem einen, das andere tippt ohne Netz etwas anderes: Menge und Reihenfolge bleiben", async () => {
      await grund(); await netz(N, false); await setze(M, 1, 2.3); await fertig(M); await M.evaluate(() => { const l = data.kuehe.items; [l[0], l[1]] = [l[1], l[0]]; save(); }); await fertig(M);
      await setze(N, 0, 25); await N.waitForTimeout(700); await netz(N, true); await fertig(N); const t = await alleGleich(M, N); assert.deepStrictEqual(t.kuehe.slice(0, 2), [["Gras", 2.3], ["Mais", 25]]); await ruhig(M, N);
    });

    // Vierte Gegenprüfung: Endlosschleifen, Zwischennamen beim Tippen, dasselbe Futter auf zwei Geräten verschieden umbenannt
    const namenListe = p => p.evaluate(() => data.kuehe.items.filter(i => !i.type && (i.name || i.kg)).map(i => [i.name, i.kg]));
    await pruefe("Ration aus dem Berater-PDF mit Sonderzeichen im Namen, das andere Gerät war ohne Netz: das Futter steht genau einmal da, es wird nicht endlos geschrieben", async () => {
      await grund(); await netz(N, false);
      await M.evaluate(() => fmRationInRechner({ karte: "kuehe", komplett: [{ typ: "futter", name: "Mais", kg: 18 }, { typ: "futter", name: "Gras", kg: 15 }, { typ: "futter", name: "Rapsschrot 'GVO-frei'", kg: 3 }, { typ: "agf", kg: 2 }] }));
      await fertig(M); await setze(N, 1, 17); await N.waitForTimeout(700); await netz(N, true); await fertig(N); await M.waitForTimeout(3000); await alleGleich(M, N);
      const l = await namenListe(M); assert.strictEqual(l.filter(x => /^Raps/.test(x[0])).length, 1, JSON.stringify(l)); assert(l.some(x => x[0] === "Gras" && x[1] === 17)); await ruhig(M, N);
      await M.evaluate(() => { data.kuehe.items = data.kuehe.items.map((x, i) => x.type ? x : { name: i < 4 ? x.name : "", kg: i < 4 ? x.kg : 0 }); data.kuehe.items.find(x => x.type === "mlf").kg = 0; save(); }); await fertig(M); await alleGleich(M, N);
    });

    await pruefe("Unpassender Vermerk im Betrieb (z. B. von einer anderen Fassung): wird übergangen, keine Zeile kommt dazu", async () => {
      await grund(); const n = await M.evaluate(() => data.kuehe.items.length);
      await M.evaluate(async () => { await datenDok("futter").set({ gesetzt: { "kuehe␟items␟0": { w: { name: "Mais", kg: 25 }, v: null, t: Date.now(), b: [] }, "kuehe␟items␟Raps'x'": { w: { name: "Raps’x’", kg: 3 }, v: null, t: Date.now(), b: [] } } }, { merge: true }); });
      await M.waitForTimeout(2500); for (const p of [M, N]) assert.strictEqual(await p.evaluate(() => data.kuehe.items.length), n); await ruhig(M, N);
      await M.evaluate(async () => { const F = firebase.firestore, f = ["kuehe␟items␟0", "kuehe␟items␟Raps'x'"].map(k => new F.FieldPath("gesetzt", k)); await datenDok("futter").update(f[0], F.FieldValue.delete(), f[1], F.FieldValue.delete()); });
    });

    await pruefe("Futtername mit Pause getippt („Mais“ … „ 2. Schnitt“, „Klee“ … „gras“): der Zwischenname gilt nicht als Eingabe, gleich nach dem Verlassen des Felds wird geschickt", async () => {
      const tippen = async (i, teile) => { await N.evaluate(() => { showTab("settings"); buildSettings(); }); const feld = N.locator(`#settings input[oninput*="data['kuehe'].items[${i}].name="]`).first(); await feld.scrollIntoViewIfNeeded(); await feld.click(); await N.keyboard.press("Control+A"); for (const [j, x] of teile.entries()) { if (j) await N.waitForTimeout(900); await N.keyboard.type(x, { delay: 60 }); } };
      for (const an of [false, true]) {
        await grund(); if (!an) await netz(N, false);
        const getippt = tippen(3, ["Mais", " 2. Schnitt"]); await M.waitForTimeout(600); await setze(M, 0, 22); await fertig(M); await getippt;
        await N.evaluate(() => document.activeElement.blur()); await N.waitForTimeout(600); assert.strictEqual(await N.evaluate(() => (cloud.basis.futter.kuehe.items[3] || {}).name), "Mais 2. Schnitt", "nach dem Verlassen nicht geschickt");
        if (!an) await netz(N, true); await fertig(N); await alleGleich(M, N);
        assert.deepStrictEqual((await namenListe(M)).slice(0, 4), [["Mais", 22], ["Gras", 15], ["Stroh", 1], ["Mais 2. Schnitt", 2]], an ? "mit Netz" : "ohne Netz"); assert.deepStrictEqual([await doppelt(M), await doppelt(N)], [null, null]);
      }
      await grund(); await netz(N, false); await M.evaluate(() => { data.kuehe.items[4] = { name: "Klee", kg: 5 }; save(); }); await fertig(M);
      await tippen(2, ["Klee", "gras"]); await N.evaluate(() => { document.activeElement.blur(); showTab("calc"); }); await N.waitForTimeout(600); await netz(N, true); await fertig(N); await alleGleich(M, N);
      const l = await namenListe(M); assert(l.some(x => x[0] === "Klee" && x[1] === 5) && l.some(x => x[0] === "Kleegras" && x[1] === 1) && l.length === 5, JSON.stringify(l));
      await M.evaluate(() => { data.kuehe.items[4] = { name: "", kg: 0 }; save(); }); await fertig(M); await alleGleich(M, N);
    });

    await pruefe("Dasselbe Futter auf zwei Geräten verschieden umbenannt (oder umbenannt und Menge geändert): steht nur einmal da, wer früher war, bekommt den Hinweis; „Meine Eingabe nehmen“ tauscht es aus", async () => {
      const summe = l => l.reduce((s, x) => s + x[1], 0), name = (p, n) => p.evaluate(n => { data.kuehe.items[0].name = n; save(); }, n);
      await grund(); await netz(N, false); await name(M, "Mais Silo 2"); await fertig(M); await M.waitForTimeout(700); await name(N, "Maissilage"); await N.waitForTimeout(700); await netz(N, true); await fertig(N); await alleGleich(M, N);
      let l = await namenListe(M); assert.deepStrictEqual(l.slice(0, 4), [["Maissilage", 20], ["Gras", 15], ["Stroh", 1], ["Heu", 2]]); assert.strictEqual(summe(l), 38);
      await M.waitForFunction(() => document.getElementById("doppelt-geaendert")); assert.deepStrictEqual([await doppelt(M), await doppelt(N)], [["Kühe · Mais Silo 2: 20 → – kg"], null]); await ruhig(M, N);
      await foto(M, "doppelt-geaendert", "altneu-4.png"); await M.click("#doppelt-geaendert button >> nth=0"); assert.strictEqual(summe(await namenListe(M)), 38, "gleich nach dem Knopf doppelt"); await fertig(M); await alleGleich(M, N);
      l = await namenListe(N); assert.deepStrictEqual(l.slice(0, 4).map(x => x[0]).sort(), ["Gras", "Heu", "Mais Silo 2", "Stroh"]); assert.strictEqual(summe(l), 38); await ruhig(M, N);
      // umbenannt auf dem einen, Menge geändert auf dem anderen
      await grund(); await netz(N, false); await name(M, "Mais Silo 3"); await fertig(M); await M.waitForTimeout(700); await setze(N, 0, 25); await N.waitForTimeout(700); await netz(N, true); await fertig(N); await alleGleich(M, N);
      l = await namenListe(M); assert.deepStrictEqual(l.slice(0, 4), [["Mais", 25], ["Gras", 15], ["Stroh", 1], ["Heu", 2]]); assert(await doppelt(M)); await M.click("#doppelt-geaendert button >> nth=1"); await ruhig(M, N);
      // umbenannt und danach bewusst ein neues Futter mit dem alten Namen: beide bleiben
      await grund(); await name(M, "Mais alt"); await fertig(M); await M.evaluate(() => { data.kuehe.items[4] = { name: "Mais", kg: 6 }; save(); }); await fertig(M); await alleGleich(M, N); await setze(N, 4, 7); await fertig(N); await alleGleich(M, N);
      l = await namenListe(N); assert(l.some(x => x[0] === "Mais alt" && x[1] === 20) && l.some(x => x[0] === "Mais" && x[1] === 7) && summe(l) === 45, JSON.stringify(l));
      await M.evaluate(() => { data.kuehe.items[4] = { name: "", kg: 0 }; save(); }); await fertig(M); await alleGleich(M, N);
    });

    await pruefe("Zwei gleich benannte Zeilen (auch zwei ohne Namen) direkt nacheinander umbenannt: beide bleiben, kein Hinweis", async () => {
      for (const alt of ["Mais", ""]) {
        await grund(); await M.evaluate(alt => { data.kuehe.items[0] = { name: alt, kg: 10 }; data.kuehe.items[3] = { name: alt, kg: 12 }; save(); }, alt); await fertig(M); await alleGleich(M, N);
        await M.evaluate(() => { data.kuehe.items[0].name = "Mais Silo 1"; save(); data.kuehe.items[3].name = "Mais Silo 2"; save(); }); await fertig(M); await M.waitForTimeout(1500); await alleGleich(M, N);
        assert.deepStrictEqual((await namenListe(N)).slice(0, 4), [["Mais Silo 1", 10], ["Gras", 15], ["Stroh", 1], ["Mais Silo 2", 12]], alt || "ohne Namen"); assert.deepStrictEqual([await doppelt(M), await doppelt(N)], [null, null]); await ruhig(M, N);
      }
    });

    await pruefe("Umbenannt und den alten Namen neu eingetragen, das andere Gerät ändert ohne Netz die Menge: „Meine Eingabe nehmen“ holt beide Futter zurück", async () => {
      await grund(); await netz(N, false);
      await M.evaluate(() => { data.kuehe.items[0].name = "Mais alt"; save(); }); await fertig(M); await M.evaluate(() => { data.kuehe.items[4] = { name: "Mais", kg: 8 }; save(); }); await fertig(M); await setze(M, 0, 12); await fertig(M); await M.waitForTimeout(500);
      await setze(N, 0, 25); await N.waitForTimeout(700); await netz(N, true); await fertig(N); await alleGleich(M, N); await M.waitForFunction(() => document.getElementById("doppelt-geaendert"));
      await M.click("#doppelt-geaendert button >> nth=0"); await fertig(M); await M.waitForTimeout(1500); await alleGleich(M, N);
      const l = await namenListe(N); assert.deepStrictEqual(l.map(x => x.join(" ")).sort(), ["Gras 15", "Heu 2", "Mais 8", "Mais alt 12", "Stroh 1"]); await ruhig(M, N);
      await M.evaluate(() => { data.kuehe.items = data.kuehe.items.map((x, i) => x.type ? x : { name: "", kg: 0 }); save(); }); await fertig(M); await grund();
    });

    await pruefe("Regenzuschlag von gestern fällt von selbst weg, ein anderes Gerät hatte ohne Netz neu eingetippt: Die Eingabe gilt", async () => {
      await grund(); const gestern = p => p.evaluate(() => { const g = new Date(); g.setDate(g.getDate() - 1); fmCfg.tagesZuschlag = { datum: fmIso(g), art: "regen", prozent: 0.5, karten: { kuehe: [{ i: 0, typ: null, name: "Mais", vorher: 20, nachher: 20.1, p: 0.5 }] } }; });
      await setze(M, 0, 20.1); await fertig(M); await alleGleich(M, N); await netz(N, false); await setze(N, 0, 16); await N.waitForTimeout(700);
      await gestern(M); await M.evaluate(() => fmTagesZuschlagAufraeumen()); await fertig(M); assert.strictEqual(await M.evaluate(() => data.kuehe.items[0].kg), 20);
      await netz(N, true); await fertig(N); const t = await alleGleich(M, N); assert.strictEqual(t.kuehe[0][1], 16); assert.deepStrictEqual([await doppelt(M), await doppelt(N)], [null, null]);
    });

    await pruefe("Eine Zahl eingetippt und gleich zurückgestellt, während vom anderen Gerät etwas ankommt: nach kurzer Zeit zeigen beide dasselbe (8 Abstände)", async () => {
      await grund();
      for (const [i, ms] of [0, 60, 120, 180, 240, 300, 360, 420].entries()) {
        await Promise.all([N.evaluate(i => { data.kuehe.items[0].kg = 21 + i; save(); }, i), M.evaluate(async ms => { await new Promise(f => setTimeout(f, 250 + ms)); const it = data.kuehe.items[1], alt = it.kg; it.kg = 99; save(); await new Promise(f => setTimeout(f, 60)); it.kg = alt; save(); }, ms)]);
        await fertig(N); await M.waitForTimeout(1200); assert.deepStrictEqual((await alleGleich(M, N)).kuehe.slice(0, 2), [["Mais", 21 + i], ["Gras", 15]], "Abstand " + ms);
      }
      await ruhig(M, N);
    });

    await pruefe("Ältere Eingabe kommt später an (Gerät war ohne Netz): Es gilt, was zuletzt eingetippt wurde", async () => {
      await grund(); await netz(M, false); await setze(M, 1, 31); await M.evaluate(() => { data.kuehe.anz = 44; save(); }); await M.waitForTimeout(900);
      await setze(N, 1, 51); await N.evaluate(() => { data.kuehe.anz = 46; save(); }); await fertig(N); await netz(M, true); await fertig(M); await M.waitForTimeout(800);
      const t = await alleGleich(M, N); assert.deepStrictEqual([t.kuehe[1][1], t.anz], [51, 46]); await ruhig(M, N);
      // umgekehrt: die spätere Eingabe war ohne Netz → sie gilt
      await setze(N, 1, 52); await fertig(N); await netz(M, false); await M.waitForTimeout(300); await setze(M, 1, 53); await M.waitForTimeout(600); await netz(M, true); await fertig(M); assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 53);
    });

    await pruefe("Dasselbe, aber das Gerät mit der neueren Eingabe war zu: beim Öffnen Hinweis, „Neuere Werte zurückholen“ stellt sie her", async () => {
      await grund(); await netz(M, false); await setze(M, 1, 31); await M.waitForTimeout(900); await setze(N, 1, 51); await fertig(N); await N.goto("about:blank");
      await netz(M, true); await fertig(M); await M.waitForTimeout(500);
      await N.goto(URL); await zugang.warteAufApp(N, "emulator", true); await N.waitForFunction(() => document.getElementById("neuere-werte"), null, { timeout: 30000 });
      const text = await N.textContent("#neuere-werte"); assert(text.includes("ohne Internet") && text.includes("Gras: 51 → 31 kg"), text);
      await foto(N, "neuere-werte", "altneu-2.png");
      await N.click("#neuere-werte button >> nth=0"); await fertig(N); assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 51); assert.strictEqual(await N.locator("#neuere-werte").count(), 0); await ruhig(M, N);
    });

    await pruefe("Eintippen und sofort schließen, das andere Gerät ändert später denselben Wert: beim Wiederöffnen gewinnt nicht der alte", async () => {
      await grund(); await M.evaluate(() => { data.kuehe.items[1].kg = 31; save(); location.href = "about:blank"; }).catch(() => { }); await N.waitForTimeout(1200);
      await setze(N, 1, 51); await fertig(N); await N.waitForTimeout(300); await M.goto(URL); await zugang.warteAufApp(M, "emulator", true); await M.waitForFunction(() => cloud.aktiv); await M.waitForTimeout(1500);
      assert.strictEqual((await alleGleich(M, N)).kuehe[1][1], 51); await ruhig(M, N);
    });

    await pruefe("Zwei Fenster desselben Handys löschen denselben Eintrag (mit und ohne Netz): Futter kommt genau einmal zurück", async () => {
      const Z = await seite(M.context(), "M2");
      for (const an of [true, false]) {
        await M.evaluate(() => { data.kuehe.items.find(i => i.type === "agf").kg = 2; saveHistory("kuehe"); }); await fertig(M); const vor = await alleGleich(M, N), id = vor.history[0], agf = await M.evaluate(i => historyData.find(e => e.id === i).agf, id);
        await Z.goto(URL); await zugang.warteAufApp(Z, "emulator", true); await Z.waitForFunction(i => cloud.aktiv && historyData.some(e => e.id === i), id);
        if (!an) { await netz(M, false); await M.waitForTimeout(300); }
        await Promise.all([M.evaluate(i => deleteHistory(i), id), Z.evaluate(i => deleteHistory(i), id)]); await M.waitForTimeout(500); if (!an) await netz(M, true); await fertig(M); await fertig(Z);
        const t = await alleGleich(M, N, Z); assert.strictEqual(t.agf, Math.round((vor.agf + agf) * 100) / 100, an ? "mit Netz" : "ohne Netz"); assert(!t.history.includes(id)); await Z.goto("about:blank");
      }
      await Z.close();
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
      // dasselbe ganz ohne Netz auf einem Gerät: löschen, Backup, wieder löschen
      await laden(M, backup); await fertig(M); await alleGleich(M, N); await netz(M, false);
      await M.evaluate(i => deleteHistory(i), id); await laden(M, backup); await M.evaluate(i => deleteHistory(i), id); await M.waitForTimeout(600); await netz(M, true); await fertig(M);
      const u = await alleGleich(M, N); assert.strictEqual(u.history.length, 0); assert.strictEqual(u.agf, Math.round((s0.agf + agf) * 100) / 100, "ohne Netz");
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

    await pruefe("Heute Regen übernommen, dann Backup geladen (Fressmenge-Einstellungen: Nein): die Anpassung gilt nicht mehr, „Speichern“ schreibt die echten Mengen", async () => {
      const mengen = () => M.evaluate(() => ({ gras: data.kuehe.items[0].kg, zettel: !!(fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.karten.kuehe) })), regen = () => M.evaluate(() => { fmCfg.tagesZuschlag = { datum: fmIso(new Date()), art: "regen", prozent: 5, karten: { kuehe: [{ i: 0, typ: null, name: "Gras", vorher: 20, nachher: 21, p: 5 }] } }; data.kuehe.items[0].kg = 21; fmSpeichern(); save(); });
      const packen = () => M.evaluate(() => JSON.parse(JSON.stringify({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed, zusatz: { fressmenge: fmCfg } })));
      const trocken = await packen(); await regen(); const nass = await packen(); antworten = ["Fressmenge-Einstellungen aus dem Backup"];
      for (const b of [nass, trocken]) {
        await regen(); await laden(M, b); assert.deepStrictEqual(await mengen(), { gras: 20, zettel: false });
        const g = await M.evaluate(() => { historyData = historyData.filter(e => !(e.kategorie === "kuehe" && e.datum === getToday())); data.kuehe.anz = 50; saveHistory("kuehe"); const e = historyData[0], x = e.futter.find(f => f.name === "Gras"); deleteHistory(e.id); return x.kg; }); assert.strictEqual(Math.round(g), 1000);
      }
      antworten = []; await regen(); await laden(M, nass); assert.deepStrictEqual(await mengen(), { gras: 21, zettel: true }, "mit den Einstellungen bleibt die Anpassung"); await M.evaluate(() => { fmWetterZurueck("kuehe"); }); assert.strictEqual((await mengen()).gras, 20); await fertig(M);
    });

    await pruefe("Beschädigtes Backup (leeres Futterfeld, Lieferung ohne Angaben): wird abgelehnt, nichts geändert; fehlende Restmischung stört nicht", async () => {
      const gut = await M.evaluate(() => JSON.parse(JSON.stringify({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed }))), vor = await kern(M);
      const a = JSON.parse(JSON.stringify(gut)); a.data.kuehe.items[2] = null; const b = JSON.parse(JSON.stringify(gut)); b.lieferungen = [{}]; const c = JSON.parse(JSON.stringify(gut)); c.data.restRation = { items: [null] }; const e = JSON.parse(JSON.stringify(gut)); e.lieferungen = [{ id: "x", datum: "24.12.2026", produkt: "agf" }];
      for (const x of [a, b, c, e]) { assert((await laden(M, x)).some(m => m.includes("nichts geändert")), "nicht abgelehnt"); assert.deepStrictEqual(await kern(M), vor); }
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
