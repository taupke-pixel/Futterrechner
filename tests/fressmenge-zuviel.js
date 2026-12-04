// Test (Wunsch Fritz 04.12.): Restmischungs-Karte wie die anderen Karten (oben Tiere + Empfehlung „übernehmen“, unten Gesamt + kilo +
// Speichern, Rest-Felder bleiben) und „± zu viel / zu wenig geladen“ je Zutat bzw. „Waage zeigte insgesamt“ – zählt für die
// Fressmenge-Auswertung und das Lager, geht an das zweite Gerät, im Spiegel nicht änderbar; „zusammen“: Gruppe 2 je Stall anders abgeladen.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fressmenge-zuviel.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5092;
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
  const neueSeite = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1100, height: 1400 } });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    return page;
  };
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
  const A = await neueSeite();
  const restKarte = p => p.locator("#calc .category", { has: p.locator(".cat-header.cat-restbullen") });
  let B = null;

  try {
    await A.goto(URL);
    await zugang.warteAufApp(A, "emulator");
    await A.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
    await A.waitForFunction(() => historyData.length > 10);
    await A.evaluate(() => {
      const gr = (art, alter, anzahl) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl });
      fmStall = { geholt: new Date().toISOString(), eintraege: {
        stall1: { id: "stall1", name: "Stall 1", typ: "stall", stall: null, anzahl: 60, gruppen: [gr("kuh", "1500–1529", 60)] },
        stroh: { id: "stroh", name: "Strohstall", typ: "stall", stall: null, anzahl: 20, gruppen: [gr("kuh", "1500–1529", 20)] },
        stall2: { id: "stall2", name: "Stall 2", typ: "stall", stall: null, anzahl: 40, gruppen: [gr("kuh", "1500–1529", 40)] },
        scheune: { id: "scheune", name: "Scheune", typ: "stall", stall: null, anzahl: 30, gruppen: [gr("bulle", "390–419", 30)] }
      } };
      fmCfg.an = true; fmCfg.kopplung = "X.Y"; fmCfg.standardTm = { bulle3: 8.5 }; fmCfg.milchpreisMlp = "x";
      fmCfg.gruppen = [
        { id: "g1", name: "Kühe Stall 1", karte: "kuehe", art: "rest", staelle: ["stall1"], auswerten: true },
        { id: "g2", name: "Kühe Gruppe 2", karte: "kuehe2", art: "rest", staelle: ["stroh", "stall2"], auswerten: true },
        { id: "gb", name: "Restmischung", karte: "restbullen", art: "ohne", staelle: ["scheune"], auswerten: true }
      ];
      fmCfg.lern = { gb: { faktor: 2.2, seit: fmIso(new Date()), quelle: "start" } };
      globalCfg.kuehe2Modus = "zusammen"; globalCfg.restQuellen = ["kuehe", "kuehe2"];
      data.kuehe2.items = kopie(data.kuehe.items); data.kuehe2.anz = 60; data.kuehe.anz = 60;
      data.restRation = { items: kopie(data.bullen.items) };
      data.restbullen.collapsed = false; data.kuehe.collapsed = false;
      // heute noch nichts gespeichert
      const h = getToday(); for (let i = historyData.length - 1; i >= 0; i--) if (historyData[i].datum === h) historyData.splice(i, 1);
      saveHistoryStorage(); saveGlobal(); save(); fmSpeichern(); showTab("calc"); buildCalc();
    });

    await pruefe("Restmischung: oben Tiere + „Aus den Ställen … übernehmen“, dann Rest Stall 1 / Rest Strohstall + Stall 2, kein Feld „Ziel“ mehr", async () => {
      const z = await restKarte(A).locator(".fm-rest-kompakt > *").evaluateAll(l => l.map(e => e.classList.contains("fm-hm-zeile") ? "HM:" + e.textContent.trim() : (e.querySelector("span") || e).textContent.trim()));
      assert(z[0] === "Tiere" && /^HM:Aus den Ställen \(30 Tiere\): 561 kg/.test(z[1]) && z[2] === "Rest Stall 1" && z[3] === "Rest Strohstall + Stall 2", JSON.stringify(z));
      assert(!z.some(t => /^Ziel/.test(t)), "Feld Ziel noch da: " + JSON.stringify(z));
      assert.strictEqual(await restKarte(A).locator(".fm-rest-kompakt input").first().inputValue(), "30");
      const total = await restKarte(A).locator(".total").innerText();
      assert(/Gesamt: [\d.]+ kg/.test(total) && total.includes("kilo") && total.includes("Speichern"), total);
    });

    await pruefe("Restmischung: Rest eintragen → Tabelle wie bisher; „übernehmen“ setzt das Zielgewicht 561 kg (Gesamt 561,0)", async () => {
      const feld = name => restKarte(A).locator(".fm-rest-kompakt > div", { hasText: name }).locator("input");
      await feld("Rest Stall 1").fill("180"); await feld("Rest Stall 1").blur();
      await feld("Strohstall").fill("95"); await feld("Strohstall").blur();
      assert.deepStrictEqual(await A.evaluate(() => [data.restbullen.rest, data.restbullen.rest2]), [180, 95]);
      await restKarte(A).locator(".fm-hm-zeile button", { hasText: "übernehmen" }).click();
      assert.deepStrictEqual(await A.evaluate(() => [data.restbullen.ziel, data.restbullen.anz]), [561, 25]);
      assert.strictEqual(await A.locator("#total-restbullen").getAttribute("data-val"), "561.0");
      assert.strictEqual(await restKarte(A).locator(".fm-hm-zeile button", { hasText: "übernehmen" }).count(), 0, "nach übernehmen kein Knopf mehr");
    });

    await pruefe("Restmischung: Gesamt nur mit kilo änderbar (600 kg → Ziel 600, 27 Tiere), Speichern legt den Eintrag an", async () => {
      await A.click("#total-restbullen");
      assert.strictEqual(await A.locator("#edit-total-restbullen").count(), 0, "ohne kilo änderbar");
      await restKarte(A).locator(".total .kilo-btn").click();
      await A.click("#total-restbullen");
      await A.fill("#edit-total-restbullen", "600"); await A.press("#edit-total-restbullen", "Enter");
      await A.waitForFunction(() => data.restbullen.ziel === 600);
      assert.strictEqual(await A.evaluate(() => data.restbullen.anz), 27);
      assert.strictEqual(await A.locator("#total-restbullen").getAttribute("data-val"), "600.0");
      await restKarte(A).locator(".total button", { hasText: "Speichern" }).click();
      const e = await A.evaluate(() => { const x = historyData.find(e => e.kategorie === "restbullen" && e.datum === getToday()); return x && { tiere: x.tiere, reste: x.reste }; });
      assert(e && e.tiere === 27 && e.reste && e.reste.kuehe === 180 && e.reste.kuehe2 === 95, JSON.stringify(e));
      assert((await restKarte(A).locator(".total").innerText()).includes("Gespeichert"));
    });

    await pruefe("Gruppe 2: „± zu viel / zu wenig geladen“ → Maissilage +50 kg; Zeile an der Karte, Mischliste unverändert", async () => {
      const vorher = await A.locator(".zusammen-karte table").first().innerText();
      await A.locator(".zusammen-karte .fm-korr-knopf").nth(1).click();
      assert((await A.textContent("#fm-korr")).includes("Heute anders geladen – Kühe Gruppe 2"));
      await A.locator("#fm-korr .fm-korr-zutat", { hasText: "Maissilage" }).click();
      await A.fill("#fm-korr-kg", "50");
      await A.click("#fm-korr .fm-korr-plus");
      assert.deepStrictEqual(await A.evaluate(() => fmCfg.ladeKorr[fmIso(new Date())].kuehe2.z), [{ n: "Maissilage", t: null, kg: 50 }]);
      assert((await A.locator("#fm-korr .fm-korr-zutat", { hasText: "Maissilage" }).innerText()).includes("+50,0 kg"));
      assert((await A.textContent("#fm-korr .fm-korr-summe")).includes("2285,0 kg (+50,0 kg)"));
      await A.click("#fm-korr .fm-korr-zu");
      const zeile = await A.locator('.zusammen-karte .fm-korr-zeile[data-karte="kuehe2"]').innerText();
      assert(zeile.includes("Maissilage +50,0 kg") && zeile.includes("vorgelegt 2285,0 kg") && zeile.includes("gerechnet 2235,0 kg"), zeile);
      assert.strictEqual(await A.locator(".zusammen-karte table").first().innerText(), vorher);
    });

    await pruefe("Auswertung: vorgelegt = gespeichert + 50 kg (fmReihe), TS des Tages mit der TS der Maissilage gewogen", async () => {
      await A.evaluate(() => { zusammenSpeichern(1); zusammenSpeichern(2); });
      const r = await A.evaluate(() => {
        const e2 = historyData.find(e => e.kategorie === "kuehe2" && e.datum === getToday()), heute = fmIso(new Date());
        const t = fmReihe(fmCfg.gruppen[1]).find(x => x.datum === heute);
        return { gesamt: e2.gesamt, vorlage: t.vorlage, wagen: fmWert("wagenRest"),
          ts: fmKorrTs(0.4, 1000, { z: [{ n: "Maissilage", kg: 50 }], gesamt: null, plus: 50 }), tsOhne: fmKorrTs(0.4, 1000, { z: [{ n: "Unbekannt", kg: 50 }], gesamt: null, plus: 50 }) };
      });
      nah(r.vorlage, r.gesamt + 50 - r.wagen, 1e-6, "Vorlage");
      // Maissilage ohne Futterwert → TS bleibt; mit Wert 30 % → (1000 × 0,40 + 50 × 0,30) ÷ 1050
      assert.strictEqual(r.tsOhne, 0.4);
      await A.evaluate(() => { fmCfg.komponenten = { ...(fmCfg.komponenten || {}), Maissilage: [{ ts: 30, nel: 0, rp: 0, nxp: 0, rnb: 0, ca: 0, p: 0, preis: 40 }] }; fmSpeichern(); });
      nah(await A.evaluate(() => fmKorrTs(0.4, 1000, { z: [{ n: "Maissilage", kg: 50 }], gesamt: null, plus: 50 })), 415 / 1050, 1e-9, "TS");
    });

    await pruefe("Stall 2 + Strohstall: „Waage zeigte insgesamt 3290 kg“ hat Vorrang (vorgelegt 3290), leer = wieder wie gerechnet", async () => {
      await A.locator(".zusammen-karte .fm-korr-knopf").nth(1).click();
      await A.fill("#fm-korr-gesamt", "3290");
      await A.click("#fm-korr .fm-korr-gesamt-ok");
      assert((await A.textContent("#fm-korr .fm-korr-summe")).includes("3290,0 kg"));
      await A.click("#fm-korr .fm-korr-zu");
      const r = await A.evaluate(() => { const t = fmReihe(fmCfg.gruppen[1]).find(x => x.datum === fmIso(new Date())); return { v: t.vorlage + fmWert("wagenRest"), z: document.querySelector('.fm-korr-zeile[data-karte="kuehe2"]').innerText }; });
      nah(r.v, 3290, 1e-6, "Vorlage mit Waage");
      assert(r.z.includes("Waage insgesamt 3290,0 kg") && r.z.includes("vorgelegt 3290,0 kg"), r.z);
      await A.locator('.fm-korr-zeile[data-karte="kuehe2"] .fm-korr-text').click();
      await A.fill("#fm-korr-gesamt", ""); await A.click("#fm-korr .fm-korr-gesamt-ok"); await A.click("#fm-korr .fm-korr-zu");
      assert.strictEqual(await A.evaluate(() => fmCfg.ladeKorr[fmIso(new Date())].kuehe2.gesamt), undefined);
    });

    await pruefe("Lager: AGF +10 kg zu viel → Bestand −10; auf −5 geändert → +15; gelöscht → wie vorher", async () => {
      const b0 = await A.evaluate(() => lagerData.agf.bestand);
      const setzen = async (kg, knopf) => {
        await A.locator('.fm-korr-zeile[data-karte="kuehe"] .fm-korr-knopf').click();
        await A.locator("#fm-korr .fm-korr-zutat", { hasText: "Kraftfutter AGF" }).click();
        if (kg !== null) await A.fill("#fm-korr-kg", String(kg));
        await A.click("#fm-korr " + knopf);
        await A.click("#fm-korr .fm-korr-zu");
      };
      await setzen(10, ".fm-korr-plus");
      nah(await A.evaluate(() => lagerData.agf.bestand), b0 - 10, 1e-6, "nach +10");
      assert.deepStrictEqual(await A.evaluate(() => fmCfg.ladeKorr[fmIso(new Date())].kuehe.z), [{ n: "Kraftfutter AGF", t: "agf", kg: 10 }]);
      await setzen(5, ".fm-korr-minus");
      nah(await A.evaluate(() => lagerData.agf.bestand), b0 + 5, 1e-6, "nach −5");
      await setzen(null, ".fm-korr-weg");
      nah(await A.evaluate(() => lagerData.agf.bestand), b0, 1e-6, "nach löschen");
      assert.strictEqual(await A.evaluate(() => !!(fmCfg.ladeKorr[fmIso(new Date())] || {}).kuehe), false);
      // „zu wenig“ mehr als gerechnet geht nicht
      await A.locator('.fm-korr-zeile[data-karte="kuehe"] .fm-korr-knopf').click();
      await A.locator("#fm-korr .fm-korr-zutat", { hasText: "Mineral" }).click();
      await A.fill("#fm-korr-kg", "500"); await A.click("#fm-korr .fm-korr-minus");
      assert(meldungen.some(m => m.includes("Weniger als nichts")), "keine Meldung");
      await A.click("#fm-korr .fm-korr-zu");
    });

    await pruefe("Restmischung (ohne Reste): Korrektur zählt in der Tagesreihe (gefüttert = gespeichert + Kuh-Reste + Korrektur)", async () => {
      const r = await A.evaluate(() => {
        const vor = fmOhneReihe(fmCfg.gruppen[2]).find(t => t.datum === fmIso(new Date()));
        const x = fmKorrEintrag("restbullen"); x.z.push({ n: "Maissilage", t: null, kg: -20 }); fmCfgMerken();
        const nach = fmOhneReihe(fmCfg.gruppen[2]).find(t => t.datum === fmIso(new Date()));
        return [vor.kg, nach.kg];
      });
      nah(r[1], r[0] - 20, 1e-6, "Restmischung gefüttert");
    });

    await pruefe("Zweites Gerät im Betrieb bekommt die Korrektur (Zeile an der Karte), kann sie selbst auch ändern", async () => {
      const betrieb = await A.evaluate(() => betriebId);
      await A.evaluate(async () => { if (typeof fmSendenJetzt === "function") fmSendenJetzt(); await db.waitForPendingWrites(); });
      B = await neueSeite();
      await B.goto(URL);
      const uid = await B.evaluate(async () => { while (!geraeteUid) await new Promise(r => setTimeout(r, 50)); return geraeteUid; });
      await B.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Gerät B");
      await B.reload();
      await zugang.warteAufApp(B, "emulator", true);
      try { await B.waitForFunction(() => { const t = (fmCfg.ladeKorr || {})[fmIso(new Date())]; return t && t.kuehe2 && t.kuehe2.z.length === 1; }, null, { timeout: 30000 }); }
      catch (e) { throw new Error("nicht angekommen: " + JSON.stringify(await B.evaluate(() => ({ an: fmCfg.an, lk: fmCfg.ladeKorr, erst: fmSync.erst, gest: fmSync.gestartet, betrieb: betriebId })))
        + " A: " + JSON.stringify(await A.evaluate(() => ({ lk: fmCfg.ladeKorr, offen: [...fmSync.offen], stand: fmSync.stand && Object.keys(fmSync.stand.teile), betrieb: betriebId })))); }
      // Gerät B: Fressmenge-Hauptschalter hier selbst an (A hat seine Einstellungen vor dem ersten Abgleich gesetzt)
      await B.evaluate(() => { fmCfg.an = true; fmCfgMerken(); showTab("calc"); buildCalc(); });
      const z = await B.locator('.fm-korr-zeile[data-karte="kuehe2"]').innerText();
      assert(z.includes("Maissilage +50,0 kg") && z.includes("vorgelegt"), z);
      assert.strictEqual(await B.locator('.fm-korr-zeile[data-karte="kuehe2"] .fm-korr-knopf').count(), 1);
    });

    await pruefe("Spiegel / nur ansehen: Zeile ohne Knopf, Fenster geht nicht auf, Ändern wirkt nicht", async () => {
      const r = await B.evaluate(() => {
        const alt = window.fmNurAnsehen; window.fmNurAnsehen = () => true;
        try {
          buildCalc();
          const zeile = document.querySelector('.fm-korr-zeile[data-karte="kuehe2"]');
          fmKorrOeffnen("kuehe2");
          const offen = !!document.getElementById("fm-korr");
          fmKorrOffen = { k: "kuehe2", zutat: "Maissilage" }; fmKorrNamen = [{ n: "Maissilage", t: null, kg: 1 }];
          fmKorrZutatSetzen(0); fmKorrGesamtSetzen();
          return { text: zeile && zeile.innerText, knopf: !!(zeile && zeile.querySelector(".fm-korr-knopf")), klick: !!(zeile && zeile.querySelector("[onclick]")), offen, z: fmCfg.ladeKorr[fmIso(new Date())].kuehe2.z.length };
        } finally { window.fmNurAnsehen = alt; fmKorrOffen = null; buildCalc(); }
      });
      assert(r.text.includes("Maissilage +50,0 kg") && !r.knopf && !r.klick && !r.offen && r.z === 1, JSON.stringify(r));
    });

    await pruefe("„zusammen“: Gruppe 2 je Stall „anders abgeladen“ (Strohstall 900 kg ✎, Rest Stall 2) – auch nach dem Speichern von Stall 1", async () => {
      await A.evaluate(() => { showTab("calc"); buildCalc(); });
      await A.locator(".zusammen-karte .zusammen-rest").click();
      assert.strictEqual(await A.locator('#fm-anders .fm-abladen-stall[data-platz="stall2"] .fm-anders-knopf').count(), 0, "letzter Stall hat Knopf");
      assert.strictEqual(await A.locator('#fm-anders .fm-abladen-stall[data-platz="stall1"] .fm-anders-knopf').count(), 0, "Stall 1 hat Knopf");
      assert((await A.textContent("#fm-anders")).includes("ist gespeichert"));
      await A.click('#fm-anders .fm-abladen-stall[data-platz="stroh"] .fm-anders-knopf');
      assert((await A.textContent("#fm-anders")).includes("Gerechnet: 745 kg"), await A.textContent("#fm-anders"));
      await A.fill("#fm-anders-kg", "900");
      await A.click("#fm-anders >> text=Übernehmen");
      const t = await A.locator(".zusammen-karte .zusammen-rest").innerText();
      assert(t.includes("Strohstall abladen bis 1335 kg (900 kg") && t.includes("✎") && t.includes("Rest: Stall 2 1335 kg"), t);
    });

    await pruefe("Rechner zeichnet sich in Ruhe nicht dauernd neu; Fressmenge AUS → keine Korrektur-Zeilen, Restmischung wie früher", async () => {
      const n = await A.evaluate(async () => { let n = 0; const alt = buildCalc; buildCalc = function () { n++; return alt.apply(this, arguments); }; await new Promise(r => setTimeout(r, 3000)); buildCalc = alt; return n; });
      assert(n <= 2, n + "× neu gezeichnet");
      await A.evaluate(() => { fmCfg.an = false; buildCalc(); });
      assert.strictEqual(await A.locator(".fm-korr-zeile, #total-restbullen").count(), 0);
      assert((await restKarte(A).locator(".cat-body").innerText()).includes("Zielgewicht"));
      await A.evaluate(() => { fmCfg.an = true; fmSpeichern(); buildCalc(); });
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nZUVIEL-TEST ROT (${fehler} Fehler)` : "\nZUVIEL-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
