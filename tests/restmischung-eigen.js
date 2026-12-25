// Test: Restmischung mit EIGENER Ration (Fritz 02.12.2026). Nur gegen den Emulator.
//  1. Beim ersten Start (Daten ohne eigene Ration) wird die bisher benutzte Ration (Bullen) einmalig kopiert.
//  2. Mit Fritz-ähnlichen Werten (Reste 435/600 aus zwei Kuhmischungen, Ziel 818) sind Ist/Soll/Summe, Endsumme,
//     „abladen bis“, History-Eintrag und Lager-Abzug genau wie in der Fassung VOR der Umstellung (Commit 02a9c0c).
//  3. Danach ändert eine Änderung der Bullen-Ration die Restmischung nicht – und umgekehrt.
//  4. Ohne Reste wird aus der Ration genau bis zum Zielgewicht gemischt.
//  5. Die eigene Ration bleibt nach dem Neuladen erhalten und ein zweites Gerät im Betrieb sieht sie.
// Start: powershell -File tests\emulator.ps1 "node tests/restmischung-eigen.js"
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { execSync } = require("child_process");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT_NEU = 5071, PORT_VORHER = 5072;
const VORHER_COMMIT = "02a9c0c";
const VORHER = path.join(__dirname, ".tmp", "vorher-restration");
const S1 = szenarien[0];

// Fritz-ähnliche Rationen (Zahlen gerundet wie auf dem Tablet, Namen gleich, damit Rest und Ration zusammenpassen)
const BACKUP = JSON.parse(JSON.stringify(S1.backup));
const futter = (liste) => [...liste, ...[5, 6, 7].map(n => ({ name: "Futter " + n, kg: 0 }))];
BACKUP.data.kuehe = { anz: 38, collapsed: false, items: futter([{ name: "Stroh", kg: 0.2 }, { name: "Schnitt 5", kg: 12 }, { name: "Schnitt 2", kg: 5.5 },
  { type: "agf", kg: 3 }, { name: "Mais", kg: 28 }, { name: "Salz", kg: 0.015 }, { type: "mlf", kg: 0 }, { type: "wasser", kg: 2 }]) };
BACKUP.data.kuehe2 = { anz: 57, collapsed: false, rest: 0, ziel: 0, items: futter([{ name: "Stroh", kg: 0.2 }, { name: "Schnitt 5", kg: 12 }, { name: "Schnitt 2", kg: 4.5 },
  { type: "mlf", kg: 5 }, { type: "agf", kg: 3 }, { name: "Mais", kg: 26 }, { name: "Salz", kg: 0.015 }, { type: "wasser", kg: 2 }]) };
BACKUP.data.bullen = { anz: 36, collapsed: false, items: futter([{ name: "Schnitt 5", kg: 3.5 }, { name: "Schnitt 2", kg: 3.5 }, { type: "mlf", kg: 0 },
  { type: "agf", kg: 1.5 }, { name: "Mais", kg: 14.5 }, { type: "wasser", kg: 0 }]) };
BACKUP.globalCfg.restQuellen = ["kuehe", "kuehe2"];
BACKUP.globalCfg.wasserName = "Wasser";   // die Vergleichsfassung zeigt sonst je nach Zeitpunkt „undefined“
delete BACKUP.data.restRation;

async function tabelle(page) {
  return page.evaluate(() => [...document.querySelectorAll(".cat-restbullen + .cat-body table tr")].slice(1)
    .filter(tr => !tr.classList.contains("design-aus"))
    .map(tr => [...tr.querySelectorAll("td")].map(td => { const c = td.cloneNode(true); c.querySelectorAll(".rest-auffuellen").forEach(e => e.remove()); return c.textContent.trim(); }))
    .filter(z => z.length === 5));
}
const feld = (page, i) => page.locator(".cat-restbullen + .cat-body input[type=number]").nth(i);
async function eingeben(page, rest, rest2, ziel) {
  await page.evaluate(() => showTab("calc"));
  for (const [i, v] of [[0, rest], [1, rest2], [2, ziel]]) { if (v === null) continue; await feld(page, i).fill(String(v)); await feld(page, i).blur(); }
}
async function stand(page) {
  return { tabelle: await tabelle(page), ende: await page.evaluate(() => restbullenEnde), abladen: await page.evaluate(() => fmRestAbladenGesamt()),
    anz: await page.evaluate(() => data.restbullen.anz), ziel: await page.evaluate(() => data.restbullen.ziel) };
}

