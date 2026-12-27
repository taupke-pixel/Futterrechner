// Erklär-Video „Neu im Futterrechner“, Teil 1: Bilder aus der App aufnehmen (nur ausgedachte Beispieldaten, nur im Emulator).
// Ablauf in werkzeuge/video/ANLEITUNG.md. Ergebnis: tests/.tmp/video/*.png und szenen.json; daraus macht schneiden.js die Datei einfuehrung.mp4.
const path = require("path"), fs = require("fs"); const T = path.join(__dirname, "../../tests") + "/"; const { chromium } = require(T + "node_modules/playwright"); const { starteServer } = require(T + "server"), zugang = require(T + "zugang");
const ZIEL = T + ".tmp/video", PORT = Number(process.env.VIDEO_PORT || 5190); fs.rmSync(ZIEL, { recursive: true, force: true }); fs.mkdirSync(ZIEL, { recursive: true });
(async () => {
  const server = await starteServer(path.join(__dirname, "../.."), PORT), browser = await chromium.launch(), szenen = []; let kapitel = "", text = "", n = 0;
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 390, height: 640 }, deviceScaleFactor: 640 / 390 }), p = await context.newPage();
  p.on("dialog", d => d.accept().catch(() => {})); p.on("pageerror", e => console.log("SEITENFEHLER " + e.message));
  await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
  await zugang.vorbereiten(context, p, "emulator"); await context.addInitScript(() => { window.rechnerUebersichtTestAus = false; window.einstGruppenTestOffen = false; });
  const uhr = z => p.clock.setFixedTime(new Date(z));
  const sagen = (k, t) => { kapitel = k; text = t; };
  const bild = async (halten, sel, zeigen) => {   // sel = wird gleich angetippt, zeigen = Rahmen darum
    await p.waitForTimeout(450); let tipp = null, rahmen = null; if (zeigen) { const b = await p.locator(zeigen).first().boundingBox(); rahmen = [b.x, b.y, b.width, b.height]; }
    if (sel) { const l = p.locator(sel).first(); const b = await l.boundingBox(); if (!b) throw new Error("nicht da: " + sel); if (b.y < 0 || b.y + b.height > 640) throw new Error("nicht im Bild: " + sel + " " + JSON.stringify(b)); tipp = { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }
    const datei = String(++n).padStart(2, "0") + ".png"; await p.screenshot({ path: path.join(ZIEL, datei) }); szenen.push({ datei, kapitel, text, halten, tipp, rahmen });
  };
  const tippen = async (sel, halten = 1.3) => { await bild(halten, sel); await p.locator(sel).first().click(); };
  const hin = (sel, oben = 90) => p.evaluate(([s, o]) => { const e = document.querySelector(s); window.scrollTo(0, Math.max(0, e.getBoundingClientRect().top + scrollY - o)); }, [sel, oben]);
  const schreiben = async (sel, wert) => { const f = p.locator(sel).first(); await f.fill(""); for (const z of wert) { await f.press(z === "," ? "," : z); } };

  // --- Beispielbetrieb: 60 Kühe, Färsen, Restmischung; zwei Wochen History mit Uhrzeiten, Resten und Wetter ---
  await uhr("2026-12-16T10:05:00+01:00"); await p.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(p, "emulator"); await p.waitForFunction(() => cloud.aktiv && !fmSync.erst);
  sagen("Einschalten", "Einstellungen antippen, Fressmengen-Auswertung anhaken – fertig.");
  await p.evaluate(() => { showTab("settings"); window.scrollTo(0, 0); }); await tippen("#fm-haupt", 2.6);
  await p.evaluate(() => {
    fmWetterHolen = async () => {}; fmStallzahlenHolen = async () => {}; einfMerken("milch"); einfOffen = null; einfBauen();
    const g = (name, kg) => ({ name, kg }), w = kg => ({ type: "wasser", kg }), leer = n => Array.from({ length: n }, (_, i) => g("Futter " + (i + 9), 0));
    globalCfg.kategorienAus = ["kuehe2", "bullen", "trocken", "kaelber"]; globalCfg.kueheName = "Kühe"; globalCfg.agfName = "Kraftfutter"; globalCfg.mlfName = "Mineralfutter"; globalCfg.restQuellen = ["kuehe"]; saveGlobal();
    data.kuehe.items = [g("Maissilage", 22), g("Grassilage", 18), g("Stroh", 0.5), ...leer(5), { type: "agf", kg: 5 }, { type: "mlf", kg: 0.2 }, w(4)]; data.kuehe.anz = 62.4;
    data.faersen.items = [g("Grassilage", 15), g("Stroh", 2), ...leer(6), { type: "agf", kg: 0 }, { type: "mlf", kg: 0.1 }, w(0)]; data.faersen.anz = 25;
    restRation(); data.restRation.items = [g("Maissilage", 10), g("Stroh", 1), ...leer(6), { type: "agf", kg: 1 }, { type: "mlf", kg: 0 }, w(0)]; data.restbullen.anz = 20;
    fmCfg.eigeneStaelle = [{ id: "eigen_1", name: "Kuhstall", anzahl: 60, klasse: "laktierend" }]; fmGruppen(); const k = fmCfg.gruppen.find(x => x.karte === "kuehe"); k.staelle = ["eigen_1"]; k.zuschlag = 4; k.hmBasis = 60;
    fmCfg.komponenten = { Maissilage: [{ ab: "2026-11-05", ts: 35, nel: 2.3, rp: 28, nxp: 46, rnb: -3, ca: .6, p: .7, preis: 45, quelle: "von Hand" }], Grassilage: [{ ab: "2026-11-05", ts: 34, nel: 2.2, rp: 52, nxp: 48, rnb: .6, ca: 2, p: 1.2, preis: 42, quelle: "von Hand" }], Stroh: [{ ab: "2026-11-05", ts: 86, nel: 3, rp: 34, nxp: 70, rnb: -6, ca: 2.4, p: .8, preis: 120, quelle: "von Hand" }], agf: [{ ab: "2026-11-05", ts: 88, nel: 6.9, rp: 190, nxp: 165, rnb: 4, ca: 9, p: 5, preis: 310, quelle: "von Hand" }], mlf: [{ ab: "2026-11-05", ts: 95, nel: 0, rp: 0, nxp: 0, rnb: 0, ca: 180, p: 40, preis: 720, quelle: "von Hand" }] };
    historyData = []; const heute = new Date("2026-12-16T12:00:00"); let s = 7; const z = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (let i = 14; i >= 1; i--) {
      const d = new Date(heute); d.setDate(d.getDate() - i); const iso = fmIso(d), dt = d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }), ges = 62.4 * 49.7, rest = Math.round(ges * (3.2 + z() * 1.8 + (i === 6 ? 3 : 0)) / 100), uhrz = (h, m) => new Date(iso + "T" + h + ":" + String(m).padStart(2, "0") + ":00+01:00").toISOString();
      const m = 5 + Math.round(z() * 25); historyData.unshift({ id: "d" + i, datum: dt, kategorie: "kuehe", tiere: 62.4, gesamt: ges, agf: 300, mlf: 12, wasser: 240, futter: [{ name: "Maissilage", kg: 1320 }, { name: "Grassilage", kg: 1080 }, { name: "Stroh", kg: 30 }, { name: "Kraftfutter", kg: 300 }, { name: "Mineralfutter", kg: 12 }, { name: "Wasser", kg: 240 }], zeit: uhrz("10", m) });
      historyData.unshift({ id: "r" + i, datum: dt, kategorie: "restbullen", tiere: 20, gesamt: 240, agf: 20, mlf: 0, futter: [{ name: "Maissilage", kg: 200 }, { name: "Stroh", kg: 20 }, { name: "Kraftfutter", kg: 20 }], reste: { kuehe: rest }, zeit: uhrz("10", m + 20) });
      Object.assign(fmTag(iso), { rest: { kuehe: rest }, tiere: { [k.id]: { anzahl: 60 } }, wetter: { tmax: 4 + Math.round(z() * 8), rh: 85, regen: i % 5 === 0 ? 6 + Math.round(z() * 5) : z() < .3 ? 1.2 : 0 } });
    }
    Object.assign(fmTag("2026-12-16"), { wetter: { tmax: 7, rh: 85, regen: 0 } }); fmTageMerken(); fmSpeichern(); ["agf", "mlf", "wasser"].forEach(x => { lagerData[x].bestand = x === "wasser" ? 90000 : x === "agf" ? 14000 : 900; }); save(); saveHistoryStorage(); saveLagerStorage(); buildSettings(); ["kuehe", "faersen", "restbullen"].forEach(k => data[k].collapsed = true); showTab("calc"); buildCalc(); fmBauen(); window.scrollTo(0, 0);
  });
  await p.waitForTimeout(800); await bild(2.2);

  sagen("Rechner", "Karte antippen: Hinter jedem Futter stehen die Kilo für den Wagen."); await tippen("#calc .cat-header.cat-kuehe"); await bild(3);
  sagen("Rechner", "Nach dem Füttern „Speichern“ – der Haken zeigt: erledigt."); await hin("#total-kuehe", 430); await tippen("#calc .category:has(.cat-kuehe) .save-btn", 1.8); await p.evaluate(() => window.scrollTo(0, 0)); await bild(2.6);
  await uhr("2026-12-16T10:27:00+01:00"); await p.evaluate(() => { data.restbullen.rest = 110; save(); saveRestBullenHistory(); data.restbullen.rest = 0; save(); buildCalc(); });
  sagen("Uhrzeit", "Am nächsten Tag siehst du sofort, wann zuletzt gefüttert wurde."); await uhr("2026-12-17T09:50:00+01:00"); await p.evaluate(() => buildCalc()); await bild(4.8, null, "#calc .cat-kuehe .ru-zeit");

  sagen("Ration", "Futter und kg je Tier stehen unter Einstellungen › Rationen."); await tippen('.tab[onclick*="settings"]'); await p.evaluate(() => window.scrollTo(0, 0)); await bild(1.2);
  await p.evaluate(() => { if (einstGruppeZu("rationen")) einstGruppeUmklappen("rationen"); }); await p.waitForTimeout(300); await bild(1); await p.evaluate(() => { const e = [...document.querySelectorAll("#settings input")].find(x => x.value === "Maissilage"); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 170); }); await bild(3.2);

  await p.evaluate(() => { einstGruppeUmklappen("rationen"); showTab("calc"); data.kuehe.collapsed = true; data.restbullen.collapsed = false; buildCalc(); }); sagen("Reste", "Was die Kühe übrig lassen, trägst du bei der Restmischung ein."); await hin("#calc .cat-header.cat-restbullen", 95); await bild(1.4);
  await p.evaluate(() => { const f = document.querySelectorAll("#calc .category:has(.cat-restbullen) input[type=number]")[1]; f.id = "video-rest"; }); await bild(.7, "#video-rest"); await schreiben("#video-rest", "200"); await bild(1.2); await p.locator("#video-rest").blur(); await hin("#calc .cat-header.cat-restbullen", 95); await bild(2.2); await p.evaluate(() => window.scrollBy(0, 90)); await tippen("#calc .category:has(.cat-restbullen) .save-btn", 1);

  sagen("Fressmenge", "Hier siehst du, wie viel übrig bleibt – grün ist der gute Bereich."); await tippen('.tab[onclick*="fressmenge"]'); await p.evaluate(() => { fmOffen = fmGruppen().find(g => g.karte === "kuehe").id; fmBauen(); window.scrollTo(0, 0); }); { const normal = p.locator("button", { hasText: "Alles normal" }).first(); if (await normal.count()) await normal.click(); await p.waitForTimeout(500); } await p.waitForFunction(() => window.Chart && fmCharts.length > 0, null, { timeout: 20000 }); await p.waitForTimeout(900); await bild(1.2); await hin("#fm-chart-reste", 130); await bild(4);
  sagen("Vorschlag", "Bleibt zu viel oder zu wenig übrig, schlägt die App es vor. Antippen – fertig."); await p.evaluate(() => { showTab("calc"); ["restbullen", "faersen"].forEach(k => data[k].collapsed = true); data.kuehe.collapsed = false; buildCalc(); window.scrollTo(0, 0); }); await bild(1.6); await tippen("#calc .fm-rest-chip", 2); await bild(2.2);
  sagen("Regen", "Regnet es, rechnet die App nasses Futter ein und nimmt weniger Wasser."); await p.evaluate(() => { Object.assign(fmTag("2026-12-17"), { wetter: { tmax: 7, rh: 90, regen: 9 } }); buildCalc(); }); await bild(1.8); await tippen("#calc .fm-wetter-vorschlag button", 1.4); await bild(2.4);
  sagen("Futterwerte", "Das PDF vom Berater hochladen oder die Werte von Hand eintragen."); await p.evaluate(() => { showTab("fressmenge"); fmZu.futtermittel = false; fmBauen(); }); await hin("#fm-rationen", 100); await tippen("#fm-hand-knopf", 2.4); await p.waitForTimeout(300); await bild(3);
  await p.evaluate(() => { fmFutterHandZu(); showTab("calc"); data.kuehe.collapsed = true; buildCalc(); window.scrollTo(0, 0); }); sagen("Timer und Taschenrechner", "Der runde Knopf ist immer da, auch während du fütterst."); await tippen("#ts-knopf", 1.4); await bild(2.6); await p.evaluate(() => tsFensterZu());
  sagen("Gut lesbar", "„Aa“ macht die Schrift groß, der Mond macht es dunkel."); await tippen("#knopf-gross", 1.2); await bild(2); await tippen("#knopf-dunkel", 1); await bild(2.4); await p.evaluate(() => { ansichtGrossSetzen(false); ansichtDunkelSetzen(false); });
  sagen("Bullenmast", "Eigener Bereich mit eigenen Mischungen, eigener History und Bedarf nach Gewicht."); await p.evaluate(() => cloudSyncFertig()); const knopf = p.locator("button", { hasText: "Bullen" }).first(); await knopf.evaluate(e => { e.id = "video-bullen"; }); await bild(1.4, "#video-bullen");
  await Promise.all([p.waitForEvent("load", { timeout: 45000 }), knopf.click()]); await zugang.warteAufApp(p, "emulator", true); await p.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter); await p.evaluate(() => { data.kuehe.items[0] = { name: "Maissilage", kg: 14 }; data.kuehe.items[1] = { name: "Stroh", kg: 0.5 }; data.kuehe.anz = 40; data.kuehe.collapsed = false; save(); buildCalc(); window.scrollTo(0, 0); }); await bild(3);
  fs.writeFileSync(path.join(ZIEL, "szenen.json"), JSON.stringify(szenen, null, 1)); console.log("BILDER " + n); await browser.close(); server.close(); process.exit(0);
})().catch(e => { console.log("ABBRUCH " + e.stack); process.exit(1); });
