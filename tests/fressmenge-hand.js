// Test Wunsch Fritz 03.12.2026: „✍️ Futter von Hand“ – Futterzeile wie im Berater-PDF eintragen (kg FM, kg TM, NEL, XP, nXP,
// RNB, Ca, P, Preis). Werte je kg FM müssen genau wie beim PDF-Import derselben Zeile sein. Bilder nach tests/.tmp/bilder.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-hand.js"
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5099;
const BILDER = path.join(__dirname, ".tmp", "bilder");

async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily: { time: [], temperature_2m_max: [], relative_humidity_2m_mean: [], precipitation_sum: [] } }) }));
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
  // PDF-Zeile Gras 2. Schnitt (Werte wie im GS-agri-Rationsblatt)
  const ZEILE = { fm: 29, tm: 10.1, nel: 67.6, rp: 817, nxp: 1403, rnb: -93.9, ca: 16.1, p: 20.2, preis: 45 };
  const EINGABE = { name: "Gras 2. Schnitt", fm: "29", tm: "10,1", nel: "67,6", rp: "817", nxp: "1403", rnb: "-93,9", ca: "16,1", p: "20,2", preis: "45" };
  const ausfuellen = async e => { for (const [k, v] of Object.entries(e)) await page.fill("#fm-hand-" + k, v); };
  const komp = n => page.evaluate(n => JSON.parse(JSON.stringify(fmCfg.komponenten[n] || null)), n);

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(() => {
      fmCfg.an = true; fmZu.futtermittel = false;
      fmCfg.komponenten = {
        Maissilage: [{ ab: "2026-11-05", ts: 35, nel: 2.3, rp: 28, nxp: 46, rnb: -3, ca: 0.6, p: 0.7, preis: 45, quelle: "test.pdf" }],
        agf: [{ ab: "2026-11-05", ts: 89, nel: 6.9, rp: 287, nxp: 202, rnb: 14, ca: 21, p: 8, preis: 370, quelle: "test.pdf" }]
      };
      const k = data.kuehe.items; k.forEach(i => i.kg = 0); k[0].name = "Maissilage"; k[0].kg = 30; k[1].name = "Gras 2. Schnitt"; k[1].kg = 29;
      k.find(i => i.type === "agf").kg = 3;
      fmSpeichern(); showTab("fressmenge"); fmBauen(); window.scrollTo(0, 0);
    });

    await pruefe("Knopf „✍️ Futter von Hand“ unter „Neues PDF“; Bild hand-knopf.png", async () => {
      const k = page.locator("#fm-hand-knopf");
      assert.strictEqual(await k.count(), 1); assert((await k.innerText()).includes("Futter von Hand"));
      await page.locator("#fm-rationen").scrollIntoViewIfNeeded();
      await page.locator("#fm-rationen").screenshot({ path: path.join(BILDER, "hand-knopf.png") });
    });

    await pruefe("Formular: Felder in PDF-Reihenfolge, Namensvorschläge, nichts breiter als 400 px", async () => {
      await page.click("#fm-hand-knopf");
      const r = await page.evaluate(() => {
        const f = document.getElementById("fm-hand");
        const labels = [...f.querySelectorAll("label")].map(l => l.firstChild.textContent.trim());
        const opts = [...document.querySelectorAll("#fm-hand-namen option")].map(o => o.value);
        const breit = [...f.querySelectorAll("*")].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).map(e => e.tagName + "#" + e.id);
        return { labels, opts, breit, scroll: document.documentElement.scrollWidth };
      });
      assert.deepStrictEqual(r.labels, ["Name", "kg FM", "kg TM", "NEL MJ", "XP g", "nXP g", "RNB g", "Ca g", "P g", "Preis €/t"]);
      assert(r.opts.includes("Maissilage") && r.opts.includes("Gras 2. Schnitt") && r.opts.includes(await page.evaluate(() => globalCfg.agfName)), r.opts.join(", "));
      assert.deepStrictEqual(r.breit, []); assert(r.scroll <= 400, "Seite " + r.scroll);
    });

    await pruefe("Live-Kontrolle: TS 34,8 % und je kg TM NEL 6,7 · XP 81 · nXP 139; Bild hand-formular.png", async () => {
      await ausfuellen(EINGABE);
      const t = await page.locator("#fm-hand-vorschau").innerText();
      assert(t.includes("TS: 34,8 %") && t.includes("NEL 6,7 MJ") && t.includes("XP 81 g") && t.includes("nXP 139 g"), t);
      await page.locator("#fm-hand").screenshot({ path: path.join(BILDER, "hand-formular.png") });
    });

    await pruefe("Fehler: kg TM größer als kg FM → Hinweis, nichts gespeichert; Formular bleibt offen", async () => {
      await page.fill("#fm-hand-tm", "30");
      await page.click("#fm-hand-speichern");
      assert((await page.locator("#fm-hand-fehler").innerText()).includes("kg TM kann nicht größer sein als kg FM"));
      assert.strictEqual(await komp("Gras 2. Schnitt"), null);
      assert.strictEqual(await page.locator("#fm-hand").count(), 1);
      await page.fill("#fm-hand-fm", ""); await page.click("#fm-hand-speichern");
      assert((await page.locator("#fm-hand-fehler").innerText()).includes("kg FM"));
      await page.fill("#fm-hand-fm", "29"); await page.fill("#fm-hand-tm", "10,1"); await page.fill("#fm-hand-ca", "abc"); await page.click("#fm-hand-speichern");
      assert((await page.locator("#fm-hand-fehler").innerText()).includes("Ca g: bitte eine Zahl"));
      await page.fill("#fm-hand-ca", "16,1");
    });

    await pruefe("Speichern = genau wie PDF-Import derselben Zeile (je kg FM, TS, Preis), quelle „von Hand“, ab heute", async () => {
      await page.click("#fm-hand-speichern");
      assert.strictEqual(await page.locator("#fm-hand").count(), 0);
      const hand = await komp("Gras 2. Schnitt");
      // dieselbe Zeile über den echten PDF-Import übernehmen (unter anderem Namen) und vergleichen
      const pdf = await page.evaluate(w => {
        fmImport = { datei: "test.pdf", bestaetigt: true, seiten: [{ datum: fmIso(new Date()), fehler: [], hinweise: [], zeilen: [{ name: "Gras 2. Schnitt", werte: w, unsicher: [], ziel: { typ: "futter", name: "Gras PDF" } }] }] };
        fmImportUebernehmen(); return JSON.parse(JSON.stringify(fmCfg.komponenten["Gras PDF"][0]));
      }, ZEILE);
      assert.strictEqual(hand.length, 1);
      const h = hand[0];
      ["ts", "nel", "rp", "nxp", "rnb", "ca", "p", "preis"].forEach(k => assert.strictEqual(h[k], pdf[k], `${k}: Hand ${h[k]} / PDF ${pdf[k]}`));
      nah(h.ts, 10.1 / 29 * 100, 1e-12, "TS"); nah(h.rnb, -93.9 / 29, 1e-12, "RNB negativ");
      assert.strictEqual(h.quelle, "von Hand"); assert.strictEqual(h.ab, await page.evaluate(() => fmIso(new Date())));
      assert(!h.geschaetzt && !h.ohneNel, "alle Werte da → nicht geschätzt");
      const t = await page.locator("#fm-rationen .fm-futtermittel").innerText();
      assert(t.includes("Gras 2. Schnitt\t45,00\t34,8"), t);
      assert.strictEqual(await page.locator("#fm-ohne-werte").count(), 0, "Kasten „Ohne Nährwerte“ müsste weg sein");
      await page.evaluate(() => { delete fmCfg.komponenten["Gras PDF"]; fmSpeichern(); });
    });

    await pruefe("Gleicher Name → neuer Stand angehängt (alter bleibt); Ration rechnet mit dem neuen Stand", async () => {
      await page.click("#fm-hand-knopf");
      assert((await page.locator("#fm-hand-vorschau").innerText()).includes("–"));
      await ausfuellen({ ...EINGABE, tm: "11,6", nel: "75,4", preis: "48" });
      assert((await page.locator("#fm-hand-vorschau").innerText()).includes("gibt es schon"));
      await page.click("#fm-hand-speichern");
      const l = await komp("Gras 2. Schnitt");
      assert.strictEqual(l.length, 2); nah(l[1].ts, 11.6 / 29 * 100, 1e-12, "neue TS"); assert.strictEqual(l[1].preis, 48); nah(l[0].ts, 10.1 / 29 * 100, 1e-12, "alter Stand");
      const r = await page.evaluate(() => fmRationVon("kuehe").total);
      nah(r.tm, 30 * 0.35 + 11.6 + 3 * 0.89, 1e-9, "kg TM der Ration"); nah(r.nel, 30 * 2.3 + 75.4 + 3 * 6.9, 1e-9, "NEL der Ration");
    });

    await pruefe("AGF-Anzeigename → Schlüssel „agf“ (neuer Stand), kein neues Futter mit dem Namen", async () => {
      const name = await page.evaluate(() => globalCfg.agfName);
      await page.click("#fm-hand-knopf");
      await ausfuellen({ name, fm: "3", tm: "2,67", nel: "20,7", rp: "861", nxp: "606", rnb: "42", ca: "63", p: "24", preis: "380" });
      await page.click("#fm-hand-speichern");
      const r = await page.evaluate(n => ({ agf: JSON.parse(JSON.stringify(fmCfg.komponenten.agf)), extra: !!fmCfg.komponenten[n] }), name);
      assert.strictEqual(r.agf.length, 2); assert.strictEqual(r.extra, false); assert.strictEqual(r.agf[1].preis, 380); nah(r.agf[1].nel, 6.9, 1e-12, "NEL AGF");
    });

    await pruefe("Neues Futter nur mit kg FM/TM (NEL leer) → 0, geschätzt (≈), steht im Kasten „Ohne Nährwerte“; Preis leer = kein Preis", async () => {
      await page.evaluate(() => { const k = data.kuehe.items; k[2].name = "Trans 100"; k[2].kg = 0.1; save(); fmBauen(); });   // speichern wie die App, sonst holt der Server den alten Stand zurück
      assert((await page.locator("#fm-ohne-werte").innerText()).includes("Trans 100"));
      await page.click("#fm-hand-knopf");
      await ausfuellen({ name: "Trans 100", fm: "0,1", tm: "0,098" });
      await page.click("#fm-hand-speichern");
      const x = (await komp("Trans 100"))[0];
      assert.deepStrictEqual([x.nel, x.rp, x.nxp, x.rnb, x.ca, x.p, x.geschaetzt, x.ohneNel, "preis" in x], [0, 0, 0, 0, 0, 0, true, true, false]);
      nah(x.ts, 98, 1e-9, "TS");
      assert((await page.locator("#fm-ohne-werte").innerText()).includes("Trans 100"), "Kasten zeigt Trans 100 nicht mehr");
      const t = await page.locator("#fm-rationen .fm-futtermittel").innerText();
      assert(t.includes("Trans 100\t–\t98,0 ≈"), t);
      // NEL über den bisherigen Dialog nachgetragen → raus aus dem Kasten
      page.removeAllListeners("dialog");
      const antworten = ["Trans 100", "446", "98", "5"];
      page.on("dialog", d => d.accept(d.type() === "prompt" ? (antworten.length ? antworten.shift() : d.defaultValue()) : undefined));
      await page.click('#fm-rationen tr[data-futter="Trans 100"]');
      const y = await komp("Trans 100");
      assert.strictEqual(y.length, 2); assert.strictEqual(y[1].nel, 5); assert(!y[1].ohneNel);
      assert.strictEqual(await page.locator("#fm-ohne-werte").count(), 0);
      page.removeAllListeners("dialog"); page.on("dialog", d => d.accept());
    });

    await pruefe("Ähnlicher Name: Rückfrage „Meinst du …?“ – OK = dort eintragen, Abbrechen = neues Futter; genauer Name fragt nicht", async () => {
      await page.evaluate(() => { fmCfg.komponenten["Gras 05-25/Dairy"] = [{ ab: "2026-11-05", ts: 38, nel: 2.4, rp: 60, nxp: 50, rnb: -1, ca: 2, p: 1, preis: 40, quelle: "test.pdf" }]; fmSpeichern(); });
      const fragen = [];
      const mitAntwort = ok => { page.removeAllListeners("dialog"); page.on("dialog", d => { fragen.push(d.message()); ok ? d.accept() : d.dismiss(); }); };
      mitAntwort(true);
      await page.click("#fm-hand-knopf"); await ausfuellen({ name: "gras 05 25", fm: "20", tm: "7,6" }); await page.click("#fm-hand-speichern");
      assert(fragen[0] && fragen[0].includes("Meinst du „Gras 05-25/Dairy“?") && fragen[0].includes("als neues Futter „gras 05 25“ anlegen"), fragen.join(" | "));
      let r = await page.evaluate(() => ({ dairy: fmCfg.komponenten["Gras 05-25/Dairy"].length, neu: !!fmCfg.komponenten["gras 05 25"] }));
      assert.deepStrictEqual(r, { dairy: 2, neu: false });
      mitAntwort(false);
      await page.click("#fm-hand-knopf"); await ausfuellen({ name: "Gras 05-25", fm: "20", tm: "7,6" }); await page.click("#fm-hand-speichern");
      assert.strictEqual(fragen.length, 2);
      r = await page.evaluate(() => ({ dairy: fmCfg.komponenten["Gras 05-25/Dairy"].length, neu: (fmCfg.komponenten["Gras 05-25"] || []).length }));
      assert.deepStrictEqual(r, { dairy: 2, neu: 1 });
      await page.click("#fm-hand-knopf"); await ausfuellen({ name: "Gras 05-25", fm: "20", tm: "7,6" }); await page.click("#fm-hand-speichern");
      assert.strictEqual(fragen.length, 2, "genauer Name darf nicht fragen");
      assert.strictEqual(await page.evaluate(() => fmCfg.komponenten["Gras 05-25"].length), 2);
      page.removeAllListeners("dialog"); page.on("dialog", d => d.accept());
    });

    await pruefe("Abbrechen: Formular zu, nichts gespeichert", async () => {
      const vorher = await page.evaluate(() => JSON.stringify(fmCfg.komponenten));
      await page.click("#fm-hand-knopf"); await ausfuellen({ name: "Stroh", fm: "1", tm: "0,9" }); await page.click("#fm-hand-abbrechen");
      assert.strictEqual(await page.locator("#fm-hand").count(), 0);
      assert.strictEqual(await page.evaluate(() => JSON.stringify(fmCfg.komponenten)), vorher);
    });

    assert(!meldungen.some(m => m.startsWith("SEITENFEHLER")), meldungen.filter(m => m.startsWith("SEITENFEHLER")).join(" | "));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.message); }
  await browser.close(); server.close();
  console.log(fehler ? `FRESSMENGE-HAND ROT (${fehler})` : "FRESSMENGE-HAND GRÜN");
  process.exit(fehler ? 1 : 0);
}
main();
