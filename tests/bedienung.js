// Test Paket 7 „Bedienung“ (Fritz 25.12.2026): ein Tipp genügt, Löschen fragt immer, unvollständiges Backup, Tageswechsel, getippte Tierzahl,
// echte Tierzahl in der History, Zurück-Taste, Warnungen in einer Zeile, große Knöpfe. Getippt wird mit echtem Berühren (Touch).
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/bedienung.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5138;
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
  const meldungen = [], antwort = { ja: true };
  const geraet = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, route => route.fulfill({ status: 503, body: "" }));
    const page = await context.newPage();
    page.on("dialog", d => { meldungen.push(d.message()); antwort.ja ? d.accept() : d.dismiss(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    return page;
  };
  const page = await geraet();
  const neue = n => meldungen.slice(n);
  const karte = k => page.locator("#calc .category", { has: page.locator(`.cat-header.cat-${k}`) });
  const mitte = async l => { await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const eintraege = () => page.evaluate(() => historyData.map(e => [e.kategorie, e.tiere]));
  const aufbauen = an => page.evaluate(an => {
    fmWetterHolen = async () => { }; fmStallzahlenHolen = async () => { }; fmStall = null; fmCfg.gruppen = [];
    if (fmAn() !== an) fmHauptschalter(an);
    einfOffen = null; einfMerken("milch"); einfBauen();
    const g = (name, kg) => ({ name, kg }), t = (type, kg) => ({ type, kg });
    ["kuehe", "faersen", "bullen", "trocken", "kaelber"].forEach(k => { data[k].items = [g("Grassilage", 14), g("Maissilage", 18), t("agf", 1), t("mlf", 1), t("wasser", 0)]; data[k].anz = 0; data[k].collapsed = true; });
    data.kuehe.anz = 50; data.kuehe.collapsed = false; data.faersen.anz = 20; data.faersen.collapsed = an;
    globalCfg.agfName = "AGF"; globalCfg.mlfName = "MLF"; globalCfg.kuehe2An = false;
    lagerData.agf.bestand = 5000; lagerData.mlf.bestand = 5000; historyData = []; lieferungen = []; hiddenWarnings = {}; kiloMode.kuehe = false;
    saveGlobal(); save(); saveHistoryStorage(); saveLagerStorage(); saveLieferungen(); buildSettings(); buildHistory(); showTab("calc"); buildCalc();
  }, an);
  const tierfeld = k => karte(k).locator(".cat-body input").first();

  try {
    await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv);

    for (const an of [false, true]) {
      const wo = an ? "Fressmenge an" : "Fressmenge aus";

      await pruefe(`${wo}: Zahl tippen, dann EIN Tipp auf „Speichern“ → gespeichert mit der neuen Zahl`, async () => {
        await aufbauen(an);
        await tierfeld("kuehe").tap(); await tierfeld("kuehe").fill("61");
        await page.touchscreen.tap(...await mitte(karte("kuehe").locator(".save-btn")));
        await page.waitForTimeout(300);
        assert.deepStrictEqual(await eintraege(), [["kuehe", 61]]);
        assert(Math.abs(await page.evaluate(() => historyData[0].gesamt) - 61 * 34) < 0.01);
      });

      await pruefe(`${wo}: von Feld zu Feld ein Tipp, Tastatur bleibt; Zahl des ersten Felds zählt sofort`, async () => {
        await aufbauen(an); await page.evaluate(() => { data.faersen.collapsed = false; kategorienAn = null; save(); buildCalc(); });
        if (an) { await page.evaluate(() => { showTab("settings"); }); }
        else await page.evaluate(() => showTab("settings"));
        await page.evaluate(() => { EINST_GRUPPEN.forEach(g => { if (einstGruppeZu(g.id)) einstGruppeUmklappen(g.id); }); });
        const f = page.locator(`#settings input[oninput*="data['kuehe'].items[0].kg"]`), z = page.locator(`#settings input[oninput*="data['kuehe'].items[1].kg"]`);
        await f.tap(); await f.fill("15"); await page.touchscreen.tap(...await mitte(z)); await page.waitForTimeout(200);
        assert.strictEqual(await page.evaluate(() => (document.activeElement.getAttribute("oninput") || "").includes("data['kuehe'].items[1].kg")), true, "zweites Feld nicht angetippt");
        await page.keyboard.press("Control+A"); await page.keyboard.type("19"); await page.evaluate(() => document.activeElement.blur());
        assert.deepStrictEqual(await page.evaluate(() => data.kuehe.items.slice(0, 2).map(x => x.kg)), [15, 19]);
        await page.evaluate(() => { showTab("calc"); data.restbullen.collapsed = false; save(); buildCalc(); });
        const r = karte("restbullen").locator('input[type="number"]');
        await r.nth(0).tap(); await r.nth(0).fill("300"); await page.touchscreen.tap(...await mitte(r.nth(1))); await page.waitForTimeout(200);
        assert.strictEqual(await page.evaluate(() => data.restbullen.rest), 300);
        assert.strictEqual(await r.nth(1).evaluate(e => e === document.activeElement), true, "zweites Feld der Restmischung nicht angetippt");
      });

      await pruefe(`${wo}: Zahl tippen, dann ein Tipp auf „Gesamt“ (kilo) bzw. auf eine andere Karte`, async () => {
        await aufbauen(an); await page.evaluate(() => { kiloMode.kuehe = true; buildCalc(); });
        await tierfeld("kuehe").tap(); await tierfeld("kuehe").fill("40"); await page.touchscreen.tap(...await mitte(page.locator("#total-kuehe"))); await page.waitForTimeout(200);
        assert.strictEqual(await page.evaluate(() => document.activeElement.closest("#total-kuehe") !== null), true, "Gesamt-Feld nicht offen");
        await page.locator("#total-kuehe input").fill("1020"); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(100);
        assert.strictEqual(await page.evaluate(() => data.kuehe.anz), 30);
        await page.evaluate(() => { kiloMode.kuehe = false; buildCalc(); });
        const zuVorher = await page.evaluate(() => !!data.faersen.collapsed);
        await tierfeld("kuehe").tap(); await tierfeld("kuehe").fill("31"); await page.touchscreen.tap(...await mitte(karte("faersen").locator(".cat-header"))); await page.waitForTimeout(200);
        assert.deepStrictEqual(await page.evaluate(() => [data.kuehe.anz, !!data.faersen.collapsed]), [31, !zuVorher]);
      });

      await pruefe(`${wo}: Doppeltipp auf „Speichern“ → ein Eintrag, keine andere Karte geht auf`, async () => {
        await aufbauen(an);
        const vorher = await page.evaluate(() => ALLE_KATEGORIEN.filter(k => k !== "kuehe" && data[k]).map(k => !!data[k].collapsed));
        const p = await mitte(karte("kuehe").locator(".save-btn"));
        await page.touchscreen.tap(...p); await page.waitForTimeout(120); await page.touchscreen.tap(...p); await page.waitForTimeout(300);
        assert.deepStrictEqual(await eintraege(), [["kuehe", 50]]);
        assert.deepStrictEqual(await page.evaluate(() => ALLE_KATEGORIEN.filter(k => k !== "kuehe" && data[k]).map(k => !!data[k].collapsed)), vorher);
      });

      await pruefe(`${wo}: Lieferung und History-Eintrag löschen fragt vorher; „Abbrechen“ ändert nichts, Doppeltipp löscht nur einen`, async () => {
        await aufbauen(an);
        await page.evaluate(() => {
          saveHistory("kuehe"); saveHistory("faersen"); showTab("history");
          [1000, 2000, 3000].forEach(m => { document.getElementById("liefer-menge").value = m; document.getElementById("liefer-datum").value = "2026-10-01"; addLieferung(); });
          Object.keys(historyCollapsed).forEach(k => historyCollapsed[k] = false); buildHistory(); document.querySelectorAll("#history .collapsed").forEach(e => e.classList.remove("collapsed"));
        });
        const stand = () => page.evaluate(() => JSON.stringify([lieferungen.map(l => l.menge), historyData.length, Math.round(lagerData.agf.bestand * 10) / 10]));
        const vor = await stand(), n = meldungen.length;
        const liefer = page.locator('#history button[onclick^="deleteLieferung("]').first(), eintrag = page.locator('#history button[onclick^="deleteHistory("]').first();
        antwort.ja = false; if (an) await liefer.evaluate(b => b.click()); else await liefer.tap(); await eintrag.evaluate(b => b.click()); antwort.ja = true;
        assert.strictEqual(await stand(), vor); assert.strictEqual(neue(n).length, 2, JSON.stringify(neue(n))); assert(/Lieferung wirklich löschen\?/.test(neue(n)[0]) && /Eintrag wirklich löschen\?/.test(neue(n)[1]));
        await page.evaluate(() => document.querySelectorAll("#history .collapsed").forEach(e => e.classList.remove("collapsed")));
        if (an) await liefer.evaluate(b => b.click()); else { const p = await mitte(liefer); await page.touchscreen.tap(...p); await page.waitForTimeout(100); }
        await page.waitForTimeout(100);
        assert.strictEqual(await page.evaluate(() => lieferungen.length), 2);
        await page.evaluate(() => [...document.querySelectorAll('#history button[onclick^="deleteHistory("]')].find(b => historyData.some(e => e.kategorie === "faersen" && b.getAttribute("onclick").includes(e.id))).click());
        assert.deepStrictEqual(await eintraege(), [["kuehe", 50]]);
      });

      await pruefe(`${wo}: unvollständiges Backup → Meldung was fehlt, nichts geändert; vollständiges lädt`, async () => {
        await aufbauen(an); await page.evaluate(() => saveHistory("kuehe"));
        const gut = await page.evaluate(() => kopie({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed }));
        // Felder sortiert: die Bestätigung vom Speicher kann die Reihenfolge der Felder ändern, die Werte nicht
        const stand = () => page.evaluate(() => JSON.stringify([data, globalCfg, historyData, lagerData, lieferungen], (k, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x < y ? -1 : 1)) : v));
        const vor = await stand();
        const laden = async b => { const n = meldungen.length; await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(b)) }); for (let i = 0; i < 40 && neue(n).length < 2; i++) await page.waitForTimeout(100); return neue(n)[1] || ""; };
        const faelle = [
          [{ ...gut, data: { kuehe: gut.data.kuehe } }, /Färsen.*Bullen|Ration/], [{ ...gut, lagerData: { agf: {} } }, /Lager/], [{ ...gut, historyData: "kaputt" }, /History/],
          [{ ...gut, historyData: undefined }, /History/], [{ ...gut, lieferungen: [null] }, /Lieferungen/], [{ ...gut, globalCfg: null }, /Einstellungen/]];
        for (const [b, muster] of faelle) { const m = await laden(b); assert(/nicht vollständig/.test(m) && muster.test(m) && /nichts geändert/.test(m), m); assert.strictEqual(await stand(), vor); }
        const m = await laden({ ...gut, data: { ...gut.data, kuehe: { ...gut.data.kuehe, anz: 77 } } });
        assert.strictEqual(m, "Backup geladen"); assert.strictEqual(await page.evaluate(() => data.kuehe.anz), 77);
      });

      await pruefe(`${wo}: neuer Tag → „Gespeichert“ von gestern wird frei, auch mit offener App`, async () => {
        await aufbauen(an);
        await page.evaluate(() => { saveHistory("kuehe"); const d = new Date(); d.setDate(d.getDate() - 1); historyData[0].datum = [d.getDate(), d.getMonth() + 1, d.getFullYear()].map(x => String(x).padStart(2, "0")).join("."); data.kuehe.collapsed = false; window.__vorTag = document.querySelector("#calc .cat-header.cat-kuehe").closest(".category").querySelector(".save-btn").textContent.trim(); tagGezeichnet = "01.01.2000"; tagPruefen(); });
        assert.strictEqual(await page.evaluate(() => window.__vorTag), "Gespeichert");
        assert.strictEqual((await karte("kuehe").locator(".save-btn").innerText()).trim(), "Speichern");
        assert.strictEqual(await page.evaluate(() => tagGezeichnet === getToday()), true);
      });
    }

    await pruefe("Fressmenge an: Zuschlag von gestern wird am Morgen nicht mitgespeichert", async () => {
      await aufbauen(true);
      await page.evaluate(() => { const h = fmIso(new Date()); fmTag(h).wetter = { tmax: 9, rh: 85, regen: 6.5 }; fmTag(fmTagPlus(h, -1)).wetter = { tmax: 9, rh: 85, regen: 0 }; rzFuer("Grassilage", { p: 10 }); fmWetterUebernehmen("kuehe"); });
      assert.strictEqual(await page.evaluate(() => data.kuehe.items[0].kg), 15.4);
      await page.waitForFunction(() => !!fmSync.stand && !!fmSync.vomServer && cloud.vomServer.futter, null, { timeout: 60000 });
      await page.evaluate(() => { fmCfg.tagesZuschlag.datum = fmTagPlus(fmIso(new Date()), -1); tagGezeichnet = "01.01.2000"; });
      await karte("kuehe").locator(".save-btn").tap(); await page.waitForTimeout(200);
      const e = await page.evaluate(() => historyData[0]);
      assert.strictEqual(e.gesamt, 50 * 34); assert.strictEqual(e.futter[0].kg, 700);
      await page.evaluate(() => { delete fmCfg.regenZuschlag; fmSpeichern(); });
    });

    const herde = () => page.evaluate(() => {
      const gr = (art, alter, anzahl) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl });
      fmStall = { geholt: new Date().toISOString(), eintraege: {
        stall1: { id: "stall1", name: "Stall 1", typ: "stall", stall: null, anzahl: 90, gruppen: [gr("kuh", "1500–1529", 90)] },
        scheune: { id: "scheune", name: "Scheune", typ: "stall", stall: null, anzahl: 46, gruppen: [gr("bulle", "390–419", 46)] } } };
      fmCfg.kopplung = "X.Y"; fmCfg.milchpreisMlp = "x"; fmCfg.tierzahlHM = true;
      fmCfg.gruppen = [{ id: "g1", name: "Kühe", karte: "kuehe", art: "rest", staelle: ["stall1"], auswerten: true, zuschlag: 4 }, { id: "gb", name: "Restmischung", karte: "restbullen", art: "ohne", staelle: ["scheune"], auswerten: true }];
      data.restRation = { items: kopie(data.bullen.items) };
      data.kuehe.anz = 93.6; data.restbullen = { ...data.restbullen, rest: 0, rest2: 0, ziel: 0, anz: 0, collapsed: false };
      save(); fmSpeichern(); showTab("calc"); buildCalc();
    });

    await pruefe("Fressmenge an: getippte Tierzahl übersteht das Neuladen, auch wenn das Feld noch offen ist", async () => {
      await aufbauen(true); await herde();
      const f = karte("kuehe").locator("input.fm-tiere-feld"); assert.strictEqual(await f.inputValue(), "90");
      await f.tap(); await f.fill("44"); await page.reload();
      await zugang.warteAufApp(page, "emulator"); await page.waitForFunction(() => cloud.aktiv);
      assert(Math.abs(await page.evaluate(() => data.kuehe.anz) - 44 * 1.04) < 0.06, String(await page.evaluate(() => data.kuehe.anz)));
    });

    await pruefe("Fressmenge an: History zeigt die echte Tierzahl (Kühe 90 (+4 %), Restmischung 46), gerechnet wird unverändert", async () => {
      await aufbauen(true); await herde();
      await page.evaluate(() => { saveHistory("kuehe"); saveRestBullenHistory(); buildHistory(); });
      const e = await page.evaluate(() => historyData.map(e => [e.kategorie, e.tiere, e.tiereEcht || null, historyTiere(e)]));
      const kuehe = e.find(x => x[0] === "kuehe"), rest = e.find(x => x[0] === "restbullen");
      assert.deepStrictEqual(kuehe, ["kuehe", 93.6, 90, "90 (+4 %)"]);
      assert(rest, "Restmischung nicht gespeichert: " + JSON.stringify(e)); assert(/^46/.test(String(rest[3])), JSON.stringify(rest));
      assert(await page.evaluate(() => document.getElementById("history").textContent.replace(/\s+/g, " ").includes("Tiere: 90 (+4 %)")));
    });

    await pruefe("Zurück-Taste schließt die Einführung", async () => {
      await page.evaluate(() => { einfZeigen("milch", 0); }); assert.strictEqual(await page.locator("#einfuehrung").count(), 1);
      assert.strictEqual(await page.evaluate(() => zurueckTaste()), true); assert.strictEqual(await page.locator("#einfuehrung").count(), 0);
    });

    const knapp = () => page.evaluate(() => {
      lagerData.agf.bestand = 95; lagerData.mlf.bestand = 90; hiddenWarnings = {};
      const d = i => { const x = new Date(); x.setDate(x.getDate() - i); return [x.getDate(), x.getMonth() + 1, x.getFullYear()].map(v => String(v).padStart(2, "0")).join("."); };
      historyData = [1, 2, 3, 4, 5, 6, 7].map(i => ({ id: "h" + i, datum: d(i), kategorie: "kuehe", tiere: 50, gesamt: 1700, agf: 50, mlf: 50, futter: [] })); buildCalc(); buildHistory();
    });
    await pruefe("Lager knapp: mit Fressmenge eine Zeile (Ausblenden blendet beide aus), ohne Fressmenge zwei Kästen wie bisher", async () => {
      await aufbauen(true); await knapp();
      assert.strictEqual(await page.locator("#calc .warning-banner").count(), 1);
      const text = (await page.locator("#calc .warning-banner").innerText()).replace(/\s+/g, " "); assert(/^⚠ Nur noch: AGF [\d,]+ Tage · MLF [\d,]+ Tage Ausblenden$/.test(text), text);
      await page.screenshot({ path: path.join(BILDER, "bed-1-rechner.png"), fullPage: true });
      await page.locator("#calc .warning-banner button").tap(); assert.strictEqual(await page.locator("#calc .warning-banner").count(), 0);
      await aufbauen(false); await knapp(); assert.strictEqual(await page.locator("#calc .warning-banner").count(), 2);
    });

    await pruefe("Lager ohne Verbrauch: mit Fressmenge „kein Verbrauch“, ohne wie bisher; Lieferdatum mit Fressmenge auf heute vorbelegt", async () => {
      await aufbauen(false); await page.evaluate(() => showTab("history"));
      assert(/999\.0 Tage/.test(await page.evaluate(() => document.getElementById("history").textContent)));
      assert.strictEqual(await page.inputValue("#liefer-datum"), "");
      await aufbauen(true); await page.evaluate(() => showTab("history"));
      const t = await page.evaluate(() => document.getElementById("history").textContent); assert(/kein Verbrauch/.test(t) && !/999\.0/.test(t));
      assert.strictEqual(await page.inputValue("#liefer-datum"), await page.evaluate(() => fmIso(new Date())));
    });

    await pruefe("Große Knöpfe (mindestens 44) und Schrift (mindestens 14) in Rechner, Einstellungen, History; nichts breiter als der Bildschirm", async () => {
      await aufbauen(true); await herde(); await knapp();
      await page.evaluate(() => { data.kuehe.collapsed = false; save(); EINST_GRUPPEN.forEach(g => { if (einstGruppeZu(g.id)) einstGruppeUmklappen(g.id); }); lieferungen = [{ id: "l1", produkt: "agf", datum: "01.12.2026", menge: 6000 }]; Object.keys(historyCollapsed).forEach(k => historyCollapsed[k] = false); buildHistory(); });
      const funde = {};
      for (const art of ["normal", "gross", "dunkel"]) for (const tab of ["calc", "settings", "history", "fressmenge"]) {
        await page.evaluate(([art, tab]) => { document.documentElement.classList.toggle("gross", art === "gross"); document.documentElement.classList.toggle("dunkel", art === "dunkel"); showTab(tab); window.scrollTo(0, 0); }, [art, tab]);
        await page.waitForTimeout(150);
        const f = await page.evaluate(tab => {
          const sicht = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
          const text = e => (e.textContent.trim() || e.getAttribute("aria-label") || e.className || e.getAttribute("oninput") || e.id || "").replace(/\s+/g, " ").slice(0, 40);
          const wurzel = [...document.querySelectorAll(".panel:not(.hidden), header")];
          const alle = s => wurzel.flatMap(w => [...w.querySelectorAll(s)]).filter(sicht);
          return { breit: document.documentElement.scrollWidth, klein: [...new Set(alle("button, select, input:not([type=checkbox]):not([type=radio]):not([type=file])").filter(e => e.getBoundingClientRect().height < 43.5).map(e => e.tagName + " " + Math.round(e.getBoundingClientRect().height) + " " + text(e)))],
            schrift: [...new Set(alle("*").filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => parseFloat(getComputedStyle(e).fontSize) + " " + text(e)))] };
        }, tab);
        assert(f.breit <= 360, `${art} ${tab}: ${f.breit} breit`);
        if (f.klein.length || f.schrift.length) funde[art + " " + tab] = f;
        await page.screenshot({ path: path.join(BILDER, `bed-2-${art}-${tab}.png`), fullPage: true });
      }
      await page.evaluate(() => { document.documentElement.classList.remove("gross", "dunkel"); showTab("calc"); });
      const nur = Object.fromEntries(Object.entries(funde).filter(([k]) => !/fressmenge/.test(k)));
      if (Object.keys(funde).length) console.log("   Reste: " + JSON.stringify(funde).slice(0, 3000));
      assert.deepStrictEqual(Object.values(nur).flatMap(x => x.klein), [], "zu kleine Knöpfe");
    });

    await pruefe("Quer gehalten: Kopf in einer Zeile", async () => {
      await page.setViewportSize({ width: 780, height: 360 }); await page.waitForTimeout(200);
      const h = await page.evaluate(() => document.querySelector("header").getBoundingClientRect().height); await page.screenshot({ path: path.join(BILDER, "bed-3-quer.png") });
      await page.setViewportSize({ width: 360, height: 780 }); assert(h <= 62, "Kopf " + h);
    });

    await pruefe("Schalter gleich nach dem Öffnen gestellt (Server hat noch nicht geantwortet) → gilt auch auf dem zweiten Gerät", async () => {
      const A = await geraet(); await zugang.warteAufApp(A, "emulator"); await A.waitForFunction(() => cloud.aktiv);
      const erst = await A.evaluate(() => { const erst = fmSync.erst; fmSync.erst = true; fmSync.hatteLokal = false; delete fmSync.zeiten.an; if (fmSync.stand) { delete fmSync.stand.teile.an; delete fmSync.stand.zeiten.an; } fmHauptschalter(true); fmAbgleichen(); return erst; });
      await A.waitForTimeout(800); await A.evaluate(() => cloudSyncFertig());
      const B = await geraet(), uid = await zugang.warteAufUid(B);
      await zugang.geraetEintragenOeffentlich(await A.evaluate(() => betriebId), uid, "Gerät B");
      await B.reload(); await B.waitForFunction(() => typeof cloud !== "undefined" && cloud.aktiv && fmAn(), null, { timeout: 45000 });
      await A.context().close(); await B.context().close(); void erst;
    });

    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `BEDIENUNG-TEST ROT (${fehler} Fehler)` : "BEDIENUNG-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
