// Test Freigabe Fritz 04.12.2026: Rest-Vorschlag beruht auf dem VORTAG (neuester Tag mit eingetragenem Rest, auf 24 Std.
// umgerechnet), nicht auf einem Mittelwert; alte Antwort „Vergessen“ zählt nicht mehr, sobald der Rest nachgetragen ist;
// neuester Rest älter als 3 Tage → kein Vorschlag; Karte „Restmischung“ merkt sich das Zuklappen (auch nach Neuladen).
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-vortag.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5112;
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const tt = d => String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + d.getFullYear();
const tagMinus = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
  const meldungen = [];
  const page = await context.newPage();
  page.on("dialog", d => d.accept());
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");

  // tage: [[n Tage zurück, Rest in % (null = kein Rest eingetragen), Stunden bis zur nächsten Mischung (optional)]]
  // Je Tag Vorlage 2000 kg Kühe, am Folgetag Restmischung; bei Stunden bekommt die Mischung eine Uhrzeit.
  const anlegen = async (tage, antworten) => page.evaluate(([tage, antworten, heute]) => {
    const e = [], d = n => { const x = new Date(heute); x.setDate(x.getDate() - n); return x; };
    const tt = x => String(x.getDate()).padStart(2, "0") + "." + String(x.getMonth() + 1).padStart(2, "0") + "." + x.getFullYear();
    Object.keys(fmTage).forEach(k => delete fmTage[k]);
    tage.forEach(([n, q, std]) => {
      const v = { id: "v" + n, datum: tt(d(n)), kategorie: "kuehe", tiere: 40, gesamt: 2000, agf: 0, mlf: 0, futter: [] };
      if (std) { const z = d(n); z.setHours(6, 0, 0, 0); v.zeit = z.toISOString();
        // nächste Mischung (am Folgetag) „std“ Stunden später – ohne Rest, nur für die Uhrzeit
        if (!tage.some(t => t[0] === n - 1)) e.push({ id: "z" + n, datum: tt(d(n - 1)), kategorie: "kuehe", tiere: 40, gesamt: 2000, agf: 0, mlf: 0, futter: [], zeit: new Date(z.getTime() + std * 3600000).toISOString() }); }
      e.push(v);
      e.push({ id: "r" + n, datum: tt(d(n - 1)), kategorie: "restbullen", tiere: 9, gesamt: 0, agf: 0, mlf: 0, futter: [] });
      fmTag(fmIso(d(n - 1))).rest = { kuehe: q === null ? null : 2000 * q / 100 };
    });
    historyData = e; fmCfg.antworten = antworten || {}; fmCfg.erledigt = {};
    const g = fmCfg.gruppen[0]; delete g.zuschlagSeit; g.zuschlag = 4;
    fmTageMerken(); fmSpeichern();
  }, [tage, antworten || null, tagMinus(0).toISOString()]);
  const bewertung = () => page.evaluate(() => {
    const g = fmCfg.gruppen[0], reihe = fmReihe(g), b = fmBewertung(g, reihe), v = fmVorschlagRest(g, "kuehe");
    return { art: b.art, text: b.text, quote: b.quote, datum: b.datum, vorschlag: v, html: fmRestChipHtml(g, "kuehe", 40, "x"),
      reihe: reihe.map(t => ({ d: t.datum, q: t.quote, aus: !!t.ausgelassen, a: t.antwort, std: t.stunden })) };
  });

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(() => {
      fmWetterHolen = async () => {}; fmStallzahlenHolen = async () => {};
      fmCfg.an = true; fmCfg.gruppen = [{ id: "g1", name: "Hochleistung", karte: "kuehe", art: "rest", staelle: [], auswerten: true, zuschlag: 4 }];
      data.kuehe.anz = 41.6; fmSpeichern();
    });

    await pruefe("Alte Antwort „Vergessen“ + nachgetragener Rest → Tag zählt normal (nicht ausgelassen, keine Antwort mehr)", async () => {
      const gestern = iso(tagMinus(1)), vorgestern = iso(tagMinus(2));
      await anlegen([[5, 8], [4, 8], [3, 8], [2, null], [1, 3.5]], { ["g1|" + gestern]: "vergessen", ["g1|" + vorgestern]: "vergessen" });
      const b = await bewertung();
      const t1 = b.reihe.find(t => t.d === gestern), t2 = b.reihe.find(t => t.d === vorgestern);
      assert.strictEqual(t1.aus, false, JSON.stringify(t1)); assert.strictEqual(t1.a, null, JSON.stringify(t1));
      assert.strictEqual(t2.aus, true, "Tag ohne Rest bleibt ausgelassen: " + JSON.stringify(t2));
      assert.strictEqual(b.datum, gestern, JSON.stringify(b));
    });

    await pruefe("Vorschlag nach dem Vortag statt Mittel: 8/8/8 %, Vortag 3,5 % → „passt“, kein Vorschlag im Rechner", async () => {
      // (Mittel wäre 6,4 % → früher „weniger“, Zuschlag 4 → 1 %)
      await anlegen([[4, 8], [3, 8], [2, 8], [1, 3.5]]);
      const b = await bewertung();
      assert.strictEqual(b.art, "ok", JSON.stringify(b));
      assert.strictEqual(b.text, "Rest von gestern 3,5 % · passt");
      assert.strictEqual(b.vorschlag, null); assert.strictEqual(b.html, "");
    });

    await pruefe("Vortag 7 % (davor 4 %) → „weniger“: Rest-Zuschlag 4 % → 1 %, Text „Rest von gestern 7,0 % (zu viel übrig)“", async () => {
      await anlegen([[4, 4], [3, 4], [2, 4], [1, 7]]);
      const b = await bewertung();
      assert.strictEqual(b.art, "weniger", JSON.stringify(b));
      assert(b.text.startsWith("Rest von gestern 7,0 % · zu viel übrig · Fressmenge −3 %"), b.text);
      assert.strictEqual(b.vorschlag.neu, 1); assert.strictEqual(b.vorschlag.grund, "Rest von gestern 7,0 % (zu viel übrig)");
      // Chip im Rechner (05.12.): nur die Änderung „▼ 3 % weniger – übernehmen“ (Feld 41,6 = 40 × 1,04), ohne Begründung
      assert(b.html.includes(">▼ 3 % weniger – übernehmen<") && !b.html.includes("Rest von gestern"), b.html);
    });

    await pruefe("Vortag 1 % (davor 8 %) → „mehr“ (Text „nur 1,0 %“); Vortag ist ein Ausreißer → zählt trotzdem", async () => {
      await anlegen([[5, 8], [4, 8], [3, 8], [2, 8], [1, 1]]);
      const b = await bewertung();
      assert.strictEqual(b.art, "mehr", JSON.stringify(b));
      assert.strictEqual(b.vorschlag.grund, "Rest von gestern nur 1,0 %");
      assert.strictEqual(await page.evaluate(() => fmReihe(fmCfg.gruppen[0]).pop().ausreisser), true, "Ausreißer nicht markiert");
    });

    await pruefe("Vortag vom Nutzer ausgelassen („Später gefüttert“) → der Tag davor gilt („Rest vom …:“)", async () => {
      await anlegen([[3, 4], [2, 4], [1, 9]], { ["g1|" + iso(tagMinus(1))]: "spaeter" });
      const b = await bewertung();
      const kurz = iso(tagMinus(2)).split("-");
      assert.strictEqual(b.text, `Rest vom ${kurz[2]}.${kurz[1]}.: 4,0 % · passt`);
    });

    await pruefe("Neuester Rest 4 Tage alt → kein Vorschlag („zu alt“), auch nicht im Rechner", async () => {
      await anlegen([[6, 8], [5, 8], [4, 8], [3, null], [2, null], [1, null]]);
      const b = await bewertung();
      assert.strictEqual(b.art, "alt", JSON.stringify(b));
      assert(b.text.endsWith("8,0 % – zu alt für einen Vorschlag"), b.text);
      assert.strictEqual(b.vorschlag, null); assert.strictEqual(b.html, "");
      // 3 Tage alt geht noch
      await anlegen([[5, 8], [4, 8], [3, 8], [2, null], [1, null]]);
      assert.strictEqual((await bewertung()).art, "weniger");
    });

    await pruefe("24 Std.: nach 20 Std. gewogen, roh 20 % → umgerechnet 4,0 % „passt“ (Stunden stehen dabei)", async () => {
      await anlegen([[3, 4], [2, 4], [1, 20, 20]]);
      const b = await bewertung();
      assert(Math.abs(b.reihe.find(t => t.d === iso(tagMinus(1))).std - 20) < 1e-6, JSON.stringify(b.reihe));
      assert(Math.abs(b.quote - 4) < 1e-9, JSON.stringify(b));
      assert.strictEqual(b.text, "Rest von gestern 4,0 % (nach 20 Std., auf 24 Std. gerechnet) · passt");
    });

    await pruefe("24 Std.: nach 18 Std. gewogen, roh 8 % → umgerechnet kleiner (0 %) → „mehr“, nicht „weniger“", async () => {
      await anlegen([[3, 4], [2, 4], [1, 8, 18]]);
      const b = await bewertung();
      assert(b.quote < 8, JSON.stringify(b));
      assert.strictEqual(b.art, "mehr", JSON.stringify(b));
      assert(b.vorschlag.grund.includes("(nach 18 Std., auf 24 Std. gerechnet)"), b.vorschlag.grund);
    });

    await pruefe("Nach „übernehmen“: Vortag liegt vor der Änderung → zählt mit dem alten Zuschlag: „schon gesenkt auf 1 %“, kein zweiter Vorschlag (17.12.)", async () => {
      await anlegen([[3, 4], [2, 4], [1, 7]]);
      await page.evaluate(() => fmVorschlagRestUebernehmen("g1", "kuehe"));
      const b = await bewertung();
      assert.strictEqual(b.art, "ok", JSON.stringify(b));
      assert(b.text.includes("(bei 4 %)") && b.text.endsWith(" · schon gesenkt auf 1 %"), b.text);
      assert.strictEqual(b.vorschlag, null);
    });

    await pruefe("Restmischung zuklappen → nach dem Neuladen (aus dem Betrieb) weiter zu; wieder aufklappen bleibt offen", async () => {
      await page.evaluate(() => { data.restbullen.collapsed = false; save(); showTab("calc"); buildCalc(); });
      await page.click("#calc .cat-restbullen");
      assert.strictEqual(await page.evaluate(() => data.restbullen.collapsed), true);
      await page.evaluate(async () => { await cloudSyncFertig(); ["futter", "gCfg", "history", "lager", "lieferungen"].forEach(k => localStorage.removeItem(k)); });
      await page.reload(); await zugang.warteAufApp(page, "emulator", true); await page.waitForTimeout(1000);
      assert.strictEqual(await page.evaluate(() => data.restbullen.collapsed), true, "nach Neuladen wieder offen");
      assert(await page.evaluate(() => document.querySelector("#calc .cat-restbullen").closest(".category").classList.contains("collapsed")));
      await page.click("#calc .cat-restbullen");
      await page.evaluate(async () => { await cloudSyncFertig(); localStorage.removeItem("futter"); });
      await page.reload(); await zugang.warteAufApp(page, "emulator", true); await page.waitForTimeout(1000);
      assert.strictEqual(await page.evaluate(() => data.restbullen.collapsed), false);
    });

    await pruefe("Testversion (Spiegel): Zuklappen ohne Fehler, nichts wird in den Betrieb geschickt", async () => {
      const ctxT = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
      await ctxT.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
      const t = await ctxT.newPage(); const fehlerT = [];
      t.on("pageerror", e => fehlerT.push(e.message)); t.on("dialog", d => d.accept());
      await zugang.vorbereiten(ctxT, t, "emulator");
      await t.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
      await zugang.warteAufApp(t, "emulator"); await t.waitForTimeout(800);
      await t.evaluate(() => showTab("calc"));
      const vor = await t.evaluate(() => data.restbullen.collapsed);
      await t.click("#calc .cat-restbullen");
      const r = await t.evaluate(() => ({ zu: data.restbullen.collapsed, offen: Object.keys(cloud.offen || {}).filter(k => cloud.offen[k]) }));
      assert.strictEqual(r.zu, !vor); assert.deepStrictEqual(r.offen, [], "Spiegel wollte schreiben: " + r.offen);
      assert.deepStrictEqual(fehlerT, []);
      await ctxT.close();
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nVORTAG-TEST ROT (${fehler} Fehler)` : "\nVORTAG-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
