// Test Freigabe Fritz 03.12.2026: (2) Kasten „Ohne Nährwerte“, (3) „Ration neu rechnen“ – kleine Änderungen starten die Wartezeit
// nicht neu (Regen-Tag, Umbenennen, Stufenwechsel), (4) Obergrenzen Fressmenge/Rest-Zuschlag, (5) Futtermittel-Dialog mit NEL/XP/nXP.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-grenzen.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5098;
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
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(([h]) => {
      fmCfg.an = true;
      fmCfg.gruppen = [{ id: "g1", name: "Hochleistung", karte: "kuehe", art: "rest", staelle: ["s1"], auswerten: true }];
      fmCfg.komponenten = {
        Mais: [{ ab: "2026-11-05", ts: 35, nel: 2.3, rp: 28, nxp: 46, rnb: -3, ca: 0.6, p: 0.7, preis: 45 }],
        agf: [{ ab: "2026-11-05", ts: 89, nel: 6.9, rp: 287, nxp: 202, rnb: 14, ca: 21, p: 8, preis: 370 }],
        mlf: [{ ab: "2026-11-05", ts: 90, nel: 6.7, rp: 175, nxp: 182, rnb: -1.1, ca: 8.5, p: 5.4, preis: 300, pdfName: "GS MLF 184 Stabil" }]
      };
      data.kuehe.items.forEach(i => i.kg = 0); data.kuehe.items[0].name = "Mais"; data.kuehe.items[0].kg = 40; data.kuehe.items.find(i => i.type === "agf").kg = 4;
      historyData = h; delete fmCfg.rationStand; fmSpeichern();
    }, [[1, 2, 3, 4, 5, 6].flatMap(n => [
      { id: "v" + n, datum: tt(tagMinus(n)), kategorie: "kuehe", tiere: 40, gesamt: 2000, agf: 0, mlf: 0, futter: [] },
      { id: "r" + n, datum: tt(tagMinus(n - 1)), kategorie: "restbullen", tiere: 9, gesamt: 0, agf: 0, mlf: 0, futter: [] }])]);
    for (let n = 1; n <= 6; n++) await page.evaluate(d => { fmTag(d).rest = { kuehe: 80 }; fmTageMerken(); }, iso(tagMinus(n - 1)));

    // ---------- (3) Ration neu rechnen ----------
    const stand = () => page.evaluate(() => { fmRationStandPruefen(); return JSON.parse(JSON.stringify(fmCfg.rationStand.kuehe)); });
    await pruefe("(3) Alter Eintrag ohne Basis: aktuelle Ration wird Basis, Datum bleibt", async () => {
      await page.evaluate(() => { fmCfg.rationStand.kuehe = { sig: "ganz alt", datum: "2026-01-02" }; });
      const s = await stand();
      assert.strictEqual(s.datum, "2026-01-02"); assert.deepStrictEqual(s.basis.map(z => [z.typ, z.name, z.kg]), [["futter", "Mais", 40], ["agf", null, 4]]);
    });
    await pruefe("(3) Regen-Tag (+10 % Mais = 8 % der TM) und Rücknahme am nächsten Tag: kein Neustart", async () => {
      const s = await page.evaluate(() => {
        const it = data.kuehe.items, i = it.findIndex(x => x.name === "Mais");
        fmCfg.tagesZuschlag = { datum: fmIso(new Date()), art: "regen", prozent: 10, karten: { kuehe: [{ i, typ: null, name: "Mais", vorher: 40, nachher: 44, p: 10 }] } };
        it[i].kg = 44; fmRationStandPruefen(); const heute = fmCfg.rationStand.kuehe.datum;
        delete fmCfg.tagesZuschlag; it[i].kg = 40; fmRationStandPruefen();
        return [heute, fmCfg.rationStand.kuehe.datum];
      });
      assert.deepStrictEqual(s, ["2026-01-02", "2026-01-02"]);
    });
    await pruefe("(3) Umbenennen ohne Mengenänderung: kein Neustart, Basis zieht den neuen Namen mit", async () => {
      let s = await page.evaluate(() => { data.kuehe.items[0].name = "Maissilage"; fmRationStandPruefen(); return JSON.parse(JSON.stringify(fmCfg.rationStand.kuehe)); });
      assert.strictEqual(s.datum, "2026-01-02"); assert.strictEqual(s.basis[0].name, "Maissilage");
      s = await page.evaluate(() => { data.kuehe.items[0].name = "Mais"; fmRationStandPruefen(); return JSON.parse(JSON.stringify(fmCfg.rationStand.kuehe)); });
      assert.strictEqual(s.datum, "2026-01-02"); assert.strictEqual(s.basis[0].name, "Mais");
    });
    await pruefe("(3) Stufenwechsel 3 × 2 % der TM: Schritt 1 und 2 ohne Neustart, beim dritten (6 %) Neustart", async () => {
      // TM 40 × 0,35 + 4 × 0,89 = 17,56 kg; 2 % = 0,351 kg TM = 1,01 kg Mais
      const d = [];
      for (let n = 1; n <= 3; n++) d.push(await page.evaluate(n => { data.kuehe.items[0].kg = 40 + n * 1.01; fmRationStandPruefen(); return fmCfg.rationStand.kuehe.datum; }, n));
      const heute = await page.evaluate(() => fmIso(new Date()));
      assert.deepStrictEqual(d, ["2026-01-02", "2026-01-02", heute]);
      const s = await stand(); nah(s.basis[0].kg, 43.03, 1e-9, "neue Basis");
    });
    await pruefe("(3) Große Änderung (≥ 5 %) startet sofort neu; „kleine Änderung“ 0 = jede Änderung wie früher", async () => {
      let d = await page.evaluate(() => { fmCfg.rationStand.kuehe.datum = "2026-01-03"; data.kuehe.items.find(i => i.type === "agf").kg = 6; fmRationStandPruefen(); return fmCfg.rationStand.kuehe.datum; });
      assert.notStrictEqual(d, "2026-01-03");
      d = await page.evaluate(() => { fmCfg.werte.kleineAenderung = 0; fmCfg.rationStand.kuehe.datum = "2026-01-03"; data.kuehe.items[0].kg += 0.01; fmRationStandPruefen(); const x = fmCfg.rationStand.kuehe.datum; delete fmCfg.werte.kleineAenderung; return x; });
      assert.notStrictEqual(d, "2026-01-03");
      await page.evaluate(() => { data.kuehe.items[0].kg = 40; data.kuehe.items.find(i => i.type === "agf").kg = 4; fmRationStandPruefen(); fmCfg.rationStand.kuehe.datum = "2026-01-02"; fmSpeichern(); });
    });

    // ---------- (4) Obergrenzen ----------
    await pruefe("(4) Standard 3,8 % (24,7 kg TM): keine Meldung bei 19,2 kg TM; Grenze 2,5 % → Meldung, „erledigt“ blendet aus", async () => {
      const g = await page.evaluate(() => { data.kuehe.items[0].kg = 40; data.kuehe.items.find(i => i.type === "agf").kg = 4; return fmGrenzen(fmCfg.gruppen[0], fmReihe(fmCfg.gruppen[0])); });
      nah(g.max, 24.7, 1e-9, "Grenze"); nah(g.tm, 48 * 17.56 / 44, 1e-9, "gefressen kg TM"); assert.strictEqual(g.tmHoch, false);
      await page.evaluate(() => { fmCfg.werte.tmMaxLg = 2.5; fmCfg.erledigt = {}; showTab("fressmenge"); fmSpeichern(); });
      const m = await page.evaluate(() => fmMeldungen(fmCfg.gruppen[0], fmReihe(fmCfg.gruppen[0])).map(x => x.text));
      assert(m.includes("⚠ Fressmenge hoch: 19,2 kg TM je Kuh (über 2,5 % von 650 kg = 16,3 kg TM)"), m.join(" | "));
      const l = page.locator('.fm-auswertung[data-gruppe="g1"] .fm-meldung', { hasText: "Fressmenge hoch" });
      assert.strictEqual(await l.count(), 1); await l.locator("button").click();
      assert.strictEqual(await page.locator('.fm-auswertung[data-gruppe="g1"] .fm-meldung', { hasText: "Fressmenge hoch" }).count(), 0);
    });
    await pruefe("(4) Rest-Zuschlag 16 % > 15 %: Meldung, kein weiteres Erhöhen; 14 % + Vorschlag über 15 % → 15 % mit „erst Ration prüfen“ in Zielzeile und am Chip", async () => {
      const r = await page.evaluate(() => {
        const g = fmCfg.gruppen[0]; fmCfg.erledigt = {}; delete fmCfg.werte.tmMaxLg;
        [1, 2, 3, 4, 5, 6].forEach(n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n + 1); fmTag(fmIso(d)).rest = { kuehe: 20 }; }); fmTageMerken();
        const nur = fmNurAnsehen; fmNurAnsehen = () => false;
        const vorher = JSON.stringify(fmVorschlagRest(g, "kuehe")), htmlVorher = fmRestChipHtml(g, "kuehe", 40, "x");
        g.zuschlag = 16; fmSpeichern();
        const v16 = fmVorschlagRest(g, "kuehe"), text16 = document.querySelector('.fm-auswertung[data-gruppe="g1"] .fm-text').textContent, m = fmMeldungen(g, fmReihe(g)).map(x => x.text);
        g.zuschlag = 14; fmSpeichern();
        const v = fmVorschlagRest(g, "kuehe"), html = fmRestChipHtml(g, "kuehe", 40, "x");
        fmNurAnsehen = nur; fmBauen();
        const text = document.querySelector('.fm-auswertung[data-gruppe="g1"] .fm-text').textContent; g.zuschlag = 16;
        return { vorher, htmlVorher, v, html, v16, text16, text, m };
      });
      assert(r.m.includes("⚠ Rest-Zuschlag über 15 % (jetzt 16 %) – erst Ration prüfen"), r.m.join(" | "));
      assert.strictEqual(r.v16, null); assert(!r.text16.includes("→ Rest-Zuschlag"), r.text16);
      assert(r.text.includes("→ Rest-Zuschlag 15 % – erst Ration prüfen"), r.text);
      assert(r.html.includes(">▲ 1 % mehr – übernehmen") && r.html.includes("erst Ration prüfen") && !r.htmlVorher.includes("erst Ration prüfen"), r.html);
      assert.strictEqual(r.v.neu, 15); assert(r.v.roh > 15, JSON.stringify(r.v));
      // Vorschlag „weniger“ (Rest 10 %) bei überschrittener Grenze: kein Zusatz (weniger hilft ja)
      const w = await page.evaluate(() => { fmCfg.werte.tmMaxLg = 2.5; [1, 2, 3, 4, 5, 6].forEach(n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n + 1); fmTag(fmIso(d)).rest = { kuehe: 200 }; }); fmTageMerken(); fmBauen();
        const t = document.querySelector('.fm-auswertung[data-gruppe="g1"] .fm-text').textContent; delete fmCfg.werte.tmMaxLg; return t; });
      assert(/Fressmenge −\d/.test(w) && w.includes("→ Rest-Zuschlag") && !w.includes("erst Ration prüfen"), w);
      await page.evaluate(() => { fmCfg.gruppen[0].zuschlag = 4; [1, 2, 3, 4, 5, 6].forEach(n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n + 1); fmTag(fmIso(d)).rest = { kuehe: 80 }; }); fmTageMerken(); fmSpeichern(); });
    });
    await pruefe("Neue Werte unter Erweitert (Gruppen) und als w_* im Abgleich aufs zweite Gerät", async () => {
      const r = await page.evaluate(() => { fmCfg.werte.tmMaxLg = 3.5; fmCfg.werte.zuschlagMax = 12; fmCfg.werte.kleineAenderung = 4;
        const t = fmTeile(fmCfg); const x = { t: [t.w_tmMaxLg, t.w_zuschlagMax, t.w_kleineAenderung], g: ["tmMaxLg", "zuschlagMax", "kleineAenderung"].map(fmErwGruppeVon),
          ist: ["tmMaxLg", "zuschlagMax", "kleineAenderung"].map(fmIstWertTeil.bind(null)).length };
        ["tmMaxLg", "zuschlagMax", "kleineAenderung"].forEach(k => delete fmCfg.werte[k]); fmSpeichern(); return x; });
      assert.deepStrictEqual(r.t, ["3.5", "12", "4"]);
      assert.deepStrictEqual(r.g, ["Ration und Milch", "Reste und Mischen", "Feineinstellungen Rechnung"]);   // seit 04.12. („Für Berater“ → „Feineinstellungen Rechnung“)
      assert(await page.evaluate(() => ["w_tmMaxLg", "w_zuschlagMax", "w_kleineAenderung"].every(fmIstWertTeil)));
    });

    // ---------- (2) Kasten „Ohne Nährwerte“ ----------
    await pruefe("(2) Kasten oben: Trockensteher „Trans 100“, Kälber „Glycerin“ (Leerzeichen am Ende weg); Wasser/Salz nicht; ausgeschaltete Karte nicht", async () => {
      const r = await page.evaluate(() => {
        globalCfg.kategorienAus = []; globalCfg.trockenName = "Trockensteher"; globalCfg.kaelberName = "Kälber";
        const t0 = data.trocken.items, t = t0.filter(i => !i.type); t0.forEach(i => i.kg = 0); t[0].name = "Mais"; t[0].kg = 16; t[1].name = "Trans 100"; t[1].kg = 0.09; t[2].name = "Salz"; t[2].kg = 0.02; t0.find(i => i.type === "wasser").kg = 2;
        const k = data.kaelber.items.filter(i => !i.type); data.kaelber.items.forEach(i => i.kg = 0); k[0].name = "Mais"; k[0].kg = 2; k[1].name = "Glycerin "; k[1].kg = 1.25;
        showTab("fressmenge"); fmBauen();
        const b = document.getElementById("fm-ohne-werte"); const text = b ? b.innerText : "";
        globalCfg.kategorienAus = ["kaelber"]; fmBauen(); const b2 = document.getElementById("fm-ohne-werte");
        return { text, text2: b2 ? b2.innerText : "", html: b ? b.innerHTML : "" };
      });
      assert(r.text.includes("Ohne Nährwerte") && r.text.includes("Trockensteher: Trans 100") && r.text.includes("Kälber: Glycerin") && !r.html.includes("Glycerin ,") && !r.html.includes("Glycerin </b>"), r.text);
      assert(!/Salz|Wasser\b:/.test(r.text) && r.text.includes("welches Futter gemeint ist, oder die Werte dort eintragen"), r.text);
      assert(r.text2.includes("Trans 100") && !r.text2.includes("Glycerin"), r.text2);
      const weg = await page.evaluate(() => { fmCfg.komponenten["Trans 100"] = [{ ab: "2026-11-05", ts: 98, nel: 0, rp: 0, nxp: 0, rnb: 0, ca: 6, p: 0, preis: 446 }]; fmBauen(); return !document.getElementById("fm-ohne-werte"); });
      assert(weg, "Kasten bleibt, obwohl alle Werte da sind");
    });

    // ---------- (5) Futtermittel-Dialog ----------
    const dialog = (schl, antworten) => page.evaluate(({ schl, antworten }) => {
      const fragen = [], hinweise = [], p0 = window.prompt, a0 = window.alert;
      window.prompt = (t, v) => { fragen.push(t + "=" + v); if (!antworten.length) return v; const a = antworten.shift(); return a === "§" ? v : a; }; window.alert = t => hinweise.push(t);
      try { fmFutterAendern(schl); } finally { window.prompt = p0; window.alert = a0; }
      return { fragen, hinweise, liste: JSON.parse(JSON.stringify(fmCfg.komponenten[schl])) };
    }, { schl, antworten });
    await pruefe("(5) MLF: fragt Preis, TS, NEL, XP, nXP (vorbelegt, kein Name); alles bestätigt → kein neuer Eintrag", async () => {
      const r = await dialog("mlf", []);
      assert.deepStrictEqual(r.fragen.map(f => f.split(":")[1].split("=")[0].trim() + "=" + f.split("=")[1]),
        ["Preis in € je t=300", "Trockensubstanz in %=90", "Energie in MJ NEL je kg Frischmasse=6,7", "Rohprotein (XP) in g je kg Frischmasse=175", "nXP in g je kg Frischmasse=182"]);
      assert.strictEqual(r.liste.length, 1);
    });
    await pruefe("(5) NEL 7,0 eingeben → neuer Eintrag „von Hand“ mit NEL 7, XP/nXP/TS/Preis unverändert", async () => {
      const r = await dialog("mlf", ["§", "§", "7,0"]);
      const x = r.liste[r.liste.length - 1];
      assert.strictEqual(r.liste.length, 2); assert.strictEqual(x.quelle, "von Hand");
      assert.deepStrictEqual([x.nel, x.rp, x.nxp, x.ts, x.preis, x.ca], [7, 175, 182, 90, 300, 8.5]);
    });
    await pruefe("(5) TS geändert, NEL nicht → bisherige Umrechnung; XP neu → eigener Wert", async () => {
      const r = await dialog("mlf", ["§", "88", "§", "180"]);
      const x = r.liste[r.liste.length - 1];
      nah(x.nel, 7 * 88 / 90, 1e-12, "NEL umgerechnet"); assert.strictEqual(x.rp, 180); nah(x.nxp, 182 * 88 / 90, 1e-12, "nXP umgerechnet"); nah(x.ca, 8.5 * 88 / 90, 1e-12, "Ca umgerechnet");
    });
    await pruefe("(5) Unplausibel (NEL 12) → Hinweis, nichts gespeichert; Abbrechen bei nXP → nichts gespeichert", async () => {
      let r = await dialog("mlf", ["§", "§", "12"]);
      assert(r.hinweise[0].includes("NEL (0–10 MJ je kg FM)") && r.liste.length === 3, JSON.stringify(r.hinweise));
      r = await dialog("mlf", ["310", "§", "§", "§", null]);
      assert.strictEqual(r.liste.length, 3);
    });

    assert(!meldungen.some(m => m.startsWith("SEITENFEHLER")), meldungen.filter(m => m.startsWith("SEITENFEHLER")).join(" | "));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.message); }
  await browser.close(); server.close();
  console.log(fehler ? `FRESSMENGE-GRENZEN ROT (${fehler})` : "FRESSMENGE-GRENZEN GRÜN");
  process.exit(fehler ? 1 : 0);
}
main();
