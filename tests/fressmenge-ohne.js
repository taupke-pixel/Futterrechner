// Test Paket Fressmengen, Punkte 9/10/14: Gruppen ohne Reste – Standard-Fressmengen je Tierklasse, Startwert-Frage,
// Menge im Rechner übernehmen, Abladen nach Bedarf, „Anders abgeladen?“ (Nur heute / Ab jetzt so), Lernfrage, „Wie gerechnet?“.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-ohne.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5083;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
  const bullenKarte = () => page.locator("#calc .category", { has: page.locator(".cat-header.cat-restbullen") });

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(() => {
      const gr = (art, alter, anzahl, extra) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl, ...(extra || {}) });
      fmStall = { geholt: new Date().toISOString(), eintraege: {
        scheune: { id: "scheune", name: "Scheune", typ: "stall", stall: null, anzahl: 6, gruppen: [gr("bulle", "390–419", 4), gr("bulle", "600–629", 2)] },
        diele: { id: "diele", name: "Diele", typ: "stall", stall: null, anzahl: 6, gruppen: [gr("trocken", "1500–1529", 3, { tragend: true, tageBisKalbung: "10–19" }), gr("trocken", "1400–1429", 2, { tragend: true, tageBisKalbung: "40–49" }), gr("faerse", "690–719", 1, { tragend: true, tageBisKalbung: "190–199" })] }
      } };
      fmCfg.kopplung = "X.Y"; fmCfg.standardTm = { bulle3: 8.5, bulle4: 9.5 }; /* feste Werte: Rechnung im Test unabhängig von den Standardwerten */ fmCfg.gruppen = [{ id: "gb", name: "Bullen", karte: "restbullen", art: "ohne", staelle: ["scheune", "diele"], auswerten: true }];
      fmCfg.milchpreisMlp = "x"; fmSpeichern();
    });

    await pruefe("Bedarf je Stall aus Standard-Fressmengen: Scheune 53 kg TM, Diele 69 kg TM (Klassen nach Art, Alter, Tage bis Kalbung)", async () => {
      const b = await page.evaluate(() => fmGruppeBedarf(fmCfg.gruppen[0]).staelle.map(x => [x.p.id, x.b.tm, x.b.teile.map(t => t.k + ":" + t.anzahl).join(",")]));
      assert.deepStrictEqual(b, [["scheune", 53, "bulle3:4,bulle4:2"], ["diele", 69, "trockenNah:3,trocken:2,faerse:1"]]);
    });

    await pruefe("Startwert: EINMAL „Wie viel kg lädst du hier heute ungefähr ab?“ → 300 kg → Lernfaktor so, dass die Rechnung passt", async () => {
      await page.evaluate(() => showTab("fressmenge"));
      // Name der Karte: seit 02.12. heißt die Restmischung bei Betrieben mit Fressmenge „Restmischung“ (vorher „Restmischung Bullen“ → Gruppe „Bullen“)
      assert(/(Bullen|Restmischung): Wie viel kg lädst du hier heute ungefähr ab?/.test(await page.textContent("#fm-frage")));
      assert((await page.textContent('.fm-ohne[data-gruppe="gb"]')).includes("wartet auf deine Schätzung"));
      await page.fill("#fm-startwert", "300");
      await page.click("#fm-frage >> text=Speichern");
      assert.strictEqual(await page.locator("#fm-frage").count(), 0);
      nah(await page.evaluate(() => fmLern(fmCfg.gruppen[0]).faktor), 300 / 122, 1e-9, "Faktor");
      assert((await page.textContent('.fm-ohne[data-gruppe="gb"] .fm-menge')).includes("heute 300 kg"));
    });

    await pruefe("Antippen: Diagramm (auch ohne „auswerten“), keine Rechnung mit Faktor; Erklärung der Stunden-Zahlen", async () => {
      await page.click('.fm-ohne[data-gruppe="gb"] >> text=Diagramm');
      const d = await page.textContent('.fm-ohne[data-gruppe="gb"]');
      assert(await page.locator("#fm-chart-ohne").count() === 1 && !d.includes("Faktor") && !d.includes("kg TM") && d.includes("Stunden (Strich = 24)") && await page.locator("#fm-chart-stunden").count() === 1, d);
      await page.evaluate(() => { fmCfg.gruppen[0].auswerten = false; fmBauen(); });
      assert.strictEqual(await page.locator("#fm-chart-ohne").count(), 1);
      await page.evaluate(() => { fmCfg.gruppen[0].auswerten = true; fmOhneOffen = null; fmBauen(); });
    });

    await pruefe("Rechner: Restmischung ohne Zeile „Aus den Ställen“ (seit 04.12.); Menge 300 kg → Zielgewicht; Abladen nach Bedarf (53 : 69)", async () => {
      await page.evaluate(() => { data.restbullen.collapsed = false; data.restbullen.ziel = 0; showTab("calc"); buildCalc(); });
      // Wunsch Fritz 04.12.: keine Zeile „Aus den Ställen … kg“ mehr, nur bei einer Empfehlung „Herdenmanager: … ± x % [übernehmen]“
      // seit 09.12. (Fritz): passt die Menge aus den Ställen nicht zur Karte, derselbe Knopf wie bei den Trockenstehern (mit kg)
      const hmText = await bullenKarte().locator(".fm-hm-zeile").innerText();
      assert(/^Herdenmanager: .* · 300 kg( – übernehmen)?$/.test(hmText.trim()), hmText);
      nah(await page.evaluate(() => fmGruppeMenge(fmCfg.gruppen[0]).kg), 300, 1e-6, "Menge aus den Ställen");
      // Testversion (Spiegel): „übernehmen“ ist ausgeblendet (Freigabe Fritz 04.12.) – die Funktion dahinter direkt aufrufen
      assert.strictEqual(await bullenKarte().locator(".fm-hm-zeile button", { hasText: "übernehmen" }).count(), 0, "„übernehmen“ im Spiegel sichtbar");
      await page.evaluate(() => fmMengeUebernehmen("restbullen", +fmGruppeMenge(fmCfg.gruppen[0]).kg.toFixed(1)));
      assert.strictEqual(await page.evaluate(() => data.restbullen.ziel), 300);
      assert.strictEqual(await bullenKarte().locator(".fm-hm-zeile").count(), 0, "Knopf nach übernehmen noch da");
      const ab = await bullenKarte().locator(".fm-abladen").innerText();
      // Scheune 300 × 53/122 = 130,3 kg → danach bleiben 169,7 kg (Diele)
      assert(ab.includes("▼ Scheune abladen bis 170 kg (130 kg · 43 %)") && ab.includes("170 kg · 57 %") && ab.includes("→ Rest: Diele 170 kg"), ab);
    });

    await pruefe("„Anders abgeladen?“ an der Zeile: 150 kg in der Scheune, „Ab jetzt so“ → Faktor neu, Rest heute auf die Diele verteilt", async () => {
      await bullenKarte().locator(".fm-abladen-zeile", { hasText: "Scheune" }).click();
      await page.click('#fm-anders .fm-abladen-stall[data-platz="scheune"] .fm-anders-knopf');
      assert((await page.textContent("#fm-anders")).includes("Gerechnet: 130 kg"));
      await page.fill("#fm-anders-kg", "150");
      await page.click("#fm-anders >> text=Ab jetzt so");
      nah(await page.evaluate(() => fmLern(fmCfg.gruppen[0]).faktor), 300 / 122 * 150 / (300 * 53 / 122), 1e-9, "Faktor neu");
      const ab = await bullenKarte().locator(".fm-abladen").innerText();
      assert(ab.includes("Scheune abladen bis 150 kg (150 kg · 50 %) ✎") && ab.includes("→ Rest: Diele 150 kg"), ab);
      // neue Menge: 122 kg TM × Faktor = 345 kg
      assert.strictEqual(await page.evaluate(() => Math.round(fmGruppeMenge(fmCfg.gruppen[0]).kg)), 345);
    });

    await pruefe("„Nur heute“ lernt nichts; drei Korrekturen in dieselbe Richtung → Lernfrage „meist 10 % mehr“; „Ja“ passt an, „Nein“ fragt 28 Tage nicht", async () => {
      const f0 = await page.evaluate(() => fmLern(fmCfg.gruppen[0]).faktor);
      await page.evaluate(() => { const t = fmTage[fmIso(new Date())]; delete t.abladen; fmTageMerken(); buildCalc(); });
      await bullenKarte().locator(".fm-abladen-zeile", { hasText: "Diele" }).click();
      await page.click('#fm-anders .fm-abladen-stall[data-platz="diele"] .fm-anders-knopf');
      await page.fill("#fm-anders-kg", "200");
      await page.click("#fm-anders >> text=Nur heute");
      assert.strictEqual(await page.evaluate(() => fmLern(fmCfg.gruppen[0]).faktor), f0);
      await page.evaluate(() => { const tag = n => { const d = new Date(); d.setDate(d.getDate() - n); return fmIso(d); };
        fmCfg.lern.gb.seit = tag(10);
        fmCfg.korrekturen = [{ gid: "gb", stall: "scheune", datum: tag(3), verh: 1.08 }, { gid: "gb", stall: "scheune", datum: tag(2), verh: 1.1 }, { gid: "gb", stall: "scheune", datum: tag(1), verh: 1.12 }];
        delete fmCfg.lernfragen; fmSpeichern(); showTab("fressmenge"); });
      assert((await page.textContent("#fm-frage")).includes("Du lädst in Scheune meist 10 % mehr."));
      await page.click("#fm-frage >> text=Ja");
      nah(await page.evaluate(() => fmLern(fmCfg.gruppen[0]).faktor), f0 * 1.1, 1e-9, "Faktor nach Ja");
      await page.evaluate(() => { const tag = n => { const d = new Date(); d.setDate(d.getDate() - n); return fmIso(d); };
        fmCfg.lern.gb.seit = tag(10); fmCfg.lernfragen = { gb: { datum: tag(20), antwort: "nein" } }; fmSpeichern(); });
      assert.strictEqual(await page.evaluate(() => !!fmLernFrage()), false, "nach „Nein“ vor 20 Tagen wieder gefragt");
    });

    await pruefe("Erweitert: Standard-Fressmenge ändern (Mastbulle 12–18 Monate 8,5 → 9,0) ändert den Bedarf; Fleckvieh-Code nutzt die Fleckvieh-Spalte", async () => {
      await page.evaluate(() => { fmStandardSetzen("bulle3", { value: "9,0" }); });
      assert.strictEqual(await page.evaluate(() => fmStallBedarf(fmPlatz("scheune")).tm), 55);
      await page.evaluate(() => { fmPlatz("diele").gruppen[2].rasseCode = "21"; fmCfg.fvCodes = "21"; fmSpeichern(); });
      assert.strictEqual(await page.evaluate(() => fmStallBedarf(fmPlatz("diele")).tm), 69.5);
      assert((await page.textContent("#fressmenge")).includes("Standard-Fressmengen"));
    });

    // Wunsch Fritz 03.12.: „Gefressen je Tier“ bei Gruppen ohne Reste wie bei den Kühen; TS der Restmischung je Tag aus
    // Kuh-Resten + Zugemischtem; Futtermittel umbenennen (TEKA 4000 → Trans 100), Mengen bleiben gleich
    await pruefe("Ohne Reste wie bei den Kühen: Ø-Kachel, Linie FM (+TM), Stunden darunter, Tabelle 7 Tage; TS Restmischung je Tag; Umbenennen", async () => {
      await page.evaluate(() => {
        window.__merk = { hist: historyData.slice(), kuehe: data.kuehe, rest: data.restRation, komp: fmCfg.komponenten, zu: fmCfg.tsZuordnung };
        const w = { nel: 0, rp: 0, nxp: 0, rnb: 0, ca: 0, p: 0 };
        fmCfg.komponenten = { Gras: [{ ...w, ts: 30, preis: 40 }], Stroh: [{ ...w, ts: 90, preis: 100 }], "ViloFoss TEKA 4000": [{ ...w, ts: 95, preis: 900, quelle: "pdf" }] };
        fmCfg.tsZuordnung = { Mineral: "ViloFoss TEKA 4000" };
        data.kuehe = { ...data.kuehe, items: [{ name: "Gras", kg: 40 }] };
        data.restRation = { items: [{ name: "Stroh", kg: 9 }, { name: "Trans 100", kg: 1 }] };
        historyData.length = 0;
        [5, 4, 3].forEach((n, i) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(10, 0, 0, 0);
          historyData.unshift({ id: "rm" + i, datum: d.toLocaleDateString("de-DE"), kategorie: "restbullen", tiere: 10, gesamt: 300, agf: 0, mlf: 0, futter: [], reste: { kuehe: 100 }, zeit: d.toISOString() }); });
        fmZeitraum = 30; fmOhneOffen = "gb"; showTab("fressmenge"); fmBauen();
      });
      await page.waitForFunction(() => window.Chart && fmOhneChart && fmStundenChart, null, { timeout: 30000 });
      let k = await page.evaluate(() => { const b = document.querySelector('.fm-ohne[data-gruppe="gb"]');
        return { zuletzt: b.querySelector(".fm-zuletzt").innerText, hinweis: (b.querySelector(".fm-ohne-ts") || {}).innerText || "", kopf: b.querySelector(".fm-tab7 tr").innerText,
          zeile: b.querySelectorAll(".fm-tab7 tr")[5].innerText, typ: fmOhneChart.config.type, tm: !!fmOhneTmChart, labels: fmOhneChart.data.datasets.map(x => x.label).join("|"),
          text: b.innerText, menge: fmGruppeMenge(fmCfg.gruppen[0]).kg };
      });
      // 300 kg zugemischt + 100 kg Kuh-Reste = 400 kg für 10 Tiere in 24 Std. → 40 kg FM je Tier; ohne Werte für „Trans 100“ keine TM
      assert(k.zuletzt.includes("Ø gefressen (letzte 30 Tage)") && k.zuletzt.includes("40,0 kg FM") && !k.zuletzt.includes("kg TM"), k.zuletzt);
      assert(k.hinweis.includes("ohne Werte: Trans 100") && k.typ === "line" && !k.tm && !/Temperatur|Regen/.test(k.labels + k.text), JSON.stringify(k));
      assert(k.kopf.includes("gefüt") && k.kopf.includes("Kuh-Reste") && k.kopf.includes("je Tier/Std.") && !k.kopf.includes("kg TM"), k.kopf);
      assert(/400\s+100\s+24,0\s+40,0\s+1,7/.test(k.zeile), k.zeile);   // 4 Tage zurück: gefüttert, davon Reste, Stunden, je Tier/Tag, je Tier/Std.
      const menge0 = k.menge;

      // Umbenennen: Name zuerst, Preis/TS unverändert → Verlauf wandert, Zuordnung zieht mit, kein neuer Eintrag
      const umbenennen = (schl, antworten) => page.evaluate(({ schl, antworten }) => {
        const fragen = [], hinweise = [], p0 = window.prompt, a0 = window.alert;
        window.prompt = (t, v) => { fragen.push(t + "=" + v); return antworten.shift(); }; window.alert = t => hinweise.push(t);
        try { fmFutterAendern(schl); } finally { window.prompt = p0; window.alert = a0; }
        return { fragen, hinweise, schluessel: Object.keys(fmCfg.komponenten), zu: fmCfg.tsZuordnung };
      }, { schl, antworten });
      let u = await umbenennen("ViloFoss TEKA 4000", ["Stroh"]);
      assert(u.hinweise[0].includes("„Stroh“ gibt es schon") && u.schluessel.includes("ViloFoss TEKA 4000") && u.fragen.length === 1, JSON.stringify(u));
      u = await umbenennen("ViloFoss TEKA 4000", ["  "]);
      assert(u.hinweise[0].includes("Namen eingeben") && u.schluessel.includes("ViloFoss TEKA 4000"), JSON.stringify(u));
      u = await umbenennen("agf", [null]);
      assert(u.fragen.length === 1 && u.fragen[0].includes("Preis"), "AGF fragt nicht nach dem Namen: " + JSON.stringify(u));
      u = await umbenennen("ViloFoss TEKA 4000", ["Trans 100", "900", "95"]);
      assert(u.fragen[0] === "Name=ViloFoss TEKA 4000" && !u.schluessel.includes("ViloFoss TEKA 4000") && u.zu.Mineral === "Trans 100", JSON.stringify(u));
      assert.deepStrictEqual(await page.evaluate(() => fmCfg.komponenten["Trans 100"].map(x => [x.ts, x.preis, x.quelle])), [[95, 900, "pdf"]]);
      u = await umbenennen("Trans 100", ["Trans 100", "950", "95"]);   // gleicher Name, neuer Preis → wie bisher neuer Eintrag
      assert.deepStrictEqual(await page.evaluate(() => fmCfg.komponenten["Trans 100"].map(x => x.preis)), [900, 950]);

      // Jetzt ist die TS bekannt: TS des Tages = (100 × 0,30 + 300 × 0,905) ÷ 400 = 0,75375 → 40 × 0,75375 = 30,15 kg TM
      await page.evaluate(() => fmBauen());
      await page.waitForFunction(() => fmOhneChart && fmOhneTmChart, null, { timeout: 30000 });
      k = await page.evaluate(() => { const b = document.querySelector('.fm-ohne[data-gruppe="gb"]'), r = fmOhneReihe(fmCfg.gruppen[0]);
        return { zuletzt: b.querySelector(".fm-zuletzt").innerText, hinweis: !!b.querySelector(".fm-ohne-ts"), kopf: b.querySelector(".fm-tab7 tr").innerText,
          ts: r.map(t => t.ts), tm: r.map(t => t.jeTierTm), menge: fmGruppeMenge(fmCfg.gruppen[0]).kg };
      });
      nah(k.ts[0], 0.75375, 1e-9, "TS Restmischung"); nah(k.tm[0], 30.15, 1e-9, "kg TM je Tier");
      assert(k.zuletzt.includes("40,0 kg FM") && /30,[12] kg TM/.test(k.zuletzt) && !k.hinweis && k.kopf.includes("kg TM"), JSON.stringify(k));
      assert.strictEqual(k.menge, menge0, "Vorschlagsmenge bleibt gleich");

      await page.evaluate(() => { const m = window.__merk; historyData.length = 0; m.hist.forEach(e => historyData.push(e));
        data.kuehe = m.kuehe; data.restRation = m.rest; fmCfg.komponenten = m.komp; fmCfg.tsZuordnung = m.zu; fmOhneOffen = null; fmSpeichern(); });
    });

    await pruefe("Testversion: echte Daten unverändert (nur Gerät); Hauptschalter AUS → keine Ergänzung im Rechner", async () => {
      await page.evaluate(() => { fmCfg.an = false; showTab("calc"); buildCalc(); });
      assert.strictEqual(await page.locator(".fm-hm-zeile, .fm-abladen").count(), 0);
      await page.evaluate(() => { fmCfg.an = true; fmSpeichern(); });
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nOHNE-RESTE-TEST ROT (${fehler} Fehler)` : "\nOHNE-RESTE-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
