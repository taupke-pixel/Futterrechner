// Test Wunsch Fritz 10.12.2026 – „echte Tierzahl + %“ an allen Karten mit Futtergruppe und Herdenmanager-Zahl:
//  Im Feld „Tiere“ steht die echte Tierzahl (g.hmBasis), daneben eine kleine graue Plakette „+8 %“ / „−15 %“.
//  Gerechnet wird unverändert mit data[k].anz (= echt × (1 + %/100)); Restmischung mit dem Zielgewicht.
//  - Kühe mit Resten: % = Rest-Zuschlag (Stall 1 37 + „+8 %“, Stall 2 55 + „+14,4 %“ vom ersten Start).
//  - Gruppen ohne Reste: % aus anz (Trockensteher 12, anz 10,2 → „−15 %“), Restmischung aus dem Zielgewicht.
//  - Neue Gruppe an einer anderen Karte (Kälber) genauso.
//  - Tierzahl eintippen = neue echte Zahl, % bleibt; % antippen = % ändern (Reste: Zuschlag, ohne Reste: Lernfaktor mit).
//  - kilo-Gesamt / Zielgewicht → % folgt; Herdenmanager-Chip → neue echte Zahl, % bleibt.
//  - Spiegel: nur anzeigen. Karte ohne Gruppe / Fressmenge aus: unverändert. Mengen (Gesamt) gleich wie ohne die Anzeige.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-tierzahl-prozent.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5124;

