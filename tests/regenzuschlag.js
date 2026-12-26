// Test Paket 6 (Fritz 25.12.2026): Regenzuschlag je Silage frei einstellbar (Start 0,5 %, −/+, Schnellwahl mit eigenen Werten, einzeln
// abschaltbar, kg immer sichtbar), Umstellen auf „von der App vorschlagen lassen“ wie bisher, einstellbare Grenzwerte.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/regenzuschlag.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5137;
const BILDER = path.join(__dirname, ".tmp", "bilder");

async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 24).join("\n   ")); }
  };
  const meldungen = [];
  const geraet = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 360, height: 780 } });
    await context.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    return page;
  };
  const page = await geraet();
  const kg = k => page.evaluate(k => data[k].items.map(x => x.kg), k);
  const kasten = k => page.evaluate(k => { const h = document.querySelector(`#calc .cat-header.cat-${k}`), e = h && h.closest(".category").querySelector(".fm-wetter-vorschlag"); return e ? e.innerText.replace(/\s+/g, " ").trim() : null; }, k);
  const knopf = (k, text) => page.evaluate(([k, text]) => { fmWetterZuletzt2 = 0; const b = [...document.querySelector(`#calc .cat-header.cat-${k}`).closest(".category").querySelectorAll(".fm-wetter-vorschlag button")].find(b => b.textContent.startsWith(text)); if (!b) throw new Error("Knopf fehlt: " + text); b.click(); }, [k, text]);
  const karte = name => page.locator(`#rz-inhalt .rz-karte[data-name="${name}"]`);
  const auf = () => page.evaluate(() => rzOeffnen());
  const cfg = () => page.evaluate(() => fmCfg.regenZuschlag || null);
  const letzte = () => meldungen[meldungen.length - 1];

  try {
    await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv);

    await pruefe("Fressmenge aus: keine Gruppe „Regenzuschlag“, kein Regen-Kasten", async () => {
      await page.evaluate(() => {
        fmWetterHolen = async () => { }; fmStallzahlenHolen = async () => { };
        const g = (name, kg) => ({ name, kg }), w = kg => ({ type: "wasser", kg });
        data.kuehe.items = [g("Grassilage", 14), g("Maissilage", 18), g("Stroh", 0.5), w(3)]; data.kuehe.anz = 57;
        data.faersen.items = [g("Grassilage", 10), g("Stroh", 1), w(0)]; data.faersen.anz = 20;
        data.bullen.items = [g("Stroh", 1), w(0)]; data.bullen.anz = 0; data.trocken.anz = 0; data.kaelber.anz = 0;
        data.kuehe.collapsed = false; save();
        const h = fmIso(new Date()); fmTag(h).wetter = { tmax: 9, rh: 85, regen: 6.5 }; fmTag(fmTagPlus(h, -1)).wetter = { tmax: 9, rh: 85, regen: 0 };
        buildCalc(); buildSettings(); showTab("settings");
      });
      assert.strictEqual(await page.locator("#rz-kopf, #rz-inhalt, .fm-wetter-vorschlag").count(), 0);
    });

    await pruefe("Fressmenge an: Start 0,5 % je Silage, kg-Anzeige, Vorschlag im Rechner", async () => {
      await page.evaluate(() => { fmHauptschalter(true); einfOffen = null; einfMerken("milch"); fmCfg.gruppen = []; ["kuehe", "faersen"].forEach(k => { data[k].collapsed = false; }); showTab("calc"); buildCalc(); });
      assert.strictEqual(await kasten("kuehe"), "💧 Regen heute 6,5 mm +9,1 kg Grassilage +0,5 % (+4 kg), Maissilage +0,5 % (+5,1 kg), Wasser −9,1 kg übernehmen (alle Karten) Prozent ändern");
      await auf();
      assert.deepStrictEqual(await page.locator("#rz-inhalt .rz-karte[data-name] b").allInnerTexts(), ["Grassilage", "Maissilage"]);
      assert.strictEqual(await karte("Grassilage").locator(".rz-kg").innerText(), "+5 kg bei 77 Tieren");
      assert.strictEqual(await karte("Maissilage").locator(".rz-kg").innerText(), "+5,1 kg bei 57 Tieren");
      assert.strictEqual(await karte("Maissilage").locator(".rz-wert input").inputValue(), "0,5");
      assert(/Grassilage 0,5 %, Maissilage 0,5 %/.test(await page.locator("#rz-kopf").innerText()));
      assert.strictEqual(await cfg(), null, "Startwert darf nichts speichern");
      await page.screenshot({ path: path.join(BILDER, "regen-1-einstellungen.png") });
    });

    await pruefe("Plus/Minus in 0,5er-Schritten, Schnellwahl, freie Eingabe; je Silage getrennt", async () => {
      await karte("Grassilage").locator('button[aria-label="mehr"]').click();
      await karte("Grassilage").locator('button[aria-label="mehr"]').click();
      assert.strictEqual(await karte("Grassilage").locator(".rz-wert input").inputValue(), "1,5");
      await karte("Grassilage").locator('button[aria-label="weniger"]').click();
      assert.deepStrictEqual(await cfg(), { f: { Grassilage: { p: 1 } } });
      await karte("Maissilage").locator(".rz-schnell button", { hasText: "5 %" }).nth(1).click();
      assert.strictEqual(await karte("Maissilage").locator(".rz-schnell button.an").innerText(), "5 %");
      await karte("Grassilage").locator(".rz-wert input").fill("7,3"); await karte("Grassilage").locator(".rz-wert input").blur();
      assert.deepStrictEqual(await cfg(), { f: { Grassilage: { p: 7.3 }, Maissilage: { p: 5 } } });
      assert.strictEqual(await karte("Maissilage").locator(".rz-kg").innerText(), "+51 kg bei 57 Tieren");
      for (let i = 0; i < 20; i++) await karte("Grassilage").locator('button[aria-label="weniger"]').click();
      assert.strictEqual(await karte("Grassilage").locator(".rz-wert input").inputValue(), "0", "nie unter 0");
    });

    await pruefe("Unsinnige Werte werden abgefangen (Meldung, alter Wert bleibt)", async () => {
      const f = karte("Maissilage").locator(".rz-wert input");
      for (const falsch of ["-3", "31", "abc", "", "500"]) {
        const n = meldungen.length; await f.fill(falsch); await f.blur();
        assert.strictEqual(meldungen.length, n + 1, falsch); assert(/0 bis 30 %/.test(letzte()), letzte());
        assert.strictEqual(await f.inputValue(), "5");
      }
      await page.evaluate(() => { fmCfg.regenZuschlag = { f: { Grassilage: { p: "viel" }, Maissilage: 7 }, schnell: [1, "x"], lernen: "ja" }; });
      assert.deepStrictEqual(await page.evaluate(() => [rzProzent("Grassilage"), rzProzent("Maissilage"), rzSchnell(), rzLernen(), rzProzent("constructor")]), [0.5, 0.5, [0.5, 2, 5, 10], false, 0.5]);
      await page.evaluate(() => { delete fmCfg.regenZuschlag; fmSpeichern(); buildCalc(); });
    });

    await pruefe("Übernehmen: Silage nach Prozentwert erhöht, Wasser gekürzt, alle Karten; danach Prozent ändern rechnet die Mengen für heute neu", async () => {
      await page.evaluate(() => { rzFuer("Grassilage", { p: 5 }); rzFuer("Maissilage", { p: 10 }); showTab("calc"); });
      await page.screenshot({ path: path.join(BILDER, "regen-2-rechner.png") });
      await knopf("kuehe", "übernehmen");
      assert.deepStrictEqual([await kg("kuehe"), await kg("faersen")], [[14.7, 19.8, 0.5, 0.5], [10.5, 1, 0]]);
      assert(/^💧 Regen-Anpassung heute \+143 kg rückgängig alle rückgängig Prozent ändern$/.test(await kasten("kuehe")), await kasten("kuehe"));
      await page.screenshot({ path: path.join(BILDER, "regen-3-uebernommen.png") });
      await auf();
      assert.strictEqual(await karte("Maissilage").locator(".rz-kg").innerText(), "+103 kg bei 57 Tieren", "kg von der normalen Menge aus");
      await karte("Maissilage").locator(".rz-wert input").fill("4"); await karte("Maissilage").locator(".rz-wert input").blur();
      assert.deepStrictEqual([await kg("kuehe"), await kg("faersen")], [[14.7, 18.72, 0.5, 1.58], [10.5, 1, 0]]);
      await karte("Grassilage").locator(".rz-schalter input").uncheck();
      assert.deepStrictEqual([await kg("kuehe"), await kg("faersen")], [[14, 18.72, 0.5, 2.28], [10, 1, 0]]);
      assert.strictEqual(await karte("Grassilage").locator(".rz-klein").innerText(), "kein Zuschlag");
      await karte("Grassilage").locator(".rz-schalter input").check();
      assert.deepStrictEqual(await kg("kuehe"), [14.7, 18.72, 0.5, 1.58], "wieder an: alter Prozentwert noch da");
    });

    await pruefe("„rückgängig“ je Karte, „alle rückgängig“, Doppeltipp auf „übernehmen“ nimmt nichts zurück", async () => {
      await page.evaluate(() => showTab("calc"));
      await knopf("faersen", "rückgängig"); assert.deepStrictEqual([await kg("kuehe"), await kg("faersen")], [[14.7, 18.72, 0.5, 1.58], [10, 1, 0]]);
      await knopf("faersen", "übernehmen");
      await knopf("kuehe", "alle rückgängig"); assert.deepStrictEqual([await kg("kuehe"), await kg("faersen")], [[14, 18, 0.5, 3], [10, 1, 0]]);
      await page.evaluate(() => { fmWetterZuletzt2 = 0; const b = () => document.querySelector("#calc .cat-header.cat-kuehe").closest(".category").querySelector(".fm-wetter-vorschlag button"); b().click(); b().click(); });
      assert.deepStrictEqual(await kg("kuehe"), [14.7, 18.72, 0.5, 1.58]);
    });

    await pruefe("Am nächsten Tag gelten wieder die normalen Mengen; eingestellte Prozentwerte bleiben", async () => {
      await page.waitForFunction(() => !!fmSync.stand && !!fmSync.vomServer && cloud.vomServer.futter, null, { timeout: 60000 });
      await page.evaluate(() => { fmCfg.tagesZuschlag.datum = "2000-01-01"; buildCalc(); });
      assert.deepStrictEqual([await kg("kuehe"), await kg("faersen")], [[14, 18, 0.5, 3], [10, 1, 0]]);
      assert.deepStrictEqual(await cfg(), { f: { Grassilage: { p: 5 }, Maissilage: { p: 4 } } });
    });

    await pruefe("Eigene Schnellwahl, anderes Futter dazu, Regenmenge ab der es gilt", async () => {
      await auf();
      await page.locator(".rz-link", { hasText: "Schnellwahl" }).click();
      await page.locator(".rz-eigene input").nth(1).fill("3"); await page.locator(".rz-eigene input").nth(1).blur();
      await page.locator(".rz-eigene input").nth(3).fill("99"); await page.locator(".rz-eigene input").nth(3).blur(); assert(/0 bis 30/.test(letzte()));
      await page.locator(".rz-fertig").click();
      assert.deepStrictEqual(await karte("Maissilage").locator(".rz-schnell button").allInnerTexts(), ["0,5 %", "3 %", "5 %", "10 %"]);
      await page.locator(".rz-dazu").selectOption("Stroh"); assert.strictEqual(await karte("Stroh").count(), 1);
      await page.evaluate(() => { fmCfg.draussen = ""; fmSpeichern(); });
      await page.locator(".rz-mm input").fill("8"); await page.locator(".rz-mm input").blur();
      assert.strictEqual(await page.evaluate(() => fmWert("regenMm")), 8); assert.strictEqual(await kasten("kuehe"), null, "6,5 mm unter 8 mm");
      await page.locator(".rz-mm input").fill("3"); await page.locator(".rz-mm input").blur(); assert.notStrictEqual(await kasten("kuehe"), null);
    });

    await pruefe("Zweites Gerät bekommt dieselben Prozentwerte", async () => {
      await page.evaluate(() => cloudSyncFertig());
      const B = await geraet(), uid = await zugang.warteAufUid(B);
      await zugang.geraetEintragenOeffentlich(await page.evaluate(() => betriebId), uid, "Gerät B");
      await B.reload(); await B.waitForFunction(() => typeof cloud !== "undefined" && cloud.aktiv && fmAn() && rzProzent("Maissilage") === 4, null, { timeout: 60000 });
      assert.deepStrictEqual(await B.evaluate(() => fmCfg.regenZuschlag), await cfg());
      await B.context().close();
    });

    await pruefe("Von der App vorschlagen lassen: gelernte Werte wie bisher; wieder aus → eigene Werte noch da", async () => {
      await page.evaluate(() => { fmCfg.regenLernen = { proben: ["01", "02", "03", "04", "05"].map(d => ({ d: "2026-11-" + d, p: 6, mm: 6.5, nass: 1, f: { Grassilage: 8, Maissilage: 3 } })) }; });
      await auf(); await page.locator('#rz-inhalt input[aria-label="Von der App vorschlagen lassen"]').check();
      assert.strictEqual(await page.locator("#rz-inhalt .rz-karte[data-name]").count(), 0);
      assert(/gelernt/.test(await page.locator("#rz-inhalt").innerText()));
      assert(/Grassilage \+8 % .*Maissilage \+3 %/.test(await kasten("kuehe")), await kasten("kuehe"));
      await page.evaluate(() => { fmCfg.regenLernen.proben.length = 2; buildCalc(); });
      assert.strictEqual(await kasten("kuehe"), null); assert.strictEqual(await page.locator("#calc .fm-regen-waage").count() > 0, true, "Lernzeile fehlt");
      await page.locator('#rz-inhalt input[aria-label="Von der App vorschlagen lassen"]').uncheck();
      assert.strictEqual(await page.locator("#calc .fm-regen-waage").count(), 0);
      assert(/Grassilage \+5 % .*Maissilage \+4 %/.test(await kasten("kuehe")), await kasten("kuehe"));
      await page.evaluate(() => { delete fmCfg.regenLernen; });
    });

    await pruefe("Zwei Gruppen zusammen mischen: angezeigte kg = was auf dem Wagen wirklich dazukommt", async () => {
      const r = await page.evaluate(() => {
        kuehe2ModusSetzen("zusammen"); const g = (name, kg) => ({ name, kg });
        data.kuehe2.items = [g("Grassilage", 7), g("Maissilage", 9), g("Stroh", 0.25), { type: "wasser", kg: 1.5 }]; data.kuehe2.anz = 30; buildCalc();
        const sum = () => { const p = zusammenPlan(); return p.grund.filter(x => /silage/.test(x.it.name || "")).reduce((s, x) => s + x.kg, 0); }, vorher = sum();
        const text = document.querySelector("#calc .cat-header.cat-kuehe").closest(".category").querySelector(".fm-wetter-vorschlag b").textContent;
        fmWetterUebernehmen("kuehe"); const mehr = sum() - vorher; fmWetterZuletzt2 = 0; fmWetterZurueckAlle(); kuehe2ModusSetzen("normal"); data.kuehe2.anz = 0; buildCalc();
        return { text, mehr };
      });
      assert(Math.abs(parseFloat(r.text.replace("+", "").replace(",", ".")) - r.mehr) <= 1, JSON.stringify(r));
    });

    await pruefe("R13: Zwei Gruppen zusammen mischen: angezeigte Wasser-Kürzung = Wasser, das auf dem Wagen wirklich wegfällt (beide Gruppen)", async () => {
      const r = await page.evaluate(() => {
        const merk = JSON.stringify(data.kuehe), rz = JSON.stringify(fmCfg.regenZuschlag || null), g = (name, kg) => ({ name, kg }), aus = [];
        kuehe2ModusSetzen("zusammen"); ["Grassilage", "Maissilage"].forEach(n => rzFuer(n, { p: 5 }));
        // [Wasser Gruppe 1, Wasser Gruppe 2]: genug Wasser · reicht nur bei Gruppe 1 · nur Gruppe 2 hat Wasser · nur Gruppe 1 hat Wasser
        for (const [w1, w2] of [[3, 3], [3, 0.3], [0, 3], [3, 0]]) {
          data.kuehe.anz = 34; data.kuehe2.anz = 58;
          data.kuehe.items = [g("Grassilage", 12), g("Maissilage", 28), { type: "wasser", kg: w1 }]; data.kuehe2.items = [g("Grassilage", 13), g("Maissilage", 26), g("Stroh", 0.5), { type: "wasser", kg: w2 }]; buildCalc();
          const wasser = () => { const p = zusammenPlan(); return [...p.grund, ...p.zugabe].filter(x => x.it.type === "wasser").reduce((s, x) => s + x.kg, 0); }, vorher = wasser();
          const text = document.querySelector("#calc .cat-header.cat-kuehe").closest(".category").querySelector(".fm-wetter-vorschlag .rz-klein").textContent, m = text.match(/−([0-9]+(,[0-9]+)?) kg/), stand = JSON.stringify([data.kuehe, data.kuehe2, fmCfg]); fmWagenZusammen(fmWetterVorschlag()); fmWagenZusammen(null); const unveraendert = stand === JSON.stringify([data.kuehe, data.kuehe2, fmCfg]);
          fmWetterZuletzt2 = 0; fmWetterUebernehmen("kuehe"); const weg = vorher - wasser(); fmWetterZuletzt2 = 0; fmWetterZurueckAlle();
          aus.push({ w1, w2, unveraendert, zeigt: m ? parseFloat(m[1].replace(",", ".")) : 0, weg: Math.round(weg * 100) / 100 });
        }
        kuehe2ModusSetzen("normal"); data.kuehe2.anz = 0; data.kuehe = JSON.parse(merk); if (rz === "null") delete fmCfg.regenZuschlag; else fmCfg.regenZuschlag = JSON.parse(rz); fmSpeichern(); save(); buildCalc();
        return aus;
      });
      console.log("   " + r.map(x => `${x.w1}/${x.w2}: zeigt −${x.zeigt}, wirklich −${x.weg}`).join(" · "));
      r.forEach(x => { assert(x.unveraendert, "Anzeige hat Daten verändert " + JSON.stringify(x)); assert(x.weg > 0, JSON.stringify(x)); assert(Math.abs(x.zeigt - x.weg) <= 1, JSON.stringify(x)); });
    });

    await pruefe("Nasse Reste am Tag nach dem Regen rechnen mit dem eingestellten Prozentwert", async () => {
      const r = await page.evaluate(() => { const h = fmIso(new Date()), g = fmTagPlus(h, -1); fmTag(g).wetter.regen = 9; const an = [fmRegenProzentAm(g, "Grassilage"), fmRegenProzentAm(g, "Maissilage")]; rzFuer("Grassilage", { aus: true }); const aus = fmRegenProzentAm(g, "Grassilage"); rzFuer("Grassilage", { aus: undefined }); fmTag(g).wetter.regen = 0; return { an, aus, trocken: fmRegenProzentAm(g, "Grassilage") }; });
      assert.deepStrictEqual(r, { an: [5, 4], aus: 0, trocken: 0 });
    });

    await pruefe("„Standard wiederherstellen“ mit Rückfrage; Umbenanntes und Fremdes stört nicht", async () => {
      await auf(); await page.locator("#rz-inhalt .rz-link", { hasText: "Standard" }).click();
      assert(/auf Standard zurücksetzen/.test(letzte())); assert.strictEqual(await cfg(), null);
      assert.strictEqual(await karte("Maissilage").locator(".rz-wert input").inputValue(), "0,5");
    });

    await pruefe("Alle bisher festen Grenzen einstellbar, jede steht in einer Gruppe; Standard = bisheriger Wert", async () => {
      const r = await page.evaluate(() => ({ std: ["hitzeThi", "regenMax", "wochenendMin", "futterzeitAbw", "futterzeitHinweis", "futterzeitMin", "futterzeitMax", "futterzeitZahl", "futterzeitLetzte", "lernfrageZahl", "aenderungMarke", "nahTage", "bmWiegenMin", "bmWiegenMax"].map(fmWert),
        ohne: FM_WERTE.map(w => w[0]).filter(k => !FM_ERW_GRUPPEN.some(([, l]) => l.includes(k))) }));
      assert.deepStrictEqual(r, { std: [68, 40, 3, 1.5, 2, 12, 48, 3, 7, 3, 5, 21, 7, 183], ohne: [] });
      const h = await page.evaluate(() => { const thi = fmThi(28, 60), tag = () => { const m = fmTagPlus(fmIso(new Date()), 1); fmTag(m).wetter = { tmax: 28, rh: 60, regen: 0 }; return fmStandardKlasse({ art: "trocken", tageBisKalbung: 25 }); };
        const a = tag(); fmCfg.werte = { nahTage: 30 }; const b = tag(); fmCfg.werte = {}; return { thi: thi > 68, a, b }; });
      assert.deepStrictEqual(h, { thi: true, a: "trocken", b: "trockenNah" });
    });

    await pruefe("Große Knöpfe (mindestens 44 px) und nichts breiter als der Bildschirm – normal, große Schrift, dunkel", async () => {
      for (const art of ["normal", "gross", "dunkel"]) {
        await page.evaluate(art => { document.documentElement.classList.toggle("gross", art === "gross"); document.documentElement.classList.toggle("dunkel", art === "dunkel"); rzOeffnen(); }, art);
        const r = await page.evaluate(() => ({ breit: document.documentElement.scrollWidth, klein: [...document.querySelectorAll("#rz-inhalt button, #rz-inhalt input, #rz-inhalt select")].filter(e => e.getBoundingClientRect().height < 43.5).map(e => e.outerHTML.slice(0, 90)),
          raus: [...document.querySelectorAll("#rz-inhalt *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length }));
        assert.deepStrictEqual(r, { breit: 360, klein: [], raus: 0 }, art);
        await page.screenshot({ path: path.join(BILDER, `regen-4-${art}.png`), fullPage: true });
        await page.evaluate(() => showTab("calc"));
        const k = await page.evaluate(() => ({ breit: document.documentElement.scrollWidth, klein: [...document.querySelectorAll(".fm-wetter-vorschlag button")].filter(e => e.getBoundingClientRect().height < 43.5).length }));
        assert.deepStrictEqual(k, { breit: 360, klein: 0 }, art);
        await page.screenshot({ path: path.join(BILDER, `regen-5-${art}.png`) });
      }
      await page.evaluate(() => document.documentElement.classList.remove("gross", "dunkel"));
    });

    await pruefe("Fressmenge wieder aus: übernommener Zuschlag weg, eigene Werte bleiben gespeichert", async () => {
      await page.evaluate(() => { rzFuer("Maissilage", { p: 6 }); fmWetterUebernehmen("kuehe"); });
      assert.deepStrictEqual((await kg("kuehe"))[1], 19.08);
      await page.evaluate(() => fmHauptschalter(false));
      assert.deepStrictEqual(await kg("kuehe"), [14, 18, 0.5, 3]);
      assert.strictEqual(await page.locator("#rz-kopf, #rz-inhalt, .fm-wetter-vorschlag").count(), 0);
      assert.deepStrictEqual(await cfg(), { f: { Maissilage: { p: 6 } } });
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\nREGENZUSCHLAG-TEST ROT (${fehler} Fehler)` : "\nREGENZUSCHLAG-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
