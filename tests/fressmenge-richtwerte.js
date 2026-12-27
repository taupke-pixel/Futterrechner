// Test (Freigabe Fritz 08.12.): neue Richtwerte der Standard-Fressmengen (Bulle 12–18 Mon. 9,0, ab 18 Mon. 10,0, Jungrind 12–18 Mon. 8,0,
// 18–24 Mon. 9,5, Kalb 90–179 Tage 3,5) – die Gesamtmenge je Gruppe springt nicht: der Lernfaktor wird EINMAL umgerechnet
// (alter Bedarf × alter Faktor = neuer Bedarf × neuer Faktor), eigene Werte aus „Erweitert“ zählen mit, im Spiegel wird nichts gespeichert.
// Dazu: „gefüttert“ der Restmischung in der Auswertung = neu geladen + Kuh-Reste (gespeichert bleibt nur das Zugeladene);
// leerer Name in den gemerkten Umbenennungen (data.kuehe2.zusNamen) wird nicht mehr gespeichert (Firestore-Fehler).
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fressmenge-richtwerte.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5095;
const URL = `http://localhost:${PORT}/?emulator=1`;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const meldungen = [];
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1100, height: 1400 } });
  await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
  const A = await context.newPage();
  A.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  A.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, A, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);

  try {
    await A.goto(URL);
    await zugang.warteAufApp(A, "emulator");
    await A.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
    await A.waitForFunction(() => historyData.length > 10);
    await A.evaluate(() => {
      const gr = (art, alter, anzahl, extra) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl, ...(extra || {}) });
      window.STALL = { geholt: new Date().toISOString(), eintraege: {
        stall1: { id: "stall1", name: "Stall 1", typ: "stall", stall: null, anzahl: 60, gruppen: [gr("laktierend", "1500–1529", 60)] },
        // wie bei Fritz: Scheune 3 Bullen 12–18 Mon., 6 Bullen ab 18 Mon., 7 Jungrinder 12–18 Mon.
        scheune: { id: "scheune", name: "Scheune", typ: "stall", stall: null, anzahl: 16, gruppen: [gr("bulle", "510–539", 3), gr("bulle", "600–629", 6), gr("jungrind", "450–479", 7)] },
        // Schweinestall 7 Jungrinder 6–12 Mon., 6 Jungrinder 12–18 Mon., 6 Kälber 90–179 Tage
        schwein: { id: "schwein", name: "Schweinestall", typ: "stall", stall: null, anzahl: 19, gruppen: [gr("jungrind", "270–299", 7), gr("jungrind", "390–419", 6), gr("kalb", "120–149", 6)] },
        diele: { id: "diele", name: "Diele", typ: "stall", stall: null, anzahl: 6, gruppen: [gr("trocken", "1500–1529", 3, { tragend: true, tageBisKalbung: "40–49" }), gr("faerse", "690–719", 1, { tragend: true, tageBisKalbung: "190–199" }), gr("jungrind", "630–659", 2)] }
      } };
      fmStall = JSON.parse(JSON.stringify(STALL));
      fmCfg.an = true; fmCfg.kopplung = "X.Y"; fmCfg.milchpreisMlp = "x"; delete fmCfg.standardTm;
      fmCfg.gruppen = [
        { id: "g1", name: "Kühe", karte: "kuehe", art: "rest", staelle: ["stall1"], auswerten: true, zuschlag: 4 },
        { id: "gb", name: "Restmischung", karte: "restbullen", art: "ohne", staelle: ["scheune", "schwein"], auswerten: true },
        { id: "gt", name: "Trockensteher", karte: "trocken", art: "ohne", staelle: ["diele"], auswerten: true }
      ];
      // Lernfaktoren von vor der Umstellung (ohne Merker)
      fmCfg.lern = { gb: { faktor: 3.2, seit: "2026-11-16", quelle: "start" }, gt: { faktor: 2.4, seit: "2026-11-16", quelle: "start" } };
      globalCfg.restQuellen = ["kuehe"];
      const h = getToday(); for (let i = historyData.length - 1; i >= 0; i--) if (historyData[i].datum === h) historyData.splice(i, 1);
      saveHistoryStorage(); saveGlobal(); save();
      localStorage.setItem("fressmenge", JSON.stringify(fmCfg));
    });

    await pruefe("Neue Richtwerte in der Tabelle (kg TM je Tier und Tag), übrige Klassen unverändert", async () => {
      const w = await A.evaluate(() => Object.fromEntries(FM_STANDARD.map(z => [z[0], [z[2], z[3]]])));
      assert.deepStrictEqual([w.bulle3, w.bulle4, w.jr2, w.jr3, w.kalb3], [[9, 9], [10, 10], [8, 8.4], [9.5, 10], [3.5, 3.6]]);
      assert.deepStrictEqual([w.kalb1, w.kalb2, w.kalb3a], [[0.4, 0.4], [0.8, 0.8], [2, 2.1]]);
      assert.deepStrictEqual([w.kalb0, w.jr1, w.jr4, w.faerse, w.faerseNah, w.bulle1, w.bulle2, w.trocken, w.trockenNah, w.laktierend],
        [[0.2, 0.2], [6, 6.3], [10, 10.5], [11, 11.5], [10.5, 11], [3.5, 3.5], [6.5, 6.5], [12.5, 12.5], [11, 11], [20, 21]]);
    });

    await pruefe("Bedarf: Scheune 115 → 143 kg TM, Schweinestall 108 → 111 kg TM, Diele 66,5 → 67,5 kg TM (alt → neu)", async () => {
      const b = await A.evaluate(() => ["scheune", "schwein", "diele"].map(id => [fmStallBedarf(fmPlatz(id), true).tm, fmStallBedarf(fmPlatz(id)).tm]));
      assert.deepStrictEqual(b, [[115, 143], [108, 111], [66.5, 67.5]]);
    });

    await pruefe("Kälber (Fritz 08.12.): Klasse 90–119 Tage eigen (2,0), 120–179 Tage 3,5; Kälberbucht wie bei Fritz 13,1 → 7,2 kg TM; eigener Wert für „90–179“ gilt für beide", async () => {
      const r = await A.evaluate(() => {
        const gr = (art, alter, anzahl) => ({ art, geschlecht: "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl });
        const bucht = { id: "kb", name: "Rechts", typ: "bucht", anzahl: 7, gruppen: [gr("kalb", "30–59", 2), gr("kalb", "60–89", 3), gr("kalb", "90–119", 2)] };
        const kl = ["0–29", "30–59", "60–89", "90–119", "120–149", "150–179"].map(a => fmStandardKlasse(gr("kalb", a, 1)));
        const jung = ["90–119", "150–179", "180–209"].map(a => fmStandardKlasse(gr("jungrind", a, 1)));
        const alt = fmStallBedarf(bucht, true).tm, neu = fmStallBedarf(bucht).tm;
        fmCfg.standardTm = { kalb3: 3 }; const eig = [fmStandardWert("kalb3a", false), fmStandardWert("kalb3", false), fmStandardWert("kalb3a", false, true)];
        fmCfg.standardTm = { kalb3: 3, kalb3a: 1.5 }; const eig2 = fmStandardWert("kalb3a", false); delete fmCfg.standardTm;
        return { kl, jung, alt, neu, eig, eig2 };
      });
      assert.deepStrictEqual(r.kl, ["kalb0", "kalb1", "kalb2", "kalb3a", "kalb3", "kalb3"]);
      assert.deepStrictEqual(r.jung, ["kalb3a", "kalb3", "jr1"]);
      nah(r.alt, 13.1, 1e-9, "alt"); nah(r.neu, 7.2, 1e-9, "neu");
      assert.deepStrictEqual(r.eig, [3, 3, 3]); assert.strictEqual(r.eig2, 1.5);
    });

    await pruefe("Umstellung: Gesamtmenge je Gruppe bleibt (223 × 3,2 = 713,6 kg; 66,5 × 2,4 = 159,6 kg), Faktor einmalig umgerechnet, gespeichert mit Merker", async () => {
      const r = await A.evaluate(() => {
        const gb = fmCfg.gruppen[1], gt = fmCfg.gruppen[2];
        const m1 = fmGruppeMenge(gb).kg, m2 = fmGruppeMenge(gt).kg;
        const f1 = fmLern(gb).faktor, f2 = fmLern(gt).faktor;
        buildCalc(); fmBauen(); const m1b = fmGruppeMenge(gb).kg;   // noch einmal: darf nicht noch einmal umrechnen
        const gesp = JSON.parse(localStorage.getItem("fressmenge")).lern;
        return { m1, m2, m1b, f1, f2, f1b: fmLern(gb).faktor, std: [fmLern(gb).std, fmLern(gt).std], gesp };
      });
      nah(r.m1, 713.6, 1e-9, "Restmischung kg"); nah(r.m2, 159.6, 1e-9, "Trockensteher kg"); nah(r.m1b, 713.6, 1e-9, "zweites Mal");
      nah(r.f1, 3.2 * 223 / 254, 1e-12, "Faktor Restmischung"); nah(r.f2, 2.4 * 66.5 / 67.5, 1e-12, "Faktor Trockensteher");
      assert.strictEqual(r.f1b, r.f1, "Faktor zweimal umgerechnet");
      assert.deepStrictEqual(r.std, [2, 2]);
      nah(r.gesp.gb.faktor, r.f1, 1e-12, "im Gerät gespeichert"); assert.strictEqual(r.gesp.gb.std, 2);
    });

    await pruefe("Verteilung auf die Ställe nach den neuen Richtwerten: Scheune 143/254, Schweinestall 111/254 der 713,6 kg", async () => {
      const z = await A.evaluate(() => fmAbladenZeilen(fmCfg.gruppen[1], fmGruppeMenge(fmCfg.gruppen[1]).kg).map(x => [x.p.id, x.menge]));
      const nach = Object.fromEntries(z);
      nah(nach.scheune, 713.6 * 143 / 254, 1e-6, "Scheune"); nah(nach.schwein, 713.6 * 111 / 254, 1e-6, "Schweinestall");
    });

    await pruefe("Eigener Wert in „Erweitert“ (Bulle ab 18 Mon. = 8,0) zählt bei der Umrechnung mit seinem Wert – Menge bleibt", async () => {
      const r = await A.evaluate(() => {
        fmCfg.standardTm = { bulle4: 8 };
        fmCfg.lern.gb = { faktor: 3.2, seit: "2026-11-16", quelle: "start" };
        const alt = fmGruppeBedarf(fmCfg.gruppen[1], true).tm, neu = fmGruppeBedarf(fmCfg.gruppen[1]).tm;
        const kg = fmGruppeMenge(fmCfg.gruppen[1]).kg, f = fmLern(fmCfg.gruppen[1]).faktor;
        delete fmCfg.standardTm; fmCfg.lern.gb = { faktor: 3.2 * 223 / 254, seit: "2026-11-16", quelle: "start", std: 2 }; fmCfgMerken();
        return { alt, neu, kg, f };
      });
      // alt: 3×7 + 6×8 + 7×7 + 108 = 226; neu: 3×9 + 6×8 + 7×8 + 111 = 242
      assert.deepStrictEqual([r.alt, r.neu], [226, 242]);
      nah(r.kg, 226 * 3.2, 1e-9, "Menge"); nah(r.f, 3.2 * 226 / 242, 1e-12, "Faktor");
    });

    await pruefe("Ohne Stallzahlen wird nichts umgerechnet – erst wenn sie da sind (dann genau einmal)", async () => {
      const r = await A.evaluate(() => {
        fmCfg.lern.gb = { faktor: 3.2, seit: "2026-11-16", quelle: "start" };
        fmStall = null;
        const ohne = fmGruppeMenge(fmCfg.gruppen[1]), f0 = fmLern(fmCfg.gruppen[1]).faktor, std0 = fmLern(fmCfg.gruppen[1]).std;
        fmStall = JSON.parse(JSON.stringify(STALL));
        const kg = fmGruppeMenge(fmCfg.gruppen[1]).kg;
        return { ohne, f0, std0: std0 === undefined, kg, f: fmLern(fmCfg.gruppen[1]).faktor };
      });
      assert.strictEqual(r.ohne, null); assert.strictEqual(r.f0, 3.2); assert(r.std0, "Merker ohne Stallzahlen gesetzt");
      nah(r.kg, 713.6, 1e-9, "Menge"); nah(r.f, 3.2 * 223 / 254, 1e-12, "Faktor");
    });

    await pruefe("Neue Schätzung („Menge neu festlegen“ → 800 kg): Faktor gilt gleich für die neuen Richtwerte, wird nicht noch einmal umgerechnet", async () => {
      const r = await A.evaluate(() => {
        delete fmCfg.lern.gb;
        fmStartwertSetzen("gb", { value: "800" });
        const l = fmLern(fmCfg.gruppen[1]);
        return { f: l.faktor, std: l.std, kg: fmGruppeMenge(fmCfg.gruppen[1]).kg, f2: fmLern(fmCfg.gruppen[1]).faktor };
      });
      nah(r.f, 800 / 254, 1e-12, "Faktor"); assert.strictEqual(r.std, 2); nah(r.kg, 800, 1e-9, "Menge"); assert.strictEqual(r.f2, r.f);
    });

    await pruefe("Spiegel / „Tablet ansehen“: Menge stimmt (wie vorher), aber nichts wird gespeichert", async () => {
      const r = await A.evaluate(() => {
        fmCfg.lern.gb = { faktor: 3.2, seit: "2026-11-16", quelle: "start" };
        localStorage.setItem("fressmenge", JSON.stringify(fmCfg));
        const vor = localStorage.getItem("fressmenge"), alt = window.fmNurAnsehen;
        window.fmNurAnsehen = () => true;
        let kg; try { kg = fmGruppeMenge(fmCfg.gruppen[1]).kg; buildCalc(); } finally { window.fmNurAnsehen = alt; }
        const gleich = localStorage.getItem("fressmenge") === vor;
        fmCfgMerken(); buildCalc();
        return { kg, gleich };
      });
      nah(r.kg, 713.6, 1e-9, "Menge im Spiegel"); assert(r.gleich, "Spiegel hat die Einstellungen gespeichert");
    });

    const F = 3.2 * 223 / 254, K = 714 / 713.6;   // K: die Karte lädt ganze kg (714) – Felder und grüne Zeilen teilen die Karte auf (R20, 27.12.2026)
    const einrichtung = () => A.evaluate(() => { showTab("fressmenge"); fmEinrichtungZu = false; fmZu["k:restbullen"] = false; fmZu["k:kuehe"] = false; fmBauen(); });
    const feld = id => A.locator(`#fm-staelle tr.fm-zeile`, { hasText: id }).locator(".fm-stall-kg");

    await pruefe("Einrichtung: je Stall ein Feld „kg am Tag“ mit der Menge aus dem Rechner, auch bei den Kühen (Fritz 27.12.2026: alles gleich)", async () => {
      await einrichtung();
      await A.evaluate(() => { fmMengeUebernehmen("restbullen", fmGruppeMenge(fmCfg.gruppen[1]).kg); fmBauen(); });
      assert.strictEqual(await feld("Scheune").inputValue(), String(Math.round(143 * F * K * 10) / 10).replace(".", ","));
      assert.strictEqual(await feld("Schweinestall").inputValue(), String(Math.round(111 * F * K * 10) / 10).replace(".", ","));
      assert.strictEqual(await A.evaluate(() => [...document.querySelectorAll("#fm-staelle tr.fm-zeile")].filter(z => { const w = z.querySelector("select.fm-zuordnung"); return w && w.value === "k:kuehe"; }).reduce((n, z) => n + z.querySelectorAll(".fm-stall-kg").length, 0)), 1, "Kuhstall ohne Feld");
      assert((await A.locator('#fm-staelle').innerText()).includes("kg am Tag"));
    });

    await pruefe("200 kg für den Schweinestall: genau 200 kg, Scheune behält ihre Schätzung, Gruppensumme = Scheune + 200; gespeichert und im Abgleich", async () => {
      await feld("Schweinestall").fill("200"); await feld("Schweinestall").press("Tab");
      const r = await A.evaluate(() => { const g = fmCfg.gruppen[1], z = Object.fromEntries(fmAbladenZeilen(g).map(x => [x.p.id, x.menge]));
        return { z, kg: fmGruppeMenge(g).kg, f: fmLern(g).faktor, gesp: JSON.parse(localStorage.getItem("fressmenge")).stallHand, teil: "stallHand" in fmTeile(fmCfg) }; });
      nah(r.z.schwein, 200, 1e-9, "Schweinestall"); nah(r.z.scheune, 401.98, 0.01, "Scheune"); nah(r.kg, 143 * F + 200, 1e-9, "Gruppe");
      nah(r.f, F, 1e-12, "Lernfaktor unverändert");
      nah(r.gesp.schwein.f, 200 / F / 111, 1e-12, "gemerkt als Korrektur zur Schätzung (seit 11.12.)"); assert(!("tm" in r.gesp.schwein), "alte Form tm"); assert(r.teil, "stallHand wird nicht abgeglichen");
      assert.strictEqual(await feld("Schweinestall").inputValue(), "200");
    });

    await pruefe("Menge geht mit: 20 statt 19 Tiere → 200 × 20/19 kg; Lernfaktor +10 % → beide Ställe +10 %", async () => {
      const r = await A.evaluate(() => { const g = fmCfg.gruppen[1], z = () => Object.fromEntries(fmAbladenZeilen(g, fmGruppeMenge(g).kg).map(x => [x.p.id, x.menge]));
        const e = fmStall.eintraege.schwein, alt = JSON.stringify(e); e.anzahl = 20; e.gruppen.forEach(x => x.anzahl *= 20 / 19); const a = z(); Object.assign(e, JSON.parse(alt));
        const l = fmLern(g), f0 = l.faktor; l.faktor *= 1.1; const b = z(); l.faktor = f0;
        return { a, b }; });
      nah(r.a.schwein, 200 * 20 / 19, 1e-9, "20 Tiere"); nah(r.a.scheune, 143 * F, 1e-9, "Scheune bei 20 Tieren");
      nah(r.b.schwein, 220, 1e-9, "+10 %"); nah(r.b.scheune, 143 * F * 1.1, 1e-9, "Scheune +10 %");
    });

    await pruefe("Tiere werden älter (Jungrinder 270–299 → 390–419 Tage): Schweinestall wächst mit (200 × neue Schätzung ÷ 111); alte Form { tm } → einmalig { f }, heute gleiche Menge (Wunsch Fritz 11.12.)", async () => {
      const r = await A.evaluate(() => { const g = fmCfg.gruppen[1], z = () => Object.fromEntries(fmAbladenZeilen(g, fmGruppeMenge(g).kg).map(x => [x.p.id, x.menge]));
        const e = fmStall.eintraege.schwein, alt = JSON.stringify(e), hand = JSON.stringify(fmCfg.stallHand);
        e.gruppen[0].altersklasse = "390–419"; const neu = fmStallBedarf(e, false, true).tm, a = z(); Object.assign(e, JSON.parse(alt));
        fmCfg.stallHand.schwein = { tm: 200 / fmLern(g).faktor / fmGruppeMenge(g).tsFaktor / 19 }; const b = z(), form = Object.keys(fmCfg.stallHand.schwein);
        fmCfg.stallHand = JSON.parse(hand);
        return { neu, a, b, form }; });
      assert(r.neu > 111, "Schätzung steigt nicht: " + r.neu);
      nah(r.a.schwein, 200 * r.neu / 111, 1e-9, "älter"); nah(r.a.scheune, 143 * F, 1e-9, "Scheune unverändert");
      nah(r.b.schwein, 200, 1e-9, "Umrechnung alte Form"); assert.deepStrictEqual(r.form, ["f"]);
    });

    await pruefe("Karte lädt heute 1000 kg: Schweinestall bleibt bei 200 kg, der Rest (800 kg) geht in die Scheune; reicht es nicht (150 kg), anteilig wie bisher", async () => {
      const r = await A.evaluate(() => { const g = fmCfg.gruppen[1], z = kg => Object.fromEntries(fmAbladenZeilen(g, kg).map(x => [x.p.id, x.menge])); return { a: z(1000), b: z(150), tm: fmStallBedarf(fmPlatz("schwein")).tm }; });
      nah(r.a.schwein, 200, 1e-9, "Schweinestall"); nah(r.a.scheune, 800, 1e-9, "Scheune");
      nah(r.b.schwein + r.b.scheune, 150, 1e-9, "Summe"); nah(r.b.schwein, 150 * r.tm / (r.tm + 143), 1e-9, "anteilig");
    });

    await pruefe("Spiegel / „Tablet ansehen“: Feld gesperrt, Eingabe ändert nichts", async () => {
      const r = await A.evaluate(() => { const alt = window.fmNurAnsehen; window.fmNurAnsehen = () => true;
        try { fmBauen(); const f = document.querySelector('#fm-staelle .fm-stall-kg'); const vor = JSON.stringify(fmCfg.stallHand);
          fmStallKgSetzen("gb", "schwein", { value: "50" }); return { aus: f.disabled, gleich: JSON.stringify(fmCfg.stallHand) === vor }; }
        finally { window.fmNurAnsehen = alt; fmBauen(); } });
      assert.deepStrictEqual(r, { aus: true, gleich: true });
    });

    await pruefe("Feld leeren → wieder die Schätzung der App (Gruppe 713,6 kg); Stall aus der Gruppe nehmen löscht die Handmenge", async () => {
      await einrichtung();
      await feld("Schweinestall").fill(""); await feld("Schweinestall").press("Tab");
      const r = await A.evaluate(() => ({ kg: fmGruppeMenge(fmCfg.gruppen[1]).kg, hand: Object.keys(fmCfg.stallHand || {}) }));
      nah(r.kg, 713.6, 1e-9, "Gruppe"); assert.deepStrictEqual(r.hand, []);
      const weg = await A.evaluate(() => { fmStallKgSetzen("gb", "schwein", { value: "200" }); const da = !!fmCfg.stallHand.schwein; fmStallWeg("gb", "schwein"); const w = !fmCfg.stallHand.schwein;
        fmCfg.gruppen[1].staelle = ["scheune", "schwein"]; fmSpeichern(); showTab("calc"); return da && w; });
      assert(weg, "Handmenge blieb nach dem Entfernen des Stalls");
    });

    await pruefe("Kuhgruppe (mit Resten): Tierzahl mit Zuschlag hängt nicht an den Richtwerten – unverändert 60 Tiere + 4 %", async () => {
      // seit 10.12. übernimmt der erste Start eine von Hand gesetzte Tierzahl als Zuschlag – hier zählt nur: Richtwerte ändern nichts
      const r = await A.evaluate(() => { const g = fmCfg.gruppen[0]; g.hmBasis = 60; g.zuschlag = 4; return { n: fmTierzahlGruppe(g), z: fmTierzahlMitZuschlag(g, 60), lern: !!fmLern(g) }; });
      assert.deepStrictEqual(r, { n: 60, z: 62.4, lern: false });
    });

    await pruefe("Auswertung Restmischung: „gefüttert“ = neu geladen + mitverfütterte Kuh-Reste (573 kg), gespeichert bleibt nur das Zugeladene (183 kg)", async () => {
      const r = await A.evaluate(() => {
        const tag = n => { const d = new Date(Date.now() - n * 864e5); d.setHours(10, 0, 0, 0); return d; };
        const de = d => d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
        for (let i = historyData.length - 1; i >= 0; i--) if (historyData[i].kategorie === "restbullen") historyData.splice(i, 1);
        historyData.push({ id: "v1", datum: de(tag(2)), kategorie: "restbullen", tiere: 24, gesamt: 183, agf: 0, mlf: 0, futter: [{ name: "Maissilage", kg: 183 }], zeit: tag(2).toISOString(), reste: { kuehe: 390 } });
        historyData.push({ id: "v2", datum: de(tag(1)), kategorie: "restbullen", tiere: 24, gesamt: 500, agf: 0, mlf: 0, futter: [{ name: "Maissilage", kg: 500 }], zeit: tag(1).toISOString(), reste: { kuehe: 100 } });
        const reihe = fmOhneReihe(fmCfg.gruppen[1]), t = reihe.find(x => x.datum === fmIso(tag(2)));
        fmOhneOffen = "gb"; showTab("fressmenge"); fmBauen();
        const tab = (document.querySelector(".fm-tab7") || {}).innerText || "";
        return { kg: t.kg, reste: t.reste, tiere: t.tiere, je: t.jeTier24, eintrag: historyData.find(e => e.id === "v1").gesamt, tab, lage: JSON.stringify({ an: fmAn(), stall: fmStallDa(), offen: fmOhneOffen, bestand: fmGruppen().map(g => [g.id, g.art, (g.staelle || []).length]), tipp: [tippUnten, [...tippWarten.keys()].join()], feld: (document.activeElement || {}).outerHTML ? document.activeElement.outerHTML.slice(0, 160) : "", tabellen: document.querySelectorAll(".fm-tab7").length, ohne: [...document.querySelectorAll(".fm-ohne")].map(e => e.dataset.gruppe + ":" + e.innerText.length), sichtbar: !document.getElementById("fressmenge").classList.contains("hidden") }) };
      });
      if (!/573/.test(r.tab)) { await A.waitForTimeout(1500); r.lage += " SPAETER " + await A.evaluate(() => JSON.stringify([tippUnten, document.querySelectorAll(".fm-tab7").length, (document.querySelector(".fm-tab7") || {}).innerText])); }
      assert.strictEqual(r.kg, 573); assert.strictEqual(r.reste, 390); assert.strictEqual(r.eintrag, 183);
      nah(r.je, 573 / r.tiere, 1e-9, "je Tier (24 Std.)");
      assert(/573\s+390/.test(r.tab.replace(/\n/g, " ")), "Tabelle „Letzte 7 Tage“ zeigt nicht 573 / davon 390: " + r.tab + " " + r.lage);
      await A.evaluate(() => { showTab("calc"); });
    });

    await pruefe("Umbenennen bei „zusammen“: Namensfeld kurz leer → kein leerer Schlüssel in den gemerkten Namen, alter Name bleibt gemerkt", async () => {
      const r = await A.evaluate(() => {
        globalCfg.kuehe2Modus = "zusammen"; saveGlobal();
        data.kuehe2.items = kopie(data.kuehe.items); delete data.kuehe2.zusNamen;
        const i = data.kuehe.items.findIndex(x => x.name === "Stroh");
        const tippen = v => { futterNameMerken("kuehe", i, v); data.kuehe.items[i].name = v; save(); };
        const schritte = [];
        ["Stro", "", "H", "Heu"].forEach(v => { tippen(v); schritte.push(Object.keys(data.kuehe2.zusNamen)); });
        return { schritte, heu: data.kuehe2.zusNamen.Heu };
      });
      assert(!r.schritte.some(k => k.includes("")), "leerer Schlüssel: " + JSON.stringify(r.schritte));
      assert.deepStrictEqual(r.schritte[3], ["Heu"]);
      assert.strictEqual(r.heu.alt, "Stroh");
    });

    await pruefe("Schon vorhandener leerer Schlüssel (wie in Fritz' Daten) wird beim Speichern entfernt – Ration geht ohne Fehler in den Betrieb", async () => {
      const vorher = meldungen.length;
      const r = await A.evaluate(async () => {
        data.kuehe2.zusNamen = { "Gras 2/25": { alt: "Wasser", tag: getToday() }, "": { alt: "Wasser", tag: getToday() }, " ": { alt: "Wasser", tag: getToday() } };
        data.kuehe2.anz = 41; save();
        await new Promise(x => setTimeout(x, 4000));
        const doc = await db.collection("betriebe").doc(betriebId).collection("daten").doc("futter").get();
        const inhalt = doc.data().inhalt, f = typeof inhalt === "string" ? JSON.parse(inhalt) : inhalt;
        return { lokal: Object.keys(data.kuehe2.zusNamen), gespeichert: Object.keys(JSON.parse(localStorage.getItem("futter")).kuehe2.zusNamen), betrieb: Object.keys(f.kuehe2.zusNamen || {}), anz: f.kuehe2.anz };
      });
      assert.deepStrictEqual(r, { lokal: ["Gras 2/25"], gespeichert: ["Gras 2/25"], betrieb: ["Gras 2/25"], anz: 41 });
      assert.deepStrictEqual(meldungen.slice(vorher).filter(x => x.startsWith("SEITENFEHLER")), []);
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nRICHTWERTE-TEST ROT (${fehler} Fehler)` : "\nRICHTWERTE-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
