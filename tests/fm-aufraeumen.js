// Test (Freigabe Fritz 04.12.): Regen-/Hitze-Anpassung (tagesZuschlag) und nasse Reste (restNass) gelten in der normalen App
// für alle Geräte des Betriebs – jedes Gerät setzt am nächsten Tag zurück, aber nie doppelt; „rückgängig“ geht überall.
// Dazu: fmCfg.rationen wird nicht mehr gespeichert, Protokoll/Korrekturen/Erledigt älter als 365 Tage werden gekürzt.
// Nur gegen den Emulator. Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fm-aufraeumen.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5111;
const URL = `http://localhost:${PORT}/?emulator=1`;
const FS_URL = "http://127.0.0.1:8080/v1/projects/demo-futterrechner/databases/(default)/documents";

async function neuesGeraet(browser) {
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1280, height: 1600 } });
  // „Nächster Tag“ ohne Uhr-Attrappe (die würde Firestore-Zeitgeber anhalten): Date läuft normal, nur um __versatz verschoben
  await context.addInitScript(() => {
    const Echt = Date; let versatz = 0;
    try { versatz = Number(localStorage.getItem("__versatz")) || 0; } catch (e) {}   // bleibt beim Neuöffnen
    window.__versatzSetzen = ms => { versatz = ms; try { localStorage.setItem("__versatz", String(ms)); } catch (e) {} };
    class D extends Echt { constructor(...a) { if (a.length) super(...a); else super(Echt.now() + versatz); } static now() { return Echt.now() + versatz; } }
    window.Date = D;
  });
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  page.on("console", m => meldungen.push("KONSOLE: " + m.text()));
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(URL);
  return { context, page, meldungen };
}
const uidVon = page => page.evaluate(async () => { while (!geraeteUid) await new Promise(r => setTimeout(r, 50)); return geraeteUid; });
const warteBis = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms });
const abgeglichen = page => warteBis(page, () => typeof fmSync !== "undefined" && !fmSync.erst && !!fmSync.stand);
const fertig = page => page.evaluate(async () => { fmSendenJetzt(); await cloudSyncFertig(); await db.waitForPendingWrites(); });
async function cloudTeile(betrieb) {
  const r = await fetch(`${FS_URL}/test/${betrieb}/daten/fressmenge`, { headers: { Authorization: "Bearer owner" } });
  const d = await r.json(), m = x => (x && x.mapValue && x.mapValue.fields) || {};
  return Object.fromEntries(Object.entries(m((d.fields || {}).teile)).map(([k, v]) => [k, v.stringValue]));
}
async function geraet(browser, betrieb, name) {
  const g = await neuesGeraet(browser);
  const uid = await uidVon(g.page);
  await g.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
  await zugang.geraetEintragenOeffentlich(betrieb, uid, name);
  await g.page.reload();
  await zugang.warteAufApp(g.page, "emulator", true);
  await abgeglichen(g.page);
  return g;
}
// Regen-Vorschlag ohne Wetterdaten: +10 % auf Grassilage (Zeile 0), dann der echte Knopf „übernehmen“
const regenUebernehmen = page => page.evaluate(() => {
  window.fmWetterVorschlag = () => ({ art: "regen", prozent: 10, passt: it => it === data.kuehe.items[0], text: "💧 Test-Regen" });
  fmWetterUebernehmen("kuehe");
  return data.kuehe.items[0].kg;
});
const kg = page => page.evaluate(() => data.kuehe.items[0].kg);

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 4).join("\n   ")); }
  };
  const betrieb = `fm-aufr-${Date.now()}`;
  await zugang.adminSchreiben(`betriebe/${betrieb}`, { name: "Fressmenge-Aufräumen" });
  let A, B;
  try {
    await pruefe("Vorbereitung: zwei Geräte, Fressmenge an, Kühe 50 Tiere mit 20 kg Grassilage", async () => {
      A = await geraet(browser, betrieb, "Tablet");
      B = await geraet(browser, betrieb, "Handy");
      await A.page.evaluate(() => { fmCfg.an = true; fmSpeichern(); Object.assign(data.kuehe.items[0], { name: "Grassilage", kg: 20 }); data.kuehe.anz = 50; save(); buildCalc(); });
      await fertig(A.page);
      await warteBis(B.page, () => fmAn() && data.kuehe.items[0].kg === 20 && data.kuehe.items[0].name === "Grassilage");
    });

    await pruefe("Regen-Zuschlag auf A übernommen → B sieht ihn (Menge und Kasten „übernommen … rückgängig“)", async () => {
      assert.strictEqual(await regenUebernehmen(A.page), 22);
      await fertig(A.page);
      await warteBis(B.page, () => !!(fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.karten.kuehe) && data.kuehe.items[0].kg === 22);
      const b = await B.page.evaluate(() => { buildCalc(); const e = document.querySelector("#calc .fm-wetter-vorschlag"); return { text: e ? e.textContent : "", faktor: !!fmRegenFaktoren("kuehe") }; });
      assert(/Regen-Anpassung heute.*rückgängig/.test(b.text), "Kasten auf B fehlt: " + b.text);
      assert(b.faktor, "B kennt den Regen-Zuschlag nicht (Spalte „Summe“/Waage)");
    });

    await pruefe("„rückgängig“ auf B → A hat wieder die normale Ration", async () => {
      await B.page.evaluate(() => fmWetterZurueck("kuehe"));
      assert.strictEqual(await kg(B.page), 20);
      await fertig(B.page);
      await warteBis(A.page, () => data.kuehe.items[0].kg === 20 && !(fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.karten.kuehe));
    });

    // Wunsch Fritz 14.12.: ein Tippen auf „übernehmen“ gilt für alle Karten mit Vorschlag
    await pruefe("Regen auf A einmal übernommen → Kühe UND Trockensteher angepasst, B sieht beide Karten mit „rückgängig“", async () => {
      await A.page.evaluate(() => {
        globalCfg.kategorienAus = []; Object.assign(data.trocken.items[0], { name: "Grassilage", kg: 8 }); data.trocken.anz = 10; save();
        window.fmWetterVorschlag = () => ({ art: "regen", prozent: 10, passt: it => it === data.kuehe.items[0] || it === data.trocken.items[0], text: "💧 Test-Regen" });
        fmWetterUebernehmen("kuehe");
      });
      assert.deepStrictEqual(await A.page.evaluate(() => [data.kuehe.items[0].kg, data.trocken.items[0].kg]), [22, 8.8]);
      await fertig(A.page);
      await warteBis(B.page, () => !!(fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.karten.kuehe && fmCfg.tagesZuschlag.karten.trocken) && data.kuehe.items[0].kg === 22 && data.trocken.items[0].kg === 8.8);
      const b = await B.page.evaluate(() => { buildCalc(); return ["kuehe", "trocken"].map(k => { const e = document.querySelector(`#calc .cat-header.cat-${k}`).closest(".category").querySelector(".fm-wetter-vorschlag"); return e ? e.textContent : ""; }); });
      b.forEach(t => assert(/Regen-Anpassung heute.*rückgängig/.test(t), "Kasten auf B fehlt: " + t));
      // aufräumen für die nächsten Prüfungen: beide Karten auf B zurück, Trockensteher wieder ohne Tiere
      await B.page.evaluate(() => { fmWetterZurueck("kuehe"); fmWetterZurueck("trocken"); data.trocken.anz = 0; save(); });
      await fertig(B.page);
      await warteBis(A.page, () => data.kuehe.items[0].kg === 20 && data.trocken.items[0].kg === 8 && !(fmCfg.tagesZuschlag && (fmCfg.tagesZuschlag.karten.kuehe || fmCfg.tagesZuschlag.karten.trocken)));
    });

    await pruefe("B räumt offline einen alten Zuschlag weg, während A den von heute übernimmt → der von heute bleibt überall", async () => {
      await B.context.setOffline(true);
      assert.strictEqual(await regenUebernehmen(A.page), 22);
      await fertig(A.page);
      await B.page.evaluate(() => { fmCfg.tagesZuschlag = { datum: fmTagPlus(fmIso(new Date()), -1), art: "regen", prozent: 10, karten: {} }; fmCfgMerken(); buildCalc(); });
      assert.strictEqual(await B.page.evaluate(() => fmCfg.tagesZuschlag), undefined, "B hat den alten Zuschlag nicht weggeräumt");
      await B.page.waitForTimeout(500);
      await B.context.setOffline(false);
      const heute = () => !!(fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.datum === fmIso(new Date()) && fmCfg.tagesZuschlag.karten.kuehe);
      await warteBis(B.page, heute, null, 40000);
      await B.page.waitForTimeout(2000);
      assert(await A.page.evaluate(heute), "A hat den Zuschlag von heute verloren");
      assert(await B.page.evaluate(heute), "B hat den Zuschlag von heute verloren");
      await warteBis(B.page, () => data.kuehe.items[0].kg === 22);
    });

    await pruefe("Nasse Reste auf A übernommen → B rechnet mit Wasser in „Summe“; „rückgängig“ auf B → A hat wieder den Waagen-Rest", async () => {
      await A.page.evaluate(() => { data.restbullen.rest = 300; save(); });
      await fertig(A.page);
      await B.page.reload();                       // die Restmischung-Eingabe kommt beim Öffnen aus dem Betrieb
      await zugang.warteAufApp(B.page, "emulator", true);
      await abgeglichen(B.page);
      assert.strictEqual(await B.page.evaluate(() => num(data.restbullen.rest)), 300);
      await A.page.evaluate(() => { window.fmRestNassFaktor = () => 300 / 254; fmRestNassUebernehmen(); });
      assert.strictEqual(await A.page.evaluate(() => data.restbullen.rest), 254);
      await fertig(A.page);
      await warteBis(B.page, () => !!(fmCfg.restNass && fmCfg.restNass.vorher) && num(data.restbullen.rest) === 254);
      const b = await B.page.evaluate(() => { buildCalc(); const e = document.querySelector("#calc .fm-rest-nass"); return { wasser: fmRestNassWasser(), text: e ? e.textContent : "" }; });
      assert.strictEqual(b.wasser, 46, "Regenwasser im Rest auf B");
      assert(/rückgängig/.test(b.text), "Kasten „rückgängig“ fehlt auf B: " + b.text);
      await B.page.evaluate(() => fmRestNassZurueck());
      assert.strictEqual(await B.page.evaluate(() => num(data.restbullen.rest)), 300);
      await fertig(B.page);
      await warteBis(A.page, () => num(data.restbullen.rest) === 300 && !!fmCfg.restNass && !fmCfg.restNass.vorher);
      assert.strictEqual(await A.page.evaluate(() => fmRestNassWasser()), 0);
      // nach „rückgängig“ wird wieder „übernehmen“ angeboten (nicht „übernommen“)
      const a = await A.page.evaluate(() => { buildCalc(); const e = document.querySelector("#calc .fm-rest-nass"); return e ? e.textContent : ""; });
      assert(!/übernommen/.test(a), "A zeigt noch „übernommen“: " + a);
    });

    await pruefe("„rationen“ wird nicht mehr gespeichert und verschwindet auch im Betrieb", async () => {
      await A.page.evaluate(() => { fmCfg.rationen = [{ karte: "kuehe", datum: "2026-11-01" }]; fmStempeln(); });
      await fertig(A.page);
      assert("rationen" in await cloudTeile(betrieb), "Vorbereitung: rationen nicht im Betrieb");
      await warteBis(B.page, () => Array.isArray(fmCfg.rationen));
      await B.page.evaluate(() => { const f = { value: "6" }; fmWertSetzen("restZuschlag", f); });
      await fertig(B.page);
      assert(!("rationen" in await cloudTeile(betrieb)), "rationen noch im Betrieb");
      await warteBis(A.page, () => !("rationen" in fmCfg) && fmWert("restZuschlag") === 6);
    });

    await pruefe("Einträge älter als 365 Tage werden gekürzt (Antworten und die neueste „erledigt“-Meldung je Art bleiben)", async () => {
      const r = await A.page.evaluate(() => {
        const heute = fmIso(new Date()), alt = fmTagPlus(heute, -400), neu = fmTagPlus(heute, -10);
        fmCfg.protokoll = [{ zeit: alt + "T08:00:00.000Z", gruppe: "Kühe", art: "mehr", vorher: 4 }, { zeit: neu + "T08:00:00.000Z", gruppe: "Kühe", art: "mehr", vorher: 7 }];
        fmCfg.korrekturen = [{ gid: "g1", stall: "s", datum: alt, verh: 1.1 }, { gid: "g1", stall: "s", datum: neu, verh: 1.2 }];
        fmCfg.erledigt = { ["g1|" + alt + "|ansatz"]: "x", ["g1|" + neu + "|ansatz"]: "x", ["g2|" + alt + "|ansatz"]: "x", ["g1|" + alt.slice(0, 7) + "|montag"]: "x", ["g1|" + neu.slice(0, 7) + "|montag"]: "x" };
        fmCfg.antworten = { ["g1|" + alt]: "spaeter", ["g1|" + neu]: "normal" };
        fmCfgMerken();
        return { alt, neu, prot: fmCfg.protokoll.map(x => x.vorher), korr: fmCfg.korrekturen.map(x => x.verh), erl: Object.keys(fmCfg.erledigt).sort(), antw: Object.keys(fmCfg.antworten).length };
      });
      assert.deepStrictEqual(r.prot, [7]);
      assert.deepStrictEqual(r.korr, [1.2]);
      assert.deepStrictEqual(r.erl, ["g1|" + r.neu + "|ansatz", "g1|" + r.neu.slice(0, 7) + "|montag", "g2|" + r.alt + "|ansatz"].sort());
      assert.strictEqual(r.antw, 2);
      await fertig(A.page);
      await warteBis(B.page, () => (fmCfg.protokoll || []).length === 1 && (fmCfg.korrekturen || []).length === 1);
    });

    await pruefe("Nächster Tag: B setzt zurück (22 → 20 kg), A öffnet danach und setzt nicht noch einmal zurück (Änderung von B auf 21 kg bleibt)", async () => {
      const tag = 24 * 3600 * 1000;
      await A.page.evaluate(t => localStorage.setItem("__versatz", String(t)), tag);
      await A.page.close();                                       // A ist zu (Stand im Gerät: 22 kg + Zuschlag von „gestern“)
      await B.page.evaluate(t => { __versatzSetzen(t); buildCalc(); }, tag);
      const b = await B.page.evaluate(() => ({ kg: data.kuehe.items[0].kg, tz: fmCfg.tagesZuschlag }));
      assert.strictEqual(b.kg, 20, "B hat nicht zurückgesetzt");
      assert.strictEqual(b.tz, undefined);
      await B.page.evaluate(() => { data.kuehe.items[0].kg = 21; save(); buildCalc(); });
      await fertig(B.page);
      assert(!("tagesZuschlag" in await cloudTeile(betrieb)), "Zuschlag im Betrieb nicht weggeräumt");
      A.page = await A.context.newPage();                         // A öffnet am nächsten Tag
      A.page.on("pageerror", e => A.meldungen.push("SEITENFEHLER: " + e.message));
      A.page.on("dialog", d => d.accept());
      await A.page.goto(URL);
      await zugang.warteAufApp(A.page, "emulator", true);
      await warteBis(A.page, () => !fmCfg.tagesZuschlag && data.kuehe.items[0].kg === 21, null, 40000).catch(async e => {
        const s = await A.page.evaluate(() => JSON.stringify({ tz: fmCfg.tagesZuschlag, kg: data.kuehe.items[0].kg, heute: fmIso(new Date()), cloudTz: fmSync.stand && fmSync.stand.teile.tagesZuschlag, zeit: fmSync.zeiten.tagesZuschlag, cz: fmSync.stand && fmSync.stand.zeiten.tagesZuschlag }));
        throw new Error(e.message.split("\n")[0] + " – A: " + s + " " + A.meldungen.slice(-5).join(" | "));
      });
      await A.page.evaluate(() => buildCalc());
      await A.page.waitForTimeout(2000);
      assert.strictEqual(await kg(A.page), 21, "A hat doppelt zurückgesetzt");
      assert.strictEqual(await kg(B.page), 21, "B: Menge verändert");
    });

    await pruefe("Keine Seitenfehler", async () => {
      const alle = [A, B].filter(Boolean).flatMap(g => g.meldungen).filter(m => m.startsWith("SEITENFEHLER") || m.includes("Fressmenge-Einstellungen nicht"));
      assert.deepStrictEqual(alle, []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