async function lageAnlegen(page) {
  await page.evaluate(() => {
    fmWetterHolen = async () => {}; fmStallzahlenHolen = async () => {};
    globalCfg.kueheName = "Kühe Stall 1"; globalCfg.kuehe2Name = "Kühe Gruppe 2"; globalCfg.kategorienAus = [];
    kuehe2ModusSetzen("zusammen"); globalCfg.restQuellen = ["kuehe", "kuehe2"]; globalCfg.restZiel = "bullen";
    const gr = (art, alter, anzahl, extra) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl, ...(extra || {}) });
    const pl = (id, n, gruppen) => ({ id, name: n, typ: "stall", stall: null, anzahl: gruppen.reduce((s, x) => s + x.anzahl, 0), gruppen });
    fmStall = { geholt: new Date().toISOString(), eintraege: {
      s1: pl("s1", "Stall 1", [gr("laktierend", "1500–1529", 37)]), s2: pl("s2", "Stall 2", [gr("laktierend", "1500–1529", 55)]),
      s3: pl("s3", "Strohstall", [gr("trocken", "1500–1529", 12, { tragend: true, tageBisKalbung: "40–49" })]),
      s4: pl("s4", "Kälberstall", [gr("kalb", "150–179", 20)]),
      s5: pl("s5", "Scheune", [gr("bulle", "390–419", 46)]) } };
    fmCfg.an = true; fmCfg.tierzahlHM = true; fmCfg.erledigt = {}; fmCfg.antworten = {}; fmCfg.protokoll = [];
    fmCfg.gruppen = [{ id: "g1", name: "Kühe Stall 1", karte: "kuehe", art: "rest", staelle: ["s1"], auswerten: true, zuschlag: 8 },
                     { id: "g2", name: "Kühe Gruppe 2", karte: "kuehe2", art: "rest", staelle: ["s2"], auswerten: true, zuschlag: 8 },
                     { id: "g3", name: "Trockensteher", karte: "trocken", art: "ohne", staelle: ["s3"], auswerten: true },
                     { id: "g5", name: "Restmischung", karte: "restbullen", art: "ohne", staelle: ["s5"], auswerten: true }];
    fmCfg.lern = { g3: { faktor: 2, seit: fmIso(new Date()), quelle: "start" }, g5: { faktor: 2, seit: fmIso(new Date()), quelle: "start" } };
    Object.keys(fmTage).forEach(k => delete fmTage[k]);
    const pos = c => { if (!(data[c].items.reduce((s, i) => s + (i.kg > 0 ? i.kg : 0), 0) > 0)) data[c].items[0].kg = 30; };
    ["kuehe", "kuehe2", "trocken", "kaelber", "bullen"].forEach(pos);
    if (!(restRationSumme() > 0)) restRation()[0].kg = 20;
    data.kuehe.anz = 40; data.kuehe2.anz = 62.9; data.trocken.anz = 10.2; data.kaelber.anz = 22; data.bullen.anz = 7;
    data.restbullen.rest = 0; data.restbullen.rest2 = 0; data.restbullen.ziel = Math.round(46 * 1.05 * restRationSumme() * 100) / 100; data.restbullen.anz = 48.3;
    ALLE_KATEGORIEN.forEach(c => { if (data[c]) data[c].collapsed = false; });
    fmTageMerken(); fmSpeichern(); save(); showTab("calc"); buildCalc(); window.scrollTo(0, 0);
  });
}

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 24).join("\n   ") + (e.actual !== undefined ? "\n   ist: " + JSON.stringify(e.actual) : "")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
  const meldungen = [], dialoge = [];
  const page = await context.newPage();
  page.on("dialog", d => { dialoge.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const body = k => `#calc .category:not(.zusammen-karte):has(.cat-header.cat-${k}) .cat-body`;
  // Feld + Plakette einer Karte (zusammen-Karte: anz1/anz2)
  const feld = k => k === "kuehe" ? ".zusammen-karte .zusammen-anz1" : k === "kuehe2" ? ".zusammen-karte .zusammen-anz2" : body(k) + " .fm-tiere-feld";
  const anzeige = (k) => page.evaluate(sel => { const f = document.querySelector(sel); if (!f) return null;
    const box = f.closest(".fm-rest-kompakt > div") || f.parentNode, p = box.querySelector(".fm-prozent");
    return { feld: f.value, pill: p ? p.textContent : "", aus: f.disabled }; }, feld(k));
  const gruppe = id => page.evaluate(id => { const g = fmCfg.gruppen.find(x => x.id === id), l = (fmCfg.lern || {})[id];
    return { z: g.zuschlag, basis: g.hmBasis, prozent: g.prozent, anz: data[g.karte].anz, faktor: l ? l.faktor : null, quelle: l ? l.quelle : null }; }, id);
  const tippen = async (sel, wert) => { const f = page.locator(sel); await f.fill(String(wert)); await f.evaluate(e => e.blur()); await page.waitForTimeout(300); };
  const pillAendern = async (k, wert) => {
    const sel = feld(k);
    await page.evaluate(sel => { const f = document.querySelector(sel); const box = f.closest(".fm-rest-kompakt > div") || f.parentNode; box.querySelector(".fm-prozent").click(); }, sel);
    const ed = page.locator("#calc .fm-prozent-input"); assert.strictEqual(await ed.count(), 1, "kein Eingabefeld an der Plakette");
    await ed.fill(String(wert)); await ed.evaluate(e => e.blur()); await page.waitForTimeout(300);
  };
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    // Mengen vorher (ohne die neue Anzeige: Herdenmanager-Tierzahl aus) – müssen mit der Anzeige gleich bleiben
    await lageAnlegen(page);
    const gesamt = () => page.evaluate(() => Object.fromEntries(["kuehe", "kuehe2", "trocken", "kaelber", "bullen", "zusammen1", "zusammen2"].map(k => [k, (document.getElementById("total-" + k) || { dataset: {} }).dataset.val])));
    const anzAlle = () => page.evaluate(() => ALLE_KATEGORIEN.map(k => data[k].anz).concat([data.restbullen.ziel, data.kuehe2.ziel || 0]));
    await page.evaluate(() => { fmCfg.tierzahlHM = false; buildCalc(); });
    const vorher = { g: await gesamt(), a: await anzAlle() };
    await page.evaluate(() => { fmCfg.tierzahlHM = true; buildCalc(); });

    await pruefe("Kühe (zusammen-Karte): Stall 1 Feld 37 + „+8 %“, Stall 2 Feld 55 + „+14,4 %“ (erster Start: 62,9 → Zuschlag 14,4 %); anz unverändert 40 / 62,9", async () => {
      assert.deepStrictEqual(await anzeige("kuehe"), { feld: "37", pill: "+8 %", aus: false });
      assert.deepStrictEqual(await anzeige("kuehe2"), { feld: "55", pill: "+14,4 %", aus: false });
      const g1 = await gruppe("g1"), g2 = await gruppe("g2");
      assert.deepStrictEqual([g1.z, g1.basis, g1.anz, g2.z, g2.basis, g2.anz], [8, 37, 40, 14.4, 55, 62.9]);
      // Plakette steht hinter „Tiere“, vor einem Chip
      assert(/Tiere\s*\+8 %/.test(await page.locator(".zusammen-karte .cat-body > div").first().innerText()));
    });

    await pruefe("Trockensteher (ohne Reste): Feld 12 + „−15 %“ (anz 10,2), Restmischung: Feld 46 + „+5 %“ (aus dem Zielgewicht); kein „(Herdenmanager: …)“", async () => {
      assert.deepStrictEqual(await anzeige("trocken"), { feld: "12", pill: "−15 %", aus: false });
      assert.deepStrictEqual(await anzeige("restbullen"), { feld: "46", pill: "+5 %", aus: false });
      assert.strictEqual(await page.locator("#calc .rest-hm-hinweis").count(), 0);
      assert.deepStrictEqual(await anzAlle(), vorher.a, "Tierzahlen/Zielgewicht durch die Anzeige verändert");
    });

    await pruefe("Mengen (Gesamt) und anz gleich wie ohne die Anzeige; Karte ohne Gruppe (Bullen) unverändert (Feld = anz, alte Eingabe, keine Plakette)", async () => {
      assert.deepStrictEqual(await gesamt(), vorher.g);
      const b = await page.evaluate(sel => { const f = document.querySelector(sel + " input"); return { v: f.value, oninput: f.getAttribute("oninput"), cls: f.className, pill: !!f.parentNode.querySelector(".fm-prozent") }; }, body("bullen"));
      assert.deepStrictEqual(b, { v: "7", oninput: "data.bullen.anz=zahlKg(this.value);save()", cls: "", pill: false });
    });

    await pruefe("Kälber: neue Gruppe an einer anderen Karte genauso – 20 Tiere, anz 22 → Feld 20 + „+10 %“", async () => {
      await page.evaluate(() => { const g = fmGruppeZuKarte("kaelber"); g.id = "g4"; g.art = "ohne"; g.staelle = ["s4"]; fmCfg.lern.g4 = { faktor: 1.5, seit: fmIso(new Date()), quelle: "start" }; fmSpeichern(); buildCalc(); });
      assert.deepStrictEqual(await anzeige("kaelber"), { feld: "20", pill: "+10 %", aus: false });
      assert.deepStrictEqual(await gesamt(), vorher.g);
    });

    await pruefe("Tierzahl eintippen = neue echte Zahl, % bleibt: Stall 1 38 → anz 41 (Zuschlag 8 %), Trockensteher 13 → 13 × 0,85, Kälber 25 → 27,5, Restmischung 50 → Ziel 52,5 × Ration", async () => {
      const n = await page.evaluate(() => fmCfg.protokoll.length);
      await tippen(feld("kuehe"), 38);
      assert.deepStrictEqual(await anzeige("kuehe"), { feld: "38", pill: "+8 %", aus: false });
      let g = await gruppe("g1"); assert.deepStrictEqual([g.z, g.basis, g.anz], [8, 38, 41]);
      assert.strictEqual(await page.evaluate(() => fmCfg.protokoll.length), n, "Zuschlag geändert");
      const f3 = (await gruppe("g3")).faktor;
      await tippen(feld("trocken"), 13);
      assert.deepStrictEqual(await anzeige("trocken"), { feld: "13", pill: "−15 %", aus: false });
      g = await gruppe("g3"); assert.deepStrictEqual([g.basis, g.anz, g.prozent, g.faktor], [13, Math.round(13 * 0.85 * 10) / 10, -15, f3]);
      await tippen(feld("kaelber"), 25);
      assert.deepStrictEqual(await anzeige("kaelber"), { feld: "25", pill: "+10 %", aus: false });
      g = await gruppe("g4"); assert.deepStrictEqual([g.basis, g.anz], [25, 27.5]);
      await tippen(feld("restbullen"), 50);
      assert.deepStrictEqual(await anzeige("restbullen"), { feld: "50", pill: "+5 %", aus: false });
      const r = await page.evaluate(() => ({ anz: data.restbullen.anz, ziel: data.restbullen.ziel, soll: Math.round(52.5 * fmRestPro0() * 100) / 100, basis: fmCfg.gruppen.find(x => x.id === "g5").hmBasis }));
      assert.deepStrictEqual(r, { anz: 52.5, ziel: r.soll, soll: r.soll, basis: 50 });
    });

    await pruefe("Herdenmanager-Chips: Trockensteher „Herdenmanager: 1 Tier weniger – übernehmen“ (13 → 12) → Feld 12, % bleibt; Stall 2 55 → 57 „2 Kühe mehr“ (Stall 1 „1 Kuh weniger“) → Feld 57 + „+14,4 %“", async () => {
      const chip = await page.locator(body("trocken") + " .fm-hm-zeile").innerText();
      assert.strictEqual(chip.trim(), "Herdenmanager: 1 Tier weniger – übernehmen");
      await page.locator(body("trocken") + " .fm-hm-zeile button").click(); await page.waitForTimeout(200);
      assert.deepStrictEqual(await anzeige("trocken"), { feld: "12", pill: "−15 %", aus: false });
      assert.strictEqual((await gruppe("g3")).anz, 10.2);
      assert.strictEqual(await page.locator(body("trocken") + " .fm-hm-zeile").count(), 0);
      await page.evaluate(() => { const s = fmStall.eintraege.s2; s.anzahl = 57; s.gruppen[0].anzahl = 57; buildCalc(); });
      assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll(".zusammen-karte .zusammen-hm")].map(e => e.textContent)), ["Herdenmanager: 1 Kuh weniger – übernehmen", "Herdenmanager: 2 Kühe mehr – übernehmen"]);   // Stall 1: 38 eingetippt, Herdenmanager 37
      await page.locator(".zusammen-karte .zusammen-hm").nth(1).click(); await page.waitForTimeout(200);
      assert.deepStrictEqual(await anzeige("kuehe2"), { feld: "57", pill: "+14,4 %", aus: false });
      assert.strictEqual((await gruppe("g2")).anz, Math.round(57 * 1.144 * 10) / 10);
      // Kälber/Restmischung: Herdenmanager weniger als eingetippt → Chip; Restmischung zurück auf 46
      await page.locator(body("restbullen") + " .fm-hm-zeile button").click(); await page.waitForTimeout(200);
      assert.deepStrictEqual(await anzeige("restbullen"), { feld: "46", pill: "+5 %", aus: false });
    });

    await pruefe("% antippen: Stall 1 „+8 %“ → 10 → Zuschlag 10 %, anz 38 × 1,1 = 41,8 (Protokoll „hand“); ungültig (−60) → Hinweis, nichts geändert", async () => {
      await pillAendern("kuehe", 10);
      assert.deepStrictEqual(await anzeige("kuehe"), { feld: "38", pill: "+10 %", aus: false });
      const g = await gruppe("g1"); assert.deepStrictEqual([g.z, g.basis, g.anz], [10, 38, 41.8]);
      assert.strictEqual(await page.evaluate(() => fmCfg.protokoll.slice(-1)[0].art), "hand");
      const d = dialoge.length;
      await pillAendern("kuehe", -60);   // Minus bis −50 erlaubt (Wunsch Fritz 27.12.2026), siehe fm-plusminus.js
      assert.strictEqual(dialoge.length, d + 1); assert(/−50 bis 50/.test(dialoge[d]), dialoge[d]);
      assert.deepStrictEqual(await anzeige("kuehe"), { feld: "38", pill: "+10 %", aus: false });
    });

    await pruefe("% antippen ohne Reste: Trockensteher −15 → −10 % → anz 10,8, Lernfaktor × 0,9/0,85 („hand“); Kälber +10 → −5 % → anz 23,8", async () => {
      const f = (await gruppe("g3")).faktor;
      await pillAendern("trocken", -10);
      assert.deepStrictEqual(await anzeige("trocken"), { feld: "12", pill: "−10 %", aus: false });
      const g = await gruppe("g3"); assert.deepStrictEqual([g.anz, g.prozent, g.quelle], [10.8, -10, "hand"]);
      nah(g.faktor, f * 0.9 / 0.85, 1e-9, "Lernfaktor");
      await pillAendern("kaelber", -5);
      assert.deepStrictEqual(await anzeige("kaelber"), { feld: "25", pill: "−5 %", aus: false });
      assert.strictEqual((await gruppe("g4")).anz, 23.8);
    });

    await pruefe("kilo-Gesamt ändert anz → % folgt: Trockensteher Gesamt = 11 × Ration → anz 11, „−8,3 %“, Lernfaktor × 11/10,8; Stall 1 (zusammen) Gesamt → Zuschlag", async () => {
      const f = (await gruppe("g3")).faktor;
      const pro = await page.evaluate(() => { kiloMode.trocken = true; buildCalc(); return data.trocken.items.reduce((s, i) => s + i.kg, 0); });
      await page.locator("#total-trocken").click();
      const ed = page.locator("#total-trocken input"); await ed.fill((pro * 11).toFixed(1)); await ed.evaluate(e => e.blur()); await page.waitForTimeout(300);
      assert.deepStrictEqual(await anzeige("trocken"), { feld: "12", pill: "−8,3 %", aus: false });
      const g = await gruppe("g3"); assert.deepStrictEqual([g.anz, g.prozent], [11, -8.3]);
      nah(g.faktor, f * 11 / 10.8, 1e-9, "Lernfaktor");
      await page.evaluate(() => { kiloMode.trocken = false; kiloMode.zusammen1 = true; buildCalc(); });
      const jeTier = await page.evaluate(() => zusammenKgJeTier(1));
      await page.locator("#total-zusammen1").click();
      const ed2 = page.locator("#total-zusammen1 input"); await ed2.fill((jeTier * 42).toFixed(1)); await ed2.evaluate(e => e.blur()); await page.waitForTimeout(300);
      const g1 = await gruppe("g1"); assert.deepStrictEqual([g1.anz, g1.basis, g1.z], [42, 38, 10.5]);
      assert.deepStrictEqual(await anzeige("kuehe"), { feld: "38", pill: "+10,5 %", aus: false });
      await page.evaluate(() => { kiloMode.zusammen1 = false; buildCalc(); });
    });

    await pruefe("Restmischung: Gesamt mit kilo (Zielgewicht) → % folgt, Lernfaktor im Verhältnis der Zielgewichte", async () => {
      const f = (await gruppe("g5")).faktor, z0 = await page.evaluate(() => data.restbullen.ziel);
      await page.evaluate(() => { kiloMode.restbullen = true; buildCalc(); });
      await page.locator("#total-restbullen").click();
      const ed = page.locator("#total-restbullen input"); await ed.fill(String(Math.round(z0 * 1.2))); await ed.evaluate(e => e.blur()); await page.waitForTimeout(300);
      const r = await page.evaluate(() => ({ ziel: data.restbullen.ziel, pro: fmRestPro0(), g: fmCfg.gruppen.find(x => x.id === "g5"), f: fmCfg.lern.g5.faktor }));
      const p = Math.round((r.ziel / r.pro / 46 - 1) * 1000) / 10;
      assert.deepStrictEqual(await anzeige("restbullen"), { feld: "46", pill: "+" + String(p).replace(".", ",") + " %", aus: false });
      assert.strictEqual(r.g.prozent, p);
      nah(r.f, f * r.ziel / z0, 1e-9, "Lernfaktor");
      await page.evaluate(() => { kiloMode.restbullen = false; buildCalc(); });
    });

    await pruefe("Spiegel („Tablet ansehen“): Feld + Plakette nur anzeigen (gesperrt, kein Antippen), keine Basis geschrieben, nichts geändert", async () => {
      const r = await page.evaluate(() => {
        const nur = fmNurAnsehen; fmNurAnsehen = () => true;
        const g4 = fmCfg.gruppen.find(x => x.id === "g4"); delete g4.hmBasis; data.kaelber.anz = 22;
        const stand = JSON.stringify([fmCfg.gruppen, data.kuehe.anz, data.trocken.anz, data.kaelber.anz, data.restbullen.ziel]);
        buildCalc();
        const felder = [...document.querySelectorAll("#calc .fm-tiere-feld")].filter(f => f.offsetParent);
        const pills = [...document.querySelectorAll("#calc .fm-prozent")].filter(p => p.offsetParent);
        pills.forEach(p => p.click());
        const aus = { gesperrt: felder.every(f => f.disabled), felder: felder.length, pills: pills.length, edit: document.querySelectorAll("#calc .fm-prozent-input").length,
          kaelber: document.querySelector("#calc .category:not(.zusammen-karte):has(.cat-header.cat-kaelber) .fm-tiere-feld").value,
          basis: g4.hmBasis, gleich: stand === JSON.stringify([fmCfg.gruppen, data.kuehe.anz, data.trocken.anz, data.kaelber.anz, data.restbullen.ziel]) };
        fmNurAnsehen = nur; g4.hmBasis = 25; buildCalc(); return aus;
      });
      assert.deepStrictEqual(r, { gesperrt: true, felder: 5, pills: 5, edit: 0, kaelber: "20", basis: undefined, gleich: true });
    });

    await pruefe("Fressmenge aus bzw. Herdenmanager-Tierzahl aus: Felder wie bisher (anz, alte Eingabe), keine Plakette", async () => {
      for (const aus of ["an", "tierzahlHM"]) {
        const r = await page.evaluate(aus => { fmCfg[aus] = false; buildCalc();
          const f = document.querySelector(".zusammen-karte .zusammen-anz1") || document.querySelector("#calc .cat-header.cat-kuehe ~ .cat-body input");
          const t = document.querySelector("#calc .category:has(.cat-header.cat-trocken) .cat-body input");
          const aus2 = { kuehe: f.value, t: t.value, tin: t.getAttribute("oninput"), pills: document.querySelectorAll("#calc .fm-prozent").length, felder: document.querySelectorAll("#calc .fm-tiere-feld").length };
          fmCfg[aus] = true; buildCalc(); return aus2; }, aus);
        assert.deepStrictEqual(r, { kuehe: "42", t: "11", tin: "data.trocken.anz=zahlKg(this.value);save()", pills: 0, felder: 0 }, aus);
      }
    });

    await pruefe("Geteilte Einstellungen: g.prozent muss eine Zahl sein", async () => {
      const r = await page.evaluate(() => [fmTeilOk("gruppen", [{ id: "g3", prozent: -15 }]), fmTeilOk("gruppen", [{ id: "g3", prozent: "x" }]), fmTeilOk("gruppen", [{ id: "g3", prozent: NaN }])]);
      assert.deepStrictEqual(r, [true, false, false]);
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
