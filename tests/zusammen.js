// Test „Kühe + Kühe Gruppe 2 zusammen mischen“ (Wunsch Fritz 15.11.2026):
//  - Einstellungen: dritte Auswahl; Gruppe 2 einmal mit der Grundmischung vorbelegt, danach eigene Ration je Kuh (26.11.)
//  - Rechner: EINE Karte (1. Grundmischung für beide, 2. Kühe abladen bis …, 3. Zugabe, 4. Rest an Gruppe 2)
//  - „anders abgeladen“ (Waage): nachladen, Gruppe 2 prozentual mitziehen oder normal (Mehrmenge zählt bei den Resten)
//  - Speichern je Gruppe, jedes kg genau einmal, Lager wie bisher, Zeitstempel
//  - die anderen Arten (eigene Mischung, Rest + Zugabe) bleiben genau wie vorher
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/zusammen.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5090;
// Grundmischung je Tier (Kühe) 49,7 kg; Gruppe 2 = dieselbe Grundmischung + 4 kg MLF
const S1 = 37, S2 = 47, PRO1 = 49.7, MLF = 4;
const G = (S1 + S2) * PRO1;                 // Grundmischung für beide
const PLAN1 = S1 * PRO1, PLAN_REST = S2 * PRO1;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await context.newPage();
  const meldungen = [];
  const normalerDialog = d => { meldungen.push(d.message()); d.accept(); };
  page.on("dialog", normalerDialog);
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.neueRechnung(context);   // „zusammen mischen“ gibt es nur mit Fressmenge (3a/4a, 25.12.)
  await zugang.vorbereiten(context, page, "emulator");
  const sichtbar = sel => page.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent !== null).length, sel);
  const heuteLeeren = () => page.evaluate(() => { historyData = historyData.filter(h => h.datum !== getToday()); });
  // Getrennt speichern (Fritz 30.11.): erst Stall 1, dann Gruppe 2
  const beideSpeichern = async () => { await page.click(".zusammen-total1 .save-btn"); await page.click(".zusammen-total2 .save-btn"); };
  const eintraege = () => page.evaluate(() => historyData.filter(x => x.datum === getToday()).map(x => ({ k: x.kategorie, t: x.tiere, g: x.gesamt, agf: x.agf, mlf: x.mlf, zeit: x.zeit, mehr: x.mehr })));

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(([s1, s2]) => {
      const k = data.kuehe.items; k.forEach(i => i.kg = 0);
      [["Maissilage", 29], ["Grassilage", 9.5], ["Gras 02-26", 7.5], ["Stroh", 0.2]].forEach(([n, kg], i) => { k[i].name = n; k[i].kg = kg; });
      k.find(i => i.type === "agf").kg = 3.5;
      const k2 = data.kuehe2.items; k2.forEach(i => i.kg = 0); k2.find(i => i.type === "mlf").kg = 4; k2[6].name = "Mineral 2";
      data.kuehe.anz = s1; data.kuehe2.anz = s2; data.kuehe.collapsed = false; data.kuehe2.collapsed = false;
      save(); showTab("calc"); buildCalc();
    }, [S1, S2]);
    const vorher = await page.evaluate(() => document.getElementById("calc").innerHTML);

    await pruefe("Einstellungen: dritte Auswahl „zusammen mit Kühe mischen“ → Gruppe 2 wird einmal mit der Grundmischung vorbelegt (gleiche Futter, Werte, Reihenfolge), alle Felder frei, Zugabe MLF bleibt", async () => {
      await page.evaluate(() => { showTab("settings"); buildSettings(); });
      assert.deepStrictEqual(await page.$$eval("#kuehe2-modus option", o => o.map(x => x.value)), ["normal", "aufwerten", "zusammen"]);
      await page.selectOption("#kuehe2-modus select", "zusammen");
      const r = await page.evaluate(() => ({ k1: data.kuehe.items.map(i => [i.type || i.name, i.kg]), k2: data.kuehe2.items.map(i => [i.type || i.name, i.kg]) }));
      r.k1.forEach(([n, kg], i) => { if (kg > 0) assert.deepStrictEqual(r.k2[i], [n, kg], "Zeile " + i); });
      assert.deepStrictEqual(r.k2.find(x => x[0] === "mlf"), ["mlf", 4]);
      assert.deepStrictEqual(r.k2[6], ["Mineral 2", 0], "freies Zugabe-Feld von Gruppe 2 überschrieben");
      assert.strictEqual(await page.locator(".zusammen-wie-kuehe").count(), 0, "keine grauen Zeilen mehr");
      assert.strictEqual(await page.evaluate(() => [...document.querySelectorAll("#settings input")].filter(x => x.disabled).length), 0, "gesperrte Felder");
      assert((await page.textContent("#kuehe2-modus")).includes("komplette Ration je Kuh"));
    });

    await pruefe("Kühe ändern (Mais 29 → 31) → Gruppe 2 bleibt bei ihrer eigenen Ration (29), wird nicht mehr überschrieben; danach wieder 29", async () => {
      await page.evaluate(() => { data.kuehe.items[0].kg = 31; save(); buildCalc(); buildSettings(); });
      assert.strictEqual(await page.evaluate(() => data.kuehe2.items[0].kg), 29);
      await page.evaluate(() => { data.kuehe.items[0].kg = 29; save(); buildCalc(); buildSettings(); });
    });

    await pruefe("Rechner: EINE Karte „Kühe + Kühe Gruppe 2“, die beiden einzelnen Karten sind weg", async () => {
      await page.evaluate(() => { showTab("calc"); buildCalc(); });
      assert.strictEqual(await sichtbar(".zusammen-karte"), 1);
      assert((await page.textContent(".zusammen-karte .cat-header")).includes("Kühe + Kühe Gruppe 2"));
      const einzeln = await page.evaluate(() => [...document.querySelectorAll("#calc .category:not(.zusammen-karte) .cat-header")].filter(h => /cat-kuehe2?\b/.test(h.className) && h.offsetParent !== null).length);
      assert.strictEqual(einzeln, 0);
    });

    await pruefe(`Schritte: 1. Grundmischung (${S1 + S2} × 49,7 kg), 2. Kühe abladen bis ${PLAN_REST.toFixed(0)} kg, 3. MLF ${S2 * MLF} kg, 4. Rest ${(PLAN_REST + S2 * MLF).toFixed(0)} kg; im Normalfall nichts antippen`, async () => {
      const t = await page.locator(".zusammen-karte").innerText();
      assert(t.includes(`Maissilage\t${(29 * (S1 + S2)).toFixed(1)}`), t);
      assert(t.includes(`▼ Kühe abladen bis ${PLAN_REST.toFixed(0)} kg (${PLAN1.toFixed(0)} kg · `), t);
      assert(!/\b[1-5]\. /.test(t), "keine Schritt-Nummern");
      assert(t.includes("Dazumischen für Kühe Gruppe 2"), t);
      assert(t.includes(`${(S2 * MLF).toFixed(1)}`), t);
      assert(t.includes(`→ Rest: Kühe Gruppe 2 ${(PLAN_REST + S2 * MLF).toFixed(0)} kg`), t);
      assert.deepStrictEqual(await page.evaluate(() => zusammenPlan().zugabe.map(z => z.it.type || z.it.name)), ["mlf"]);
    });

    await pruefe("Speichern (normal): je Gruppe ein Eintrag mit den geplanten Mengen, Zeitstempel, Lager wie bisher", async () => {
      const lager = await page.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand }));
      await beideSpeichern();
      const e = await eintraege(), e1 = e.find(x => x.k === "kuehe"), e2 = e.find(x => x.k === "kuehe2");
      assert(Math.abs(e1.g - PLAN1) < 1e-6 && e1.t === S1, JSON.stringify(e1));
      assert(Math.abs(e2.g - S2 * (PRO1 + MLF)) < 1e-6 && e2.t === S2, JSON.stringify(e2));
      assert(e1.zeit && e2.zeit && e1.zeit <= e2.zeit, "Zeitstempel je Gruppe");
      const nach = await page.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand }));
      assert(Math.abs((lager.agf - nach.agf) - 3.5 * (S1 + S2)) < 1e-6, "Lager AGF");
      assert(Math.abs((lager.mlf - nach.mlf) - MLF * S2) < 1e-6, "Lager MLF");
      assert((await page.textContent(".zusammen-total1 .save-btn")).includes("Gespeichert"));
      assert((await page.textContent(".zusammen-total2 .save-btn")).includes("Gespeichert"));
    });

    await pruefe("Gesamt-Kilo je Gruppe (Wunsch Fritz 29.11.): Leiste nach Gruppe 1 und nach Gruppe 2; „kilo“ Gruppe 1 ändert nur Tiere Gruppe 1, Gruppe 2 nur Gruppe 2; Abladen, History und Lager passen; keine gemeinsame kilo-Eingabe mehr", async () => {
      await heuteLeeren();
      // heutige Einträge auch in der Cloud löschen – sonst holt der Abgleich sie nach dem nächsten save() zurück
      await page.evaluate(async () => { saveHistoryStorage(); await cloudSyncFertig(); kiloMode.zusammen1 = false; kiloMode.zusammen2 = false; showTab("calc"); buildCalc(); });
      assert.strictEqual(await sichtbar(".zusammen-karte .zusammen-total1"), 1); assert.strictEqual(await sichtbar(".zusammen-karte .zusammen-total2"), 1);
      assert.strictEqual(await page.locator(".zusammen-karte .total").count(), 2, "nur die beiden Gruppen-Leisten");
      assert.strictEqual(await page.locator("#total-zusammen, .zusammen-ziel1, .zusammen-ziel2").count(), 0, "alte Eingaben weg");
      // Reihenfolge: Leiste 1 direkt nach „abladen bis“, Leiste 2 nach dem Rest von Gruppe 2, Speichern in Leiste 2
      const folge = await page.evaluate(() => [...document.querySelectorAll(".zusammen-karte .cat-body > *")].map(e => e.className.split(" ").find(c => /^zusammen-(abladen|rest|total1|total2)$/.test(c))).filter(Boolean));
      assert.deepStrictEqual(folge, ["zusammen-abladen", "zusammen-total1", "zusammen-rest", "zusammen-total2"]);
      assert.strictEqual(await page.locator(".zusammen-total2 .save-btn").count(), 1);
      assert.strictEqual(await page.locator(".zusammen-total1 .save-btn").count(), 1, "eigener Speichern-Knopf für Stall 1");
      assert.strictEqual(await page.textContent("#total-zusammen1"), `Gesamt: ${PLAN1.toFixed(1)} kg`);
      assert.strictEqual(await page.textContent("#total-zusammen2"), `Gesamt: ${(S2 * (PRO1 + MLF)).toFixed(1)} kg`);
      // ohne „kilo“ passiert beim Antippen nichts
      await page.click("#total-zusammen1"); assert.strictEqual(await page.locator("#edit-zusammen1").count(), 0);
      // Gruppe 1: kilo, 2207 kg → 2207 ÷ 49,7 = 44,4 Tiere, Gruppe 2 bleibt 47
      await page.click(".zusammen-total1 .kilo-btn"); await page.click("#total-zusammen1");
      await page.fill("#edit-zusammen1", "2207"); await page.press("#edit-zusammen1", "Enter");
      let r = await page.evaluate(() => ({ a: data.kuehe.anz, b: data.kuehe2.anz, abl: document.querySelector(".zusammen-abladen").textContent, g1: document.getElementById("total-zusammen1").textContent }));
      assert.deepStrictEqual([r.a, r.b], [44.4, S2], JSON.stringify(r));
      assert(r.abl.includes(`abladen bis ${PLAN_REST.toFixed(0)} kg`) && r.abl.includes(`(${(44.4 * PRO1).toFixed(0)} kg`), r.abl);
      assert.strictEqual(r.g1, `Gesamt: ${(44.4 * PRO1).toFixed(1)} kg`);
      // Gruppe 2: kilo, 2000 kg → 2000 ÷ 53,7 = 37,2 Tiere, Gruppe 1 bleibt 44,4
      await page.click(".zusammen-total2 .kilo-btn"); await page.click("#total-zusammen2");
      await page.fill("#edit-zusammen2", "2000"); await page.press("#edit-zusammen2", "Enter");
      r = await page.evaluate(() => ({ a: data.kuehe.anz, b: data.kuehe2.anz, abl: document.querySelector(".zusammen-abladen").textContent, rest: document.querySelector(".zusammen-rest").textContent, g2: document.getElementById("total-zusammen2").textContent }));
      assert.deepStrictEqual([r.a, r.b], [44.4, 37.2], JSON.stringify(r));
      assert(r.abl.includes(`abladen bis ${(37.2 * PRO1).toFixed(0)} kg`) && r.abl.includes(`(${(44.4 * PRO1).toFixed(0)} kg`), r.abl);
      assert(r.rest.includes(`${(37.2 * (PRO1 + MLF)).toFixed(0)} kg`), r.rest);
      assert.strictEqual(r.g2, `Gesamt: ${(37.2 * (PRO1 + MLF)).toFixed(1)} kg`);
      // leere oder ungültige Eingabe ändert nichts
      await page.click("#total-zusammen2"); await page.fill("#edit-zusammen2", ""); await page.press("#edit-zusammen2", "Enter");
      assert.strictEqual(await page.evaluate(() => data.kuehe2.anz), 37.2);
      // Speichern: History und Lager mit den neuen Tierzahlen
      const lager = await page.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand }));
      await beideSpeichern();
      const e = await eintraege(), e1 = e.find(x => x.k === "kuehe"), e2 = e.find(x => x.k === "kuehe2");
      assert(Math.abs(e1.g - 44.4 * PRO1) < 1e-6 && e1.t === 44.4, JSON.stringify(e1));
      assert(Math.abs(e2.g - 37.2 * (PRO1 + MLF)) < 1e-6 && e2.t === 37.2, JSON.stringify(e2));
      const nach = await page.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand }));
      assert(Math.abs((lager.agf - nach.agf) - 3.5 * (44.4 + 37.2)) < 1e-6, "Lager AGF");
      assert(Math.abs((lager.mlf - nach.mlf) - MLF * 37.2) < 1e-6, "Lager MLF");
      await page.evaluate(l => { lagerData.agf.bestand = l.agf; lagerData.mlf.bestand = l.mlf; saveLagerStorage(); }, lager);
      await heuteLeeren();
      await page.evaluate(([a, b]) => { data.kuehe.anz = a; data.kuehe2.anz = b; kiloMode.zusammen1 = false; kiloMode.zusammen2 = false; save(); saveHistoryStorage(); buildCalc(); }, [S1, S2]);
    });

    const R = 2000, fk = (G - R) / PLAN1;      // Stall 1 hat (G − 2000) statt PLAN1 bekommen
    await pruefe(`Verladen (Waage ${R} statt ${PLAN_REST.toFixed(0)} kg), Gruppe 2 mitziehen: Stall 1 +${Math.round((fk - 1) * 100)} %, Gruppe 2 auch; nachladen + MLF; jedes kg genau einmal`, async () => {
      await heuteLeeren();
      await page.evaluate(r => { data.kuehe2.zusRest = r; data.kuehe2.zusRestTag = getToday(); data.kuehe2.zusAnpassen = true; save(); buildCalc(); }, R);
      const t = await page.locator(".zusammen-karte").innerText();
      // kleine Hinweistexte gibt es seit 04.12. nicht mehr (Fritz) – geprüft wird die Wirkung
      assert(!t.includes("Waage zeigte") && !t.includes("gleich lange"), t);
      const pw = await page.evaluate(() => { const p = zusammenPlan(); return { echt: p.echt, menge1: p.menge1, f2: p.faktor2 }; });
      assert(pw.echt === R && Math.abs(pw.menge1 - (G - R)) < 1e-6 && Math.abs(pw.f2 - fk) < 1e-9, JSON.stringify(pw));
      assert(t.includes("Nachladen und dazumischen für Kühe Gruppe 2"), t);
      assert(t.includes("Maissilage\t" + (29 * S2 * fk - R * 29 / PRO1).toFixed(1)), t);
      const lager = await page.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand }));
      await beideSpeichern();
      const e = await eintraege(), e1 = e.find(x => x.k === "kuehe"), e2 = e.find(x => x.k === "kuehe2");
      assert(Math.abs(e1.g - (G - R)) < 1e-6, "Kühe " + e1.g);
      assert(Math.abs(e2.g - S2 * (PRO1 + MLF) * fk) < 1e-6, "Gruppe 2 " + e2.g);
      const agf = 3.5 * (S1 + S2) + (3.5 * S2 * fk - R * 3.5 / PRO1);
      const nach = await page.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand, rest: data.kuehe2.zusRest }));
      assert(Math.abs(e1.agf + e2.agf - agf) < 1e-6 && Math.abs((lager.agf - nach.agf) - agf) < 1e-6, "AGF");
      assert(Math.abs((lager.mlf - nach.mlf) - MLF * S2 * fk) < 1e-6, "MLF");
      assert(Math.abs(e1.mehr - (G - R - PLAN1)) < 1e-6 && Math.abs(e2.mehr - S2 * (PRO1 + MLF) * (fk - 1)) < 1e-6, "mehr");
      assert.strictEqual(nach.rest, null, "Waagen-Eingabe nicht zurückgesetzt");
    });

    await pruefe(`Verladen, Gruppe 2 normal: Gruppe 2 bekommt ihre normale Menge, Stall 1 merkt sich ${(G - R - PLAN1).toFixed(0)} kg „mehr“`, async () => {
      await heuteLeeren();
      await page.evaluate(r => { data.kuehe2.zusRest = r; data.kuehe2.zusRestTag = getToday(); data.kuehe2.zusAnpassen = false; save(); buildCalc(); }, R);
      const t = await page.locator(".zusammen-karte").innerText();
      assert(!t.includes("wird normal gefüttert"), t);   // Hinweistext entfernt (Fritz 04.12.) – Wirkung unten
      assert.strictEqual(await page.evaluate(() => zusammenPlan().faktor2), 1);
      await beideSpeichern();
      const e = await eintraege(), e1 = e.find(x => x.k === "kuehe"), e2 = e.find(x => x.k === "kuehe2");
      assert(Math.abs(e1.mehr - (G - R - PLAN1)) < 1e-6, "mehr " + e1.mehr);
      assert(Math.abs(e2.g - S2 * (PRO1 + MLF)) < 1e-6, "Gruppe 2 " + e2.g);
      assert.strictEqual(e2.mehr, undefined);
    });

    await pruefe("Zu viel Rest (Waage 3000 kg): Gruppe 2 bekommt alles im Wagen + MLF, nichts abgezogen oder doppelt", async () => {
      await heuteLeeren();
      await page.evaluate(() => { data.kuehe2.zusRest = 3000; data.kuehe2.zusRestTag = getToday(); data.kuehe2.zusAnpassen = null; buildCalc(); });
      assert((await page.locator(".zusammen-karte").innerText()).includes("schon zu viel"));
      await beideSpeichern();
      const e = await eintraege();
      assert(Math.abs(e.find(x => x.k === "kuehe").g - (G - 3000)) < 1e-6);
      assert(Math.abs(e.find(x => x.k === "kuehe2").g - (3000 + MLF * S2)) < 1e-6);
    });

    // Teil von Gruppe 2 in der Karte (abladen bis, Waage-Info, Dazumischen, Rest, Gesamt Gruppe 2) – ohne Knöpfe
    const teil2 = p => p.evaluate(() => {
      const k = document.querySelector(".zusammen-karte"), t = s => (k.querySelector(s) || {}).innerText || "";
      return { abl: t(".zusammen-abladen"), zug: (k.querySelectorAll("table")[1] || {}).innerText || "", rest: t(".zusammen-rest"), g2: t("#total-zusammen2"), g1: t("#total-zusammen1") };
    });
    await pruefe(`Getrennt speichern (Wunsch Fritz 30.11.): Gruppe 2 erst nach Stall 1; Stall 1 allein speichern → Plan für Gruppe 2 bleibt gleich (auch bei geänderter Tierzahl, nach Neuladen und auf dem zweiten Gerät); zwei Uhrzeiten, Mengen/Lager/„mehr“ genau wie gemeinsames Speichern; Löschen gibt Lager zurück und Knopf frei`, async () => {
      await heuteLeeren();
      await page.evaluate(async () => { saveHistoryStorage(); await cloudSyncFertig(); });
      const setzeWaage = () => page.evaluate(r => { data.kuehe2.zusRest = r; data.kuehe2.zusRestTag = getToday(); data.kuehe2.zusAnpassen = true; data.kuehe2.zusPlan = null; save(); showTab("calc"); buildCalc(); }, R);
      const lagerJetzt = () => page.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand, wasser: lagerData.wasser.bestand }));
      // Vergleich: altes gemeinsames Speichern (ohne Knopf), danach alles zurück
      await setzeWaage();
      const ref = await page.evaluate(async () => {
        const l0 = { agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand, wasser: lagerData.wasser.bestand }, altH = historyData.slice();
        zusammenSpeichern();
        const neu = historyData.filter(h => h.datum === getToday()).map(({ id, zeit, ...r }) => r).sort((a, b) => a.kategorie.localeCompare(b.kategorie));
        const diff = { agf: l0.agf - lagerData.agf.bestand, mlf: l0.mlf - lagerData.mlf.bestand, wasser: l0.wasser - lagerData.wasser.bestand };
        historyData = altH; lagerData.agf.bestand = l0.agf; lagerData.mlf.bestand = l0.mlf; lagerData.wasser.bestand = l0.wasser;
        saveHistoryStorage(); saveLagerStorage(); await cloudSyncFertig();
        return { neu, diff };
      });
      assert.strictEqual(ref.neu.length, 2);
      await setzeWaage();
      const vor = await teil2(page), lager0 = await lagerJetzt();
      // Reihenfolge: Gruppe 2 zuerst geht nicht
      meldungen.length = 0;
      await page.click(".zusammen-total2 .save-btn");
      assert(meldungen.some(m => m.startsWith("Erst Stall 1 speichern")), meldungen.join(" | "));
      assert.strictEqual((await eintraege()).length, 0, "Gruppe 2 vor Stall 1 gespeichert");
      // Stall 1 speichern
      await page.click(".zusammen-total1 .save-btn");
      let e = await eintraege();
      assert.deepStrictEqual(e.map(x => x.k), ["kuehe"]);
      assert.strictEqual(await page.textContent(".zusammen-total1 .save-btn"), "Gespeichert");
      assert.strictEqual(await page.textContent(".zusammen-total2 .save-btn"), "Speichern");
      assert.strictEqual(await page.evaluate(() => document.querySelector(".zusammen-total2 .save-btn").disabled), false);
      assert(await page.evaluate(() => document.querySelector(".zusammen-anz1").disabled && document.querySelector(".zusammen-anz2").disabled && document.querySelector(".zusammen-total2 .kilo-btn").disabled), "Tierzahl/kilo nicht gesperrt");
      assert(await page.evaluate(() => !!zusammenPlanFest()) && await page.locator(".zusammen-fest").count() === 0, "Plan nicht fest bzw. Hinweistext noch da");
      assert.deepStrictEqual(await teil2(page), vor, "Gruppe 2 nach Speichern Stall 1");
      // Wer trotzdem die Tierzahl ändert (z. B. anderes Gerät mit alter Version) oder „anders abgeladen“ antippt: Gruppe 2 bleibt
      await page.evaluate(() => { data.kuehe.anz = 50; data.kuehe2.zusVoll = true; save(); buildCalc(); });
      assert.deepStrictEqual(await teil2(page), vor, "Gruppe 2 nach Tierzahl-Änderung");
      meldungen.length = 0;
      await page.click(".zusammen-karte .zusammen-abladen");
      assert(meldungen.some(m => m.includes("schon gespeichert")), meldungen.join(" | "));
      assert.strictEqual(await page.evaluate(() => data.kuehe2.zusRest), R, "Waage-Eingabe verändert");
      // Neuladen (Daten kommen aus der Cloud)
      await zugang.vorNeuladen(page, "emulator");
      await page.reload(); await zugang.warteAufApp(page, "emulator");
      await page.evaluate(() => { showTab("calc"); buildCalc(); });
      assert.deepStrictEqual(await teil2(page), vor, "Gruppe 2 nach Neuladen");
      assert.strictEqual(await page.textContent(".zusammen-total1 .save-btn"), "Gespeichert");
      // zweites Gerät im selben Betrieb
      const zweit = await zugang.zweitesGeraet(browser, page, `http://localhost:${PORT}/?emulator=1`, { heute: new Date().toISOString() }, "emulator", async p2 => {
        await p2.evaluate(() => { showTab("calc"); buildCalc(); });
        return { t: await teil2(p2), k1: await p2.textContent(".zusammen-total1 .save-btn"), k2: await p2.textContent(".zusammen-total2 .save-btn") };
      });
      assert.deepStrictEqual(zweit, { t: vor, k1: "Gespeichert", k2: "Speichern" }, "zweites Gerät");
      // später Gruppe 2 speichern → eigene Uhrzeit
      await page.waitForTimeout(1100);
      await page.click(".zusammen-total2 .save-btn");
      e = await eintraege();
      const e1 = e.find(x => x.k === "kuehe"), e2 = e.find(x => x.k === "kuehe2");
      assert(e1 && e2 && e1.zeit < e2.zeit, "zwei verschiedene Uhrzeiten: " + JSON.stringify([e1 && e1.zeit, e2 && e2.zeit]));
      const neu = await page.evaluate(() => historyData.filter(h => h.datum === getToday()).map(({ id, zeit, ...r }) => r).sort((a, b) => a.kategorie.localeCompare(b.kategorie)));
      assert.deepStrictEqual(neu, ref.neu, "History-Inhalt anders als beim gemeinsamen Speichern");
      const lager1 = await lagerJetzt();
      ["agf", "mlf", "wasser"].forEach(k => assert(Math.abs((lager0[k] - lager1[k]) - ref.diff[k]) < 1e-9, "Lager " + k));
      assert.strictEqual(await page.textContent(".zusammen-total2 .save-btn"), "Gespeichert");
      assert.strictEqual(await page.evaluate(() => data.kuehe2.zusRest), null, "Waagen-Eingabe nicht zurückgesetzt");
      // Heute bereits gespeichert (je Gruppe)
      meldungen.length = 0;
      await page.evaluate(() => { zusammenSpeichern(1); zusammenSpeichern(2); });
      assert.strictEqual(meldungen.filter(m => m === "Heute bereits gespeichert").length, 2);
      assert.strictEqual((await eintraege()).length, 2);
      // Löschen: Gruppe 2 → Lager zurück, Knopf frei, Plan bleibt fest; dann Stall 1 → wieder normal rechnen
      const id = k => page.evaluate(k => historyData.find(h => h.datum === getToday() && h.kategorie === k).id, k);
      await page.evaluate(i => deleteHistory(i), await id("kuehe2"));
      assert.strictEqual(await page.textContent(".zusammen-total2 .save-btn"), "Speichern");
      assert.strictEqual(await page.evaluate(() => !!zusammenPlanFest()), true);
      await page.evaluate(i => deleteHistory(i), await id("kuehe"));
      const l2 = await lagerJetzt();
      ["agf", "mlf", "wasser"].forEach(k => assert(Math.abs(l2[k] - lager0[k]) < 1e-9, "Lager zurück " + k));
      assert.strictEqual(await page.evaluate(() => zusammenPlanFest()), null);
      assert.strictEqual(await page.evaluate(() => document.querySelector(".zusammen-anz1").disabled), false);
      // Stall 1 mit 0 Tieren: Gruppe 2 darf direkt gespeichert werden
      await page.evaluate(() => { data.kuehe.anz = 0; data.kuehe2.zusVoll = null; data.kuehe2.zusRest = null; save(); buildCalc(); });
      await page.click(".zusammen-total2 .save-btn");
      assert.deepStrictEqual((await eintraege()).map(x => x.k), ["kuehe2"]);
      // aufräumen
      await heuteLeeren();
      await page.evaluate(async ([s1, l]) => { data.kuehe.anz = s1; data.kuehe2.zusPlan = null; data.kuehe2.zusRest = null; data.kuehe2.zusRestTag = null; data.kuehe2.zusAnpassen = null;
        Object.assign(lagerData.agf, { bestand: l.agf }); Object.assign(lagerData.mlf, { bestand: l.mlf }); Object.assign(lagerData.wasser, { bestand: l.wasser });
        save(); saveHistoryStorage(); saveLagerStorage(); await cloudSyncFertig(); buildCalc(); }, [S1, lager0]);
    });

    await pruefe("Waage eintippen: App fragt einmal „Gruppe 2 auch erhöhen?“ (Abbrechen = normal füttern)", async () => {
      await heuteLeeren();
      await page.evaluate(() => { data.kuehe2.zusRest = null; buildCalc(); });
      const fragen = [];
      page.off("dialog", normalerDialog);
      const frage = d => { fragen.push(d.message()); d.type() === "prompt" ? d.accept(String(R)) : d.dismiss(); };
      page.on("dialog", frage);
      await page.click(".zusammen-karte .zusammen-abladen");
      page.off("dialog", frage); page.on("dialog", normalerDialog);
      assert(fragen.some(x => x.includes(`Kühe hat ${(G - R - PLAN1).toFixed(0)} kg (+${Math.round((fk - 1) * 100)} %) mehr bekommen`)), fragen.join(" | "));
      assert.strictEqual(await page.evaluate(() => data.kuehe2.zusAnpassen), false);
      await page.evaluate(() => { data.kuehe2.zusRest = null; data.kuehe2.zusAnpassen = null; save(); buildCalc(); });
    });

    await pruefe("Auswertung: Mehrmenge wird beim Rest abgezogen (2000 kg Vorlage, davon 300 kg mehr, Rest 380 kg → 4,7 % statt 19 %)", async () => {
      const q = await page.evaluate(() => fmReiheBewerten([{ datum: "2026-11-01", vorlage: 2000, mehr: 300, rest: 380, tiere: 40 }])[0].quote);
      assert(Math.abs(q - 80 / 1700 * 100) < 1e-9, "Quote " + q);
    });

    await pruefe("Mit Herdenmanager: Tierzahl je Gruppe (alle Tiere, auch Trockensteher) + Abladen je Stall in der eingestellten Reihenfolge", async () => {
      const r = await page.evaluate(() => {
        const pl = (id, name, anzahl, lakt) => ({ id, name, typ: "stall", stall: null, anzahl, gruppen: [{ art: "laktierend", anzahl: lakt }, ...(anzahl > lakt ? [{ art: "trocken", anzahl: anzahl - lakt }] : [])] });
        fmStall = { geholt: new Date().toISOString(), eintraege: { s1: pl("s1", "Stall 1", 37, 37), s2: pl("s2", "Stall 2", 47, 47), stroh: pl("stroh", "Strohstall", 8, 5) } };
        fmCfg.an = true; fmCfg.tierzahlHM = true; globalCfg.restQuellen = ["kuehe", "kuehe2"];
        // hmBasis: Herdenmanager-Zahl beim letzten Abstimmen (10.12.: Chip nur, wenn sich die Herdenmanager-Zahl seitdem geändert hat)
        fmCfg.gruppen = [{ id: "ga", name: "Altmelker", karte: "kuehe", art: "rest", staelle: ["stroh", "s1"], auswerten: true, hmBasis: 43 },
                         { id: "gb", name: "Hochleistung", karte: "kuehe2", art: "rest", staelle: ["s2"], auswerten: true, hmBasis: 50 }];
        showTab("calc"); buildCalc();
        const k = document.querySelector(".zusammen-karte");
        return { hm: [...k.querySelectorAll(".zusammen-hm")].map(e => e.innerText), ablade: k.querySelector(".zusammen-abladen").innerText, rest: k.querySelector(".zusammen-rest").innerText,
                 fremd: k.querySelectorAll(".fm-hm-zeile, .fm-abladen").length, G: zusammenPlan().G, geplant: zusammenPlan().geplant };
      });
      // Tierzahl + 4 % Rest-Zuschlag: Kühe 45 → 46,8, Gruppe 2 47 → 48,9
      assert.strictEqual(r.hm.length, 2, r.hm.join(" | "));
      assert.deepStrictEqual(r.hm, ["Herdenmanager: 2 Kühe mehr – übernehmen", "Herdenmanager: 3 Kühe weniger – übernehmen"]);
      assert.strictEqual(r.fremd, 0, "allgemeine Ergänzung in der gemeinsamen Karte");
      const stroh = PLAN1 * 8 / 45;
      assert(r.ablade.includes(`▼ Strohstall abladen bis ${(G - stroh).toFixed(0)} kg (${stroh.toFixed(0)} kg · `), r.ablade);
      assert(r.ablade.includes(`▼ Stall 1 abladen bis ${PLAN_REST.toFixed(0)} kg`), r.ablade);
      assert(r.rest.includes(`→ Rest: Stall 2`), r.rest);
      await page.locator("button.zusammen-hm").first().click();
      assert.strictEqual(await page.evaluate(() => data.kuehe.anz), 46.8);
      await page.evaluate(s1 => { data.kuehe.anz = s1; fmCfg.an = false; fmCfg.gruppen = []; fmStall = null; globalCfg.restQuellen = ["kuehe"]; save(); buildCalc(); }, S1);
      assert.strictEqual(await page.locator(".zusammen-hm").count(), 0);
    });

    await pruefe("Eigene Ration je Kuh in Gruppe 2 (Prüf-Beispiel Fritz 26.11.): Anteil 78 % (41,4 kg, begrenzt durch Schnitt 2), Zugabe Mais 357,5 · Schnitt 5 226,1 · AGF 91,7 · MLF 165; doppeltes Futter wird zusammengezählt; fehlendes Futter → Warnung", async () => {
      const r = await page.evaluate(() => {
        const alt = JSON.stringify({ k: data.kuehe, k2: data.kuehe2 }); historyData = historyData.filter(h => h.datum !== getToday());
        const setze = (liste, werte) => { liste.forEach(i => i.kg = 0); werte.forEach(([n, kg], i) => { if (n === "agf" || n === "mlf") liste.find(x => x.type === n).kg = kg; else { liste[i].name = n; delete liste[i].type; liste[i].kg = kg; } }); };
        setze(data.kuehe.items, [["Mais", 27], ["Schnitt 5", 14], ["Schnitt 2", 9], ["Stroh", 0.2], ["agf", 3]]);
        setze(data.kuehe2.items, [["Mais", 27.5], ["Schnitt 5", 15], ["Schnitt 2", 7], ["Stroh", 0.2], ["agf", 4], ["mlf", 3]]);
        data.kuehe.anz = 35; data.kuehe2.anz = 55; data.kuehe2.zusRest = null; showTab("calc"); buildCalc();
        const plan = () => { const p = zusammenPlan(); return { f: p.f, eng: p.engpass && p.engpass.name, z: Object.fromEntries(p.zugabe.map(z => [z.it.type || z.it.name, Math.round(z.kg * 10) / 10])), ord: p.zugabe.map(z => z.it.type || z.it.name), ord2: data.kuehe2.items.filter(i => i.kg > 0).map(i => i.type || i.name).filter(n => p.zugabe.some(z => (z.it.type || z.it.name) === n)), text: document.querySelector(".zusammen-karte").innerText }; };
        const a = plan();
        buildSettings(); a.knoepfe = [...document.querySelectorAll("#kuehe2-modus .zusammen-wahl button")].map(b => b.textContent);   // seit 10.12. in den Einstellungen
        document.querySelector("#kuehe2-modus .zusammen-voll").click();   // „passt so – 100 % Grundmischung“
        const v = plan(); v.zuViel = Object.fromEntries(zusammenPlan().zuViel.map(z => [z.it.type || z.it.name, Math.round(z.kg * 10) / 10]));
        const e2 = (() => { const p = zusammenPlan(); return Math.round(p.zeilen2.reduce((s, z) => s + z.ist + Math.max(0, z.diff), 0) * 10) / 10; })();
        v.knoepfe = [...document.querySelectorAll("#kuehe2-modus .zusammen-wahl button")].map(b => b.textContent);
        document.querySelector("#kuehe2-modus .zusammen-genau").click();
        v.zurueck = zusammenPlan().f; v.e2 = e2;
        data.kuehe2.items[0].kg = 21; data.kuehe2.items[6].name = "Mais"; delete data.kuehe2.items[6].type; data.kuehe2.items[6].kg = 6.5; buildCalc();   // Mais 21 + 6,5
        const b = plan();
        data.kuehe2.items[2].kg = 0; buildCalc();   // Schnitt 2 fehlt
        const c = plan();
        const o = JSON.parse(alt); data.kuehe = o.k; data.kuehe2 = o.k2; save(); buildCalc();
        return { a, b, c, v };
      });
      assert(Math.abs(r.a.f - 7 / 9) < 1e-9 && r.a.eng === "Schnitt 2", JSON.stringify(r.a));
      assert.deepStrictEqual(r.a.ord, r.a.ord2, "Dazumischen in der Reihenfolge von Gruppe 2");
      assert.deepStrictEqual(r.a.z, { Mais: 357.5, "Schnitt 5": 226.1, Stroh: 2.4, agf: 91.7, mlf: 165 });
      // seit 10.12. (Fritz): Wahl Genau/Voll in den Einstellungen, in der Karte nichts mehr zur Grundmischung
      assert(!r.a.text.includes("Vor dem Laden wählen") && !r.a.text.includes("Grundmischung"), r.a.text);
      assert.deepStrictEqual(r.a.knoepfe, ["✓ Genau nach Ration", "Volle Grundmischung"]);
      assert.deepStrictEqual(r.v.knoepfe, ["Genau nach Ration", "✓ Volle Grundmischung"]);
      assert(!r.a.text.includes("fehlt"), r.a.text);
      assert.deepStrictEqual(r.b.z, r.a.z, "doppeltes Mais-Feld nicht zusammengezählt");
      // „passt so“: volle Grundmischung, nur Mehrbedarf dazu; Schnitt 2 bekommt Gruppe 2 2 kg/Tier mehr (110 kg), wird so gespeichert
      assert.strictEqual(r.v.f, 1);
      assert.deepStrictEqual(r.v.z, { Mais: 27.5, "Schnitt 5": 55, agf: 55, mlf: 165 });
      assert.deepStrictEqual(r.v.zuViel, { "Schnitt 2": -110 });
      assert(!r.v.text.includes("Grundmischung (") && r.v.text.includes("mehr als Ration (passt so)") && r.v.text.includes("+110.0"), r.v.text);
      assert.strictEqual(r.v.e2, Math.round(55 * (53.2 + 0.5 + 1 + 1 + 3) * 10) / 10, "Gruppe 2 gespeichert");
      assert(Math.abs(r.v.zurueck - 7 / 9) < 1e-9, "genau rechnen");
      assert.strictEqual(r.c.f, 0);
      assert(r.c.text.includes("fehlt Schnitt 2 aus der Grundmischung"), r.c.text);
    });

    await pruefe("Kein zweites MLF-Feld in Gruppe 2: beim Umstellen wird getauscht statt doppelt angelegt; ein vorhandenes leeres zweites MLF-Feld wird ein normales Feld (Name MLF bleibt)", async () => {
      const r = await page.evaluate(() => {
        const alt = JSON.stringify({ k: data.kuehe, k2: data.kuehe2, n: globalCfg.mlfName, m: globalCfg.kuehe2Modus });
        globalCfg.mlfName = "Kraft";
        const it = (o) => Object.assign({ kg: 0 }, o);
        // 1) vorhandene Doppelung (wie auf dem Tablet 27.11.)
        data.kuehe2.items = [it({ name: "Stroh", kg: 0.2 }), it({ type: "agf", kg: 3 }), it({ type: "mlf" }), it({ type: "mlf", kg: 4 }), it({ name: "Mais", kg: 30 }), it({ type: "wasser", kg: 2 })];
        showTab("settings"); buildSettings();
        const t1 = data.kuehe2.items.map(i => i.type || i.name);
        // 2) Umstellen mit anderer Reihenfolge: MLF bei Kühe an Stelle 2, bei Gruppe 2 an Stelle 4
        kuehe2ModusSetzen("normal");
        data.kuehe.items = [it({ name: "Stroh", kg: 0.2 }), it({ type: "agf", kg: 3 }), it({ type: "mlf", kg: 1 }), it({ name: "Mais", kg: 23 }), it({ name: "Futter 5" }), it({ type: "wasser", kg: 2 })];
        data.kuehe2.items = [it({ name: "Stroh", kg: 0.2 }), it({ type: "agf", kg: 3 }), it({ name: "Futter 3" }), it({ name: "Mais", kg: 30 }), it({ type: "mlf", kg: 4 }), it({ type: "wasser", kg: 2 })];
        kuehe2ModusSetzen("zusammen"); zusammenAbgleich();   // Tausch-Logik direkt prüfen (Umstellen gleicht seit Fehler A nur noch beim allerersten Mal ab)
        const t2 = data.kuehe2.items.map(i => (i.type || i.name) + " " + i.kg);
        const o = JSON.parse(alt); data.kuehe = o.k; data.kuehe2 = o.k2; globalCfg.mlfName = o.n; kuehe2ModusSetzen(o.m); save();
        return { t1, t2 };
      });
      assert.deepStrictEqual(r.t1, ["Stroh", "agf", "Futter 3", "mlf", "Mais", "wasser"]);
      assert.deepStrictEqual(r.t2, ["Stroh 0.2", "agf 3", "mlf 1", "Mais 23", "Futter 3 0", "wasser 2"]);
    });

    await pruefe("„Anders abgeladen“ von gestern gilt heute nicht mehr (wieder wie geplant)", async () => {
      const r = await page.evaluate(() => {
        historyData = historyData.filter(h => h.datum !== getToday());
        data.kuehe2.zusRest = 1490; data.kuehe2.zusRestTag = "26.11.2000"; buildCalc();
        const gestern = zusammenPlan().echt;
        data.kuehe2.zusRestTag = undefined; buildCalc();
        const ohneTag = zusammenPlan().echt;
        data.kuehe2.zusRestTag = getToday(); buildCalc();
        const heute = zusammenPlan().echt;
        data.kuehe2.zusRest = null; data.kuehe2.zusRestTag = null; save(); buildCalc();
        return { gestern, ohneTag, heute };
      });
      assert.deepStrictEqual(r, { gestern: null, ohneTag: null, heute: 1490 });
    });

    await pruefe("Zurück auf „eigene Mischung“ → Rechner genau wie vorher; Gruppe 2 behält die übernommenen Werte zum Weiterbearbeiten", async () => {
      await page.evaluate(() => { kuehe2ModusSetzen("normal"); showTab("calc"); buildCalc(); });
      assert.strictEqual(await page.locator(".zusammen-karte").count(), 0);
      await page.evaluate(() => { showTab("settings"); buildSettings(); });
      assert.strictEqual(await page.locator(".zusammen-wie-kuehe").count(), 0, "graue Zeilen bei eigener Mischung");
    });

    await pruefe("Einzelkarten (Bullen, Trockensteher) bei „zusammen“: „kilo“ + Gesamt wie in der normalen App (die gemeinsame kilo-Eingabe für beide Gruppen gibt es nicht mehr, Wunsch Fritz 29.11.)", async () => {
      const alt = await page.evaluate(() => [data.kuehe.anz, data.kuehe2.anz, globalCfg.kuehe2Modus]);
      await page.evaluate(() => { kuehe2ModusSetzen("zusammen"); data.kuehe.anz = 40; data.kuehe2.anz = 60; showTab("calc"); buildCalc(); });
      // Einzelkarten (Bullen, Trockensteher): kilo + Gesamt wie in der normalen App
      for (const k of ["bullen", "trocken"]) {
        const altK = await page.evaluate(k => JSON.stringify(data[k]), k);
        await page.evaluate(k => { data[k].items.forEach((it, i) => it.kg = i === 0 ? 10 : 0); data[k].anz = 10; kiloMode[k] = true; buildCalc(); }, k);
        await page.click("#total-" + k); await page.fill("#edit-" + k, "150"); await page.press("#edit-" + k, "Enter");
        assert.strictEqual(await page.evaluate(k => data[k].anz, k), 15, k);
        await page.evaluate(([k, a]) => { kiloMode[k] = false; data[k] = JSON.parse(a); save(); buildCalc(); }, [k, altK]);
      }
      await page.evaluate(a => { data.kuehe.anz = a[0]; data.kuehe2.anz = a[1]; kuehe2ModusSetzen(a[2]); save(); }, alt);
    });

    await pruefe("Wasser steht bei Gruppe 2 immer zuletzt – auch wenn Kühe ein Futter haben, das Gruppe 2 fehlt, und anders abgeladen wurde", async () => {
      const r = await page.evaluate(() => {
        const alt = JSON.stringify([data.kuehe, data.kuehe2]);
        kuehe2ModusSetzen("zusammen");
        data.kuehe.items.find(i => i.type === "wasser").kg = 2; data.kuehe2.items.find(i => i.type === "wasser").kg = 2;
        data.kuehe2.items.forEach(i => { if (!i.type && i.name === "Stroh") i.kg = 0; });
        data.kuehe2.zusRest = 1500; data.kuehe2.zusRestTag = getToday();
        const p = zusammenPlan(), typen = p.zeilen2.map(z => z.it.type || z.it.name);
        [data.kuehe, data.kuehe2] = JSON.parse(alt); kuehe2ModusSetzen("normal"); save();
        return { typen, stroh: p.zeilen2.some(z => z.it.name === "Stroh" && z.ist > 0) };
      });
      assert(r.stroh, "Stroh (nur Kühe) steckt im Rest: " + r.typen.join(", "));
      assert.strictEqual(r.typen[r.typen.length - 1], "wasser", r.typen.join(", "));
    });

    await pruefe("Auftrag Salzfehler 29.11.: 33,6 / 55,3 Kühe → Faktor 0,5, Grundmischung 3198,16875 kg, Abladen 1754,424, Rest 1443,74475, alle Zugaben wie Tabelle, Salz 0,41475 dazu (angezeigt, gespeichert, Lager)", async () => {
      const r = await page.evaluate(() => {
        const alt = JSON.stringify([data.kuehe, data.kuehe2, lagerData]), altH = historyData.slice();
        kuehe2ModusSetzen("zusammen");
        const karte = (werte) => werte.map(([name, kg, type]) => type ? { name, kg, type } : { name, kg });
        data.kuehe.items = karte([["Stroh", 0.2], ["Schnitt 5", 13], ["Schnitt 2", 11], ["Ergänzer", 3, "agf"], ["Salz", 0.015], ["Mais", 23], ["Wasser", 2, "wasser"]]);
        data.kuehe2.items = karte([["Stroh", 0.2], ["Schnitt 5", 15], ["Schnitt 2", 5.5], ["Ergänzer", 3.25, "agf"], ["Kraft", 4, "mlf"], ["Salz", 0.015], ["Mais", 30], ["Wasser", 2, "wasser"]]);
        data.kuehe.anz = 33.6; data.kuehe2.anz = 55.3; data.kuehe2.zusVoll = null; data.kuehe2.zusRest = null; data.kuehe2.zusRestTag = null;
        const p = zusammenPlan();
        const zeilen = {}; p.zeilen2.forEach(z => { zeilen[z.it.type || z.it.name] = { ist: z.ist, soll: z.soll, diff: z.diff }; });
        showTab("calc"); buildCalc();
        const karteText = document.querySelector(".zusammen-karte").innerText;
        // Grenztests: echte Zugabe 0,1 / 0,4 kg und Rechenrest nahe null (über die Mais-Ration von Gruppe 2)
        const mais = data.kuehe2.items.find(i => i.name === "Mais"), maisIst = zeilen.Mais.ist, grenz = {};
        [["0.1", 0.1], ["0.4", 0.4], ["fastNull", 5e-7]].forEach(([k, plus]) => { mais.kg = (maisIst + plus) / 55.3; grenz[k] = zusammenPlan().zeilen2.find(z => z.it.name === "Mais").diff; });
        mais.kg = 30;
        // Speichern: History und Lager
        historyData = historyData.filter(h => h.datum !== getToday());
        const lagerVor = { agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand, wasser: lagerData.wasser.bestand };
        zusammenSpeichern();
        const heute = historyData.filter(h => h.datum === getToday()), e1 = heute.find(h => h.kategorie === "kuehe"), e2 = heute.find(h => h.kategorie === "kuehe2");
        const kg = (e, n) => (e.futter.find(f => f.name === n) || {}).kg;
        const erg = { f: p.f, portionen: p.G / p.proTier1, G: p.G, menge1: p.menge1, rest2: p.rest2, zeilen, karteText, grenz,
          h1Salz: kg(e1, "Salz"), h2Salz: kg(e2, "Salz"), h2Schnitt2: kg(e2, "Schnitt 2"), h2Mais: kg(e2, "Mais"),
          lagerAgf: lagerVor.agf - lagerData.agf.bestand, lagerMlf: lagerVor.mlf - lagerData.mlf.bestand, lagerWasser: lagerVor.wasser - lagerData.wasser.bestand,
          e1agf: e1.agf, e2agf: e2.agf, e2mlf: e2.mlf };
        const [k, k2, l] = JSON.parse(alt); data.kuehe = k; data.kuehe2 = k2; Object.assign(lagerData, l); historyData = altH;
        kuehe2ModusSetzen("normal"); save(); saveHistoryStorage(); saveLagerStorage();
        return erg;
      });
      const nah = (a, b, t, was) => assert(Math.abs(a - b) < 1e-6, `${t}: ${a} statt ${b}` + (was ? " " + was : ""));
      nah(r.f, 0.5, "Faktor"); nah(r.portionen, 61.25, "Portionen"); nah(r.G, 3198.16875, "Grundmischung");
      nah(r.menge1, 1754.424, "Abladen Stall 1"); nah(r.rest2, 1443.74475, "Rest im Wagen");
      const tabelle = { "Stroh": [5.53, 11.06, 5.53], "Schnitt 5": [359.45, 829.5, 470.05], "Schnitt 2": [304.15, 304.15, 0], "mlf": [0, 221.2, 221.2],
        "agf": [82.95, 179.725, 96.775], "Salz": [0.41475, 0.8295, 0.41475], "Mais": [635.95, 1659, 1023.05], "wasser": [55.3, 110.6, 55.3] };
      Object.entries(tabelle).forEach(([n, [ist, soll, diff]]) => { const z = r.zeilen[n]; assert(z, "Zeile fehlt: " + n); nah(z.ist, ist, n + " im Wagen"); nah(z.soll, soll, n + " Soll"); nah(z.diff, diff, n + " Zugabe"); });
      assert.strictEqual(r.zeilen["Schnitt 2"].diff, 0, "Schnitt 2: keine Zugabe");
      assert(/Salz\s+0\.4\s/.test(r.karteText), "Salz-Zugabe steht in der Karte: " + r.karteText.slice(0, 600));
      nah(r.grenz["0.1"], 0.1, "Grenztest 0,1 kg"); nah(r.grenz["0.4"], 0.4, "Grenztest 0,4 kg"); assert.strictEqual(r.grenz.fastNull, 0, "Rechenrest nahe null → 0");
      nah(r.h1Salz, 0.504, "History Stall 1 Salz"); nah(r.h2Salz, 0.8295, "History Gruppe 2 Salz"); nah(r.h2Salz / 55.3, 0.015, "Salz je Kuh Gruppe 2");
      nah(r.h2Schnitt2, 304.15, "History Gruppe 2 Schnitt 2"); nah(r.h2Mais, 1659, "History Gruppe 2 Mais");
      nah(r.lagerAgf, r.e1agf + r.e2agf, "Lager AGF = History"); nah(r.e1agf, 100.8, "AGF Stall 1"); nah(r.e2agf, 179.725, "AGF Gruppe 2");
      nah(r.lagerMlf, 221.2, "Lager MLF"); nah(r.e2mlf, 221.2, "MLF Gruppe 2"); nah(r.lagerWasser, 2 * 33.6 + 110.6, "Lager Wasser");
    });

    await pruefe("„Rest der Kühe-Mischung + Zugabe“ unverändert (eigene Karte mit Restmischung)", async () => {
      await page.evaluate(() => { kuehe2ModusSetzen("aufwerten"); showTab("calc"); buildCalc(); });
      assert.strictEqual(await page.locator(".zusammen-karte").count(), 0);
      assert((await page.locator("#calc .category", { has: page.locator(".cat-kuehe2") }).innerText()).includes("Restmischung vorhanden (kg)"));
      await page.evaluate(() => kuehe2ModusSetzen("normal"));
    });

    await pruefe("Ohne „zusammen“ ist der Rechner Zeichen für Zeichen wie vorher (Ausgangsstand)", async () => {
      await page.evaluate(() => { const k2 = data.kuehe2.items; k2.forEach(i => i.kg = 0); k2.find(i => i.type === "mlf").kg = 4; data.kuehe2.items.slice(0, 4).forEach((it, i) => { it.name = "Futter " + (i + 1); }); historyData = historyData.filter(h => h.datum !== getToday()); save(); showTab("calc"); buildCalc(); });
      // Einzige erlaubte Abweichung: Fressmenge war zwischendurch an → Karte „Restmischung Bullen“ heißt seitdem „Restmischung“ (restNameUmstellen, gewollt)
      const umbenannt = await page.evaluate(() => !!globalCfg.restNameGeprueft && globalCfg.restbullenName === "Restmischung");
      const erwartet = umbenannt ? vorher.split("Restmischung Bullen").join("Restmischung") : vorher;
      assert.strictEqual(await page.evaluate(() => document.getElementById("calc").innerHTML), erwartet);
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nZUSAMMEN-TEST ROT (${fehler} Fehler)` : "\nZUSAMMEN-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
