// Test Einstellungen in antippbaren Gruppen (Wunsch Fritz 13.12.2026) – nur Anordnung, Inhalte/Funktionen gleich.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fm-einst-gruppen.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5231;
const S1 = szenarien[0];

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
  await page.clock.setFixedTime(new Date(S1.heute));
  await zugang.neueRechnung(context);   // gehört zum neuen Aussehen (4a, 25.12.)
  await zugang.vorbereiten(context, page, "emulator");
  await context.addInitScript(() => { window.einstGruppenTestOffen = false; });   // hier wie beim Landwirt: Standard zu
  await page.goto(`http://localhost:${PORT}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");
  await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(S1.backup)) });
  await page.waitForFunction(() => historyData.length > 10);

  const sichtbar = sel => page.locator(sel).first().isVisible();
  const kopf = id => page.locator(`.einst-kopf[data-gruppe="${id}"]`);
  // Alles, was buildSettings erzeugt, liegt in Gruppen – nichts lose, nichts doppelt
  const ordnung = () => page.evaluate(() => {
    const s = document.getElementById("settings");
    const lose = [...s.childNodes].filter(n => !(n.nodeType === 1 && (n.classList.contains("einst-teil") || n.classList.contains("einst-kopf"))) && (n.nodeType === 1 || n.textContent.trim()));
    return { lose: lose.length, koepfe: s.querySelectorAll(".einst-kopf").length, betriebKopf: document.querySelectorAll("#einst-betrieb-kopf .einst-kopf").length,
      felder: s.querySelectorAll("input, select").length };
  });

  try {
    let felderVorher;
    await pruefe("Start: vier Gruppen, alle zu, nichts lose", async () => {
      await page.evaluate(() => showTab("settings"));
      const o = await ordnung(); felderVorher = o.felder;
      assert.deepStrictEqual([o.lose, o.koepfe, o.betriebKopf], [0, 3, 1]);
      for (const id of ["rationen", "dosierer", "sonstiges", "betrieb"]) assert(await kopf(id).isVisible(), "Kopf " + id);
      for (const sel of ["#edit-kuehe", "#settings select", "#kategorien-wahl", "#fm-haupt", "#einladen-knopf"]) assert(!(await sichtbar(sel)), sel + " sichtbar");
      // Reihenfolge auf dem Bildschirm: Rationen, Dosierer, Sonstiges, Betrieb
      const y = await page.evaluate(() => ["rationen", "dosierer", "sonstiges", "betrieb"].map(id => document.querySelector(`.einst-kopf[data-gruppe="${id}"]`).getBoundingClientRect().top));
      assert.deepStrictEqual([...y].sort((a, b) => a - b), y);
    });

    await pruefe("Rationen antippen: Futterlisten + Sortierung sichtbar, Rest bleibt zu", async () => {
      await kopf("rationen").click();
      assert(await sichtbar("#edit-kuehe") && await sichtbar("#settings button.sort-active, #settings button[onclick='toggleSort()']"));
      assert(!(await sichtbar("#fm-haupt")) && !(await page.locator("input[oninput*='agfKg']").isVisible()));
      assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("einstGruppenZu")).rationen), false);
    });

    await pruefe("Neuaufbau (Sortieren an/aus): Gruppen stimmen wieder, Rationen bleibt offen", async () => {
      await page.click("#settings button[onclick='toggleSort()']");
      assert(await sichtbar("#settings .sort-btn"), "Pfeile fehlen");
      let o = await ordnung(); assert.strictEqual(o.lose, 0);
      await page.click("#settings button[onclick='toggleSort()']");
      o = await ordnung(); assert.strictEqual(o.lose, 0); assert.strictEqual(o.felder, felderVorher);
      assert(await sichtbar("#edit-kuehe"));
    });

    await pruefe("Umbenennen der Karte (Überschrift antippen) geht wie bisher", async () => {
      await page.click("#edit-faersen");
      await page.keyboard.press("Control+A"); await page.keyboard.type("Rinder");
      await page.evaluate(() => document.activeElement.blur());
      assert.strictEqual(await page.evaluate(() => globalCfg.faersenName), "Rinder");
      assert((await ordnung()).lose === 0 && await sichtbar("#edit-faersen"));
    });

    await pruefe("Tippen in eine Futtermenge: Fokus bleibt, Wert gespeichert", async () => {
      const f = page.locator("#settings input[oninput*=\"data['kuehe'].items[0].kg\"]");
      await f.click(); await f.fill("7.5");
      assert.strictEqual(await page.evaluate(() => data.kuehe.items[0].kg), 7.5);
      assert(await f.evaluate(e => e === document.activeElement), "Fokus weg");
    });

    await pruefe("Dosierer, Sonstiges (mit Fressmengen-Schalter), Betrieb einzeln aufklappen", async () => {
      await kopf("dosierer").click();
      assert(await page.locator("input[oninput*='agfKg']").isVisible());
      await kopf("sonstiges").click();
      assert(await sichtbar("#fm-haupt") && await sichtbar("#settings select:not(#restziel-wahl)"));
      await kopf("betrieb").click();
      assert(await sichtbar("#einladen-knopf"));
      await kopf("rationen").click();
      assert(!(await sichtbar("#edit-kuehe")) && await sichtbar("#einladen-knopf"));
    });

    await pruefe("Andere Reiter: Gruppen-Köpfe und Betrieb nicht sichtbar", async () => {
      await page.evaluate(() => showTab("calc"));
      assert(!(await page.locator(".einst-kopf:visible").count()));
      assert(!(await sichtbar("#einladen-knopf")) && !(await sichtbar("#fm-haupt")));
    });

    await pruefe("Neu laden: Auf/Zu bleibt (nur in diesem Gerät gemerkt)", async () => {
      await page.reload(); await zugang.warteAufApp(page, "emulator");
      await page.evaluate(() => showTab("settings"));
      assert(!(await sichtbar("#edit-kuehe")), "Rationen offen");
      assert(await page.locator("input[oninput*='agfKg']").isVisible() && await sichtbar("#fm-haupt") && await sichtbar("#einladen-knopf"));
      assert.strictEqual((await ordnung()).lose, 0);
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
