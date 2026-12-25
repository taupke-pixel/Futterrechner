// Test der sieben Fehlerbehebungen A–D4 vom 29.11.2026 (Freigabe Fritz). Nur gegen den Emulator.
// Jeder Fehler wird VORHER (Fassung cb8470d, Fehler muss sich zeigen) und NACHHER (aktuelle index.html, behoben) geprüft.
//   A  „zusammen mischen“ erneut einschalten überschreibt die eigene Ration von Gruppe 2 nicht mehr
//   B  „Backup laden“: Datei ohne Futterdaten oder kein JSON → Meldung, nichts ersetzt; echtes Backup wie bisher
//   C  Speichern bei 0 Tieren → kein leerer Eintrag, Hinweis; normales Speichern unverändert
//   D1 Restmischung: Zeile mit zu viel im Rest (negative Differenz) zeigt keine Ladezeit
//   D2 Restmischung „vorhanden“ nimmt keine negativen Werte an
//   D3 „Anders abgeladen?“: mehr als die Grundmischung → Hinweis, Wert nicht übernommen
//   D4 Regen-/Hitze-Vorschlag erscheint nicht bei 0 Tieren
// Start: powershell -File tests\emulator.ps1 "node tests/fehler-abcd.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { execSync } = require("child_process");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT_ALT = 5094, PORT_NEU = 5095;
const VORHER = "cb8470d";
const ALT = path.join(__dirname, ".tmp", "vorher-abcd");
const S1 = szenarien[0];

