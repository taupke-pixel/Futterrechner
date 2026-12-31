// Test Paket Fressmengen, Punkte 6/7/13: Auswertung in kg TM, Milch aus Energie, drei Zahlen, Hinweise zur Ration,
// eigene Variante + Rationsvergleich, Rationswechsel über mehrere Tage (auf Basis TM). Werte von Hand nachgerechnet.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-ration.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5082;
const tt = d => String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + d.getFullYear();
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const tagMinus = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return d; };

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily: { time: [], temperature_2m_max: [], relative_humidity_2m_mean: [], precipitation_sum: [] } }) }));
  const page = await context.newPage();
  const meldungen = [];
  let promptAntwort = "0";
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(d.type() === "prompt" ? promptAntwort : undefined); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
    await zugang.warteAufApp(page, "emulator");
    // Ausgangslage: Gruppe Kühe (Stall s1), MLP 30 kg Milch, 4,2 % Fett, 3,5 % Eiweiß; Komponenten mit Werten je kg FM
    await page.evaluate(([h]) => {
      fmCfg.gruppen = [{ id: "g1", name: "Hochleistung", karte: "kuehe", art: "rest", staelle: ["s1"], auswerten: true }];
      fmMlp = { mlpDatum: "2026-10-20", staelle: { s1: { milchSumme: 1200, anzahl: 40, fettKgSumme: 50.4, eiweissKgSumme: 42, harnstoffMalMilchSumme: 240000, anzahlFrische: 10, anzahlFrischeFeqUeber15: 1, anzahlFrischeEiweissUnter31: 2 } } };
      fmCfg.komponenten = {
        Mais: [{ ab: "2026-11-05", ts: 35, nel: 2.3, rp: 28, nxp: 46, rnb: -3, ca: 0.6, p: 0.7, preis: 45 }],
        agf: [{ ab: "2026-11-05", ts: 89, nel: 6.9, rp: 287, nxp: 202, rnb: 14, ca: 21, p: 8, preis: 370 }],
        Gras: [{ ab: "2026-11-05", ts: 30, nel: 1.9, rp: 50, nxp: 40, rnb: 2, ca: 1.5, p: 1, preis: 35 }]
      };
      data.kuehe.items.forEach(i => i.kg = 0); data.kuehe.items[0].name = "Mais"; data.kuehe.items[0].kg = 40; data.kuehe.items.find(i => i.type === "agf").kg = 4;
      historyData = h; fmSpeichern();
    }, [[1, 2, 3, 4, 5, 6].flatMap(n => [
      { id: "v" + n, datum: tt(tagMinus(n)), kategorie: "kuehe", tiere: 40, gesamt: 2000, agf: 0, mlf: 0, futter: [] },
      { id: "r" + n, datum: tt(tagMinus(n - 1)), kategorie: "restbullen", tiere: 9, gesamt: 0, agf: 0, mlf: 0, futter: [] }])]);
    for (let n = 1; n <= 6; n++) await page.evaluate(d => { fmTag(d).rest = { kuehe: 80 }; fmTageMerken(); }, iso(tagMinus(n - 1)));

    await pruefe("Mit Berater-Ration: gefressen je Tier auch in kg TM (48 kg FM × TS 39,9 %), Anzeige bleibt kg FM", async () => {
      const r = await page.evaluate(() => { const t = fmReihe(fmCfg.gruppen[0]).pop(); return { fm: t.jeTier, tm: t.jeTierTm, feld: fmFeld(fmCfg.gruppen[0]), mitTm: fmMitTm(fmCfg.gruppen[0]) }; });
      nah(r.fm, 48, 1e-9, "kg FM"); nah(r.tm, 48 * 17.56 / 44, 1e-9, "kg TM");
      // Wunsch Fritz 02.12.: Anzeige/Frühwarnung bleiben in kg FM, Trockenmasse kommt zusätzlich dazu
      assert.deepStrictEqual(r.feld, { k: "jeTier", e: "kg FM" }); assert.strictEqual(r.mitTm, true);
      await page.evaluate(() => { [1, 2, 3, 4, 5, 6].forEach(n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n + 1); fmTag(fmIso(d)).rest = { kuehe: 20 }; }); showTab("fressmenge"); });
      const t = await page.textContent('.fm-auswertung[data-gruppe="g1"] .fm-text');
      // 44 kg FM × 0,3991 TS × 1,03 = 18,09 kg TM
      assert(t.includes("Fressmenge +3 %") && t.includes("→ Rest-Zuschlag 7 %"), t);
      await page.evaluate(() => { [1, 2, 3, 4, 5, 6].forEach(n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n + 1); fmTag(fmIso(d)).rest = { kuehe: 80 }; }); fmTageMerken(); });
    });

    await pruefe("Drei Zahlen im Verlauf: Milch möglich / MLP, Milchgeld − Futter, Futterkosten (Milchpreis fehlt → Hinweis)", async () => {
      await page.evaluate(() => { fmCfg.milchpreisMlp = "2026-10-20"; fmOffen = "g1"; fmAnsicht = "liste"; fmBauen(); });
      const t = await page.textContent(".fm-drei");
      // Milch aus Energie: (19,155 kg TM × 6,811 MJ − 37,3) / (0,38·4,2 + 0,21·3,5 + 1,05) = 27,6 kg
      const tm = 48 * 17.56 / 44, erwMilch = (tm * (119.6 / 17.56) - 37.3) / (0.38 * 4.2 + 0.21 * 3.5 + 1.05);
      assert(t.includes(`${erwMilch.toFixed(1).replace(".", ",")} / 30,0 kg`), t);
      assert(t.includes("Fett 4,20 %, Eiweiß 3,50 %"), t);
      assert(t.includes("Milchpreis fehlt"), t);
      await page.evaluate(() => { fmCfg.milchpreis = 45; fmBauen(); });
      // 30 kg × 0,45 € − (40 × 45 + 4 × 370)/1000 € = 13,50 − 3,28 = 10,22 €
      assert((await page.textContent(".fm-drei")).includes("10,22 €/Tag"), await page.textContent(".fm-drei"));
      // Kachel heißt „Reste verwertet“, Monat klein unter dem Eurobetrag (Wunsch Fritz 01.12.)
      const kachel = await page.evaluate(() => { const k = [...document.querySelectorAll(".fm-drei > div")].pop(); return { titel: k.children[0].textContent, unten: k.children[2] ? k.children[2].textContent : "", monat: new Date().toLocaleDateString("de-DE", { month: "long" }) }; });
      assert.strictEqual(kachel.titel, "Reste verwertet", JSON.stringify(kachel));
      assert(kachel.unten.startsWith(kachel.monat), JSON.stringify(kachel));
      assert(!(await page.textContent(".fm-drei")).includes("an Bullen"));
    });

    await pruefe("Milch, Fett und Eiweiß je Stall (31.12.2026): von Hand ohne Milchkontrolle, sonst aus der MLP; Schnitt, Milchgeld − Futter, „reicht für“ je Stall nachgerechnet; Fütterung bleibt gleich", async () => {
      const fs = require("fs"), z = (v, d) => v.toFixed(d).replace(".", ",");
      assert.strictEqual(await page.locator(".fm-milch-stall").count(), 0, "mit MLP keine Felder"); assert.strictEqual(await page.locator(".fm-milch-passt").count(), 0, "ein Stall: keine Tabelle");
      await page.evaluate(() => { window.__v = { m: fmMlp, z: fmEinrichtungZu, s: fmStall, h: fmCfg.tierzahlHM, st: fmCfg.gruppen[0].staelle, a: data.kuehe.anz, mm: fmCfg.milchpreisMlp };
        fmCfg.tierzahlHM = false; data.kuehe.anz = 60; const p = (id, name, anzahl) => ({ id, name, typ: "stall", stall: null, anzahl, gruppen: [] });
        fmStall = { geholt: new Date().toISOString(), eintraege: { s1: p("s1", "Boxenlaufstall", 40), s2: p("s2", "Altbau", 20) } }; fmCfg.gruppen[0].staelle = ["s1", "s2"]; fmMlp = null; fmEinrichtungZu = false; fmBauen(); });
      const kachel = () => page.textContent(".fm-drei"), menge = () => page.evaluate(() => JSON.stringify([data.kuehe, fmReihe(fmCfg.gruppen[0])])), m0 = await menge();
      const ein = async (id, art, v) => { const f = page.locator(`.fm-milch-stall[data-platz="${id}"][data-art="${art}"]`); await f.fill(v); await f.dispatchEvent("change"); return f.inputValue(); };
      assert.strictEqual(await page.locator(".fm-milch-stall").count(), 6); assert((await kachel()).includes("Milch je Kuh fehlt"), await kachel());
      await ein("s1", "kg", "32"); await ein("s1", "fett", "4"); await ein("s1", "eiweiss", "3,4"); await ein("s2", "kg", "20"); await ein("s2", "fett", "4,6"); await ein("s2", "eiweiss", "3,7");
      // Schnitt: (40×32 + 20×20) / 60 = 28 kg → 28 × 0,45 € − 3,28 € = 9,32 €; Fett (1280×4 + 400×4,6)/1680 = 4,14 %, Eiweiß 3,47 %
      const k = await kachel(); assert(k.includes("9,32 €/Tag") && k.includes("/ 28,0 kg") && k.includes("Fett 4,14 %, Eiweiß 3,47 %"), k);
      const c = await page.evaluate(() => [fmWert("erhaltungNxp"), fmWert("nxpJeKgMilch"), fmWert("mlpAbstand")]), tm = 48 * 17.56 / 44, nel = 119.6 / 17.56, nxp = 2648 / 17.56;
      const reicht = (f, e, a = 1) => Math.min((tm * a * nel - 37.3) / (.38 * f + .21 * e + 1.05), (tm * a * nxp - c[0]) / c[1]);
      const zeile = async id => (await page.locator(`.fm-milch-passt tr[data-platz="${id}"] td`).allInnerTexts()).map(x => x.trim());
      const erw = (name, m, f, e, a) => { const r = reicht(f, e, a); return [name, z(m, 1), z(f, 2), z(e, 2), z(f / e, 2), (r < m - c[2] ? "⚠ " : "✓ ") + z(r, 1) + " kg"]; };
      const e1 = erw("Boxenlaufstall", 32, 4, 3.4), e2 = erw("Altbau", 20, 4.6, 3.7); assert(e1[5][0] === "⚠" && e2[5][0] === "✓", JSON.stringify([e1, e2]));
      assert.deepStrictEqual([await zeile("s1"), await zeile("s2")], [e1, e2]);
      // Altbau bekommt je Kuh nur halb so viel: Anteile 1,2 und 0,6
      await page.evaluate(() => { fmCfg.stallHand = { s2: { f: .5 } }; fmBauen(); }); assert.deepStrictEqual([await zeile("s1"), await zeile("s2")], [erw("Boxenlaufstall", 32, 4, 3.4, 1.2), erw("Altbau", 20, 4.6, 3.7, .6)]);
      await page.evaluate(() => { delete fmCfg.stallHand; fmBauen(); }); assert.strictEqual(await menge(), m0, "Fütterung verändert");
      const h = await page.evaluate(() => { fmCfg.milchStall.s1.kg = 60; const x = fmRationHinweise(fmRationVon("kuehe"), fmCfg.gruppen[0]); fmCfg.milchStall.s1.kg = 32; return x; }); assert(h.some(x => /^Energie knapp: reicht für [\d,]+ kg Milch, eingetragen 46,7 kg$/.test(x)), h.join(" | "));
      for (const [art, v, da] of [["kg", "500", "32"], ["fett", "42", "4"], ["eiweiss", "abc", "3,4"]]) { assert.strictEqual(await ein("s1", art, v), da); assert(/bitte eine Zahl/.test(meldungen.pop())); }
      assert.deepStrictEqual(await page.evaluate(() => [{ s1: { kg: 28, fett: 4, eiweiss: 3 } }, {}, { s1: { kg: "28" } }, { s1: { fett: 40 } }, { s1: null }, []].map(x => fmTeilOk("milchStall", x))), [true, true, false, false, false, false]);
      fs.mkdirSync(__dirname + "/.tmp/bilder", { recursive: true });
      for (const breit of [360, 393]) { await page.setViewportSize({ width: breit, height: 1700 }); const q = await page.evaluate(() => [...document.querySelectorAll(".fm-milch-staelle, .fm-milch-passt")].map(x => [x.className, Math.round(x.getBoundingClientRect().right), x.parentElement.getBoundingClientRect().right, x.scrollWidth - x.clientWidth])); assert(q.length === 2 && q.every(x => x[1] <= Math.ceil(x[2]) && x[1] <= breit && x[3] <= 0), breit + " " + JSON.stringify(q)); }
      await page.locator("#fm-einrichtung .history-box").first().screenshot({ path: __dirname + "/.tmp/bilder/milch-eintragen.png" }); await page.locator(".fm-auswertung[data-gruppe='g1']").screenshot({ path: __dirname + "/.tmp/bilder/milch-passt.png" }); await page.setViewportSize({ width: 1280, height: 720 });
      // ein Wert je Mischung von vorher: gilt für alle Ställe, bis dort etwas geändert wird
      await page.evaluate(() => { delete fmCfg.milchStall; fmCfg.gruppen[0].milchTag = 28; fmBauen(); }); assert((await kachel()).includes("9,32 €/Tag") && (await kachel()).includes("Fett/Eiweiß: Standard"));
      await ein("s1", "kg", ""); assert.deepStrictEqual(await page.evaluate(() => [fmCfg.milchStall, "milchTag" in fmCfg.gruppen[0]]), [{ s2: { kg: 28 } }, false]);
      // Milchkontrolle je Stall aus dem Herdenmanager: geht vor, Tabelle auch dort
      await page.evaluate(() => { const s = (n, m, f, e) => ({ milchSumme: n * m, anzahl: n, fettKgSumme: n * m * f / 100, eiweissKgSumme: n * m * e / 100, harnstoffMalMilchSumme: n * m * 200 }); fmMlp = { mlpDatum: "2026-10-20", staelle: { s1: s(40, 32, 4, 3.4), s2: s(20, 20, 4.6, 3.7) } }; fmBauen(); });
      assert.strictEqual(await page.locator(".fm-milch-stall").count(), 0); assert.deepStrictEqual([await zeile("s1"), await zeile("s2")], [e1, e2]);
      await page.evaluate(() => { const v = window.__v; delete fmCfg.milchStall; fmMlp = v.m; fmEinrichtungZu = v.z; fmStall = v.s; fmCfg.tierzahlHM = v.h; fmCfg.gruppen[0].staelle = v.st; data.kuehe.anz = v.a; fmSpeichern(); }); assert((await kachel()).includes("10,22 €/Tag"), "mit MLP wie vorher");
    });

    await pruefe("Neue MLP → Karte „Milchpreis“ oben im Rechner (letzter vorausgefüllt), kein Fenster im Reiter Fressmenge; „passt“/neuer Preis → Karte weg", async () => {
      await page.evaluate(() => { fmMlp.mlpDatum = "2026-11-18"; fmOffen = null; fmBauen(); });
      assert.strictEqual(await page.locator("#fm-frage").count(), 0, "kein Fenster mehr");
      await page.evaluate(() => { showTab("calc"); buildCalc(); });
      assert((await page.textContent(".fm-milchpreis-karte")).includes("Neue Milchkontrolle vom 18.11."));
      assert.strictEqual(await page.inputValue("#fm-milchpreis-karte"), "45");
      await page.fill("#fm-milchpreis-karte", "47,5"); await page.dispatchEvent("#fm-milchpreis-karte", "change");
      assert.strictEqual(await page.evaluate(() => fmCfg.milchpreis), 47.5);
      assert.strictEqual(await page.locator(".fm-milchpreis-karte").count(), 0);
      // nächste MLP: „passt“ lässt den Preis stehen
      await page.evaluate(() => { fmMlp.mlpDatum = "2026-12-16"; buildCalc(); });
      await page.click(".fm-milchpreis-karte >> text=passt");
      assert.strictEqual(await page.evaluate(() => fmCfg.milchpreis), 47.5);
      assert.strictEqual(await page.evaluate(() => fmCfg.milchpreisMlp), "2026-12-16");
      assert.strictEqual(await page.locator(".fm-milchpreis-karte").count(), 0);
      await page.evaluate(() => { fmMlp.mlpDatum = "2026-11-18"; fmCfg.milchpreisMlp = "2026-11-18"; fmCfg.milchpreis = 45; fmSpeichern(); showTab("fressmenge"); });
    });

    await pruefe("Hinweise zur Ration: nur Auffälligkeiten (RNB negativ, Energie knapp für MLP-Leistung)", async () => {
      const h = await page.evaluate(() => fmRationHinweise(fmRationVon("kuehe"), fmCfg.gruppen[0]));
      assert(h.some(x => x.startsWith("RNB negativ (-64,0 g)")), h.join(" | "));
      assert(h.some(x => x === "Energie knapp: reicht für 24,3 kg Milch, MLP 30,0 kg"), h.join(" | "));
      assert(!h.some(x => /Calcium|Phosphor|TS der/.test(x)), "unnötiger Hinweis: " + h.join(" | "));
      // neu (Freigabe Fritz 02.12.): XP 2268 g ÷ 17,56 kg TM = 12,9 % (< 15 %); nXP (2648 − 450) ÷ 85 = 25,9 kg Milch
      assert(h.includes("Rohprotein niedrig (12,9 %)"), h.join(" | "));
      assert(h.includes("Eiweiß (nXP) knapp: reicht für 25,9 kg Milch, MLP 30,0 kg"), h.join(" | "));
      assert(!h.some(x => /Natrium/.test(x)), "Natrium ohne PDF-Kennziffer: " + h.join(" | "));
      // Rationsvergleich steht jetzt beim Öffnen der Gruppe in der Auswertung (nicht mehr unter „Neues PDF“)
      await page.evaluate(() => { fmOffen = fmCfg.gruppen[0].id; fmAnsicht = "liste"; fmBauen(); });
      assert.strictEqual(await page.locator("#fm-rationen .fm-ration").count(), 0);
      assert((await page.textContent('#fressmenge .fm-ration[data-karte="kuehe"]')).includes("4 Hinweise"));
    });

    await pruefe("ECM (Wunsch Fritz 02.12.): ohne ecmSumme kein ECM; mit ecmSumme in Kachel, Tabelle „Daten“ und Hinweis „Energie knapp“", async () => {
      const ecmText = () => page.evaluate(() => { fmOffen = "g1"; fmAnsicht = "liste"; fmVergleichOffen = "kuehe"; fmBauen();
        return { drei: document.querySelector(".fm-drei").innerText, tab: document.querySelector(".fm-vergleich table").innerText, h: fmRationHinweise(fmRationVon("kuehe"), fmCfg.gruppen[0]) }; });
      let t = await ecmText();
      assert(!/ECM/.test(t.drei + t.tab + t.h.join(" ")), "ohne ecmSumme darf kein ECM erscheinen: " + t.drei + t.tab);
      await page.evaluate(() => { fmMlp.staelle.s1.ecmSumme = 1300; });   // 1300 kg ÷ 40 Kühe = 32,5 kg ECM
      t = await ecmText();
      const f = 0.25 + 0.122 * 4.2 + 0.077 * 3.5, z = x => x.toFixed(1).replace(".", ",");
      const milchE = (119.6 - 37.3) / (0.38 * 4.2 + 0.21 * 3.5 + 1.05);                                // 24,3 kg (Ration 17,56 kg TM)
      const tm = 48 * 17.56 / 44, milchK = (tm * (119.6 / 17.56) - 37.3) / (0.38 * 4.2 + 0.21 * 3.5 + 1.05);   // Kachel: gefressene TM
      assert(t.h.includes(`Energie knapp: reicht für 24,3 kg Milch, MLP 30,0 kg (ECM ${z(milchE * f)} / MLP-ECM 32,5 kg)`), t.h.join(" | "));
      assert(t.drei.includes(`ECM: ${z(milchK * f)} / 32,5 kg`), t.drei);
      assert(t.drei.includes(`${z(milchK)} / 30,0 kg`), "Milch-Kachel bleibt: " + t.drei);
      assert(t.drei.includes(`Energie ${z(milchK)} · nXP ${z((tm * 2648 / 17.56 - 450) / 85)} kg`), t.drei);
      assert(/Milch aus nXP\s+25,9 kg/.test(t.tab), t.tab);
      assert(/ECM aus Energie\s*MLP-ECM 32,5 kg\s+25,1 kg/.test(t.tab), JSON.stringify(t.tab));
      // Stall ohne ecmSumme in der Gruppe → kein ECM (nichts Falsches)
      await page.evaluate(() => { fmCfg.gruppen[0].staelle = ["s1", "s2"]; fmMlp.staelle.s2 = { milchSumme: 300, anzahl: 10, fettKgSumme: 12, eiweissKgSumme: 10 }; });
      t = await ecmText();
      assert(!/ECM/.test(t.drei + t.tab + t.h.join(" ")), "Stall ohne ecmSumme: " + t.drei + t.tab);
      await page.evaluate(() => { fmCfg.gruppen[0].staelle = ["s1"]; delete fmMlp.staelle.s2; delete fmMlp.staelle.s1.ecmSumme; fmVergleichOffen = null; fmSpeichern(); });
    });

    await pruefe("Richtwerte Ration unter „Erweitert“: Standard = bisher; geändert wirkt auf die Hinweise; min ≥ max abgelehnt; „Standard“ setzt zurück", async () => {
      const hinweise = () => page.evaluate(() => fmRationHinweise(fmRationVon("kuehe"), fmCfg.gruppen[0]));
      assert.deepStrictEqual(await page.evaluate(() => fmRichtwerte()), { ts: [35, 50], rnbJeTier: [0, 50], ca: [5.5, 8], p: [3.4, 4.5], xp: [15, 17] });   // Natrium (fest, nur aus PDF-Kennziffern) entfernt 04.12.
      await page.evaluate(() => { fmErweitertZu = false; fmErwOffen = "Richtwerte Ration"; fmBauen(); });
      assert.strictEqual(await page.locator("#fm-rwTsMin").count(), 1, "Feld TS mindestens fehlt");
      assert.strictEqual(await page.locator("#fm-rwNaMin, #fm-rwNaMax").count(), 0, "Natrium darf nicht einstellbar sein");
      const setze = (k, v) => page.evaluate(([k, v]) => { const f = document.getElementById("fm-" + k); f.value = v; fmWertSetzen(k, f); }, [k, v]);
      // TS der Mischung 39,9 % – mit „mindestens 41 %“ kommt der Hinweis, RNB mindestens −100 g → RNB-Hinweis weg
      await setze("rwTsMin", "41"); await setze("rwRnbMin", "-100"); await setze("rwXpMin", "12,5");
      let h = await hinweise();
      assert(h.includes("TS der Mischung niedrig (39,9 %)"), h.join(" | "));
      assert(!h.some(x => x.startsWith("RNB") || x.startsWith("Rohprotein")), h.join(" | "));
      assert.deepStrictEqual(await page.evaluate(() => fmCfg.werte), { rwTsMin: 41, rwRnbMin: -100, rwXpMin: 12.5 });
      // mindestens ≥ höchstens wird abgelehnt (Feld zurück)
      await setze("rwTsMax", "40");
      assert.strictEqual(await page.evaluate(() => fmWert("rwTsMax")), 50);
      await page.evaluate(() => { window.confirm = () => true; fmStandard(); });
      assert.deepStrictEqual(await page.evaluate(() => fmCfg.werte), {});
      h = await hinweise();
      assert(h.some(x => x.startsWith("RNB negativ (-64,0 g)")) && h.includes("Rohprotein niedrig (12,9 %)") && !h.some(x => /TS der/.test(x)), h.join(" | "));
      await page.evaluate(() => { fmErweitertZu = true; fmErwOffen = null; fmBauen(); });
    });

    await pruefe("Unterschalter „Rationsvergleich“ aus → keine Hinweise", async () => {
      await page.evaluate(() => { fmCfg.rationsvergleich = false; fmBauen(); });
      assert.strictEqual(await page.locator(".fm-ration").count(), 0);
      await page.evaluate(() => { fmCfg.rationsvergleich = true; fmBauen(); });
    });

    await pruefe("Eigene Variante: Mais 40 → 46 kg; Vergleich nebeneinander (Milch aus Energie, Futter je Kuh, Milchgeld − Futter); „Diese nehmen“ in der Testversion gesperrt", async () => {
      await page.click('#fressmenge .fm-ration[data-karte="kuehe"] button');
      await page.click("text=+ Eigene Variante");
      const feld = page.locator(".fm-variante input").first();
      await feld.fill("46"); await feld.dispatchEvent("change");
      const tab = await page.locator(".fm-vergleich table").innerText();
      // Daten: 24,3 kg Milch, 3,28 €; Variante: (133,4 − 37,3)/3,381 = 28,4 kg, 2,07 + 1,48 = 3,55 €
      assert(tab.includes("Daten") && !tab.includes("Berater") && tab.includes("Eigene Variante 1"), tab);
      assert(tab.includes("24,3 kg") && tab.includes("28,4 kg"), tab);
      assert(tab.includes("3,28 €") && tab.includes("3,55 €"), tab);
      // Milchgeld − Futter: 24,34 × 0,45 − 3,28 = 7,67 €; 28,42 × 0,45 − 3,55 = 9,24 €
      assert(tab.includes("7,67 €") && tab.includes("9,24 €"), tab);
      assert(await page.locator('.fm-variante button:has-text("Diese nehmen")').isDisabled());
    });

    await pruefe("Rationswechsel (TM-Basis): Tag 5 von 10 = halber Weg je Komponente; neue Komponente von 0, Ende = neue Ration", async () => {
      const r = await page.evaluate(() => {
        const von = [{ name: "Mais", typ: "futter", kg: 40 }, { name: globalCfg.agfName, typ: "agf", kg: 4 }];
        const nach = [{ name: "Mais", typ: "futter", kg: 30 }, { name: "Gras", typ: "futter", kg: 20 }, { name: globalCfg.agfName, typ: "agf", kg: 4 }];
        fmWechselStarten("kuehe", von, nach, 10);
        const w = fmCfg.wechsel.kuehe; const d = new Date(); d.setHours(12); d.setDate(d.getDate() - 4); w.start = fmIso(d);
        const ende = new Date(); ende.setDate(ende.getDate() + 20);
        return { tag: fmWechselTag(w), heute: fmWechselRation(w).zeilen.map(z => [z.name, Math.round(z.kg * 1000) / 1000]),
          ende: fmWechselRation(w, fmIso(ende)).zeilen.map(z => [z.name, Math.round(z.kg * 1000) / 1000]),
          tag1: (() => { const w2 = { ...w, start: fmIso(new Date()) }; return [fmWechselTag(w2), fmWechselRation(w2).zeilen.map(z => [z.name, Math.round(z.kg * 1000) / 1000])]; })() };
      });
      assert.strictEqual(r.tag, 5);
      // Mais TM 14 → 10,5: halb = 12,25 kg TM = 35 kg FM; Gras 0 → 6 kg TM: halb = 3 kg TM = 10 kg FM
      assert.deepStrictEqual(r.heute, [["Mais", 35], [await page.evaluate(() => globalCfg.agfName), 4], ["Gras", 10]]);
      assert.deepStrictEqual(r.ende, [["Mais", 30], [await page.evaluate(() => globalCfg.agfName), 4], ["Gras", 20]]);
      assert.strictEqual(r.tag1[0], 1);
      assert.deepStrictEqual(r.tag1[1], [["Mais", 39], [await page.evaluate(() => globalCfg.agfName), 4], ["Gras", 2]]);
    });

    await pruefe("Rationswechsel im Reiter: „Tag 5 von 10“, Pausieren hält an, Dauer ändern, Testversion verändert den Rechner nicht", async () => {
      const vorher = await page.evaluate(() => JSON.stringify(data));
      await page.evaluate(() => { fmSpeichern(); showTab("fressmenge"); });
      assert((await page.textContent('.fm-wechsel[data-karte="kuehe"]')).includes("Rationswechsel Kühe: Tag 5 von 10"));
      await page.click('.fm-wechsel[data-karte="kuehe"] >> text=Pausieren');
      assert(await page.evaluate(() => !!fmCfg.wechsel.kuehe.pause));
      await page.click('.fm-wechsel[data-karte="kuehe"] >> text=Fortsetzen');
      promptAntwort = "20";
      await page.click('.fm-wechsel[data-karte="kuehe"] >> text=Dauer ändern');
      assert.strictEqual(await page.evaluate(() => fmCfg.wechsel.kuehe.tage), 20);
      assert((await page.textContent('.fm-wechsel[data-karte="kuehe"]')).includes("Tag 5 von 20"));
      assert.strictEqual(await page.evaluate(() => JSON.stringify(data)), vorher, "Testversion hat den Rechner verändert");
      promptAntwort = "0";
    });

    await pruefe("Normale App: Wechsel schreibt die Tagesration einmal je Tag in die Mischung; „Abbrechen“ = wieder alte Ration", async () => {
      const r = await page.evaluate(() => {
        const merk = JSON.stringify(data), merkW = JSON.stringify(fmCfg.wechsel); istTestversion = false;
        fmCfg.wechsel.kuehe.tage = 10; delete fmCfg.wechsel.kuehe.angewendet;
        fmWechselAnwenden();
        const heute = data.kuehe.items.filter(i => i.kg > 0).map(i => [i.type || i.name, i.kg]);
        data.kuehe.items[0].kg = 99; fmWechselAnwenden();               // gleicher Tag: nicht noch einmal überschreiben
        const zweimal = data.kuehe.items[0].kg;
        fmCfg.wechsel.kuehe.abgebrochen = true; fmWechselAnwenden();
        const zurueck = data.kuehe.items.filter(i => i.kg > 0).map(i => [i.type || i.name, i.kg]);
        istTestversion = true; data = JSON.parse(merk); fmCfg.wechsel = JSON.parse(merkW); fmSpeichern(); buildCalc();
        return { heute, zweimal, zurueck };
      });
      assert.deepStrictEqual(r.heute.sort(), [["Gras", 10], ["Mais", 35], ["agf", 4]].sort());
      assert.strictEqual(r.zweimal, 99);
      assert.deepStrictEqual(r.zurueck.sort(), [["Mais", 40], ["agf", 4]].sort());
    });

    await pruefe("Neue Ration übernehmen fragt „Sofort oder über __ Tage?“: 14 → Wechsel startet vom bisherigen Rechner-Stand", async () => {
      promptAntwort = "14";
      const r = await page.evaluate(() => {
        delete fmCfg.wechsel; data.kuehe.items.forEach((it, i) => { it.kg = 0; }); data.kuehe.items[0].name = "Mais"; data.kuehe.items[0].kg = 40;
        const ok = fmRationNeu({ karte: "kuehe", titel: "neu", komplett: [{ name: "Mais", typ: "futter", kg: 30 }, { name: "Gras", typ: "futter", kg: 20 }], total: { fm: 50, tm: 16.5 } });
        return { ok, w: fmCfg.wechsel && fmCfg.wechsel.kuehe && { tage: fmCfg.wechsel.kuehe.tage, von: fmCfg.wechsel.kuehe.von.map(z => [z.name, z.kg]) } };
      });
      assert.strictEqual(r.ok, true);
      assert.deepStrictEqual(r.w, { tage: 14, von: [["Mais", 40]] });
      promptAntwort = "0";
    });

    await pruefe("MLP-Check nur bei Auffälligkeit: 2 von 10 frischen Kühen Eiweiß < 3,1 %, Energie knapp; FEQ (10 %) und Harnstoff (200) unauffällig; „erledigt“", async () => {
      await page.evaluate(() => {
        const d = new Date(); d.setDate(d.getDate() - 20);
        data.kuehe.items.forEach(i => i.kg = 0); data.kuehe.items[0].name = "Mais"; data.kuehe.items[0].kg = 40; data.kuehe.items.find(i => i.type === "agf").kg = 4;
        fmRationStandPruefen(); fmCfg.rationStand.kuehe.datum = fmIso(d);
        fmMlp.mlpDatum = "2026-11-18"; fmCfg.milchpreisMlp = "2026-11-18"; fmCfg.erledigt = {}; delete fmCfg.wechsel; fmOffen = null; fmSpeichern();
      });
      const m = await page.evaluate(() => fmMlpCheck(fmCfg.gruppen[0]).map(x => x.text));
      assert(m.some(x => x.includes("2 von 10 frischen Kühen mit Eiweiß unter 3,1 %")), m.join(" | "));
      assert(m.some(x => x.includes("Energie knapp – Ration reicht für 24,3 kg, Kühe geben 30,0 kg")), m.join(" | "));
      assert(!m.some(x => /Quotient|Harnstoff/.test(x)), m.join(" | "));
      const vorher = await page.locator('.fm-auswertung[data-gruppe="g1"] .fm-meldung').count();
      await page.locator('.fm-auswertung[data-gruppe="g1"] .fm-meldung', { hasText: "frischen Kühen" }).locator("button").click();
      assert.strictEqual(await page.locator('.fm-auswertung[data-gruppe="g1"] .fm-meldung').count(), vorher - 1);
    });

    await pruefe("„Ration neu rechnen“ nach der Wartezeit: gefressen 19,2 kg TM, gerechnet für 17,6 kg TM; vor Ablauf der Wartezeit nicht", async () => {
      const m = await page.evaluate(() => fmNeuRechnen(fmCfg.gruppen[0], fmReihe(fmCfg.gruppen[0])).map(x => x.text));
      assert(m.some(x => x === "🧮 Ration neu rechnen: gefressen 19,2 kg TM je Kuh, gerechnet ist die Ration für 17,6 kg TM"), m.join(" | "));
      const frueh = await page.evaluate(() => { const r = fmCfg.rationStand.kuehe; const alt = r.datum; const d = new Date(); d.setDate(d.getDate() - 5); r.datum = fmIso(d); const x = fmNeuRechnen(fmCfg.gruppen[0], fmReihe(fmCfg.gruppen[0])).length; r.datum = alt; return x; });
      assert.strictEqual(frueh, 0);
      assert(await page.evaluate(() => document.getElementById("fm-tab").classList.contains("tab-orange")), "Reiter nicht eingefärbt");
    });

    await pruefe("Zuordnung „Schnitt 5“ = Gras (gelernt), Wasser ohne Werte (auch „Waaser“), Salz ohne Meldung; Lernen bleibt bei der alten TS", async () => {
      const r = await page.evaluate(() => {
        const alt = JSON.stringify(data.kuehe.items), altKomp = JSON.stringify(fmCfg.komponenten);
        fmCfg.komponenten.Waaser = [{ ab: "2026-11-05", ts: 1, nel: 0, rp: 0, nxp: 0, rnb: 0, ca: 0, p: 0, preis: 0 }];
        const it = data.kuehe.items; it[1].name = "Schnitt 5"; it[1].kg = 10; it[2].name = "Salz"; it[2].kg = 0.015;
        it.find(i => i.type === "wasser").kg = 2;
        const vorher = fmRationHinweise(fmRationVon("kuehe"), fmCfg.gruppen[0]).find(x => x.startsWith("Ohne Werte"));
        fmCfg.tsZuordnung = { "Schnitt 5": "Gras" };
        const n = fmRationVon("kuehe"), h = fmRationHinweise(n, fmCfg.gruppen[0]);
        const x = { vorher, fehlt: n.fehlt, tm: n.total.tm, ts: fmTsVon("kuehe"), tsAlt: fmTsKarte(fmCfg.gruppen[0]), ohne: h.filter(t => t.startsWith("Ohne Werte")) };
        data.kuehe.items = JSON.parse(alt); fmCfg.komponenten = JSON.parse(altKomp); delete fmCfg.tsZuordnung;
        return x;
      });
      // ohne Zuordnung fehlt nur Schnitt 5 (Wasser hat 0 Werte, Salz wird vernachlässigt)
      assert.strictEqual(r.vorher, "Ohne Werte: Schnitt 5", JSON.stringify(r));
      assert.deepStrictEqual(r.fehlt, []); assert.deepStrictEqual(r.ohne, []);
      // 40 × 0,35 + 10 × 0,30 + 4 × 0,89 = 20,56 kg TM (Wasser 0, Salz vernachlässigt) bei 56,015 kg FM
      nah(r.tm, 20.56, 1e-9, "kg TM"); nah(r.ts, 20.56 / 56.015, 1e-9, "TS");
      assert.strictEqual(r.tsAlt, null, "Lernfaktor/Mengen: alte Suche ohne Zuordnung");
    });

    await pruefe("Verlauf „Gefressen je Tier“: kg FM zuerst, kg TM daneben (Kachel, zweite Linie, Spalte in „Letzte 7 Tage“)", async () => {
      await page.evaluate(() => { fmOffen = "g1"; fmAnsicht = "diagramm"; fmZeitraum = 30; fmBauen(); });
      await page.waitForTimeout(500);
      const kachel = await page.textContent(".fm-zuletzt");
      assert(/kg FM/.test(kachel) && /kg TM/.test(kachel) && kachel.indexOf("kg FM") < kachel.indexOf("kg TM"), kachel);
      assert.strictEqual(await page.locator("#fm-chart-gefressen-tm").count(), 1);
      const kopf = await page.locator(".fm-tab7 tr").first().innerText();
      assert(/je Tier\/Tag\s*kg FM/.test(kopf) && /je Tier\/Tag\s*kg TM/.test(kopf), kopf);
      // ohne TS: nur FM wie bisher
      await page.evaluate(() => { window._k = fmCfg.komponenten; fmCfg.komponenten = { Mais: _k.Mais }; data.kuehe.items.find(i => i.type === "agf").kg = 4; fmBauen(); });
      assert(!(await page.textContent(".fm-zuletzt")).includes("kg TM"));
      assert.strictEqual(await page.locator("#fm-chart-gefressen-tm").count(), 0);
      assert(!(await page.locator(".fm-tab7 tr").first().innerText()).includes("kg TM"));
      await page.evaluate(() => { fmCfg.komponenten = _k; fmSpeichern(); });
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nRATION-TEST ROT (${fehler} Fehler)` : "\nRATION-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
