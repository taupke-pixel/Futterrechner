// Regenzuschlag im Bereich Bullenmast (26.12.2026): Vorschlag, Mengen, Wasser, Speichern, rückgängig, nächster Tag, zweites Gerät;
// Milchvieh bleibt davon unberührt.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/fm-bullen-regen.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5148;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 3 * 14).join("\n   ")); }
  };
  const meldungen = [];
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 } });
  await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
  const page = await context.newPage();
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const bereit = () => page.waitForFunction(() => typeof cloud !== "undefined" && cloud.aktiv && document.querySelector("html:not(.laedt) #calc .category") && typeof fmSync !== "undefined" && !fmSync.erst && !!fmSync.stand, null, { timeout: 45000 });
  const wechseln = async ziel => {
    await Promise.all([page.waitForEvent("load", { timeout: 45000 }), page.evaluate(z => { bereichWechseln(z); }, ziel)]);
    await zugang.warteAufApp(page, "emulator", true); await bereit();
    assert.strictEqual(await page.evaluate(() => BEREICH), ziel);
  };
  const regen = (gestern, heute) => page.evaluate(([g, h]) => { const t = fmIso(new Date()); fmWetterHolen = async () => { }; fmTag(t).wetter = { tmax: 9, rh: 85, regen: h }; fmTag(fmTagPlus(t, -1)).wetter = { tmax: 9, rh: 85, regen: g }; showTab("calc"); buildCalc(); }, [gestern, heute]);
  const kasten = k => page.evaluate(k => { const h = document.querySelector(`#calc .cat-header.cat-${k}`), e = h && h.closest(".category").querySelector(".fm-wetter-vorschlag"); return e ? e.innerText.replace(/\s+/g, " ").trim() || e.textContent : null; }, k);
  const mengen = k => page.evaluate(k => data[k].items.filter(i => i.kg > 0).map(i => [i.name || i.type, i.kg]), k);

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator"); await page.waitForFunction(() => cloud.aktiv);
    await page.evaluate(() => { fmHauptschalter(true); einfOffen = null; einfMerken("milch"); einfBauen(); }); await bereit();
    await page.evaluate(() => { data.kuehe.anz = 50; data.kuehe.items = [{ name: "Maissilage", kg: 28 }, { type: "wasser", kg: 2 }]; save(); });
    await page.evaluate(() => cloudSyncFertig());
    const milch = await mengen("kuehe");
    await wechseln("bullen");
    await page.evaluate(() => {
      fmHauptschalter(true); einfOffen = null; einfMerken("bullen"); einfBauen();   // der Bullen-Bereich hat einen eigenen Schalter
      data.bullen.anz = 70; data.bullen.collapsed = false;
      data.bullen.items = [{ name: "Maissilage", kg: 16 }, { name: "Grassilage", kg: 4 }, { name: "Rapsschrot", kg: 1.5 }, { type: "wasser", kg: 3 }];
      save(); buildCalc();
    });
    const normal = await mengen("bullen");

    await pruefe("Bullen: unter 3 mm kein Kasten, ab 3 mm (gestern + heute) mit Futter und Wasser", async () => {
      await regen(2.4, 0.5); assert.strictEqual(await kasten("bullen"), null);
      await regen(2.4, 0.6); await page.evaluate(() => { ["Maissilage", "Grassilage"].forEach(n => rzFuer(n, { p: 5 })); });
      const t = await kasten("bullen"); console.log("   " + t);
      assert(/Regen gestern \+ heute 3,0 mm/.test(t), t); assert(/Maissilage \+5 % \(\+56 kg\)/.test(t), t); assert(/Grassilage \+5 % \(\+14 kg\)/.test(t), t); assert(/Wasser −70 kg/.test(t), t); assert(!/Rapsschrot/.test(t), t);
    });

    await pruefe("Bullen: übernehmen → nasse Mengen im Rechner, Wasser gekürzt, Gesamtmenge gleich", async () => {
      await page.evaluate(() => { fmWetterZuletzt2 = 0; fmWetterUebernehmen("bullen"); });
      assert.deepStrictEqual(await mengen("bullen"), [["Maissilage", 16.8], ["Grassilage", 4.2], ["Rapsschrot", 1.5], ["wasser", 2]]);
      const summe = await page.evaluate(() => { const z = [...document.querySelector("#calc .cat-header.cat-bullen").closest(".category").querySelectorAll("table tr")].map(r => [...r.children].map(c => c.textContent.trim())); return z; });
      console.log("   " + summe.map(z => z.join(" ")).join(" · "));
      assert(summe.some(z => /1715/.test(z[2])), "Summe 24,5 kg × 70 = 1715 fehlt: " + JSON.stringify(summe));
    });

    await pruefe("Bullen: Speichern am Regentag → History mit dem echten Futter, Wasser wie geladen", async () => {
      const e = await page.evaluate(async () => { const alt = new Set(historyData.map(x => x.id)); saveHistory("bullen"); await new Promise(r => setTimeout(r, 1200)); return historyData.filter(x => !alt.has(x.id)); });
      assert.strictEqual(e.length, 1); const f = Object.fromEntries(e[0].futter.map(x => [x.name, Math.round(x.kg * 10) / 10]));
      console.log("   " + JSON.stringify(f)); assert.strictEqual(f.Maissilage, 1120); assert.strictEqual(f.Grassilage, 280); assert.strictEqual(f.Rapsschrot, 105); assert.strictEqual(f.Wasser, 140);
    });

    await pruefe("Bullen: Milchvieh bleibt unberührt (Mengen und Zuschlag)", async () => {
      await page.evaluate(() => cloudSyncFertig()); await wechseln("milch");
      assert.deepStrictEqual(await mengen("kuehe"), milch); assert.strictEqual(await page.evaluate(() => fmCfg.tagesZuschlag ? 1 : 0), 0);
      await wechseln("bullen"); assert.deepStrictEqual(await mengen("bullen"), [["Maissilage", 16.8], ["Grassilage", 4.2], ["Rapsschrot", 1.5], ["wasser", 2]]);
    });

    await pruefe("Bullen: rückgängig → wieder normal", async () => {
      await page.evaluate(() => { fmWetterZuletzt2 = 0; fmWetterZurueck("bullen"); }); assert.deepStrictEqual(await mengen("bullen"), normal);
    });

    await pruefe("Bullen: am nächsten Tag gelten von selbst wieder die normalen Mengen", async () => {
      await regen(0, 6); await page.evaluate(() => { fmWetterZuletzt2 = 0; fmWetterUebernehmen("bullen"); }); assert.notDeepStrictEqual(await mengen("bullen"), normal);
      await page.evaluate(() => { fmCfg.tagesZuschlag.datum = fmTagPlus(fmIso(new Date()), -1); fmSpeichern(); save(); }); await page.evaluate(() => cloudSyncFertig());
      await page.reload(); await zugang.warteAufApp(page, "emulator", true); await bereit();
      await page.waitForFunction(() => data.bullen.items[0].kg === 16, null, { timeout: 20000 }); assert.deepStrictEqual(await mengen("bullen"), normal);
    });

    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close();
  console.log(fehler ? `BULLEN-REGEN-TEST ROT (${fehler} Fehler)` : "BULLEN-REGEN-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
