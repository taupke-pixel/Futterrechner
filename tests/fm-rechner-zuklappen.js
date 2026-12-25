// Test Rechner-Übersicht (Wunsch Fritz 18.12.2026) – nur Bedienung/Anzeige im Reiter „Rechner“:
//  1. nach „Speichern“ klappt die Karte zu, im Kartenkopf ein Haken ✓, solange heute gespeichert (auch nach Neuladen)
//  2. immer nur eine Karte offen (Aufklappen einer Karte klappt alle anderen zu)
//  3. „zusammen mischen“: Stall 1 gespeichert → Teil von Stall 1 als schmale Zeile, antippen klappt ihn auf;
//     beide gespeichert → Karte zu mit Haken
// Die anderen Tests schalten das über window.rechnerUebersichtTestAus ab (tests/zugang.js) – hier ist es an.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fm-rechner-zuklappen.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5133;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 4).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await context.newPage();
  await page.setViewportSize({ width: 420, height: 900 });
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.neueRechnung(context);   // gehört zum neuen Aussehen (4a, 25.12.)
  await zugang.vorbereiten(context, page, "emulator");
  await context.addInitScript(() => { window.rechnerUebersichtTestAus = false; });   // hier wie beim Landwirt: an
  await page.goto(`http://localhost:${PORT}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");

  // sichtbare Karte einer Kategorie (gemeinsame Karte „zusammen mischen“ über ihre eigene Klasse)
  const karteSel = k => k === "zusammen" ? "#calc > .zusammen-karte" : `#calc > .category:not(.zusammen-karte):has(> .cat-header.cat-${k})`;
  const kopf = k => page.locator(`${karteSel(k)} > .cat-header`).first();
  const zustand = () => page.evaluate(() => {
    const r = {};
    [...document.querySelectorAll("#calc > .category")].filter(c => c.style.display !== "none").forEach(c => {
      const k = c.classList.contains("zusammen-karte") ? "zusammen" : (c.querySelector(":scope > .cat-header").className.match(/cat-(\w+)$/) || [])[1];
      r[k] = { zu: c.classList.contains("collapsed"), haken: !!c.querySelector(":scope > .cat-header .ru-haken") };
    });
    return r;
  });
  const offen = async () => Object.entries(await zustand()).filter(([, v]) => !v.zu).map(([k]) => k).sort();
  const haken = async () => Object.entries(await zustand()).filter(([, v]) => v.haken).map(([k]) => k).sort();
  const sichtbar = sel => page.evaluate(s => [...document.querySelectorAll(s)].some(e => e.offsetParent !== null), sel);
  const neuLaden = async () => {
    await page.evaluate(async () => { if (typeof cloudSyncFertig === "function") await cloudSyncFertig(); });
    await page.reload(); await zugang.warteAufApp(page, "emulator");
    await page.evaluate(() => { showTab("calc"); buildCalc(); });
  };

  try {
    await page.evaluate(() => {
      historyData = historyData.filter(h => h.datum !== getToday()); saveHistoryStorage();
      globalCfg.kuehe2Modus = "normal"; globalCfg.kategorienAus = []; saveGlobal();
      ["kuehe", "kuehe2", "faersen", "bullen", "trocken", "kaelber"].forEach((k, n) => {
        data[k].items.forEach(i => i.kg = 0); data[k].items[0].kg = 10 + n; data[k].anz = 20; data[k].collapsed = true;
      });
      data.restbullen.collapsed = true; restRation(); data.restRation.items[0].kg = 12; data.restbullen.anz = 9;   // leere Mischungen werden seit 25.12. nicht mehr gespeichert (R8)
      save(); showTab("calc"); buildCalc();
    });

    await pruefe("Start: alle Karten zu, noch kein Haken", async () => {
      assert.deepStrictEqual(await offen(), []);
      assert.deepStrictEqual(await haken(), []);
    });

    await pruefe("Akkordeon: Färsen auf → nur Färsen offen; Bullen auf → Färsen zu; Bullen zu → alle zu", async () => {
      await kopf("faersen").click();
      assert.deepStrictEqual(await offen(), ["faersen"]);
      await kopf("bullen").click();
      assert.deepStrictEqual(await offen(), ["bullen"]);
      assert.strictEqual(await page.evaluate(() => data.faersen.collapsed), true, "Färsen nicht gemerkt zu");
      await kopf("bullen").click();
      assert.deepStrictEqual(await offen(), []);
    });

    await pruefe("Akkordeon auch bei vorher mehreren offenen Karten: Aufklappen lässt nur diese offen", async () => {
      await page.evaluate(() => { data.kuehe.collapsed = false; data.trocken.collapsed = false; save(); buildCalc(); });
      await kopf("kaelber").click();
      assert.deepStrictEqual(await offen(), ["kaelber"]);
    });

    await pruefe("Kühe speichern → Karte klappt zu, Haken im Kopf, History-Eintrag von heute", async () => {
      await kopf("kuehe").click();
      assert.deepStrictEqual(await offen(), ["kuehe"]);
      await page.click(`${karteSel("kuehe")} .save-btn`);
      assert.strictEqual(await page.evaluate(() => historyData.filter(h => h.datum === getToday() && h.kategorie === "kuehe").length), 1);
      assert.deepStrictEqual(await offen(), []);
      assert.deepStrictEqual(await haken(), ["kuehe"]);
      assert.strictEqual((await kopf("kuehe").textContent()).includes("✓"), true);
    });

    await pruefe("Gespeicherte Karte wieder aufklappen: Haken bleibt, Knopf „Gespeichert“ gesperrt (Sperre wie bisher)", async () => {
      await kopf("kuehe").click();
      assert.deepStrictEqual(await offen(), ["kuehe"]);
      assert.deepStrictEqual(await haken(), ["kuehe"]);
      const knopf = page.locator(`${karteSel("kuehe")} .save-btn`);
      assert.strictEqual(await knopf.isDisabled(), true);
      assert.strictEqual((await knopf.textContent()).trim(), "Gespeichert");
      await page.evaluate(() => saveHistory("kuehe"));   // zweites Speichern am selben Tag → Hinweis, kein zweiter Eintrag
      assert.strictEqual(await page.evaluate(() => historyData.filter(h => h.datum === getToday() && h.kategorie === "kuehe").length), 1);
      assert(meldungen.some(m => m.includes("Heute bereits gespeichert")));
      assert.deepStrictEqual(await offen(), ["kuehe"], "Sperre darf die Karte nicht zuklappen");
    });

    await pruefe("Restmischung speichern → zu, Haken (Kategorie „restbullen“)", async () => {
      await kopf("restbullen").click();
      assert.deepStrictEqual(await offen(), ["restbullen"]);
      await page.click(`${karteSel("restbullen")} .save-btn`);
      assert.strictEqual(await page.evaluate(() => historyData.some(h => h.datum === getToday() && h.kategorie === "restbullen")), true);
      assert.deepStrictEqual(await offen(), []);
      assert.deepStrictEqual(await haken(), ["kuehe", "restbullen"]);
    });

    await pruefe("Neu laden: Haken bei Kühe und Restmischung, sonst keiner; Karten zu", async () => {
      await neuLaden();
      assert.deepStrictEqual(await haken(), ["kuehe", "restbullen"]);
      assert.deepStrictEqual(await offen(), []);
    });

    await pruefe("History-Eintrag von heute gelöscht → Haken weg", async () => {
      await page.evaluate(() => { historyData = historyData.filter(h => !(h.datum === getToday() && h.kategorie === "restbullen")); saveHistoryStorage(); buildCalc(); });
      assert.deepStrictEqual(await haken(), ["kuehe"]);
    });

    await pruefe("Dunkle Ansicht + große Schrift: Haken sichtbar, nicht weiß auf weiß, Kopf passt auf den Bildschirm", async () => {
      await page.evaluate(() => { ansichtDunkelSetzen(true); ansichtGrossSetzen(true); buildCalc(); });
      const r = await page.evaluate(() => {
        const h = document.querySelector("#calc .ru-haken"), s = getComputedStyle(h), k = h.closest(".cat-header").getBoundingClientRect();
        return { bg: s.backgroundColor, farbe: s.color, sichtbar: h.offsetParent !== null, rechts: k.right, breite: document.documentElement.clientWidth };
      });
      assert(r.sichtbar, "Haken unsichtbar");
      assert.notStrictEqual(r.bg, r.farbe);
      assert.notStrictEqual(r.bg, "rgb(255, 255, 255)", "dunkel: Haken-Hintergrund noch weiß");
      await page.evaluate(() => { ansichtDunkelSetzen(false); ansichtGrossSetzen(false); buildCalc(); });
    });

    await pruefe("„Zusammen mischen“: Stall 1 speichern → Stall 1 als schmale Zeile „✓ … gespeichert · … kg“, Stall 2 sichtbar, Karte offen", async () => {
      await page.evaluate(() => {
        historyData = historyData.filter(h => h.datum !== getToday()); saveHistoryStorage();
        data.kuehe.items.forEach(i => i.kg = 0); data.kuehe.items[0].kg = 30; data.kuehe.items[1].kg = 10;
        data.kuehe2.items.forEach(i => i.kg = 0); data.kuehe2.items[0].kg = 30; data.kuehe2.items[1].kg = 10;
        data.kuehe2.items[0].name = data.kuehe.items[0].name; data.kuehe2.items[1].name = data.kuehe.items[1].name;
        const m = data.kuehe2.items.find(i => i.type === "mlf"); if (m) m.kg = 4;
        data.kuehe.anz = 37; data.kuehe2.anz = 47; data.kuehe2.zusPlan = null;
        globalCfg.kuehe2Modus = "zusammen"; saveGlobal(); save(); buildCalc();
      });
      assert(await sichtbar(".zusammen-karte"), "keine gemeinsame Karte");
      await kopf("zusammen").click();
      assert.deepStrictEqual(await offen(), ["zusammen"]);
      assert.strictEqual(await page.locator(".ru-stall1").count(), 0, "schmale Zeile schon vor dem Speichern");
      const kg1 = await page.evaluate(() => Math.round(parseFloat(document.getElementById("total-zusammen1").dataset.val)));
      await page.click(".zusammen-total1 .save-btn");
      assert.deepStrictEqual(await offen(), ["zusammen"], "Karte darf nach Stall 1 nicht zuklappen");
      assert.deepStrictEqual(await haken(), [], "Haken schon nach Stall 1");
      const zeile = (await page.textContent(".ru-stall1")).replace(/\s+/g, " ");
      const name = await page.evaluate(() => globalCfg.kueheName);
      assert(zeile.includes(`✓ ${name} gespeichert · ${kg1} kg`), zeile);
      assert(!(await sichtbar(".zusammen-total1")), "Gesamt Stall 1 noch sichtbar");
      assert(!(await sichtbar(".zusammen-abladen")), "Abladen Stall 1 noch sichtbar");
      assert.strictEqual(await page.evaluate(() => document.querySelector(".zusammen-karte > .cat-body > table").offsetParent), null, "Grundmischung noch sichtbar");
      assert(await sichtbar(".zusammen-total2 .save-btn"), "Speichern Stall 2 fehlt");
      assert(await sichtbar(".zusammen-rest"), "Rest an Stall 2 fehlt");
      assert(await sichtbar(".zusammen-anz2"), "Tierzahl Stall 2 fehlt");
    });

    await pruefe("Schmale Zeile antippen → Stall 1 wieder ganz zu sehen; nochmal → wieder schmal", async () => {
      await page.click(".ru-stall1");
      assert(await sichtbar(".zusammen-total1") && await sichtbar(".zusammen-abladen"));
      assert(await sichtbar(".ru-stall1"), "Zeile zum Zuklappen fehlt");
      await page.click(".ru-stall1");
      assert(!(await sichtbar(".zusammen-total1")));
    });

    await pruefe("Neu laden mit nur Stall 1 gespeichert: weiterhin schmal", async () => {
      await neuLaden();
      if (await page.evaluate(() => data.kuehe.collapsed)) await kopf("zusammen").click();
      assert(await sichtbar(".ru-stall1"));
      assert(!(await sichtbar(".zusammen-total1")));
      assert(await sichtbar(".zusammen-total2 .save-btn"));
    });

    await pruefe("Stall 2 speichern → Karte zu mit Haken, keine schmale Zeile mehr", async () => {
      await page.click(".zusammen-total2 .save-btn");
      assert.strictEqual(await page.evaluate(() => historyData.filter(h => h.datum === getToday() && (h.kategorie === "kuehe" || h.kategorie === "kuehe2")).length), 2);
      assert.deepStrictEqual(await offen(), []);
      assert.deepStrictEqual(await haken(), ["zusammen"]);
      await kopf("zusammen").click();
      assert.strictEqual(await page.locator(".ru-stall1").count(), 0);
      assert(await sichtbar(".zusammen-total1") && await sichtbar(".zusammen-total2"));
    });

    await pruefe("Testschalter aus (wie in den Vergleichstests): kein Haken, Akkordeon aus", async () => {
      await page.evaluate(() => { window.rechnerUebersichtTestAus = true; globalCfg.kuehe2Modus = "normal"; saveGlobal(); data.bullen.collapsed = false; save(); buildCalc(); });
      assert.deepStrictEqual(await haken(), []);
      const vorher = await offen();
      await kopf("faersen").click();
      assert.deepStrictEqual(await offen(), [...vorher, "faersen"].sort());
      await page.evaluate(() => { window.rechnerUebersichtTestAus = false; buildCalc(); });
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
