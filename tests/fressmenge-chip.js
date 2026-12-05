// Test Wunsch Fritz 05.12.2026: Rest-Vorschlag nicht doppelt. Statt Chip „Herdenmanager: 37 + 1 % Rest“ UND gelbem Kasten
// „💡 … Rest-Zuschlag 1 % → 4 %: 38,5 Tiere [übernehmen]“ steht nur noch EIN Chip „▲ Herdenmanager: 37 + 4 % Zuschlag – übernehmen“
// (hervorgehoben); antippen = Zuschlag + Tierzahl (wie früher „übernehmen“ im Kasten). Ohne Vorschlag Chip wie bisher (aktueller
// Zuschlag). „Rest“ heißt im Chip jetzt „Zuschlag“. Grenz-Zusatz bleibt rot am Chip. Spiegel: Chip sichtbar, gesperrt.
// Reiter „Fressmenge“ zeigt die Auswertung mit Begründung weiter.
// Neue Formel (Wunsch Fritz 05.12., „immer 4 % über“): neuer Zuschlag = jetziger + (Mitte Zielbereich − Rest vom Vortag), 0 … Obergrenze.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-chip.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const { lageAnlegen } = require("./bild-chip");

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
    return { chips: [...k.querySelectorAll(".zusammen-hm")].map(e => ({ t: e.textContent, an: !e.disabled, hell: e.classList.contains("fm-rest-chip") })),
             kaesten: k.querySelectorAll(".fm-vorschlag").length, text: k.querySelector(".cat-body").innerText };
  });

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await lageAnlegen(page);

    await pruefe("Zusammen-Karte (Lage wie Foto): je Gruppe EIN Chip mit dem neuen Zuschlag, kein gelber Kasten, keine Begründung", async () => {
      const r = await karte();
      assert.deepStrictEqual(r.chips, [
        { t: "▲ Herdenmanager: 37 + 2,9 % Zuschlag – übernehmen", an: true, hell: true },   // 1 + (4 − 2,1)
        { t: "▲ Herdenmanager: 55 + 7 % Zuschlag – übernehmen", an: true, hell: true }]);   // 4 + (4 − 1,0)
      assert.strictEqual(r.kaesten, 0, "gelber Kasten noch da");
      assert(!r.text.includes("Rest vom") && !r.text.includes("Rest-Zuschlag") && !r.text.includes("💡"), r.text);
      assert(r.text.includes("Kühe Stall 1: ") && !r.text.includes("Kühe Stall 1 :"), r.text);
    });

    await pruefe("Reiter „Fressmenge“: Auswertung mit Begründung „Rest vom …“ bleibt (Übernehmen dort ausgeblendet, Hinweis auf die Rechner-Karte)", async () => {
      const r = await page.evaluate(() => { fmBauen(); const b = document.querySelector('#fressmenge .fm-auswertung[data-gruppe="g1"]'); return { html: b.innerHTML, text: b.innerText }; });
      assert(r.html.includes("Rest vom") || r.html.includes("Rest von"), r.html.slice(0, 400));
      assert(r.text.includes("Rest-Vorschlag steht in der Rechner-Karte"), r.text);
    });

    await pruefe("Spiegel/„Tablet ansehen“: Chip zeigt die Empfehlung, ist aber gesperrt (ohne „– übernehmen“)", async () => {
      const r = await page.evaluate(() => { const nur = fmNurAnsehen; fmNurAnsehen = () => true; buildCalc();
        const k = document.querySelector(".zusammen-karte"), c = [...k.querySelectorAll(".fm-rest-chip")].map(e => ({ t: e.textContent, aus: e.disabled, klick: e.hasAttribute("onclick") }));
        fmNurAnsehen = nur; buildCalc(); return c; });
      assert.deepStrictEqual(r, [{ t: "▲ Herdenmanager: 37 + 2,9 % Zuschlag", aus: true, klick: false }, { t: "▲ Herdenmanager: 55 + 7 % Zuschlag", aus: true, klick: false }]);
    });

    await pruefe("Chip antippen = wie früher „übernehmen“: Zuschlag 1 → 2,9 %, Tierzahl 38,1, Protokoll; danach normaler Chip bzw. keiner", async () => {
      const vorher = await page.evaluate(() => (fmCfg.protokoll || []).length);
      await page.locator(".zusammen-karte .fm-rest-chip").first().click();
      const r = await page.evaluate(() => ({ z: fmCfg.gruppen.find(g => g.id === "g1").zuschlag, anz: data.kuehe.anz, p: fmCfg.protokoll.slice(-1)[0], n: fmCfg.protokoll.length }));
      assert.strictEqual(r.z, 2.9); assert.strictEqual(r.anz, 38.1);
      assert.strictEqual(r.n, vorher + 1); assert.strictEqual(r.p.art, "mehr"); assert.strictEqual(r.p.vorher, 1);
      const k = await karte();
      // Stall 1: kein Vorschlag mehr (sammelt neue Werte) und Tierzahl passt → kein Chip; Gruppe 2 weiter hervorgehoben
      assert.deepStrictEqual(k.chips, [{ t: "▲ Herdenmanager: 55 + 7 % Zuschlag – übernehmen", an: true, hell: true }]);
      await page.evaluate(() => { data.kuehe.anz = 30; save(); buildCalc(); });
      const k2 = await karte();
      assert.strictEqual(k2.chips[0].t, "Herdenmanager: 37 + 2,9 % Zuschlag – übernehmen");
      // Reiter „Fressmenge“: „sammelt neue Werte“, kein Übernehmen
      const t = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g1"); return fmBewertung(g, fmReihe(g)).text; });
      assert(t.startsWith("Rest-Zuschlag jetzt 2,9 % · sammelt neue Werte"), t); assert.strictEqual(k2.chips[0].hell, false);
    });

    await pruefe("Grenze: neuer Zuschlag über der Obergrenze → rot „– erst Ration prüfen“ direkt am Chip", async () => {
      const r = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g2"); g.zuschlag = 14; delete g.zuschlagSeit; buildCalc();
        const c = document.querySelector('.zusammen-karte .fm-rest-chip[onclick*="g2"]'), s = c && c.nextElementSibling;
        const aus = { chip: c && c.textContent, grenze: s && s.classList.contains("fm-grenze") ? s.textContent : null };
        g.zuschlag = 4; buildCalc(); return aus; });
      assert.strictEqual(r.chip, "▲ Herdenmanager: 55 + 15 % Zuschlag – übernehmen");   // 14 + 3 = 17 → höchstens 15
      assert.strictEqual(r.grenze, " – erst Ration prüfen");
    });

    await pruefe("Einzelkarte (getrennt mischen): Chip „▲ Herdenmanager: 55 Tiere + 7 % Zuschlag – übernehmen“ statt Zeile + Kasten", async () => {
      const r = await page.evaluate(() => { kuehe2ModusSetzen("normal"); data.kuehe2.collapsed = false; data.kuehe2.anz = 55; save(); buildCalc();
        const kopf = document.querySelector("#calc .cat-header.cat-kuehe2"), k = kopf.closest(".category");
        return { zeile: k.querySelector(".fm-hm-zeile").textContent, chips: k.querySelectorAll(".fm-rest-chip").length, kasten: k.querySelectorAll(".fm-vorschlag").length,
                 knoepfe: [...k.querySelectorAll(".fm-hm-zeile button")].map(b => b.textContent) }; });
      assert(r.zeile.startsWith("▲ Herdenmanager: 55 Tiere + 7 % Zuschlag – übernehmen"), r.zeile);
      assert.strictEqual(r.chips, 1); assert.strictEqual(r.kasten, 0);
      assert.deepStrictEqual(r.knoepfe, ["▲ Herdenmanager: 55 Tiere + 7 % Zuschlag – übernehmen"], "zweiter „übernehmen“-Knopf");
      await page.locator("#calc .fm-rest-chip").first().click();
      const n = await page.evaluate(() => ({ z: fmCfg.gruppen.find(g => g.id === "g2").zuschlag, anz: data.kuehe2.anz }));
      assert.deepStrictEqual(n, { z: 7, anz: 58.9 });
    });

    await pruefe("Formel mit Fritz' Beispielen: 4/2 → 6, 1/2,1 → 2,9, 4/1 → 7, 4/11 → 0, 10/1 → 13, 14/0 → 15 (+ „erst Ration prüfen“); Zuschlag über Grenze wird nicht weiter erhöht", async () => {
      const r = await page.evaluate(() => { const g = { id: "x", art: "rest" };
        const f = (z, q) => { g.zuschlag = z; const v = fmZuschlagVorschlag(g, q); return [v.neu, v.roh]; };
        return [f(4, 2), f(1, 2.1), f(1, 2.0562), f(4, 1), f(4, 11), f(10, 1), f(14, 0), f(16, 1), f(16, 10)]; });
      assert.deepStrictEqual(r, [[6, 6], [2.9, 2.9], [2.9, 2.9], [7, 7], [0, -3], [13, 13], [15, 18], [16, 19], [10, 10]]);
      const z = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g2"); g.zuschlag = 14; const v = fmZuschlagVorschlag(g, 0); const a = fmGrenzZusatz(g, fmReihe(g), v.roh, "mehr"); g.zuschlag = 4; return a; });
      assert.strictEqual(z, " – erst Ration prüfen");
    });

    await pruefe("Rest im Zielbereich (3–5 %) → kein Vorschlag; „Vorlage erhöhen/senken um“ ist aus Erweitert verschwunden, alter gespeicherter Wert stört nicht", async () => {
      const r = await page.evaluate(() => { const g = fmCfg.gruppen.find(x => x.id === "g2"); const alt = JSON.stringify(fmTage); delete g.zuschlagSeit; g.zuschlag = 4;
        Object.values(fmTage).forEach(t => { if (t.rest && "kuehe2" in t.rest) t.rest.kuehe2 = 2900 * 0.035; });
        fmCfg.werte = { ...(fmCfg.werte || {}), restSchritt: 6 };
        const b = fmBewertung(g, fmReihe(g)), v = fmVorschlagRest(g, "kuehe2");
        Object.keys(fmTage).forEach(k => delete fmTage[k]); Object.assign(fmTage, JSON.parse(alt));
        showTab("fressmenge"); fmEinrichtungZu = false; fmErweitertZu = false; fmErwOffen = "Reste und Mischen"; fmBauen();
        const erw = document.getElementById("fm-erweitert").innerText; delete fmCfg.werte.restSchritt; showTab("calc");
        return { art: b.art, text: b.text, v, feld: !!document.getElementById("fm-restSchritt"), erw }; });
      assert.strictEqual(r.art, "ok", r.text); assert.strictEqual(r.v, null); assert.strictEqual(r.feld, false);
      assert(!r.erw.includes("erhöhen/senken") && r.erw.includes("Mitte Zielbereich"), r.erw.slice(0, 300));
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
