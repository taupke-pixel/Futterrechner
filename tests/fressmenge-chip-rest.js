// Test Wunsch Fritz 10.12.2026 – Chip an der Tierzahl bei Kuhgruppen mit Resten (Kühe Stall 1 / Stall 2, zusammen und einzeln):
//  - Feld ≠ Herdenmanager × (1 + Zuschlag) allein zeigt NICHTS (Fritz hatte 62,9 statt 59,4 eingetragen → irreführender Chip).
//  - Rest-Vorschlag → nur „▼ 2,8 % weniger – übernehmen“.
//  - Herdenmanager-Teil nur, wenn sich die Herdenmanager-Zahl seit dem letzten Abstimmen (g.hmBasis) geändert hat:
//    „Herdenmanager: 2 Kühe mehr – übernehmen“ → neue Zahl × (1 + Zuschlag); beides: „▼ Herdenmanager: 1 Kuh mehr, 2,8 % weniger – übernehmen“.
//  - Tierzahl von Hand = neuer Zuschlag (55 Kühe, 62,9 → 14,4 %), Basis = jetzige Herdenmanager-Zahl, kein Chip.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-chip-rest.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const { lageAnlegen } = require("./bild-chip");

const PORT = 5123;
// Lage wie Fritz' Tablet 10.12.: Stall 1 37 Kühe, Zuschlag 8 %, Rest 6,8 %, Feld 40; Stall 2 55 Kühe, Zuschlag 8 %, Rest 3,3 %, Feld 62,9
const FRITZ = { hm1: 37, hm2: 55, z1: 8, z2: 8, q1: 6.8, q2: 3.3, anz1: 40, anz2: 62.9 };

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
  const chips = () => page.evaluate(() => [...document.querySelectorAll(".zusammen-karte .zusammen-hm")].map(e => e.textContent));
  const gruppe = id => page.evaluate(id => { const g = fmCfg.gruppen.find(x => x.id === id); return { z: g.zuschlag, basis: g.hmBasis, anz: data[g.karte].anz }; }, id);
  const hmSetzen = (s, n) => page.evaluate(([s, n]) => { fmStall.eintraege[s].anzahl = n; fmStall.eintraege[s].gruppen[0].anzahl = n; buildCalc(); }, [s, n]);

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");

    await pruefe("Erster Start: Feld 62,9 ≠ 55 × 1,08 = 59,4 → Zuschlag still 14,4 % (von Hand gesetzte Zahl), Basis 55, KEIN Chip", async () => {
      await lageAnlegen(page, { ...FRITZ, q1: 4 });
      assert.deepStrictEqual(await chips(), []);
      assert.deepStrictEqual(await gruppe("g2"), { z: 14.4, basis: 55, anz: 62.9 });
      assert.strictEqual((await gruppe("g1")).basis, 37); assert.strictEqual((await gruppe("g1")).z, 8);
      // für die folgenden Fälle: Zuschlag zurück auf 8 % (Basis steht, also keine Übernahme mehr)
      await page.evaluate(() => { fmCfg.gruppen.find(x => x.id === "g2").zuschlag = 8; buildCalc(); });
      assert.deepStrictEqual(await gruppe("g2"), { z: 8, basis: 55, anz: 62.9 });
      assert.deepStrictEqual(await chips(), []);
    });

    await pruefe("Lage wie Fritz' Tablet: Stall 1 nur „▼ 2,8 % weniger – übernehmen“, Stall 2 nichts", async () => {
      await lageAnlegen(page, FRITZ);
      assert.deepStrictEqual(await chips(), ["▼ 2,8 % weniger – übernehmen"]);
      assert.strictEqual((await gruppe("g2")).z, 14.4);   // erster Start: 62,9 von Hand → 14,4 %
      await page.evaluate(() => { fmCfg.gruppen.find(x => x.id === "g2").zuschlag = 8; buildCalc(); });   // weiter mit 8 % (Basis steht)
    });

    await pruefe("%-Chip antippen: Zuschlag 8 → 5,2 %, Tierzahl 37 × 1,052 = 38,9, Basis 37; danach kein Chip", async () => {
      await page.locator(".zusammen-karte .fm-rest-chip").first().click();
      assert.deepStrictEqual(await gruppe("g1"), { z: 5.2, basis: 37, anz: 38.9 });
      assert.deepStrictEqual(await chips(), []);
    });

    await pruefe("Herdenmanager 55 → 57: „Herdenmanager: 2 Kühe mehr – übernehmen“ (nicht hervorgehoben); 56: „1 Kuh mehr“; 53: „2 Kühe weniger“", async () => {
      await hmSetzen("s2", 56); assert.deepStrictEqual(await chips(), ["Herdenmanager: 1 Kuh mehr – übernehmen"]);
      await hmSetzen("s2", 53); assert.deepStrictEqual(await chips(), ["Herdenmanager: 2 Kühe weniger – übernehmen"]);
      await hmSetzen("s2", 57); assert.deepStrictEqual(await chips(), ["Herdenmanager: 2 Kühe mehr – übernehmen"]);
      assert.strictEqual(await page.locator(".zusammen-karte .zusammen-hm.fm-rest-chip").count(), 0);
    });

    await pruefe("Herdenmanager-Chip antippen: Tierzahl 57 × 1,08 = 61,6, Basis 57, Zuschlag bleibt; danach kein Chip", async () => {
      await page.locator(".zusammen-karte .zusammen-hm").first().click();
      assert.deepStrictEqual(await gruppe("g2"), { z: 8, basis: 57, anz: 61.6 });
      assert.deepStrictEqual(await chips(), []);
    });

    // Seit 10.12. (Fritz, „echte Tierzahl + %“): im Feld steht die echte Tierzahl; eintippen = neue echte Zahl, Zuschlag bleibt
    await pruefe("Tierzahl von Hand (zusammen-Karte): 55 eintippen → echte Zahl 55, Tiere 55 × 1,08 = 59,4, Zuschlag bleibt 8 %, kein Protokoll, Feld 55 + „+8 %“, kein Chip", async () => {
      await hmSetzen("s2", 55);
      assert.deepStrictEqual(await chips(), ["Herdenmanager: 2 Kühe weniger – übernehmen"]);
      const n = await page.evaluate(() => (fmCfg.protokoll || []).length);
      const feld = page.locator(".zusammen-karte .zusammen-anz2");
      assert.strictEqual(await feld.inputValue(), "57");
      await feld.fill("55"); await feld.evaluate(e => e.blur()); await page.waitForTimeout(300);
      assert.deepStrictEqual(await gruppe("g2"), { z: 8, basis: 55, anz: 59.4 });
      const r = await page.evaluate(() => ({ n: fmCfg.protokoll.length, feld: document.querySelector(".zusammen-anz2").value,
        pill: [...document.querySelectorAll(".zusammen-karte .fm-prozent")].map(e => e.textContent) }));
      assert.deepStrictEqual(r, { n, feld: "55", pill: ["+5,2 %", "+8 %"] });
      assert.deepStrictEqual(await chips(), []);
    });

    await pruefe("Tierzahl von Hand: weniger als Herdenmanager → echte Zahl 50, Zuschlag bleibt, Chip „5 Kühe mehr“; gleiche Zahl → nichts geändert", async () => {
      const feld = page.locator(".zusammen-karte .zusammen-anz2");
      await feld.fill("50"); await feld.evaluate(e => e.blur()); await page.waitForTimeout(300);
      assert.deepStrictEqual(await gruppe("g2"), { z: 8, basis: 50, anz: 54 });
      assert.deepStrictEqual(await chips(), ["Herdenmanager: 5 Kühe mehr – übernehmen"]);
      const n = await page.evaluate(() => fmCfg.protokoll.length);
      await feld.fill("50"); await feld.evaluate(e => e.blur()); await page.waitForTimeout(300);
      assert.deepStrictEqual(await gruppe("g2"), { z: 8, basis: 50, anz: 54 });
      assert.strictEqual(await page.evaluate(() => fmCfg.protokoll.length), n);
    });

    await pruefe("Beides: Herdenmanager 37 → 38 und Rest 6,8 % → „▼ Herdenmanager: 1 Kuh mehr, 2,8 % weniger – übernehmen“ → 38 × 1,052 = 40, Basis 38", async () => {
      await lageAnlegen(page, { ...FRITZ, hm1: 38, b1: 37 });
      assert.deepStrictEqual(await chips(), ["▼ Herdenmanager: 1 Kuh mehr, 2,8 % weniger – übernehmen"]);
      await page.locator(".zusammen-karte .fm-rest-chip").first().click();
      assert.deepStrictEqual(await gruppe("g1"), { z: 5.2, basis: 38, anz: 40 });
      assert.deepStrictEqual(await chips(), []);
    });

    await pruefe("Einzelkarten (getrennt): Feld 62,9 allein kein Chip; Tiere von Hand bei Gruppe 2 (normal und „aufwerten“) = echte Zahl, Zuschlag bleibt 14,4 %; kilo-Gesamt und Zielgewicht → Zuschlag", async () => {
      await lageAnlegen(page, FRITZ);
      const r = await page.evaluate(() => { kuehe2ModusSetzen("normal"); data.kuehe2.collapsed = false; save(); buildCalc();
        const k = n => document.querySelector("#calc .cat-header.cat-" + n).closest(".category");
        return { k1: [...k("kuehe").querySelectorAll(".fm-hm-zeile")].map(e => e.textContent), k2: k("kuehe2").querySelectorAll(".fm-hm-zeile").length }; });
      assert.deepStrictEqual(r, { k1: ["▼ 2,8 % weniger – übernehmen"], k2: 0 });
      const feld = page.locator('#calc .category:not(.zusammen-karte) .cat-header.cat-kuehe2 ~ .cat-body .fm-tiere-feld');
      assert.strictEqual(await feld.inputValue(), "55");
      await feld.fill("60"); await feld.evaluate(e => e.blur()); await page.waitForTimeout(300);
      assert.deepStrictEqual(await gruppe("g2"), { z: 14.4, basis: 60, anz: 68.6 });
      // Gruppe 2 „aufwerten“: Feld übernimmt die Zahl erst in onblur
      await page.evaluate(() => { kuehe2ModusSetzen("aufwerten"); data.kuehe2.collapsed = false; save(); buildCalc(); });
      const feld2 = page.locator('#calc .cat-header.cat-kuehe2 ~ .cat-body .fm-tiere-feld');
      assert.strictEqual(await feld2.inputValue(), "60");
      await feld2.fill("55"); await feld2.evaluate(e => e.blur()); await page.waitForTimeout(300);
      assert.deepStrictEqual(await gruppe("g2"), { z: 14.4, basis: 55, anz: 62.9 });
      assert(await page.evaluate(() => Math.abs(data.kuehe2.ziel - 62.9 * data.kuehe2.items.reduce((s, i) => s + (i.kg > 0 ? i.kg : 0), 0)) < 0.01), "Zielgewicht = Tiere × Ration");
      await page.evaluate(() => { kuehe2ModusSetzen("normal"); save(); buildCalc(); });
      assert.strictEqual(await feld.inputValue(), "55");
      assert.strictEqual(await page.evaluate(() => document.querySelector("#calc .cat-header.cat-kuehe2").closest(".category").querySelectorAll(".fm-hm-zeile").length), 0);
      // kilo-Gesamtgewicht (Stall 1) und Zielgewicht (Gruppe 2) zählen wie die Tierzahl (Fritz 10.12.)
      const pro1 = await page.evaluate(() => { [data.kuehe, data.kuehe2].forEach(c => { if (!(c.items.reduce((s, i) => s + i.kg, 0) > 0)) c.items[0].kg = 50; }); kiloMode.kuehe = true; buildCalc(); return data.kuehe.items.reduce((s, i) => s + i.kg, 0); });
      assert(pro1 > 0, "Stall 1 ohne Ration");
      await page.locator("#total-kuehe").click();
      const ed = page.locator("#total-kuehe input"); await ed.fill((pro1 * 42).toFixed(1)); await ed.evaluate(e => e.blur()); await page.waitForTimeout(300);
      const g1 = await gruppe("g1"); assert.deepStrictEqual(g1, { z: 13.5, basis: 37, anz: 42 });
      await page.evaluate(() => { kiloMode.kuehe = false; buildCalc(); });
      const pro2 = await page.evaluate(() => { kuehe2ModusSetzen("aufwerten"); data.kuehe2.collapsed = false; save(); buildCalc(); return 0; }) + await page.evaluate(() => data.kuehe2.items.reduce((s, i) => s + (i.kg > 0 ? i.kg : 0), 0));
      const ziel = page.locator('#calc input[oninput*="data.kuehe2.ziel=zahlKg(this.value)"]');
      if (pro2 > 0 && await ziel.count()) {
        await ziel.fill((pro2 * 58).toFixed(1)); await ziel.evaluate(e => e.blur()); await page.waitForTimeout(300);
        assert.deepStrictEqual(await gruppe("g2"), { z: 5.5, basis: 55, anz: 58 });
      } else console.log("   (Zielgewicht-Feld nicht in dieser Lage)");
      await page.evaluate(() => { kuehe2ModusSetzen("zusammen"); save(); buildCalc(); });
    });

    await pruefe("Spiegel: Basis fehlt → wird nicht geschrieben, kein Chip; Eingabe von Hand ändert keinen Zuschlag", async () => {
      await lageAnlegen(page, { ...FRITZ, q1: 4 });
      const r = await page.evaluate(() => { const nur = fmNurAnsehen; fmNurAnsehen = () => true;
        fmCfg.gruppen.forEach(g => delete g.hmBasis); buildCalc();
        const aus = { chips: document.querySelectorAll(".zusammen-karte .zusammen-hm").length, basis: fmCfg.gruppen.map(g => g.hmBasis) };
        data.kuehe2.anz = 70; fmTierzahlHand("kuehe2"); aus.z = fmCfg.gruppen[1].zuschlag;
        fmNurAnsehen = nur; data.kuehe2.anz = 62.9; buildCalc(); return aus; });
      assert.deepStrictEqual(r, { chips: 0, basis: [undefined, undefined], z: 14.4 });   // 14,4 vom ersten Start vor dem Spiegel
    });

    await pruefe("Geteilte Einstellungen: hmBasis muss eine Zahl ≥ 0 sein (sonst bleibt der Gerätestand)", async () => {
      const r = await page.evaluate(() => [fmTeilOk("gruppen", [{ id: "g1", hmBasis: 37 }]), fmTeilOk("gruppen", [{ id: "g1" }]),
        fmTeilOk("gruppen", [{ id: "g1", hmBasis: "37" }]), fmTeilOk("gruppen", [{ id: "g1", hmBasis: -1 }])]);
      assert.deepStrictEqual(r, [true, true, false, false]);
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