async function oeffne(browser, port) {
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await page.clock.setFixedTime(new Date(S1.heute));
  await zugang.vorbereiten(context, page, "emulator");
  if (port === PORT_NEU) await zugang.neueRechnung(context);
  await page.goto(`http://localhost:${port}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");
  await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(BACKUP)) });
  await page.waitForFunction(() => historyData.length > 10);
  await page.waitForTimeout(500);
  return { context, page, meldungen };
}

async function main() {
  fs.mkdirSync(VORHER, { recursive: true });
  fs.writeFileSync(path.join(VORHER, "index.html"), execSync(`git show ${VORHER_COMMIT}:index.html`, { cwd: path.join(__dirname, "..") }));
  const sNeu = await starteServer(path.join(__dirname, ".."), PORT_NEU), sVorher = await starteServer(VORHER, PORT_VORHER);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  try {
    const neu = await oeffne(browser, PORT_NEU), vorher = await oeffne(browser, PORT_VORHER);
    const N = neu.page, V = vorher.page;

    await pruefe("Erster Start: Ration der Restmischung = Kopie der Bullen-Ration (eigenes Objekt)", async () => {
      const r = await N.evaluate(() => ({ gleich: JSON.stringify(data.restRation.items) === JSON.stringify(data.bullen.items), eigen: data.restRation.items !== data.bullen.items && data.restRation.items[0] !== data.bullen.items[0] }));
      assert.deepStrictEqual(r, { gleich: true, eigen: true });
    });

    let fritzNeu;
    await pruefe("Reste 435/600, Ziel 818: Ist/Soll/Summe, Endsumme, abladen bis – genau wie vorher", async () => {
      await eingeben(N, 435, 600, 818); await eingeben(V, 435, 600, 818);
      fritzNeu = await stand(N); const v = await stand(V);
      if (JSON.stringify(fritzNeu) !== JSON.stringify(v)) { console.log("   neu:    " + JSON.stringify(fritzNeu)); console.log("   vorher: " + JSON.stringify(v)); }
      assert.deepStrictEqual(fritzNeu, v);
      assert.strictEqual(fritzNeu.anz, 36);
      assert(fritzNeu.tabelle.length >= 4, JSON.stringify(fritzNeu.tabelle));
      console.log("   Tabelle:", JSON.stringify(fritzNeu.tabelle.map(z => [z[0], z[2], z[4]])), "Ende", fritzNeu.ende);
    });

    await pruefe("Speichern: History-Eintrag und Lager-Abzug genau wie vorher", async () => {
      const lies = async p => {
        const vor = await p.evaluate(() => ({ agf: lagerData.agf.bestand, mlf: lagerData.mlf.bestand }));
        await p.click(`button[onclick="saveRestBullenHistory()"]`);
        return p.evaluate(v => { const e = historyData.find(h => h.kategorie === "restbullen" && h.datum === getToday());
          return { futter: e.futter.map(f => [f.name, +f.kg.toFixed(6)]), gesamt: +e.gesamt.toFixed(6), tiere: e.tiere, agf: +(v.agf - lagerData.agf.bestand).toFixed(6), mlf: +(v.mlf - lagerData.mlf.bestand).toFixed(6) }; }, vor);
      };
      assert.deepStrictEqual(await lies(N), await lies(V));
    });

    await pruefe("Weniger Rest (300/200, Ziel 818 – Grundfutter wird aufgefüllt): genau wie vorher", async () => {
      await eingeben(N, 300, 200, 818); await eingeben(V, 300, 200, 818);
      const n = await stand(N);
      assert.deepStrictEqual(n, await stand(V));
      console.log("   Tabelle:", JSON.stringify(n.tabelle.map(z => [z[0], z[1], z[2], z[4]])));
      await eingeben(N, 435, 600, 818); await eingeben(V, 435, 600, 818);
      fritzNeu = await stand(N);
    });

    await pruefe("Bullen-Ration ändern (Mais 14,5 → 20, AGF 1,5 → 2) → Restmischung bleibt gleich", async () => {
      await N.evaluate(() => showTab("settings"));
      await N.locator(`#settings input[oninput*="data['bullen'].items[4].kg"]`).fill("20");
      await N.locator(`#settings input[oninput*="data['bullen'].items[3].kg"]`).fill("2");
      await N.evaluate(() => showTab("calc"));
      assert.strictEqual(await N.evaluate(() => data.bullen.items[4].kg), 20);
      assert.deepStrictEqual((await stand(N)).tabelle, fritzNeu.tabelle);
      assert.strictEqual(await N.evaluate(() => data.restRation.items[4].kg), 14.5);
    });

    await pruefe("Ohne Reste (Felder leer): ganze Mischung aus der Ration genau bis zum Zielgewicht 818 kg", async () => {
      await eingeben(N, "", "", null);
      const s = await stand(N);
      const letzte = s.tabelle[s.tabelle.length - 1];
      assert.strictEqual(letzte[4], "818.0", JSON.stringify(s.tabelle));
      assert(s.tabelle.every(z => z[1] === "0.0"), "Ist muss überall 0 sein");
      assert.strictEqual(s.abladen, 818);
      // Kraftfutter (AGF) voll nach Ration × Tiere wie bisher, nur die Grundfutter werden angeglichen
      assert.strictEqual(s.tabelle.find(z => z[0] === "Kraftfutter AGF")[2], "54.0");
      console.log("   ohne Rest:", JSON.stringify(s.tabelle.map(z => [z[0], z[2], z[4]])));
    });

    await pruefe("Ohne Reste, Zielgewicht = Tiere × Ration (Bullenzahl 30 eingegeben): genau wie vorher", async () => {
      await eingeben(V, "", "", null);
      for (const p of [N, V]) { await feld(p, 3).fill("30"); await feld(p, 3).blur(); }
      assert.deepStrictEqual(await stand(N), await stand(V));
      assert.strictEqual((await stand(N)).ziel, 30 * 23);
    });

    await pruefe("Ration der Restmischung in den Einstellungen ändern → Restmischung ändert sich, Bullenkarte nicht", async () => {
      const bullenKarte = () => N.evaluate(() => { showTab("calc"); return document.querySelector(".cat-bullen").closest(".category").innerText; });
      const vorK = await bullenKarte();
      await N.evaluate(() => showTab("settings"));
      assert(await N.locator("#rest-ration").isVisible(), "Bereich „Ration Restmischung“ fehlt");
      await N.locator(`#rest-ration input[oninput*="data.restRation.items[4].kg"]`).fill("16");
      assert.strictEqual(await N.evaluate(() => data.restRation.items[4].kg), 16);
      assert.strictEqual(await bullenKarte(), vorK);
      // ohne Rest bleibt das Zielgewicht (690 kg) – mehr Mais im Verhältnis, Summe bleibt 690
      const vor = (await stand(V)).tabelle, s = await stand(N);
      assert.strictEqual(s.tabelle[s.tabelle.length - 1][4], "690.0", JSON.stringify(s.tabelle));
      assert(parseFloat(s.tabelle.find(z => z[0] === "Mais")[2]) > parseFloat(vor.find(z => z[0] === "Mais")[2]), JSON.stringify(s.tabelle));
    });

    await pruefe("Neu laden (aus dem Betrieb): eigene Ration bleibt (Mais 16), wird nicht neu kopiert", async () => {
      await zugang.vorNeuladen(N, "emulator");
      await N.reload(); await zugang.warteAufApp(N, "emulator"); await N.waitForTimeout(800);
      assert.deepStrictEqual(await N.evaluate(() => [data.restRation.items[4].kg, data.bullen.items[4].kg]), [16, 20]);
    });

    await pruefe("Zweites Gerät im Betrieb sieht die eigene Ration", async () => {
      const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" }), p = await ctx.newPage();
      p.on("dialog", d => d.accept());
      await p.clock.setFixedTime(new Date(S1.heute));
      await zugang.vorbereiten(ctx, p, "emulator");
      await zugang.neueRechnung(ctx);
      await p.goto(`http://localhost:${PORT_NEU}/?emulator=1`);
      await p.waitForFunction(() => typeof geraeteUid !== "undefined" && geraeteUid, null, { timeout: 30000 });
      await p.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      const betriebId = await N.evaluate(() => betriebId), uid = await p.evaluate(() => geraeteUid);
      await zugang.geraetEintragenOeffentlich(betriebId, uid, "Testgerät 2");
      await p.reload(); await zugang.warteAufApp(p, "emulator", true); await p.waitForTimeout(800);
      assert.deepStrictEqual(await p.evaluate(() => [data.restRation.items[4].kg, data.bullen.items[4].kg]), [16, 20]);
      // Änderung auf Gerät 2 kommt bei Gerät 1 an
      await p.evaluate(() => { showTab("settings"); });
      await p.locator(`#rest-ration input[oninput*="data.restRation.items[0].kg"]`).fill("4");
      await p.evaluate(async () => { await cloudSyncFertig(); });
      await N.waitForFunction(() => data.restRation.items[0].kg === 4, null, { timeout: 15000 });
      await ctx.close();
    });

    // Ration je Tier mit echter Tierzahl (Herdenmanager 46 – hier nachgestellt), Wunsch Fritz 02.12.
    const ration = async (p, werte) => p.evaluate(w => { const it = restRation(); [0, 1, 3, 4].forEach((i, k) => it[i].kg = w[k]); save(); buildCalc(); }, werte);
    await pruefe("Ration je Ø-Tier 2,7/2,7/1,2/11,2, Ziel 818, 46 Tiere, ohne Rest → genau 818 kg, Ergänzer 55,2 kg", async () => {
      await N.evaluate(() => { restHmTiere = () => 46; showTab("calc"); });
      await ration(N, [2.7, 2.7, 1.2, 11.2]);
      await eingeben(N, "", "", 818);
      const s = await stand(N);
      assert.strictEqual(s.tabelle[s.tabelle.length - 1][4], "818.0", JSON.stringify(s.tabelle));
      assert.strictEqual(s.tabelle.find(z => z[0] === "Kraftfutter AGF")[2], "55.2");
      assert.strictEqual(s.abladen, 818);
      assert.strictEqual(await N.evaluate(() => restRechenTiere()), 46);
      console.log("   je Ø-Tier:", JSON.stringify(s.tabelle.map(z => [z[0], z[2], z[4]])));
    });
    await pruefe("Ration je Ø-Tier mit Resten 300/200, Ziel 818 → Waage am Ende 818 + Wasser aus dem Rest", async () => {
      await eingeben(N, 300, 200, null);
      const s = await stand(N), w = s.tabelle.find(z => z[0] === "Wasser");
      assert(Math.abs(parseFloat(s.tabelle[s.tabelle.length - 1][4]) - (818 + parseFloat(w ? w[1] : "0"))) < 0.11, JSON.stringify(s.tabelle));
      console.log("   je Ø-Tier mit Rest:", JSON.stringify(s.tabelle.map(z => [z[0], z[1], z[2], z[4]])));
    });
    await pruefe("Alte Mastbullen-Werte 3,5/3,5/1,5/14,5 mit 46 Tieren und Ziel 818: Ziel hat Vorrang (nicht 46 × 23 = 1058), Ergänzer 54 wie bisher", async () => {
      await ration(N, [3.5, 3.5, 1.5, 14.5]);
      await eingeben(N, "", "", 818);
      const s = await stand(N);
      assert.strictEqual(s.tabelle[s.tabelle.length - 1][4], "818.0", JSON.stringify(s.tabelle));
      assert.strictEqual(s.tabelle.find(z => z[0] === "Kraftfutter AGF")[2], "54.0");
      assert.strictEqual(await N.evaluate(() => restRechenTiere()), 36);
    });
    await pruefe("Ohne Rest und ohne Zielgewicht: 46 Tiere × Ration je Tier (17,8 kg) = 818,8 kg, abladen bis = Tabelle", async () => {
      await ration(N, [2.7, 2.7, 1.2, 11.2]);
      await N.evaluate(() => { data.restbullen.ziel = 0; data.restbullen.anz = 0; data.restbullen.rest = 0; data.restbullen.rest2 = 0; buildCalc(); });
      const s = await stand(N);
      assert.strictEqual(s.tabelle[s.tabelle.length - 1][4], "818.8", JSON.stringify(s.tabelle));
      assert(Math.abs(s.abladen - 818.8) < 1e-6, String(s.abladen));
      await N.evaluate(() => { restHmTiere = () => 0; });
    });

    await pruefe("Altes Backup ohne eigene Ration laden → wieder Kopie der Bullen-Ration", async () => {
      await N.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(BACKUP)) });
      await N.waitForTimeout(800);
      assert.strictEqual(await N.evaluate(() => JSON.stringify(data.restRation.items) === JSON.stringify(data.bullen.items)), true);
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual([...neu.meldungen, ...vorher.meldungen].filter(m => m.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close(); sNeu.close(); sVorher.close();
  }
  console.log(fehler ? `\nRESTMISCHUNG-EIGEN-TEST ROT (${fehler} Fehler)` : "\nRESTMISCHUNG-EIGEN-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
