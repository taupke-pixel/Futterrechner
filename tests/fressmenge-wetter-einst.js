// Test Wunsch Fritz 11.12.2026: Regen-/Hitze-Anpassung ändert nur die Mengen zum Laden (Rechner), die Einstellungen zeigen weiter
// die normale Ration. Eingabe in den Einstellungen = neue normale Ration, die Menge für heute wird mit demselben Prozent neu gerechnet
// (Wasser wieder um das Mehr an Silage gekürzt); „rückgängig“/morgen → die neue normale Ration.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-wetter-einst.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5126;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 24).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
  const meldungen = [];
  const page = await context.newPage();
  page.on("dialog", d => d.accept());
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  // Wert im Einstellungsfeld eines Futters (Kühe, Zeile i)

  // Eingabe wie getippt (Einstellungen können zugeklappt sein)
  const tippe = (sel, v) => page.evaluate(([sel, v]) => { const e = document.querySelector(sel); if (!e) throw new Error("Feld fehlt: " + sel); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, String(v)]);
  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(() => {
      fmWetterHolen = async () => {}; fmStallzahlenHolen = async () => {};
      globalCfg.kategorienAus = []; kuehe2ModusSetzen("normal");
      fmCfg.an = true; fmCfg.gruppen = []; delete fmCfg.tagesZuschlag;
      const it = data.kuehe.items; it.forEach(x => x.kg = 0);
      const mais = it.find(x => !x.type); mais.name = "Mais"; mais.kg = 28;
      const gras = it.filter(x => !x.type)[1]; gras.name = "Schnitt 5"; gras.kg = 8;
      it.find(x => x.type === "agf").kg = 4; it.find(x => x.type === "wasser").kg = 3;
      data.kuehe.anz = 40; data.kuehe.collapsed = false; save();
      // fester Regen-Vorschlag: Mais +10 %, Schnitt 5 +5 %
      fmWetterVorschlag = () => ({ art: "regen", prozent: 10, text: "Regen", passt: x => !x.type && (x.name === "Mais" || x.name === "Schnitt 5"), prozentFuer: x => x.name === "Mais" ? 10 : 5 });
      showTab("calc"); buildCalc(); buildSettings();
    });
    // Einstellungsfelder markieren, solange sie noch das alte oninput haben
    const idx = await page.evaluate(() => { const it = data.kuehe.items; return { mais: it.findIndex(x => x.name === "Mais"), gras: it.findIndex(x => x.name === "Schnitt 5"), agf: it.findIndex(x => x.type === "agf"), wasser: it.findIndex(x => x.type === "wasser") }; });
    const vorbereiten = async () => { await page.evaluate(() => buildSettings()); };
    // Felder über ihren Platz in der Liste finden (nach dem Umbau fehlt das oninput) – vor jeder Abfrage neu bauen und markieren
    const felder = async () => page.evaluate(idx => {
      const ein = [...document.querySelectorAll('#settings input[type="number"]')];
      const finde = i => ein.find(f => (f.getAttribute("oninput") || "").includes(`data['kuehe'].items[${i}].kg=`) || f.dataset.fmWetter === "kuehe:" + i);
      return Object.fromEntries(Object.entries(idx).map(([n, i]) => { const f = finde(i); return [n, f ? f.value : null]; }));
    }, idx);

    await pruefe("Vor dem Übernehmen: Einstellungen = Ration (Mais 28, Schnitt 5 8, Wasser 3)", async () => {
      await vorbereiten();
      assert.deepStrictEqual(await felder(), { mais: "28", gras: "8", agf: "4", wasser: "3" });
    });

    await pruefe("Regen übernehmen: Rechner lädt mehr (Mais 30,8, Schnitt 5 8,4, Wasser 3 − 3,2 → 0), Einstellungen zeigen weiter 28 / 8 / 3", async () => {
      await page.evaluate(() => fmWetterUebernehmen("kuehe"));
      const kg = await page.evaluate(idx => Object.fromEntries(Object.entries(idx).map(([n, i]) => [n, data.kuehe.items[i].kg])), idx);
      assert.deepStrictEqual(kg, { mais: 30.8, gras: 8.4, agf: 4, wasser: 0 });
      assert.deepStrictEqual(await felder(), { mais: "28", gras: "8", agf: "4", wasser: "3" });
    });

    await pruefe("In den Einstellungen Mais 28 → 30 tippen: normale Ration 30, heute 33; Wasser bleibt 0; AGF normal änderbar", async () => {
      const einSel = `#settings input[data-fm-wetter="kuehe:${idx.mais}"]`, ein = page.locator(einSel);
      assert.strictEqual(await ein.count(), 1, "Mais-Feld nicht umgebaut");
      await tippe(einSel, "30"); await page.waitForTimeout(200);
      const r = await page.evaluate(idx => { const t = fmCfg.tagesZuschlag.karten.kuehe, m = t.find(x => x.name === "Mais"); return { kg: data.kuehe.items[idx.mais].kg, vorher: m.vorher, nachher: m.nachher, wasser: data.kuehe.items[idx.wasser].kg }; }, idx);
      assert.deepStrictEqual(r, { kg: 33, vorher: 30, nachher: 33, wasser: 0 });
      await page.evaluate(() => buildSettings());
      assert.deepStrictEqual(await felder(), { mais: "30", gras: "8", agf: "4", wasser: "3" });
      // Wasser 3 → 6: heute 6 − (3 + 0,4) = 2,6
      await tippe(`#settings input[data-fm-wetter="kuehe:${idx.wasser}"]`, "6"); await page.waitForTimeout(200);
      assert.strictEqual(await page.evaluate(i => data.kuehe.items[i].kg, idx.wasser), 2.6);
      // AGF ist nicht betroffen – altes Feld, normale Eingabe
      const agfSel = `#settings input[oninput*="data['kuehe'].items[${idx.agf}].kg="]`;
      await tippe(agfSel, "5"); await page.waitForTimeout(200);
      assert.strictEqual(await page.evaluate(i => data.kuehe.items[i].kg, idx.agf), 5);
    });

    await pruefe("„rückgängig“: Rechner und Einstellungen = neue normale Ration (Mais 30, Wasser 6)", async () => {
      await page.evaluate(() => fmWetterZurueck("kuehe"));
      const kg = await page.evaluate(idx => [data.kuehe.items[idx.mais].kg, data.kuehe.items[idx.wasser].kg], idx);
      assert.deepStrictEqual(kg, [30, 6]);
      assert.deepStrictEqual(await felder(), { mais: "30", gras: "8", agf: "5", wasser: "6" });
    });

    await pruefe("Nächster Tag: zurück auf die normale Ration aus den Einstellungen", async () => {
      await page.evaluate(() => { fmWetterUebernehmen("kuehe"); const n = data.kuehe.items.find(x => x.name === "Mais"); n.kg = n.kg; });
      await tippe(`#settings input[data-fm-wetter="kuehe:${idx.mais}"]`, "29"); await page.waitForTimeout(200);
      const r = await page.evaluate(() => { fmCfg.tagesZuschlag.datum = "2000-01-01"; fmTagesZuschlagAufraeumen(); return data.kuehe.items.find(x => x.name === "Mais").kg; });
      assert.strictEqual(r, 29);
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
