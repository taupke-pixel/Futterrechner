// Test Wunsch Fritz 05.12.2026 – Chip an der Tierzahl (Kühe Stall 1 / Gruppe 2, zusammen und einzeln):
//  - Normalfall (kein Rest-Vorschlag, Feld = Herdenmanager × (1 + Zuschlag)): KEIN Chip.
//  - Rest-Vorschlag: nur die Änderung „▲ 2 % mehr – übernehmen“ / „▼ 3 % weniger – übernehmen“ (hervorgehoben);
//    antippen = Zuschlag setzen + Tierzahl (wie früher „übernehmen“ im gelben Kasten, den es nicht mehr gibt).
//  - Seit 10.12.: Herdenmanager-Teil nur, wenn sich die Herdenmanager-Zahl seit dem letzten Abstimmen geändert hat
//    („Herdenmanager: 1 Kuh mehr – übernehmen“); Feld ≠ Herdenmanager × Zuschlag allein zeigt nichts (siehe fressmenge-chip-rest.js).
//  - Obergrenze: „– erst Ration prüfen“ rot am Chip. Spiegel/„Tablet ansehen“: Chip sichtbar, gesperrt.
//  - Rechnung „immer 4 % über“: neuer Zuschlag = jetziger + (Mitte Zielbereich − Rest vom Vortag), 0 … Obergrenze.
//  - Reiter „Fressmenge“ zeigt die Auswertung mit Begründung weiter.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-chip.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const { lageAnlegen, FOTO, NORMAL } = require("./bild-chip");

