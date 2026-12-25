// Test Wunsch Fritz 14.12.2026: Regen-Zuschlag bzw. Hitze-Abzug „übernehmen“ gilt mit EINEM Tippen für ALLE Karten, die heute einen
// Vorschlag haben (Rechnung je Karte wie bisher, Wasser je Karte gekürzt). „rückgängig“ bleibt je Karte einzeln.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/fressmenge-wetter-alle.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5131;
const gleich = (ist, soll) => { const a = JSON.stringify(ist), b = JSON.stringify(soll); assert(a === b, "IST  " + a + " | SOLL " + b); };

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

  // Ausgangslage: Kühe, Restmischung, Trockensteher, Kälber mit Silage; Färsen ohne Silage; Bullen und Kühe Gruppe 2 ohne Tiere
  const ausgang = (art, rest) => page.evaluate(([art, rest]) => {
    showTab("calc");
    globalCfg.kategorienAus = []; kuehe2ModusSetzen("normal"); globalCfg.restQuellen = ["kuehe"]; globalCfg.restZiel = "bullen";
    fmCfg.an = true; fmCfg.gruppen = []; delete fmCfg.tagesZuschlag; delete fmCfg.restNass;
    const g = (name, kg) => ({ name, kg }), w = kg => ({ type: "wasser", kg });
    data.kuehe.items = [g("Grassilage", 20), g("Maissilage", 15), g("Heu", 1), w(3)]; data.kuehe.anz = 40;
    data.kuehe2.items = [g("Grassilage", 20), g("Maissilage", 15), w(3)]; data.kuehe2.anz = 0;
    data.restRation = { items: [g("Grassilage", 10), g("Maissilage", 5), g("Stroh", 1), w(2)] };
    Object.assign(data.restbullen, { rest, ziel: 0, anz: 20 });
    data.trocken.items = [g("Grassilage", 8), g("Stroh", 4), w(2)]; data.trocken.anz = 10;
    data.kaelber.items = [g("Grassilage", 3), g("Heu", 1), w(1)]; data.kaelber.anz = 15;
    data.faersen.items = [g("Heu", 5), g("Stroh", 3), w(0)]; data.faersen.anz = 20;
    data.bullen.items = [g("Maissilage", 10), w(0)]; data.bullen.anz = 0;
    ["kuehe", "kuehe2", "trocken", "kaelber", "faersen", "bullen", "restbullen"].forEach(k => { data[k].collapsed = false; });
    window.fmWetterVorschlag = art === "hitze"
      ? () => ({ art: "hitze", prozent: -5, passt: x => x.kg > 0, text: "🔥 Morgen 30 °C" })
      : () => ({ art: "regen", prozent: 10, text: "💧 Regen heute 9,0 mm", passt: x => !x.type && x.kg > 0 && (x.name === "Grassilage" || x.name === "Maissilage"), prozentFuer: x => x.name === "Grassilage" ? 10 : 6 });
    save(); buildCalc(); buildSettings();
  }, [art, rest]);
  const kg = () => page.evaluate(() => Object.fromEntries(["kuehe", "kuehe2", "restRation", "trocken", "kaelber", "faersen", "bullen"].map(k => [k, data[k].items.map(x => x.kg)])));
  const kaesten = () => page.evaluate(() => Object.fromEntries(["kuehe", "kuehe2", "restbullen", "trocken", "kaelber", "faersen", "bullen"].map(k => {
    const kopf = document.querySelector(`#calc .cat-header.cat-${k}`), e = kopf && kopf.closest(".category").querySelector(".fm-wetter-vorschlag");
    return [k, e ? (/Anpassung heute/.test(e.textContent) ? "rückgängig" : /übernehmen/.test(e.textContent) ? "übernehmen" : e.textContent) : "-"];
  })));
  const tippe = (karte, text) => page.evaluate(([karte, text]) => {
    const e = document.querySelector(`#calc .cat-header.cat-${karte}`).closest(".category").querySelector(".fm-wetter-vorschlag");
    fmWetterZuletzt2 = 0; const b = e && [...e.querySelectorAll("button")].find(b => b.textContent.startsWith(text));   // Paket 6: „übernehmen (alle Karten)“, kurze Sperre gegen Doppeltipp
    if (!b) throw new Error(`Knopf „${text}“ fehlt bei ${karte}: ${e ? e.textContent : "kein Kasten"}`);
    b.click();
  }, [karte, text]);
  const normal = { kuehe: [20, 15, 1, 3], kuehe2: [20, 15, 3], restRation: [10, 5, 1, 2], trocken: [8, 4, 2], kaelber: [3, 1, 1], faersen: [5, 3, 0], bullen: [10, 0] };
  const regen = { kuehe: [22, 15.9, 1, 0.1], kuehe2: [20, 15, 3], restRation: [11, 5.3, 1, 0.7], trocken: [8.8, 4, 1.2], kaelber: [3.3, 1, 0.7], faersen: [5, 3, 0], bullen: [10, 0] };

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(() => { fmWetterHolen = async () => {}; fmStallzahlenHolen = async () => {}; });

    await pruefe("Regen: Kästen „übernehmen“ bei Kühe, Restmischung, Trockensteher, Kälber – nicht bei Färsen (keine Silage), Bullen/Gruppe 2 (0 Tiere)", async () => {
      await ausgang("regen", 0);
      assert.deepStrictEqual(await kaesten(), { kuehe: "übernehmen", kuehe2: "-", restbullen: "übernehmen", trocken: "übernehmen", kaelber: "übernehmen", faersen: "-", bullen: "-" });
      gleich(await kg(), normal);
    });

    await pruefe("Regen: einmal „übernehmen“ bei Kühe → alle vier Karten angepasst, Wasser je Karte gekürzt, überall „rückgängig“", async () => {
      await tippe("kuehe", "übernehmen");
      gleich(await kg(), regen);
      assert.deepStrictEqual(await page.evaluate(() => Object.keys(fmCfg.tagesZuschlag.karten).sort()), ["kaelber", "kuehe", "restRation", "trocken"]);
      assert.deepStrictEqual(await kaesten(), { kuehe: "rückgängig", kuehe2: "-", restbullen: "rückgängig", trocken: "rückgängig", kaelber: "rückgängig", faersen: "-", bullen: "-" });
      const w = await page.evaluate(() => fmCfg.tagesZuschlag.karten.trocken.find(x => x.w));
      assert.deepStrictEqual(w && [w.vorher, w.nachher], [2, 1.2]);
    });

    await pruefe("„rückgängig“ bei Trockensteher → nur Trockensteher normal, die anderen bleiben", async () => {
      await tippe("trocken", "rückgängig");
      gleich(await kg(), { ...regen, trocken: normal.trocken });
      assert.deepStrictEqual(await kaesten(), { kuehe: "rückgängig", kuehe2: "-", restbullen: "rückgängig", trocken: "übernehmen", kaelber: "rückgängig", faersen: "-", bullen: "-" });
    });

    await pruefe("Danach „übernehmen“ bei Trockensteher → nur Trockensteher neu, die anderen nicht doppelt", async () => {
      await tippe("trocken", "übernehmen");
      gleich(await kg(), regen);
    });

    await pruefe("Rest erst NACH dem Übernehmen eintragen → Restmischung wie mit Rest vorher (erhöhte Silage)", async () => {
      const tabelle = () => page.evaluate(() => { const t = document.querySelector("#calc .cat-header.cat-restbullen").closest(".category").querySelector("table"); return t ? t.textContent : ""; });
      await page.evaluate(() => { data.restbullen.rest = 300; save(); buildCalc(); });
      const nachher = await tabelle();
      await ausgang("regen", 300);
      await tippe("kuehe", "übernehmen");
      const vorher = await tabelle();
      gleich(await kg(), regen);
      assert(nachher.length > 0, "Tabelle der Restmischung fehlt");
      assert.strictEqual(nachher, vorher);
    });

    await pruefe("Hitze: einmal „übernehmen“ bei Kälber → alle Karten mit Tieren −5 % (auch Färsen), Bullen/Gruppe 2 bleiben", async () => {
      await ausgang("hitze", 0);
      assert.deepStrictEqual(await kaesten(), { kuehe: "übernehmen", kuehe2: "-", restbullen: "übernehmen", trocken: "übernehmen", kaelber: "übernehmen", faersen: "übernehmen", bullen: "-" });
      await tippe("kaelber", "übernehmen");
      gleich(await kg(), { kuehe: [19, 14.25, 0.95, 2.85], kuehe2: [20, 15, 3], restRation: [9.5, 4.75, 0.95, 1.9], trocken: [7.6, 3.8, 1.9], kaelber: [2.85, 0.95, 0.95], faersen: [4.75, 2.85, 0], bullen: [10, 0] });
      assert.deepStrictEqual(await kaesten(), { kuehe: "rückgängig", kuehe2: "-", restbullen: "rückgängig", trocken: "rückgängig", kaelber: "rückgängig", faersen: "rückgängig", bullen: "-" });
      await tippe("restbullen", "rückgängig");
      const k = await kg();
      assert.deepStrictEqual([k.restRation, k.kuehe], [normal.restRation, [19, 14.25, 0.95, 2.85]]);
    });

    await pruefe("Nächster Tag: alle Karten wieder normal", async () => {
      // wie im Betrieb: zurückgesetzt wird erst nach dem Abgleich mit dem Server
      await page.waitForFunction(() => !!fmSync.stand && !!fmSync.vomServer, null, { timeout: 60000 });
      const info = await page.evaluate(() => { fmCfg.tagesZuschlag.datum = "2000-01-01"; fmTagesZuschlagAufraeumen(); return JSON.stringify({ test: istTestversion, betriebId: !!betriebId, stand: !!fmSync.stand, vomServer: fmSync.vomServer, online: navigator.onLine, tz: fmCfg.tagesZuschlag }); });
      try { gleich(await kg(), normal); } catch (e) { throw new Error(e.message + " | " + info); }
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
