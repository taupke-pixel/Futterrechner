// Test: Paket 2 „Rechenfehler“ R1–R9 (Freigabe Fritz 25.12.2026, Beispiele aus PRUEFBERICHT.md) und F12 (Minus-Tierzahl). Nur gegen den Emulator.
// Start: powershell -File tests\emulator.ps1 "node tests/rechenfehler.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5078;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const nah = (a, b, was) => assert(Math.abs(a - b) < 0.01, `${was}: ${a} statt ${b}`);
  try {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 420, height: 900 } });
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily: { time: [], temperature_2m_max: [], relative_humidity_2m_mean: [], precipitation_sum: [] } }) }));
    const page = await context.newPage();
    const meldungen = [];
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    const ration = (karte, anz, l) => page.evaluate(([karte, anz, l]) => {
      data[karte].anz = anz; data[karte].items.forEach(i => i.kg = 0);
      l.forEach(([n, kg], i) => { const t = ["agf", "mlf", "wasser"].includes(n) ? data[karte].items.find(x => x.type === n) : null; if (t) t.kg = kg; else data[karte].items[i] = { name: n, kg }; });
      save(); buildCalc();
    }, [karte, anz, l]);

    await pruefe("R1: Lieferung „6.000“ = 6000 kg, „12,5“/„6.5“ bleiben Kommazahlen, kg je Tier in der Ration „1.250“ bleibt 1,25", async () => {
      await page.evaluate(() => showTab("history"));
      for (const [text, soll] of [["6.000", 6000], ["6.5", 6.5], ["1.250.000", null], ["750", 750]]) {
        const v = await page.evaluate(() => lagerData.agf.bestand);
        await page.evaluate(() => { historyCollapsed.lieferungen = false; buildHistory(); });
        if (soll === null) { assert.strictEqual(await page.evaluate(t => zahlKg(t), text), 1250000); continue; }
        await page.locator("#liefer-produkt").evaluate(e => { e.value = "agf"; });
        await page.locator("#liefer-menge").evaluate((e, t) => { e.value = t; }, text);
        await page.evaluate(() => addLieferung());
        nah(await page.evaluate(() => lagerData.agf.bestand) - v, soll, "Lieferung " + text);
      }
      const l = await page.evaluate(() => ["1.200,5", "12,5", "0.250", "38.5", "-1.500", "", "x"].map(t => zahlKg(t)));
      assert.deepStrictEqual(l, [1200.5, 12.5, 0.25, 38.5, -1500, 0, 0]);
      await page.evaluate(() => { showTab("settings"); });
      const feld = page.locator("#settings input[type=number][oninput*=\"data['faersen'].items[0].kg\"]");
      await feld.evaluate(e => { e.value = "1.250"; e.dispatchEvent(new Event("input")); });
      assert.strictEqual(await page.evaluate(() => data.faersen.items[0].kg), 1.25);
      await page.evaluate(() => { data.faersen.items[0].kg = 0; save(); showTab("calc"); });
    });

    await pruefe("R1: Tierzahl „1.500“ und Rest „1.250“ im Rechner; krumme Zielgewichte werden mit höchstens 2 Stellen gezeigt", async () => {
      await page.evaluate(() => { data.kuehe.anz = 10; data.kuehe.collapsed = false; data.restbullen.collapsed = false; save(); buildCalc(); });
      await page.locator("#calc input[oninput*='data.kuehe.anz']").first().evaluate(e => { e.value = "1.500"; e.dispatchEvent(new Event("input")); });
      assert.strictEqual(await page.evaluate(() => data.kuehe.anz), 1500);
      await page.locator("#calc input[oninput*='data.restbullen.rest=']").first().evaluate(e => { e.value = "1.250"; e.dispatchEvent(new Event("input")); });
      assert.strictEqual(await page.evaluate(() => data.restbullen.rest), 1250);
      assert.strictEqual(await page.evaluate(() => { data.restbullen.rest = 0; return /value="947\.63"/.test(restFeld(947.625)); }), true);
    });

    await pruefe("R11: Restmischung mit kleinem Zielgewicht (8 kg, Ration 20 kg je Tier): 4,8 + 2,8 + 0,4 = 8 kg, Fressmenge aus und an; mit Tierzahl wie bisher; „Speichern“ genauso", async () => {
      const vorher = await page.evaluate(() => JSON.stringify([data, historyData, lagerData, globalCfg.restZiel]));
      for (const k of ["kuehe", "bullen"]) await ration(k, 10, [["Mais", 12], ["Gras", 7], ["Stroh", 1]]);
      const lauf = (neu, ziel, anz, rest) => page.evaluate(([neu, ziel, anz, rest]) => {
        const alt = neuAn; neuAn = () => neu; data.restRation = null; if (neu) restRation();
        data.restbullen.ziel = ziel; data.restbullen.anz = anz; data.restbullen.rest = rest; data.restbullen.rest2 = 0; historyData = historyData.filter(e => e.kategorie !== "restbullen"); buildCalc();
        const karte = document.querySelector("#calc .cat-restbullen").closest(".category"), soll = Object.fromEntries([...karte.querySelectorAll("tr")].map(z => [...z.children].map(x => x.textContent.trim())).filter(z => ["Mais", "Gras", "Stroh"].includes(z[0])).map(z => [z[0], +z[2]]));
        saveRestBullenHistory(); const e = historyData.find(e => e.kategorie === "restbullen"); neuAn = alt;
        return { soll, gespeichert: e ? Object.fromEntries(e.futter.map(f => [f.name, Math.round(f.kg * 10) / 10])) : null, gesamt: e ? Math.round(e.gesamt * 10) / 10 : null };
      }, [neu, ziel, anz, rest]);
      const klein = { Mais: 4.8, Gras: 2.8, Stroh: 0.4 };
      for (const neu of [false, true]) assert.deepStrictEqual(await lauf(neu, 8, 0, 0), { soll: klein, gespeichert: klein, gesamt: 8 }, neu ? "Fressmenge an" : "Fressmenge aus");
      assert.deepStrictEqual((await lauf(false, 200, 10, 0)).soll, { Mais: 120, Gras: 70, Stroh: 10 }); assert.deepStrictEqual((await lauf(false, 0, 0, 0)).soll, { Mais: 0, Gras: 0, Stroh: 0 });
      await page.evaluate(v => { const [d, h, l, z] = JSON.parse(v); data = d; historyData = h; lagerData = l; globalCfg.restZiel = z; save(); saveGlobal(); saveHistoryStorage(); saveLagerStorage(); buildCalc(); }, vorher);
    });

    await pruefe("R10: Vorschlag kurz nach Mitternacht übernommen (0:30 Uhr): zählt als heute geändert, die Mischung von gestern rechnet mit dem alten Zuschlag – Winter und Sommer", async () => {
      const r = await page.evaluate(() => { const alt = fmCfg.protokoll, g = { id: "r10", name: "R10", zuschlag: 1 }, e = {};
        for (const [wann, heute, gestern] of [["Winter", "2026-12-26", "2026-12-25"], ["Sommer", "2026-07-15", "2026-07-14"]]) {
          const um = h => { const d = new Date(heute + "T00:30:00"); d.setHours(h); return [{ zeit: d.toISOString(), gid: "r10", gruppe: "R10", art: "weniger", vorher: 4 }]; };
          fmCfg.protokoll = um(0); e[wann + " 0:30"] = [fmZuschlagBei(g, { datum: gestern }), fmZuschlagBei(g, { datum: heute })]; fmCfg.protokoll = um(9); e[wann + " 9:30"] = [fmZuschlagBei(g, { datum: gestern }), fmZuschlagBei(g, { datum: heute })];
        }
        fmCfg.protokoll = alt; return e; });
      assert.deepStrictEqual(r, { "Winter 0:30": [4, 1], "Winter 9:30": [4, 1], "Sommer 0:30": [4, 1], "Sommer 9:30": [4, 1] });
    });

    await pruefe("R2: Bayern, Vorrat bis 07.01.2027, 2 Arbeitstage → bestellen bis 04.01. (06.01. ist Feiertag); alle Länder 2026–2030", async () => {
      const d = await page.evaluate(() => { const alt = getLeerDatum, land = globalCfg.bundesland, lz = lagerData.agf.lieferzeit; getLeerDatum = () => new Date(2027, 0, 7); lagerData.agf.lieferzeit = 2; const r = {};
        ["Bayern", "Niedersachsen"].forEach(b => { globalCfg.bundesland = b; r[b] = formatHolidayDate(getBestellDatum("agf")); }); getLeerDatum = alt; globalCfg.bundesland = land; lagerData.agf.lieferzeit = lz; return r; });
      assert.deepStrictEqual(d, { Bayern: "04.01", Niedersachsen: "05.01" });
      const erwartet = { "Baden-Württemberg": ["06.01", "01.11"], Bayern: ["06.01", "01.11"], Berlin: ["08.03"], Brandenburg: ["31.10"], Bremen: ["31.10"], Hamburg: ["31.10"], Hessen: [], "Mecklenburg-Vorpommern": ["08.03", "31.10"],
        Niedersachsen: ["31.10"], "Nordrhein-Westfalen": ["01.11"], "Rheinland-Pfalz": ["01.11"], Saarland: ["15.08", "01.11"], Sachsen: ["31.10", "BB"], "Sachsen-Anhalt": ["06.01", "31.10"], "Schleswig-Holstein": ["31.10"], Thüringen: ["20.09", "31.10"] };
      const bb = { 2026: "18.11", 2027: "17.11", 2028: "22.11", 2029: "21.11", 2030: "20.11" }, moeglich = ["06.01", "08.03", "15.08", "20.09", "31.10", "01.11"];
      for (const [land, tage] of Object.entries(erwartet)) for (const j of [2026, 2027, 2028, 2029, 2030]) {
        const f = await page.evaluate(([j, l]) => getFeiertage(j, l), [j, land]);
        assert.deepStrictEqual(f.filter(x => moeglich.includes(x)).sort(), tage.filter(x => x !== "BB").sort(), land + " " + j);
        assert.strictEqual(f.includes(bb[j]), land === "Sachsen", "Buß- und Bettag " + land + " " + j);
      }
    });

    await pruefe("R3: „Gesamt (kilo)“ nur antippen ändert nichts (1925 kg bleiben), geändert auf „2.000“ rechnet wie bisher", async () => {
      await ration("kuehe", 38.5, [["Mais", 30], ["Gras", 20]]);
      await page.evaluate(() => { kiloMode.kuehe = true; data.kuehe.collapsed = false; buildCalc(); });
      await page.click("#total-kuehe"); await page.locator("#total-kuehe #edit-kuehe").evaluate(e => e.blur());
      assert.strictEqual(await page.evaluate(() => data.kuehe.anz), 38.5);
      await page.click("#total-kuehe"); await page.locator("#total-kuehe #edit-kuehe").evaluate(e => { e.value = "2.000"; e.blur(); });
      assert.strictEqual(await page.evaluate(() => data.kuehe.anz), 40);
      await page.evaluate(() => { kiloMode = {}; });
    });

    await pruefe("R7: Gruppe 2 „Aufwerten“ – Spalte Summe 550 / 550 / 570 (herausnehmen geht nicht)", async () => {
      await ration("kuehe", 50, [["Mais", 10], ["Gras", 10]]);
      await ration("kuehe2", 10, [["Mais", 30], ["Gras", 10], ["agf", 2]]);
      const spalte = await page.evaluate(() => { globalCfg.kuehe2Modus = "aufwerten"; data.kuehe2.rest = 500; const d = document.createElement("div"); d.innerHTML = kuehe2AufwertenHtml(); return [...d.querySelectorAll("tr")].map(t => t.children[4]).filter(x => x && x.tagName === "TD").map(x => x.textContent); });
      assert.deepStrictEqual(spalte, ["550.0", "550.0", "570.0"]);
    });

    await pruefe("R8/F12: leere Mischung und Minus-Tierzahl werden nicht gespeichert, das Lager bleibt gleich, Speichern ist danach nicht gesperrt", async () => {
      const lage = () => page.evaluate(() => [historyData.length, lagerData.agf.bestand, lagerData.mlf.bestand]);
      const vorher = await lage();
      await page.evaluate(() => { data.kuehe2.rest = 0; data.kuehe2.anz = 0; kuehe2Speichern(); });
      assert.deepStrictEqual(await lage(), vorher, "Gruppe 2 leer");
      await page.evaluate(() => { data.restbullen.rest = 0; data.restbullen.ziel = 0; data.restbullen.anz = 0; saveRestBullenHistory(); });
      assert.deepStrictEqual(await lage(), vorher, "Restmischung leer");
      await page.evaluate(() => { data.kaelber.anz = -5; data.kaelber.items.find(i => i.type === "mlf").kg = 0.5; saveHistory("kaelber"); });
      assert.deepStrictEqual(await lage(), vorher, "Minus-Tierzahl");
      await page.evaluate(() => { globalCfg.kuehe2Modus = "zusammen"; data.kuehe.anz = 0; data.kuehe2.anz = 0; zusammenSpeichern(); });
      assert.deepStrictEqual(await lage(), vorher, "zusammen leer");
      assert(meldungen.filter(m => m.startsWith("Nichts zu speichern")).length >= 4, meldungen.join(" | "));
      await page.evaluate(() => { data.kaelber.anz = 10; saveHistory("kaelber"); });
      const n = await lage();
      assert.strictEqual(n[0], vorher[0] + 1); nah(n[2], vorher[2] - 5, "MLF nach dem richtigen Speichern");
    });

    await pruefe("R9: Woche „29.12 - 31.12“ (Februar bis 28./29.), 999,96 kg als „1.00 t“, Taschenrechner rechnet mit sehr kleinen Zahlen weiter", async () => {
      const w = await page.evaluate(() => { const alt = historyData; historyData = [["30.12.2026"], ["31.12.2026"], ["28.02.2027"], ["29.02.2028"], ["05.01.2027"]].map(([d], i) => ({ id: "w" + i, datum: d, kategorie: "kuehe", gesamt: 1, futter: [] }));
        const r = [getWochen("kuehe", "2026", "12"), getWochen("kuehe", "2027", "02"), getWochen("kuehe", "2028", "02"), getWochen("kuehe", "2027", "01"), getTage("kuehe", "2026", "12", "29.12 - 31.12").length]; historyData = alt; return r; });
      assert.deepStrictEqual(w, [["29.12 - 31.12"], ["22.02 - 28.02"], ["29.02 - 29.02"], ["01.01 - 07.01"], 2]);
      assert.deepStrictEqual(await page.evaluate(() => [mengeText(999.96), mengeText(999.94), mengeText(1000)]), ["1.00 t", "999.9 kg", "1.00 t"]);
      const t = await page.evaluate(() => { showTab("calc2"); press("C"); "1/8000000".split("").forEach(press); press("="); const a = document.getElementById("disp").innerText; "*8000000".split("").forEach(press); press("="); return [a, document.getElementById("disp").innerText]; });
      assert.deepStrictEqual(t, ["0.000000125", "1"]);
    });

    await pruefe("R4: fertiger Rationswechsel – von Hand 30 kg bleiben 30 kg, auch nach „Abschließen“; Abbrechen stellt weiter die alte Ration her", async () => {
      await page.evaluate(() => { globalCfg.kuehe2Modus = "normal"; showTab("calc"); fmHauptschalter(true); });
      await ration("kuehe", 40, [["Mais", 20], ["Gras", 10]]);
      const r = await page.evaluate(() => {
        const tag = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return fmIso(d); }, mais = () => data.kuehe.items.find(i => i.name === "Mais").kg;
        const z = m => [{ name: "Mais", typ: "futter", kg: m }, { name: "Gras", typ: "futter", kg: 10 }], out = {};
        fmWechselStarten("kuehe", z(20), z(25), 5); let w = fmCfg.wechsel.kuehe;
        w.start = tag(2); fmWechselAnwenden(); out.tag3 = mais();
        w.start = tag(6); fmWechselAnwenden(); out.ende = mais();              // letzte Stufe wird einmal geschrieben
        data.kuehe.items.find(i => i.name === "Mais").kg = 30; save();
        fmWechselAnwenden(); out.gleicherTag = mais();
        w.angewendet = tag(1) + "|5|5|"; fmWechselAnwenden(); out.naechsterTag = mais(); out.weg = !fmCfg.wechsel.kuehe;
        fmWechselStarten("kuehe", z(20), z(25), 5); w = fmCfg.wechsel.kuehe; w.start = tag(6); fmWechselAnwenden(); data.kuehe.items.find(i => i.name === "Mais").kg = 30; w.fertig = true; fmWechselAnwenden(); out.fertig = [mais(), !fmCfg.wechsel.kuehe];
        fmWechselStarten("kuehe", z(20), z(25), 5); w = fmCfg.wechsel.kuehe; w.fertig = true; fmWechselAnwenden(); out.vorzeitig = mais();   // „Abschließen“ mittendrin → neue Ration
        fmWechselStarten("kuehe", z(20), z(25), 5); w = fmCfg.wechsel.kuehe; w.start = tag(6); fmWechselAnwenden(); w.abgebrochen = true; fmWechselAnwenden(); out.abbruch = mais();
        return out;
      });
      assert.deepStrictEqual(r, { tag3: 23, ende: 25, gleicherTag: 30, naechsterTag: 30, weg: true, fertig: [30, true], vorzeitig: 25, abbruch: 20 });
    });

    await pruefe("R5: Regen, Kühe und Gruppe 2 zusammen – auch das Wasser von Gruppe 2 wird gekürzt (1129 → rund 1070 kg)", async () => {
      await ration("kuehe", 40, [["Mais", 20], ["Gras", 17], ["wasser", 3]]);
      await ration("kuehe2", 20, [["Mais", 20], ["Gras", 17.07], ["agf", 13.85], ["wasser", 3]]);
      const p = await page.evaluate(() => {
        globalCfg.kuehe2Modus = "zusammen"; data.kuehe2.zusPlan = null;
        const ohne = zusammenPlan().plan2;
        fmWetterKarteUebernehmen("kuehe", { art: "regen", prozent: 7, prozentFuer: it => ({ Gras: 7, Mais: 6 })[it.name] || 0, passt: it => ["Gras", "Mais"].includes(it.name) });
        const mit = zusammenPlan(), w = mit.zeilen2.find(z => z.it.type === "wasser");
        return { ohne, mit: mit.plan2, wasser: w.soll, kuehe: data.kuehe.items.find(i => i.type === "wasser").kg };
      });
      nah(p.kuehe, 0.61, "Wasser Kühe"); nah(p.ohne, 1078.4, "ohne Regen"); assert(Math.abs(p.mit - 1078.4) < 0.2, "mit Regen: gleiche Gesamtmenge, das Regenwasser ersetzt Wasser: " + p.mit);
      nah(p.wasser, 20 * Math.max(3 - 1.2 - 17.07 * 0.07, 3 - 1.2 - 17 * 0.07), "Wasser Gruppe 2 (nie weniger, als schon in der gemeinsamen Mischung steckt)");
      // hat Gruppe 2 weniger Wasser als Regenwasser dazukommt, bleibt die gemeinsame Grundmischung trotzdem erhalten
      const wenig = await page.evaluate(() => { data.kuehe2.items.find(i => i.type === "wasser").kg = 2; const x = zusammenPlan(), w = x.zeilen2.find(z => z.it.type === "wasser"); const t = fmCfg.tagesZuschlag; fmCfg.tagesZuschlag = null; const merk = JSON.stringify(data.kuehe.items); data.kuehe.items.forEach(i => { if (i.name === "Mais") i.kg = 20; if (i.name === "Gras") i.kg = 17; if (i.type === "wasser") i.kg = 3; }); const trocken = zusammenPlan().f; data.kuehe.items = JSON.parse(merk); fmCfg.tagesZuschlag = t; return { f: x.f, trocken, soll: w.soll, ist: w.ist }; });
      nah(wenig.trocken, 0.667, "Anteil an einem trockenen Tag (2 von 3 kg Wasser)"); assert(Math.abs(wenig.f - wenig.trocken) < 0.001, "Grundmischung für Gruppe 2 anders als an einem trockenen Tag (R15): " + wenig.f); nah(wenig.soll, wenig.ist, "Wasser = was in der Grundmischung steckt");
      await page.evaluate(() => { fmWetterZurueck("kuehe"); globalCfg.kuehe2Modus = "normal"; fmHauptschalter(false); });
    });

    await pruefe("R6: Bullen ohne Wiegung – Zunahme aus der mittleren LfL-Spalte zum Gewicht, eigene Zahl unter „Erweitert“ gilt weiter", async () => {
      const z = await page.evaluate(() => [90, 450, 700, 800, 60].map(lm => Math.round(bmBedarf({ lm, zunahme: null }).zunahme)).concat([bmBedarf({ lm: 90, zunahme: 700 }).zunahme, bmBedarf({ lm: 450, zunahme: null, typ: "ochse" }).zunahme]));
      assert.deepStrictEqual(z, [530, 1470, 1160, 1070, 310, 700, 1000]);
      const b = await page.evaluate(() => { const x = bmBedarf({ lm: 90, zunahme: null }), y = bmBedarf({ lm: 700, zunahme: null }); return [x.me, x.tm, x.me / x.tm, y.me]; });
      assert(b[2] > 9 && b[2] < 14, "MJ je kg TM bei 90 kg unmöglich: " + b[2]); nah(b[3], 124.4, "700 kg");
      assert.strictEqual(await page.evaluate(() => { fmCfg.werte = { ...(fmCfg.werte || {}), bmZunahmeBulle: 1250 }; const r = bmBedarf({ lm: 450, zunahme: null }).zunahme; delete fmCfg.werte.bmZunahmeBulle; return r; }), 1250);
    });

    await pruefe("R9: „Diese nehmen“ (Rationsvergleich) lässt Gruppe 2 bei „zusammen mischen“", async () => {
      const m = await page.evaluate(() => { globalCfg.kuehe2Modus = "zusammen"; fmRationInRechner({ karte: "kuehe2", komplett: [{ name: "Mais", typ: "futter", kg: 18 }] }); const a = globalCfg.kuehe2Modus; globalCfg.kuehe2Modus = "aufwerten"; fmRationInRechner({ karte: "kuehe2", komplett: [{ name: "Mais", typ: "futter", kg: 18 }] }); return [a, globalCfg.kuehe2Modus, data.kuehe2.items.find(i => i.name === "Mais").kg]; });
      assert.deepStrictEqual(m, ["zusammen", "aufwerten", 18]);
    });

    await pruefe("Keine Seitenfehler", async () => {
      const f = meldungen.filter(m => m.startsWith("SEITENFEHLER"));
      assert.deepStrictEqual(f, [], f.join(" | "));
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nRECHENFEHLER-TEST ROT (${fehler} Fehler)` : "\nRECHENFEHLER-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