const PORT = 5119;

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
  const karte = () => page.evaluate(() => {
    const k = document.querySelector(".zusammen-karte");
    return { chips: [...k.querySelectorAll(".zusammen-hm")].map(e => ({ t: e.textContent, hell: e.classList.contains("fm-rest-chip"), aus: e.disabled })),
             kaesten: k.querySelectorAll(".fm-vorschlag").length, text: k.querySelector(".cat-body").innerText };
  });

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");

    await pruefe("Lage wie Foto (Feld weicht vom Herdenmanager ab, beide mit Vorschlag): je Gruppe EIN Chip nur mit % „▲ 1,9 % mehr“ (10.12.), kein gelber Kasten", async () => {
      await lageAnlegen(page, FOTO);
      const r = await karte();
      assert.deepStrictEqual(r.chips, [
        { t: "▲ 1,9 % mehr – übernehmen", hell: true, aus: false },   // 1 + (4 − 2,1) = 2,9
        { t: "▲ 3 % mehr – übernehmen", hell: true, aus: false }]);   // 4 + (4 − 1,0) = 7
      assert.strictEqual(r.kaesten, 0, "gelber Kasten noch da");
      assert(!r.text.includes("Rest vom") && !r.text.includes("Rest-Zuschlag") && !r.text.includes("💡"), r.text);
      assert(r.text.includes("Kühe Stall 1: ") && !r.text.includes("Kühe Stall 1 :"), r.text);
    });

    await pruefe("Normalfall: Gruppe 2 (Rest 4 %, Feld = 55 × 1,04) ohne Chip; Stall 1 (Rest 2 %) nur „▲ 2 % mehr – übernehmen“", async () => {
      await lageAnlegen(page, NORMAL);
      const r = await karte();
      assert.deepStrictEqual(r.chips, [{ t: "▲ 2 % mehr – übernehmen", hell: true, aus: false }]);
      assert(!r.text.includes("Herdenmanager"), r.text);
    });

    await pruefe("Reiter „Fressmenge“: Auswertung mit „Rest vom …“ bleibt (Übernehmen dort ausgeblendet, Hinweis auf die Rechner-Karte)", async () => {
      const r = await page.evaluate(() => { fmBauen(); const b = document.querySelector('#fressmenge .fm-auswertung[data-gruppe="g1"]'); return { html: b.innerHTML, text: b.innerText }; });
      assert(r.html.includes("Rest vom") || r.html.includes("Rest von"), r.html.slice(0, 400));
      assert(r.html.includes("fressen alles auf · Fressmenge +2 %"), r.html.slice(0, 400));
      assert(r.text.includes("Rest-Vorschlag steht in der Rechner-Karte"), r.text);
    });

    await pruefe("Spiegel/„Tablet ansehen“: Chip sichtbar, gesperrt (ohne „– übernehmen“)", async () => {
      const r = await page.evaluate(() => { const nur = fmNurAnsehen; fmNurAnsehen = () => true; buildCalc();
        const c = [...document.querySelectorAll(".zusammen-karte .zusammen-hm")].map(e => ({ t: e.textContent, aus: e.disabled, klick: e.hasAttribute("onclick") }));
        fmNurAnsehen = nur; buildCalc(); return c; });
      assert.deepStrictEqual(r, [{ t: "▲ 2 % mehr", aus: true, klick: false }]);
    });

    await pruefe("Chip antippen: Zuschlag 4 → 6 %, Tierzahl 37 × 1,06 = 39,2, Protokoll; danach kein Chip, „schon erhöht auf 6 %“ (Rest vor der Änderung zählt mit dem alten Zuschlag, 17.12.)", async () => {
      const vorher = await page.evaluate(() => (fmCfg.protokoll || []).length);
      await page.locator(".zusammen-karte .fm-rest-chip").first().click();
      const r = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g1");
        return { z: g.zuschlag, anz: data.kuehe.anz, p: fmCfg.protokoll.slice(-1)[0], n: fmCfg.protokoll.length, t: fmBewertung(g, fmReihe(g)).text }; });
      assert.strictEqual(r.z, 6); assert.strictEqual(r.anz, 39.2);
      assert.strictEqual(r.n, vorher + 1); assert.strictEqual(r.p.art, "mehr"); assert.strictEqual(r.p.vorher, 4);
      assert(r.t.includes("(bei 4 %)") && r.t.endsWith(" · schon erhöht auf 6 %"), r.t);
      assert.deepStrictEqual((await karte()).chips, []);
    });

    await pruefe("Neue Herdenmanager-Zahl ohne Vorschlag: „Herdenmanager: 1 Kuh mehr – übernehmen“ (nicht hervorgehoben) → 38 × 1,06 = 40,3, danach kein Chip", async () => {
      await page.evaluate(() => { fmStall.eintraege.s1.anzahl = 38; fmStall.eintraege.s1.gruppen[0].anzahl = 38; buildCalc(); });
      assert.deepStrictEqual((await karte()).chips, [{ t: "Herdenmanager: 1 Kuh mehr – übernehmen", hell: false, aus: false }]);
      await page.locator(".zusammen-karte .zusammen-hm").first().click();
      assert.strictEqual(await page.evaluate(() => data.kuehe.anz), 40.3);
      assert.deepStrictEqual((await karte()).chips, []);
    });

    await pruefe("Grenze: Zuschlag 14 %, Rest 1 % → 17 → höchstens 15: „▲ 1 % mehr – übernehmen“ + rot „– erst Ration prüfen“", async () => {
      const r = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g2"); g.zuschlag = 14; delete g.zuschlagSeit; data.kuehe2.anz = 62.7;
        const alt = JSON.stringify(fmTage); Object.values(fmTage).forEach(t => { if (t.rest && "kuehe2" in t.rest) t.rest.kuehe2 = 29; });
        buildCalc();
        const c = document.querySelector('.zusammen-karte .fm-rest-chip[onclick*="g2"]'), s = c && c.nextElementSibling;
        const aus = { chip: c && c.textContent, grenze: s && s.classList.contains("fm-grenze") ? s.textContent : null };
        Object.keys(fmTage).forEach(k => delete fmTage[k]); Object.assign(fmTage, JSON.parse(alt)); g.zuschlag = 4; data.kuehe2.anz = 57.2; buildCalc(); return aus; });
      assert.strictEqual(r.chip, "▲ 1 % mehr – übernehmen");
      assert.strictEqual(r.grenze, " – erst Ration prüfen");
    });

    await pruefe("Formel mit Fritz' Beispielen: 4/2 → 6, 1/2,1 → 2,9, 4/1 → 7, 4/11 → 0, 10/1 → 13, 14/0 → 15 (+ „erst Ration prüfen“); Zuschlag über Grenze wird nicht weiter erhöht", async () => {
      const r = await page.evaluate(() => { const g = { id: "x", art: "rest" };
        const f = (z, q) => { g.zuschlag = z; const v = fmZuschlagVorschlag(g, q); return [v.neu, v.roh]; };
        return [f(4, 2), f(1, 2.1), f(1, 2.0562), f(4, 1), f(4, 11), f(10, 1), f(14, 0), f(16, 1), f(16, 10)]; });
      assert.deepStrictEqual(r, [[6, 6], [2.9, 2.9], [2.9, 2.9], [7, 7], [0, -3], [13, 13], [15, 18], [16, 19], [10, 10]]);
      const z = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g2"); g.zuschlag = 14; const v = fmZuschlagVorschlag(g, 0); const a = fmGrenzZusatz(g, fmReihe(g), v.roh, "mehr"); g.zuschlag = 4; return a; });
      assert.strictEqual(z, " – erst Ration prüfen");
    });

    await pruefe("Rest im Zielbereich (3–5 %) → kein Vorschlag; „Vorlage erhöhen/senken um“ und Erklärzeile sind aus Erweitert weg, alter gespeicherter Wert stört nicht", async () => {
      const r = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g2"); delete g.zuschlagSeit; g.zuschlag = 4;
        fmCfg.werte = { ...(fmCfg.werte || {}), restSchritt: 6 };
        const b = fmBewertung(g, fmReihe(g)), v = fmVorschlagRest(g, "kuehe2");
        showTab("fressmenge"); fmEinrichtungZu = false; fmErweitertZu = false; fmErwOffen = "Reste und Mischen"; fmBauen();
        const erw = document.getElementById("fm-erweitert").innerText; delete fmCfg.werte.restSchritt; showTab("calc");
        return { art: b.art, text: b.text, v, feld: !!document.getElementById("fm-restSchritt"), erw }; });
      assert.strictEqual(r.art, "ok", r.text); assert.strictEqual(r.v, null); assert.strictEqual(r.feld, false);
      assert(!r.erw.includes("erhöhen/senken") && !r.erw.includes("Mitte Zielbereich") && r.erw.includes("Zielbereich Restquote von"), r.erw.slice(0, 300));
    });

    await pruefe("Einzelkarten (getrennt mischen): Normalfall keine Zeile; Rest 1 % → „▲ 3 % mehr – übernehmen“ → 55 × 1,07 = 58,9", async () => {
      const r = await page.evaluate(() => { kuehe2ModusSetzen("normal"); data.kuehe2.collapsed = false; save(); buildCalc();
        const k = n => document.querySelector("#calc .cat-header.cat-" + n).closest(".category");
        const vorher = { k1: k("kuehe").querySelectorAll(".fm-hm-zeile").length, k2: k("kuehe2").querySelectorAll(".fm-hm-zeile").length };
        Object.values(fmTage).forEach(t => { if (t.rest && "kuehe2" in t.rest) t.rest.kuehe2 = 29; }); buildCalc();
        return { vorher, zeile: k("kuehe2").querySelector(".fm-hm-zeile").textContent, kasten: k("kuehe2").querySelectorAll(".fm-vorschlag").length,
                 knoepfe: [...k("kuehe2").querySelectorAll(".fm-hm-zeile button")].map(b => b.textContent) }; });
      assert.deepStrictEqual(r.vorher, { k1: 0, k2: 0 });
      assert.strictEqual(r.zeile, "▲ 3 % mehr – übernehmen"); assert.strictEqual(r.kasten, 0);
      assert.deepStrictEqual(r.knoepfe, ["▲ 3 % mehr – übernehmen"]);
      await page.locator("#calc .fm-rest-chip").first().click();
      const n = await page.evaluate(() => ({ z: fmCfg.gruppen.find(g => g.id === "g2").zuschlag, anz: data.kuehe2.anz, zeilen: document.querySelectorAll("#calc .fm-hm-zeile").length }));
      assert.deepStrictEqual(n, { z: 7, anz: 58.9, zeilen: 0 });
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
