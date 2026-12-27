// Test (Wunsch Fritz 04.12.): Restmischungs-Karte wie die anderen Karten (oben Tiere + Empfehlung „übernehmen“, unten Gesamt + kilo +
// Speichern, Rest-Felder bleiben); „zusammen“: Gruppe 2 „anders geladen? Waage eintragen“ wie bei Stall 1 (wirkt auf Eintrag, Lager,
// Auswertung, geht an das zweite Gerät, im Spiegel nicht änderbar), Strohstall „anders abgeladen“; keine kleinen Hinweistexte in der Karte.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fressmenge-waage2.js"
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
  let antwort = "";   // Antwort auf das nächste Eingabefenster (prompt)
  const neueSeite = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1100, height: 1400 } });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); d.type() === "prompt" ? d.accept(antwort) : d.accept(); });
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

    await pruefe("Restmischung: oben Tiere, dann Rest Stall 1 / Rest Strohstall + Stall 2; keine Zeile „Aus den Ställen“, kein Feld „Ziel“, keine „Tag nicht werten“-Zeile", async () => {
      const z = await restKarte(A).locator(".fm-rest-kompakt > *").evaluateAll(l => l.map(e => e.classList.contains("fm-hm-zeile") ? "HM:" + e.textContent.trim() : (e.querySelector("span") || e).textContent.trim()));
      // seit 10.12. (Fritz, „echte Tierzahl + %“): kein Knopf „Herdenmanager: … · kg“ mehr; ohne Ziel rechnet die Karte mit den 30 Tieren
      assert(z[0] === "Tiere0 %" &&   /* seit 11.12. Plakette „0 %“ im Namen */  z[1] === "Rest Stall 1" && z[2] === "Rest Strohstall + Stall 2", JSON.stringify(z));
      assert(!z.some(t => /^Ziel/.test(t)), "Feld Ziel noch da: " + JSON.stringify(z));
      assert.strictEqual(await restKarte(A).locator(".fm-rest-kompakt input").first().inputValue(), "30");
      const total = await restKarte(A).locator(".total").innerText();
      assert(/Gesamt: [\d.]+ kg/.test(total) && total.includes("kilo") && total.includes("Speichern"), total);
      const alles = await A.locator("#calc").innerText();
      assert(!alles.includes("Tag nicht werten") && !alles.includes("zu viel / zu wenig"), "alte Zeilen noch da");
    });

    await pruefe("Restmischung: ohne Ziel rechnet sie mit den 30 Tieren; Empfehlung „Herdenmanager: 30 Tiere + 9 % [übernehmen]“ (wie bei den Kühen) setzt das Ziel", async () => {
      const feld = name => restKarte(A).locator(".fm-rest-kompakt > div", { hasText: name }).locator("input");
      await feld("Rest Stall 1").fill("180"); await feld("Rest Stall 1").blur();
      await feld("Strohstall").fill("95"); await feld("Strohstall").blur();
      assert.deepStrictEqual(await A.evaluate(() => [data.restbullen.rest, data.restbullen.rest2]), [180, 95]);
      assert.deepStrictEqual(await A.evaluate(() => [num(data.restbullen.ziel) || 0, restRechenTiere()]), [0, 30]);
      // Futter reichte im Schnitt nur 22 Std. (Uhrzeiten der letzten Mischungen) → 9 % mehr
      const kg0 = await A.evaluate(() => {
        fmCfg.lern.gb.seit = fmIso(new Date(Date.now() - 10 * 864e5));
        [88, 66, 44, 22].forEach((h, i) => { const d = new Date(Date.now() - h * 36e5); historyData.push({ id: "rz" + i, datum: d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }), kategorie: "restbullen", tiere: 30, gesamt: 500, agf: 0, mlf: 0, futter: [], zeit: d.toISOString() }); });
        buildCalc(); return fmRestPro0() * restRechenTiere();   // was die Karte jetzt lädt (R20: davon 9 % mehr, nicht von der Schätzung)
      });
      const zeile = await restKarte(A).locator(".fm-hm-zeile").innerText();
      assert.strictEqual(zeile, "▲ 9 % mehr – übernehmen");
      await restKarte(A).locator(".fm-hm-zeile button", { hasText: "übernehmen" }).click();
      const ziel = await A.evaluate(() => data.restbullen.ziel); console.log(`   ${kg0} → ${ziel} kg`); nah(ziel, kg0 * 24 / 22, kg0 * 0.002, "9 % mehr als die Karte");
      await A.evaluate(() => { for (let i = historyData.length - 1; i >= 0; i--) if (/^rz/.test(historyData[i].id)) historyData.splice(i, 1); buildCalc(); });
      assert.strictEqual(await restKarte(A).locator(".fm-hm-zeile").count(), 0, "ohne Empfehlung keine Zeile");
    });

    await pruefe("Restmischung: Gesamt nur mit kilo änderbar (600 kg → Ziel 600, 26,6 Tiere), Speichern legt den Eintrag an", async () => {
      await A.click("#total-restbullen");
      assert.strictEqual(await A.locator("#edit-total-restbullen").count(), 0, "ohne kilo änderbar");
      await restKarte(A).locator(".total .kilo-btn").click();
      await A.click("#total-restbullen");
      await A.fill("#edit-total-restbullen", "600"); await A.press("#edit-total-restbullen", "Enter");
      await A.waitForFunction(() => data.restbullen.ziel === 600);
      assert.strictEqual(await A.evaluate(() => data.restbullen.anz), 26.6);   // seit 08.12. eine Nachkommastelle (600 ÷ 22,55)
      assert.strictEqual(await A.locator("#total-restbullen").getAttribute("data-val"), "600.0");
      await restKarte(A).locator(".total button", { hasText: "Speichern" }).click();
      const e = await A.evaluate(() => { const x = historyData.find(e => e.kategorie === "restbullen" && e.datum === getToday()); return x && { tiere: x.tiere, reste: x.reste }; });
      assert(e && e.tiere === 26.6 && e.reste && e.reste.kuehe === 180 && e.reste.kuehe2 === 95, JSON.stringify(e));
      assert((await restKarte(A).locator(".total").innerText()).includes("Gespeichert"));
      // nach dem Speichern zeigt „Gesamt“ die gespeicherte Menge (+ Kuh-Reste), auch wenn danach das Ziel geändert wird
      const r2 = await A.evaluate(() => { const x = historyData.find(e => e.kategorie === "restbullen" && e.datum === getToday()); const ziel = data.restbullen.ziel;
        data.restbullen.ziel = 700; buildCalc(); const v = document.getElementById("total-restbullen").dataset.val; data.restbullen.ziel = ziel; save(); buildCalc();
        return { v, soll: (x.gesamt + 180 + 95).toFixed(1) }; });
      assert.strictEqual(r2.v, r2.soll, JSON.stringify(r2));
    });

    await pruefe("Gruppe 2: grüne Zeilen antippen → „Kühe Gruppe 2: anders geladen? Waage eintragen“ → 2290 statt 2235 kg; Mischliste bleibt", async () => {
      const vorher = await A.locator(".zusammen-karte table").first().innerText();
      await A.locator(".zusammen-karte .zusammen-rest").click();
      const fenster = await A.textContent("#fm-anders");
      assert(fenster.includes("Anders abgeladen? Waage eintragen") && fenster.includes("Kühe Gruppe 2: anders geladen? Waage eintragen"), fenster);
      antwort = "2290";
      await A.click("#fm-anders .zusammen2-waage");
      assert(meldungen.some(m => m.includes("Was zeigt die Waage vor dem Abladen bei Kühe Gruppe 2?") && m.includes("Geplant: 2235 kg")), meldungen.slice(-2).join(" | "));
      assert.deepStrictEqual(await A.evaluate(() => [data.kuehe2.zus2Echt, data.kuehe2.zus2EchtTag === getToday()]), [2290, true]);
      const rest = await A.locator(".zusammen-karte .zusammen-rest").innerText();
      // 2290 kg auf Strohstall (20 Tiere) und Stall 2 (40 Tiere)
      assert(rest.includes("Strohstall abladen bis 1527 kg (763 kg") && rest.includes("Rest: Stall 2 1527 kg") && !rest.includes("Waage zeigte"), rest);   // Hinweistext entfernt (Fritz 04.12.)
      assert.strictEqual(await A.locator(".zusammen-karte table").first().innerText(), vorher);
    });

    await pruefe("Falsche Eingaben werden nicht übernommen (0 kg, viel zu viel); leer = wieder wie geplant", async () => {
      for (const a of ["0", "9000"]) {
        antwort = a; await A.evaluate(() => zusammen2Eingeben());
        assert.strictEqual(await A.evaluate(() => data.kuehe2.zus2Echt), 2290, "übernommen: " + a);
      }
      assert(meldungen.some(m => m.includes("nicht übernommen")));
      antwort = ""; await A.evaluate(() => zusammen2Eingeben());
      assert.strictEqual(await A.evaluate(() => zusammenEcht2()), null);
      antwort = "2290"; await A.evaluate(() => zusammen2Eingeben());
    });

    await pruefe("Zweites Gerät im Betrieb bekommt die Waage von Gruppe 2 (mit den Futterdaten)", async () => {
      const betrieb = await A.evaluate(() => betriebId);
      await A.evaluate(async () => { await cloudSyncFertig(); });
      B = await neueSeite();
      await B.goto(URL);
      const uid = await B.evaluate(async () => { while (!geraeteUid) await new Promise(r => setTimeout(r, 50)); return geraeteUid; });
      await B.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Gerät B");
      await B.reload();
      await zugang.warteAufApp(B, "emulator", true);
      await B.waitForFunction(() => data.kuehe2 && data.kuehe2.zus2Echt === 2290, null, { timeout: 30000 });
      // Gerät B: Fressmenge hier selbst an (A hat seine Fressmenge-Einstellungen vor dem ersten Abgleich gesetzt)
      await B.evaluate(() => { fmCfg.an = true; fmCfgMerken(); showTab("calc"); buildCalc(); });
      const t = await B.locator(".zusammen-karte .zusammen-rest").innerText();
      assert(t.includes("2290 kg"), t);   // Abladen von Gruppe 2 rechnet mit der Waage
    });

    await pruefe("Spiegel / nur ansehen: Waage für Gruppe 2 nicht änderbar", async () => {
      const r = await B.evaluate(() => {
        const alt = window.fmNurAnsehen, p0 = window.prompt; let gefragt = false;
        window.fmNurAnsehen = () => true; window.prompt = () => { gefragt = true; return "3000"; };
        try { zusammen2Eingeben(); return { gefragt, wert: data.kuehe2.zus2Echt }; } finally { window.fmNurAnsehen = alt; window.prompt = p0; }
      });
      assert.deepStrictEqual(r, { gefragt: false, wert: 2290 });
    });

    await pruefe("Stall 1 „Waage eintragen“: Leiste und Abladen-Zeile zeigen die Waage-Menge, gespeichert die echte Menge", async () => {
      const r = await A.evaluate(() => {
        const alt = [data.kuehe2.zusRest, data.kuehe2.zusRestTag, data.kuehe2.zusAnpassen];
        data.kuehe2.zusRest = 2000; data.kuehe2.zusRestTag = getToday(); data.kuehe2.zusAnpassen = false; buildCalc();
        const p = zusammenPlan(), out = { leiste: document.getElementById("total-zusammen1").dataset.val, soll: p.menge1.toFixed(1), zeile: document.querySelector(".zusammen-karte .zusammen-abladen").innerText, G: p.G };
        [data.kuehe2.zusRest, data.kuehe2.zusRestTag, data.kuehe2.zusAnpassen] = alt; save(); buildCalc();
        return out;
      });
      assert(r.leiste === r.soll && r.zeile.includes("abladen bis 2000 kg (" + (r.G - 2000).toFixed(0) + " kg"), JSON.stringify(r));
    });

    await pruefe("Stall 1 gespeichert: Fenster geht für Gruppe 2 noch auf (Waage + Strohstall „anders abgeladen“ 900 kg ✎)", async () => {
      await A.evaluate(() => { zusammenSpeichern(1); showTab("calc"); buildCalc(); });
      await A.locator(".zusammen-karte .zusammen-rest").click();
      const f = await A.textContent("#fm-anders");
      assert(f.includes("ist gespeichert") && f.includes("anders geladen? Waage eintragen") && !f.includes("Anders abgeladen? Waage eintragen"), f);
      assert.strictEqual(await A.locator('#fm-anders .fm-abladen-stall[data-platz="stall2"] .fm-anders-knopf').count(), 0, "letzter Stall hat Knopf");
      await A.click('#fm-anders .fm-abladen-stall[data-platz="stroh"] .fm-anders-knopf');
      assert((await A.textContent("#fm-anders")).includes("Gerechnet: 763 kg"), await A.textContent("#fm-anders"));
      await A.fill("#fm-anders-kg", "900");
      await A.click("#fm-anders >> text=Übernehmen");
      const t = await A.locator(".zusammen-karte .zusammen-rest").innerText();
      assert(t.includes("Strohstall abladen bis 1390 kg (900 kg") && t.includes("✎") && t.includes("Rest: Stall 2 1390 kg"), t);
    });

    await pruefe("Speichern Gruppe 2: Eintrag 2290 kg (Futter/Lager im selben Verhältnis), 55 kg „mehr“ wie bei Stall 1, Auswertung rechnet mit 2290", async () => {
      const r = await A.evaluate(() => {
        const agf0 = lagerData.agf.bestand;
        zusammenSpeichern(2);
        const e2 = historyData.find(e => e.kategorie === "kuehe2" && e.datum === getToday());
        const t = fmReihe(fmCfg.gruppen[1]).find(x => x.datum === fmIso(new Date()));
        return { gesamt: e2.gesamt, summe: e2.futter.reduce((s, f) => s + f.kg, 0), agf: e2.agf, mehr: e2.mehr, lager: agf0 - lagerData.agf.bestand,
          vorlage: t.vorlage + fmWert("wagenRest"), echt: data.kuehe2.zus2Echt };
      });
      nah(r.gesamt, 2290, 1e-9, "gesamt"); nah(r.summe, 2290, 1e-6, "Summe Futter");
      nah(r.agf, 210 * 2290 / 2235, 1e-6, "AGF im Eintrag"); nah(r.lager, r.agf, 1e-6, "Lager AGF");
      nah(r.mehr, 55, 1e-6, "mehr"); nah(r.vorlage, 2290, 1e-6, "Vorlage");
      assert.strictEqual(r.echt, null, "Waage nach dem Speichern nicht zurückgesetzt");
      await A.evaluate(() => buildCalc());
      assert(!(await A.locator(".zusammen-karte").innerText()).includes("gespeichert mit"), "Hinweistext noch da");
      // angezeigt wird die gespeicherte Menge: Gruppe 2 2290 kg (Strohstall 900 ✎, Rest Stall 2 1390), Stall 1 wie gespeichert
      const anz = await A.evaluate(() => ({ g1: document.getElementById("total-zusammen1").dataset.val, g2: document.getElementById("total-zusammen2").dataset.val,
        e1: historyData.find(e => e.kategorie === "kuehe" && e.datum === getToday()).gesamt.toFixed(1), rest: document.querySelector(".zusammen-karte .zusammen-rest").innerText }));
      assert(anz.g2 === "2290.0" && anz.g1 === anz.e1 && anz.rest.includes("Rest: Stall 2 1390 kg"), JSON.stringify(anz));
      antwort = "2500"; await A.evaluate(() => zusammen2Eingeben());
      assert(meldungen[meldungen.length - 1].includes("schon gespeichert"), meldungen[meldungen.length - 1]);
    });

    await pruefe("Rechner zeichnet sich in Ruhe nicht dauernd neu; Fressmenge AUS → Restmischung wie früher", async () => {
      await A.waitForTimeout(3000);   // „in Ruhe“: erst die Rückmeldungen vom Speichern im Schritt davor abwarten (10.12.)
      const n = await A.evaluate(async () => { let n = 0; const alt = buildCalc; buildCalc = function () { n++; return alt.apply(this, arguments); }; await new Promise(r => setTimeout(r, 3000)); buildCalc = alt; return n; });
      assert(n <= 2, n + "× neu gezeichnet");
      await A.evaluate(() => { fmCfg.an = false; buildCalc(); });
      assert.strictEqual(await A.locator("#total-restbullen").count(), 0);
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
  console.log(fehler ? `\nWAAGE2-TEST ROT (${fehler} Fehler)` : "\nWAAGE2-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