async function geraet(browser, port) {
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await context.newPage();
  const g = { context, page, meldungen: [], antworten: [] };
  page.on("dialog", d => { g.meldungen.push(d.message()); const a = g.antworten.shift(); (a === false ? d.dismiss() : d.accept()); });
  page.on("pageerror", e => g.meldungen.push("SEITENFEHLER: " + e.message));
  await page.clock.setFixedTime(new Date(S1.heute));
  await zugang.vorbereiten(context, page, "emulator");
  if (port === PORT_NEU) await zugang.neueRechnung(context);
  await page.goto(`http://localhost:${port}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");
  await backupLaden(g, S1.backup);
  await page.waitForFunction(() => historyData.length > 10, null, { timeout: 20000 });
  await page.evaluate(() => cloudSyncFertig());
  return g;
}
async function backupLaden(g, inhalt, name = "b.json") {
  g.antworten.push(true);
  await g.page.setInputFiles("#backupFile", { name, mimeType: "application/json", buffer: Buffer.from(typeof inhalt === "string" ? inhalt : JSON.stringify(inhalt)) });
}
const neueMeldungen = (g, n) => g.meldungen.slice(n);

async function main() {
  fs.mkdirSync(ALT, { recursive: true });
  fs.writeFileSync(path.join(ALT, "index.html"), execSync(`git show ${VORHER}:index.html`, { cwd: path.join(__dirname, "..") }));
  const sAlt = await starteServer(ALT, PORT_ALT);
  const sNeu = await starteServer(path.join(__dirname, ".."), PORT_NEU);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join(" / ")); }
  };
  try {
    const alt = await geraet(browser, PORT_ALT);
    const neu = await geraet(browser, PORT_NEU);
    const beide = async (fn) => ({ alt: await fn(alt), neu: await fn(neu) });

    // ---------- A ----------
    await pruefe("A: „zusammen“ aus und wieder ein → vorher überschrieben, jetzt bleibt die eigene Ration von Gruppe 2", async () => {
      const r = await beide(async g => g.page.evaluate(() => {
        showTab("calc");
        data.kuehe2.items.forEach(i => i.kg = 0); data.kuehe2.anz = 40; delete data.kuehe2.zusAbgeglichen;
        kuehe2ModusSetzen("zusammen");                     // allererstes Einschalten → vorbelegen
        const mais = () => data.kuehe2.items.find(i => i.name === "Maissilage").kg;
        const erst = mais();
        data.kuehe2.items.find(i => i.name === "Maissilage").kg = 33;   // eigene Ration Gruppe 2
        save();
        kuehe2ModusSetzen("normal"); kuehe2ModusSetzen("zusammen");
        const danach = mais();
        kuehe2ModusSetzen("normal");
        return { erst, danach, merkmal: data.kuehe2.zusAbgeglichen === true };
      }));
      assert.strictEqual(r.alt.erst, 20, "vorher: erstes Einschalten belegt vor");
      assert.strictEqual(r.alt.danach, 20, "vorher: Fehler sollte sich zeigen (überschrieben)");
      assert.strictEqual(r.neu.erst, 20, "jetzt: erstes Einschalten belegt weiterhin vor");
      assert.strictEqual(r.neu.danach, 33, "jetzt: eigene Ration bleibt");
      assert(r.neu.merkmal, "Merkmal zusAbgeglichen gesetzt");
    });
    await pruefe("A: Gruppe 2 hat schon eine Ration (z. B. bestehender Betrieb) → erstes Einschalten überschreibt nichts", async () => {
      const r = await neu.page.evaluate(() => {
        delete data.kuehe2.zusAbgeglichen;
        data.kuehe2.items.find(i => i.name === "Maissilage").kg = 31;
        kuehe2ModusSetzen("zusammen");
        const kg = data.kuehe2.items.find(i => i.name === "Maissilage").kg;
        kuehe2ModusSetzen("normal");
        return kg;
      });
      assert.strictEqual(r, 31);
    });

    // ---------- C ----------
    await pruefe("C: Speichern bei 0 Tieren → vorher leerer 0-kg-Eintrag, jetzt kein Eintrag + Hinweis; mit Tieren wie bisher", async () => {
      const r = await beide(async g => {
        const n = g.meldungen.length;
        const x = await g.page.evaluate(() => {
          showTab("calc");
          const vorher = historyData.length, lager = lagerData.agf.bestand;
          data.trocken.anz = 0; saveHistory("trocken");
          const nach0 = historyData.length, leer = historyData[0] && historyData[0].kategorie === "trocken" && historyData[0].gesamt === 0;
          if (leer) historyData.shift();                  // alten Fehler-Eintrag wieder weg, damit normal gespeichert werden kann
          data.trocken.anz = 6; saveHistory("trocken");
          const e = historyData[0];
          return { neuEintraege0: nach0 - vorher, leer, normal: e.kategorie === "trocken" && e.gesamt, tiere: e.tiere, lagerGleich: lagerData.agf.bestand === lager };
        });
        x.meldungen = neueMeldungen(g, n); return x;
      });
      assert.strictEqual(r.alt.neuEintraege0, 1, "vorher: leerer Eintrag");
      assert(r.alt.leer, "vorher: Eintrag mit 0 kg");
      assert.strictEqual(r.neu.neuEintraege0, 0, "jetzt: kein Eintrag");
      assert(r.neu.meldungen.some(m => m.includes("Nichts zu speichern")), "Hinweis fehlt: " + r.neu.meldungen.join(" | "));
      assert.strictEqual(r.neu.normal, r.alt.normal, "normales Speichern gleich");
      assert(Math.abs(r.neu.normal - 6 * (6 + 4 + 0.1)) < 1e-9, String(r.neu.normal));
      assert.strictEqual(r.neu.tiere, 6);
    });

    // ---------- D1 ----------
    await pruefe("D1: Restmischung mit zu viel AGF im Rest → vorher Ladezeit, jetzt „-“; Zeile mit Zugabe behält Ladezeit", async () => {
      const r = await beide(async g => g.page.evaluate(() => {
        showTab("calc");
        Object.assign(data.restbullen, { rest: 2000, rest2: 0, anz: 12, ziel: 12 * 22.55, collapsed: false });
        buildCalc();
        const zeilen = [...document.querySelectorAll(".cat-restbullen + .cat-body table tr")].map(tr => [...tr.cells].map(c => c.textContent.trim()));
        const agf = zeilen.find(z => z[0] === globalCfg.agfName);
        return { agf, zeilen };
      }));
      assert(r.alt.agf, "AGF-Zeile fehlt: " + JSON.stringify(r.alt.zeilen));
      assert(parseFloat(r.alt.agf[1]) > parseFloat(r.alt.agf[2]), "Testdaten: Rest hat mehr AGF als Soll");
      assert(r.alt.agf[3].includes("min"), "vorher: Ladezeit angezeigt");
      assert.strictEqual(r.neu.agf[3], "-", "jetzt keine Ladezeit");
      assert.deepStrictEqual(r.neu.agf.slice(0, 3).concat(r.neu.agf[4]), r.alt.agf.slice(0, 3).concat(r.alt.agf[4]), "übrige Spalten gleich");
      // alle anderen Zeilen unverändert
      assert.deepStrictEqual(r.neu.zeilen.filter(z => z[0] !== r.neu.agf[0]), r.alt.zeilen.filter(z => z[0] !== r.alt.agf[0]));
    });
    await pruefe("D1: zu wenig AGF im Rest → Ladezeit wie bisher", async () => {
      const r = await beide(async g => g.page.evaluate(() => {
        Object.assign(data.restbullen, { rest: 50 }); buildCalc();
        const z = [...document.querySelectorAll(".cat-restbullen + .cat-body table tr")].map(tr => [...tr.cells].map(c => c.textContent.trim())).find(z => z[0] === globalCfg.agfName);
        Object.assign(data.restbullen, { rest: 0, anz: 0, ziel: 0 }); save(); buildCalc();
        return z;
      }));
      assert(r.neu[3].includes("min"));
      assert.deepStrictEqual(r.neu, r.alt);
    });

    // ---------- D1b: Gruppe 2 „aufwerten“ ----------
    await pruefe("D1b: Gruppe 2 aufwerten mit zu viel AGF im Rest → vorher Ladezeit, jetzt „-“; zu wenig → Ladezeit wie bisher", async () => {
      const r = await beide(async g => g.page.evaluate(() => {
        const alt = JSON.stringify(data.kuehe2), modus = globalCfg.kuehe2Modus;
        globalCfg.kuehe2Modus = "aufwerten";
        data.kuehe2.items.forEach(i => i.kg = 0);
        data.kuehe2.items.find(i => i.type === "agf").kg = 1; data.kuehe2.items.find(i => i.name === "Maissilage").kg = 25; data.kuehe2.anz = 10;
        const zeilen = rest => { data.kuehe2.rest = rest; const d = document.createElement("div"); d.innerHTML = kuehe2AufwertenHtml();
          return [...d.querySelectorAll("tr")].map(tr => [...tr.cells].map(c => c.textContent.trim())); };
        const viel = zeilen(2000), wenig = zeilen(20);
        data.kuehe2 = JSON.parse(alt); globalCfg.kuehe2Modus = modus;
        return { viel, wenig };
      }));
      const agf = (z, n) => z.find(x => x[0] === n);
      const n = "Kraftfutter AGF";
      assert(r.alt.viel.length > 1, JSON.stringify(r.alt.viel));
      assert(parseFloat(agf(r.alt.viel, n)[1]) > parseFloat(agf(r.alt.viel, n)[2]), "Testdaten: Rest hat mehr AGF als Soll");
      assert(agf(r.alt.viel, n)[3].includes("min"), "vorher: Ladezeit angezeigt");
      assert.strictEqual(agf(r.neu.viel, n)[3], "-", "jetzt keine Ladezeit");
      assert.deepStrictEqual(r.neu.viel.map(z => z.slice(0, 3)), r.alt.viel.map(z => z.slice(0, 3)), "Futter, Ist und Soll gleich");
      // R7 (Freigabe 25.12.): die Summe zählt nur, was dazukommt – selbst nachgerechnet
      let lauf = 2000; r.neu.viel.filter(z => z.length > 4 && !isNaN(parseFloat(z[1]))).forEach(z => { lauf += Math.max(0, z[2] - z[1]); assert(Math.abs(lauf - z[4]) < 0.5, "Summe " + z.join(" | ") + " soll " + lauf); });
      assert(agf(r.neu.wenig, n)[3].includes("min"));
      // übrige Zeilen wie bisher – nur Zeilen mit Soll < Ist (z. B. MLF, das Gruppe 2 nicht hat) zeigen jetzt „-“
      const norm = z => z.map(x => x.length > 3 && parseFloat(x[2]) < parseFloat(x[1]) ? [...x.slice(0, 3), "-"] : x.slice(0, 4));
      assert.deepStrictEqual(r.neu.wenig.map(z => z.slice(0, 4)), norm(r.alt.wenig), "zu wenig im Rest: wie bisher");
    });

    // ---------- D2 ----------
    await pruefe("D2: Restmischung „vorhanden“ −50 → vorher übernommen, jetzt 0 + Hinweis", async () => {
      const r = await beide(async g => {
        const n = g.meldungen.length;
        const feld = g.page.locator(".cat-restbullen + .cat-body input").first();
        await feld.fill("-50"); await feld.blur();
        await g.page.waitForTimeout(300);
        const x = { rest: await g.page.evaluate(() => data.restbullen.rest), feld: await g.page.locator(".cat-restbullen + .cat-body input").first().inputValue(), meldungen: neueMeldungen(g, n) };
        await g.page.evaluate(() => { data.restbullen.rest = 0; save(); buildCalc(); });
        return x;
      });
      assert.strictEqual(r.alt.rest, -50, "vorher: negativ übernommen");
      assert.strictEqual(r.neu.rest, 0, "jetzt: 0");
      assert.strictEqual(r.neu.feld, "");   // 0 steht seit 01.12. als leeres Feld mit grauer „0“ (Wunsch Fritz)
      assert(r.neu.meldungen.some(m => m.includes("nicht negativ")), "Hinweis fehlt");
    });

    // ---------- D3 ----------
    await pruefe("D3: „Anders abgeladen?“ mehr als die Grundmischung → vorher still gespeichert, jetzt Hinweis und nicht übernommen", async () => {
      const r = await beide(async g => {
        const n = g.meldungen.length;
        const x = await g.page.evaluate(() => {
          kuehe2ModusSetzen("zusammen"); data.kuehe2.zusRest = null; data.kuehe2.zusRestTag = null;
          const G = zusammenPlan().G;
          const frage = a => { window.prompt = () => a; zusammenRestEingeben(); return data.kuehe2.zusRest; };
          const zuViel = frage(String(Math.round(G + 1000)));
          data.kuehe2.zusRest = null; data.kuehe2.zusRestTag = null;
          const negativ = frage("-5");
          const gut = frage(String(Math.round(G / 3)));
          data.kuehe2.zusRest = null; data.kuehe2.zusRestTag = null; data.kuehe2.zusAnpassen = null;
          kuehe2ModusSetzen("normal");
          return { G, zuViel, negativ, gut };
        });
        x.meldungen = neueMeldungen(g, n); return x;
      });
      assert(r.alt.G > 0);
      assert.strictEqual(r.alt.zuViel, Math.round(r.alt.G + 1000), "vorher: zu großer Wert gespeichert");
      assert.strictEqual(r.neu.zuViel, null, "jetzt: nicht übernommen");
      assert(r.neu.meldungen.some(m => m.includes("mehr als die ganze Grundmischung")), "Hinweis fehlt: " + r.neu.meldungen.join(" | "));
      assert.strictEqual(r.neu.negativ, null);
      assert(r.neu.meldungen.some(m => m.includes("nicht weniger als 0 kg")));
      assert.strictEqual(r.neu.gut, Math.round(r.neu.G / 3), "plausibler Wert wird wie bisher übernommen");
      assert.strictEqual(r.alt.gut, Math.round(r.alt.G / 3));
    });

    // ---------- D4 ----------
    await pruefe("D4: Regen-Vorschlag bei 0 Tieren → vorher „+0 kg … übernehmen“, jetzt kein Vorschlag; mit Tieren wie bisher", async () => {
      const r = await beide(async g => g.page.evaluate(() => {
        const fmAlt = JSON.stringify(fmCfg), vorschlagAlt = fmWetterVorschlag;
        fmCfg.an = true;
        fmWetterVorschlag = () => ({ art: "regen", prozent: 10, text: "💧 Regen", passt: it => it.name === "Grassilage" });
        showTab("calc");
        const kasten = () => { const k = document.querySelector("#calc .cat-header.cat-faersen"); const b = k && k.closest(".category").querySelector(".fm-wetter-vorschlag"); return b ? b.textContent : null; };
        data.faersen.anz = 0; buildCalc(); const null0 = kasten();
        data.faersen.anz = 31; buildCalc(); const mit = kasten();
        fmWetterVorschlag = vorschlagAlt; fmCfg = JSON.parse(fmAlt); buildCalc();
        return { null0, mit };
      }));
      assert(r.alt.null0 && r.alt.null0.includes("+0 kg"), "vorher: Vorschlag bei 0 Tieren: " + r.alt.null0);
      assert.strictEqual(r.neu.null0, null, "jetzt kein Vorschlag");
      assert(r.neu.mit && r.neu.mit.includes("übernehmen"), "mit Tieren Vorschlag: " + r.neu.mit);
      const menge = t => (t.match(/\+10 % \(\+[\d.]+ kg\)/) || [t])[0];   // Aussehen des Kastens ist seit 25.12. neu, die Menge gleich
      assert.strictEqual(menge(r.neu.mit), menge(r.alt.mit)); assert(/kg/.test(menge(r.alt.mit)));
    });

    // ---------- Zusatz: 🗑 in der Lieferliste fragt vorher ----------
    await pruefe("🗑 Lieferung: fragt „Lieferung wirklich löschen?“ – Abbrechen lässt sie stehen, OK löscht wie bisher (Lager zurück)", async () => {
      const g = neu, p = neu.page;
      const fmVorher = await p.evaluate(() => { const a = JSON.stringify(fmCfg); fmCfg.an = true; showTab("history"); buildHistory(); return a; });   // 🗑-Liste gibt es mit Fressmenge
      const knopf = p.locator("#history .liefer-loeschen").first();
      assert(await knopf.count() > 0, "kein 🗑 in der Lieferliste");
      const stand = () => p.evaluate(() => [lieferungen.length, JSON.stringify(lagerData)]);
      const vorher = await stand();
      let n = g.meldungen.length;
      g.antworten.push(false); await p.evaluate(() => document.querySelector("#history .liefer-loeschen").click()); await p.waitForTimeout(300);
      assert(neueMeldungen(g, n).includes("Lieferung wirklich löschen?"), "keine Rückfrage");
      assert.deepStrictEqual(await stand(), vorher, "Abbrechen hat trotzdem gelöscht");
      n = g.meldungen.length;
      g.antworten.push(true); await p.evaluate(() => document.querySelector("#history .liefer-loeschen").click()); await p.waitForTimeout(300);
      assert(neueMeldungen(g, n).includes("Lieferung wirklich löschen?"));
      const nachher = await stand();
      assert.strictEqual(nachher[0], vorher[0] - 1, "OK hat nicht gelöscht");
      await p.evaluate(a => { fmCfg = JSON.parse(a); buildHistory(); }, fmVorher);
    });

    // ---------- B ----------
    await pruefe("B: Backup ohne Futterdaten ({}) → vorher History/Lieferungen geleert, jetzt Meldung und nichts ersetzt", async () => {
      const r = await beide(async g => {
        const vorher = await g.page.evaluate(() => [historyData.length, lieferungen.length]);
        const n = g.meldungen.length;
        await backupLaden(g, {}, "leer.json");
        await g.page.waitForTimeout(1500);
        return { vorher, nachher: await g.page.evaluate(() => [historyData.length, lieferungen.length]), meldungen: neueMeldungen(g, n) };
      });
      assert(r.alt.vorher[0] > 10);
      assert.strictEqual(r.alt.nachher[0], 0, "vorher: History geleert");
      assert.deepStrictEqual(r.neu.nachher, r.neu.vorher, "jetzt: nichts ersetzt");
      assert(r.neu.meldungen.some(m => m.includes("kein Futterrechner-Backup")), r.neu.meldungen.join(" | "));
      assert(!r.neu.meldungen.includes("Backup geladen"));
    });
    await pruefe("B: kein JSON → vorher Seitenfehler ohne Meldung, jetzt verständliche Meldung, nichts ersetzt", async () => {
      const r = await beide(async g => {
        const vorher = await g.page.evaluate(() => historyData.length);
        const n = g.meldungen.length;
        await backupLaden(g, "das ist kein Backup", "brief.txt");
        await g.page.waitForTimeout(1500);
        return { vorher, nachher: await g.page.evaluate(() => historyData.length), meldungen: neueMeldungen(g, n) };
      });
      assert(r.alt.meldungen.some(m => m.startsWith("SEITENFEHLER")), "vorher: Seitenfehler erwartet");
      assert(!r.neu.meldungen.some(m => m.startsWith("SEITENFEHLER")), "jetzt kein Seitenfehler");
      assert(r.neu.meldungen.some(m => m.includes("kein Futterrechner-Backup")));
      assert.strictEqual(r.neu.nachher, r.neu.vorher);
      // alte Fassung hat jetzt keine History mehr (Fehler aus dem vorigen Schritt) → für den Vergleich unten neu laden
    });
    await pruefe("B: echtes Backup wird genau wie bisher geladen (gleiche Hinweise, gleiche Daten)", async () => {
      const r = await beide(async g => {
        const n = g.meldungen.length;
        await backupLaden(g, S1.backup);
        await g.page.waitForFunction(() => historyData.length > 10, null, { timeout: 20000 });
        await g.page.waitForTimeout(1000);
        return { meldungen: neueMeldungen(g, n), h: await g.page.evaluate(() => JSON.stringify(historyData)), l: await g.page.evaluate(() => JSON.stringify(lagerData)) };
      });
      assert.deepStrictEqual(r.neu.meldungen, r.alt.meldungen);
      assert(r.neu.meldungen.includes("Backup geladen"));
      assert.strictEqual(r.neu.h, r.alt.h);
      assert.deepStrictEqual(JSON.parse(r.neu.l), JSON.parse(r.alt.l));   // Werte gleich; die Reihenfolge der Felder hängt davon ab, ob der Cloud-Stand schon da ist
    });

    await pruefe("Keine Seitenfehler (aktuelle Fassung)", async () => {
      assert.deepStrictEqual(neu.meldungen.filter(m => m.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    sAlt.close(); sNeu.close();
  }
  console.log(fehler ? `\nFEHLER-ABCD-TEST ROT (${fehler} Fehler)` : "\nFEHLER-ABCD-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
