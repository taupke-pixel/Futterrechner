// Test (Fehler Fritz 08.12.): Restmischungs-Karte mit Fressmenge – „Gesamt“ im kilo-Modus und Feld „Tiere“.
//  1) Gesamt-Feld nur antippen und wieder verlassen ändert nichts (früher stieg die Menge jedes Mal um das Wasser aus dem Rest der Kühe).
//  2) Angezeigte Zahl eingeben → genau dieselbe Zahl steht wieder da. Andere Zahl eingeben → „Gesamt“ zeigt genau diese Zahl.
//  3) kg eingeben → Feld „Tiere“ = Zielgewicht ÷ Ration je Tier (eine Nachkommastelle); Tiere eingeben → Zielgewicht = Tiere × Ration.
//  Seit 10.12. (Fritz, „echte Tierzahl + %“): Feld „Tiere“ = echte Tierzahl (Herdenmanager 30), daneben „+x %“ aus dem Zielgewicht;
//  Tiere eintippen = neue echte Zahl, % bleibt (Zielgewicht = Tiere × (1 + %) × Ration).
//  4) Speichern nimmt die Tierzahl mit; danach ändert Antippen/Verlassen weiter nichts. Spiegel: Gesamt nicht änderbar.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fressmenge-restkilo.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5094;
const URL = `http://localhost:${PORT}/?emulator=1`;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const meldungen = [];
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1100, height: 1400 } });
  await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
  const A = await context.newPage();
  A.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  A.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, A, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
  const restKarte = A.locator("#calc .category", { has: A.locator(".cat-header.cat-restbullen") });
  const tiereFeld = restKarte.locator(".fm-rest-kompakt > div").first().locator("input");
  const stand = () => A.evaluate(() => ({ val: document.getElementById("total-restbullen").dataset.val, text: document.getElementById("total-restbullen").textContent.trim(),
    ziel: data.restbullen.ziel, anz: data.restbullen.anz, rechnet: restGesamtRechnen(), pro: restRationSumme(),
    tiere: document.querySelector("#calc .fm-rest-kompakt > div input").value,
    hm: (document.querySelector("#calc .rest-hm-hinweis") || {}).textContent || "",
    pill: (document.querySelector("#calc .fm-rest-kompakt .fm-prozent") || {}).textContent || "" }));
  // „± %“ aus dem Zielgewicht bei echter Tierzahl hb (seit 10.12.)
  const pillAus = (st, hb) => { const p = Math.round((st.ziel / st.pro / hb - 1) * 1000) / 10; return Math.abs(p) < 0.05 ? "0 %" : (p > 0 ? "+" : "−") + String(Math.abs(p)).replace(".", ",") + " %"; };
  // Gesamt antippen, Wert eintragen (null = nichts tippen) und Feld verlassen
  const gesamt = async wert => {
    await A.click("#total-restbullen");
    await A.waitForSelector("#edit-total-restbullen");
    const gezeigt = await A.inputValue("#edit-total-restbullen");
    if (wert !== null) await A.fill("#edit-total-restbullen", String(wert));
    await A.evaluate(() => document.getElementById("edit-total-restbullen").blur());
    await A.waitForFunction(() => !document.getElementById("edit-total-restbullen"));
    return gezeigt;
  };
  const tiere = async wert => {
    await tiereFeld.focus();
    if (wert !== null) await tiereFeld.fill(String(wert));
    await tiereFeld.blur();
  };

  try {
    await A.goto(URL);
    await zugang.warteAufApp(A, "emulator");
    await A.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
    await A.waitForFunction(() => historyData.length > 10);
    await A.evaluate(() => {
      const gr = (art, alter, anzahl) => ({ art, geschlecht: art === "bulle" ? "m" : "w", rasseCode: "1", altersklasse: alter, tragend: false, tageBisKalbung: null, anzahl });
      fmStall = { geholt: new Date().toISOString(), eintraege: {
        stall1: { id: "stall1", name: "Stall 1", typ: "stall", stall: null, anzahl: 60, gruppen: [gr("kuh", "1500–1529", 60)] },
        stall2: { id: "stall2", name: "Stall 2", typ: "stall", stall: null, anzahl: 40, gruppen: [gr("kuh", "1500–1529", 40)] },
        scheune: { id: "scheune", name: "Scheune", typ: "stall", stall: null, anzahl: 30, gruppen: [gr("bulle", "390–419", 30)] }
      } };
      fmCfg.an = true; fmCfg.kopplung = "X.Y"; fmCfg.milchpreisMlp = "x";
      fmCfg.gruppen = [
        { id: "g1", name: "Kühe Stall 1", karte: "kuehe", art: "rest", staelle: ["stall1"], auswerten: true },
        { id: "g2", name: "Kühe Gruppe 2", karte: "kuehe2", art: "rest", staelle: ["stall2"], auswerten: true },
        { id: "gb", name: "Restmischung", karte: "restbullen", art: "ohne", staelle: ["scheune"], auswerten: true }
      ];
      globalCfg.restQuellen = ["kuehe", "kuehe2"];
      // wie bei Fritz: die Kühe bekommen Wasser, die Restmischung nicht → Wasser aus dem Rest kommt auf das Zielgewicht obendrauf
      data.kuehe.items.push({ type: "wasser", kg: 3 });
      data.kuehe2.items = kopie(data.kuehe.items); data.kuehe2.anz = 40; data.kuehe.anz = 60;
      data.restRation = { items: kopie(data.bullen.items) };
      const pro = restRationSumme();
      data.restbullen = { rest: 130, rest2: 100, ziel: 50 * pro, anz: 50, collapsed: false };
      const h = getToday(); for (let i = historyData.length - 1; i >= 0; i--) if (historyData[i].datum === h) historyData.splice(i, 1);
      saveHistoryStorage(); saveGlobal(); save(); fmSpeichern(); showTab("calc"); kiloMode.restbullen = true; buildCalc();
    });
    const start = await stand();

    await pruefe("Ausgang: „Gesamt“ = Zielgewicht + Wasser aus dem Rest der Kühe; Feld „Tiere“ zeigt 30 (Herdenmanager) + „+66,7 %“ (Ziel = 50 Tiere)", async () => {
      nah(start.ziel, 50 * start.pro, 1e-9, "Ziel");
      assert(parseFloat(start.val) > start.ziel + 5, "kein Wasser aus dem Rest obendrauf: " + JSON.stringify(start));
      assert.strictEqual(start.val, start.rechnet.toFixed(1), "restGesamtRechnen passt nicht zur Anzeige");
      assert.strictEqual(start.tiere, "30");
      assert.strictEqual(start.pill, "+66,7 %"); assert.strictEqual(start.hm, "");
    });

    await pruefe("Fehler 1: Gesamt-Feld 5× antippen und verlassen → Menge, Zielgewicht und Tierzahl bleiben gleich", async () => {
      for (let i = 0; i < 5; i++) {
        assert.strictEqual(await gesamt(null), start.val, "im Feld steht nicht die angezeigte Zahl");
        const s = await stand();
        assert.deepStrictEqual([s.val, s.ziel, s.anz, s.tiere], [start.val, start.ziel, start.anz, start.tiere], "Runde " + (i + 1));
      }
    });

    await pruefe("Angezeigte Zahl selbst eintippen → wieder genau dieselbe Zahl, Zielgewicht unverändert", async () => {
      await gesamt(start.val);
      const s = await stand();
      assert.deepStrictEqual([s.val, s.ziel, s.anz], [start.val, start.ziel, start.anz]);
    });

    await pruefe("Feld „Tiere“ 5× antippen und verlassen → nichts ändert sich", async () => {
      for (let i = 0; i < 5; i++) { await tiere(null); const s = await stand(); assert.deepStrictEqual([s.val, s.ziel, s.anz, s.tiere], [start.val, start.ziel, start.anz, start.tiere], "Runde " + (i + 1)); }
    });

    await pruefe("Fehler 2: 900 kg eingeben → „Gesamt: 900.0 kg“, Zielgewicht = 900 − Wasser aus dem Rest, Tiere = Ziel ÷ Ration (eine Nachkommastelle), Feld 30 + % passend zum Ziel", async () => {
      const wasser = parseFloat(start.val) - start.ziel;
      await gesamt(900);
      const s = await stand();
      assert.strictEqual(s.text, "Gesamt: 900.0 kg");
      nah(s.rechnet, 900, 0.01, "Gesamt gerechnet");
      nah(s.ziel, 900 - wasser, 0.06, "Zielgewicht");
      const soll = Math.round(s.ziel / s.pro * 10) / 10;
      assert.strictEqual(s.anz, soll, "gespeicherte Tierzahl");
      assert.strictEqual(s.tiere, "30", "Feld Tiere"); assert.strictEqual(s.pill, pillAus(s, 30));
      // danach wieder nur antippen/verlassen: bleibt
      for (let i = 0; i < 5; i++) await gesamt(null);
      const s2 = await stand();
      assert.deepStrictEqual([s2.val, s2.ziel, s2.anz, s2.tiere], [s.val, s.ziel, s.anz, s.tiere]);
    });

    await pruefe("Tiere eingeben (echte Zahl): 40 → Tiere = 40 × (1 + %), Zielgewicht = Tiere × Ration, % bleibt, „Gesamt“ = Ziel + Wasser aus dem Rest; 30 zurück", async () => {
      const vor = await stand(), p = parseFloat(vor.pill.replace("−", "-").replace(",", "."));
      await tiere(40);
      let s = await stand();
      const a40 = Math.round(40 * (1 + p / 100) * 10) / 10;
      assert.strictEqual(s.anz, a40); nah(s.ziel, Math.round(a40 * s.pro * 100) / 100, 1e-9, "Zielgewicht"); assert.strictEqual(s.tiere, "40"); assert.strictEqual(s.pill, vor.pill);
      nah(parseFloat(s.val), s.ziel + (parseFloat(start.val) - start.ziel), 0.11, "Gesamt");
      assert.strictEqual(s.val, s.rechnet.toFixed(1));
      assert.strictEqual(s.hm, "");
      await tiere(30);
      s = await stand();
      const a30 = Math.round(30 * (1 + p / 100) * 10) / 10;
      assert.strictEqual(s.anz, a30); nah(s.ziel, Math.round(a30 * s.pro * 100) / 100, 1e-9, "Zielgewicht"); assert.strictEqual(s.tiere, "30"); assert.strictEqual(s.pill, vor.pill);
      // hin und zurück: angezeigtes Gesamt eingeben ändert die 30 Tiere nicht
      await gesamt(s.val);
      const s2 = await stand();
      assert.deepStrictEqual([s2.val, s2.ziel, s2.anz, s2.tiere], [s.val, s.ziel, s.anz, s.tiere]);
    });

    await pruefe("Ohne Rest: 600 kg eingeben → Zielgewicht genau 600, Tiere = 600 ÷ Ration", async () => {
      await A.evaluate(() => { data.restbullen.rest = 0; data.restbullen.rest2 = 0; save(); buildCalc(); });
      await gesamt(600);
      const s = await stand();
      assert.strictEqual(s.ziel, 600); assert.strictEqual(s.val, "600.0");
      assert.strictEqual(s.anz, Math.round(600 / s.pro * 10) / 10); assert.strictEqual(s.tiere, "30"); assert.strictEqual(s.pill, pillAus(s, 30));
      for (let i = 0; i < 3; i++) await gesamt(null);
      assert.strictEqual((await stand()).ziel, 600);
    });

    await pruefe("Mehr Rest im Wagen als eingegeben (100 kg bei 230 kg Rest): Zielgewicht bleibt über 0, Antippen/Verlassen ändert danach nichts", async () => {
      await A.evaluate(() => { data.restbullen.rest = 130; data.restbullen.rest2 = 100; save(); buildCalc(); });
      await gesamt(100);
      const s = await stand();
      assert(s.ziel > 0 && s.ziel <= 100, "Zielgewicht " + s.ziel);
      for (let i = 0; i < 5; i++) await gesamt(null);
      const s2 = await stand();
      assert.deepStrictEqual([s2.val, s2.ziel, s2.anz], [s.val, s.ziel, s.anz]);
    });

    await pruefe("Ohne Zielgewicht: Feld „Tiere“ zeigt den Herdenmanager (30), Antippen/Verlassen von Tiere und Gesamt setzt kein Zielgewicht", async () => {
      await A.evaluate(() => { data.restbullen.ziel = 0; data.restbullen.anz = 0; save(); buildCalc(); });
      const s = await stand();
      assert.strictEqual(s.tiere, "30"); assert.strictEqual(s.hm, ""); assert.strictEqual(s.pill, "0 %");   // seit 11.12. bleibt „0 %“ zum Antippen stehen
      for (let i = 0; i < 3; i++) { await tiere(null); await gesamt(null); }
      const s2 = await stand();
      assert.deepStrictEqual([s2.val, s2.ziel, s2.anz, s2.tiere], [s.val, 0, 0, "30"]);
      // jetzt eine Menge eingeben: genau diese Menge, Tierzahl passend
      await gesamt(800);
      const s3 = await stand();
      assert.strictEqual(s3.val, "800.0"); nah(s3.rechnet, 800, 0.01, "Gesamt gerechnet");
      assert.strictEqual(s3.anz, Math.round(s3.ziel / s3.pro * 10) / 10); assert.strictEqual(s3.tiere, "30"); assert.strictEqual(s3.pill, pillAus(s3, 30));
    });

    await pruefe("Speichern: Eintrag mit der Tierzahl der Karte; danach ändert Antippen/Verlassen weiter nichts", async () => {
      const vor = await stand();
      await restKarte.locator(".total button", { hasText: "Speichern" }).click();
      const e = await A.evaluate(() => { const x = historyData.find(e => e.kategorie === "restbullen" && e.datum === getToday()); return x && { tiere: x.tiere, gesamt: x.gesamt, reste: x.reste }; });
      assert(e && e.tiere === vor.anz && e.reste.kuehe === 130 && e.reste.kuehe2 === 100, JSON.stringify(e));
      nah(e.gesamt + 230, 800, 0.01, "gespeichert + Kuh-Reste");
      assert((await restKarte.locator(".total").innerText()).includes("Gespeichert"));
      for (let i = 0; i < 5; i++) await gesamt(null);
      const s = await stand();
      assert.deepStrictEqual([s.val, s.ziel, s.anz, s.tiere], [vor.val, vor.ziel, vor.anz, vor.tiere]);
    });

    await pruefe("Spiegel / nur ansehen: „Gesamt“ lässt sich auch mit kilo nicht ändern", async () => {
      const r = await A.evaluate(() => {
        const alt = window.fmNurAnsehen; window.fmNurAnsehen = () => true;
        try { buildCalc(); const ziel = data.restbullen.ziel; document.getElementById("total-restbullen").click(); restGesamtBearbeiten();
          return { feld: !!document.getElementById("edit-total-restbullen"), gleich: data.restbullen.ziel === ziel }; }
        finally { window.fmNurAnsehen = alt; buildCalc(); }
      });
      assert.deepStrictEqual(r, { feld: false, gleich: true });
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(x => x.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nRESTKILO-TEST ROT (${fehler} Fehler)` : "\nRESTKILO-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
