// Test R12 (Freigabe Fritz 26.12.2026): gemerkte Tage der Fressmenge (Tierzahl, Rest, „anders abgeladen“) und „seit wann gilt die Ration“
// sind auf allen Geräten eines Betriebs gleich – auch auf einem neuen Gerät. Nur gegen den Emulator.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/gemerkte-tage.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5146;
const URL = `http://localhost:${PORT}/?emulator=1`;
const FS_URL = "http://127.0.0.1:8080/v1/projects/demo-futterrechner/databases/(default)/documents";

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch();
  let fehler = 0; const seitenfehler = [];
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 14).join("\n   ")); }
  };
  const roh = async pfad => { const r = await fetch(`${FS_URL}/${pfad}?pageSize=300`, { headers: { Authorization: "Bearer owner" } }); return (await r.json()).documents || []; };
  const teile = async pfad => { const o = {}; (await roh(pfad)).forEach(d => Object.entries((((d.fields || {}).teile || {}).mapValue || {}).fields || {}).forEach(([k, v]) => { o[k] = JSON.parse(v.stringValue); })); return o; };
  const zeiten = async pfad => (await roh(pfad)).map(d => d.name.split("/").pop() + " " + d.updateTime).join(" | ");
  const geraet = async (betrieb, name, vorher, url = URL) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 800, height: 1280 } });
    await context.route(u => u.protocol === "https:" && (u.hostname.endsWith("open-meteo.com") || u.hostname.endsWith("googleapis.com")), r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage(); page.on("dialog", d => d.accept()); page.on("pageerror", e => seitenfehler.push(name + ": " + e.message));
    await zugang.vorbereiten(context, page, "emulator"); await page.goto(url);
    await page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
    if (vorher) await page.evaluate(v => Object.entries(v).forEach(([k, w]) => localStorage.setItem(k, JSON.stringify(w))), vorher);
    await zugang.geraetEintragenOeffentlich(betrieb, await zugang.warteAufUid(page), name);
    await page.reload(); await zugang.warteAufApp(page, "emulator", true); return { page, context };
  };
  const abgeglichen = p => p.waitForFunction(() => fmTageSync.server && fmSync.vomServer && !Object.keys(fmTageSync.offen).length, null, { timeout: 30000 });
  const schicken = async p => { await p.evaluate(async () => { await cloudSyncFertig(); fmSendenJetzt(); fmTageSendenJetzt(); }); await abgeglichen(p); await p.evaluate(() => db.waitForPendingWrites()); };
  const warte = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 25000 });
  const tag = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const reihe = p => p.evaluate(() => fmGruppen().filter(g => (g.staelle || []).length).map(g => [g.id, fmReihe(g).map(x => [x.datum, x.rest, x.tiere, x.jeTier])]));
  const ration = p => p.evaluate(() => JSON.stringify([fmCfg.rationStand.kuehe.datum, fmCfg.rationStand.kuehe.sig]));
  const heute = tag(0), kurz = iso => iso.split("-").reverse().join(".");

  // Gerät A hat schon gearbeitet, bevor es diese Fassung gab: im Rechner stehen 41 Kühe, gezählt wurden 33
  const history = []; for (let i = 1; i <= 12; i++) { history.push({ id: "r" + i, datum: kurz(tag(-i + 1)), kategorie: "restbullen", tiere: 10, gesamt: 100, items: [] }, { id: "k" + i, datum: kurz(tag(-i)), kategorie: "kuehe", tiere: 41, gesamt: 1650, items: [] }); }
  const fmTage = {}; for (let i = 0; i <= 12; i++) fmTage[tag(-i)] = { rest: { kuehe: 60 + i }, tiere: { g_kuehe: { anzahl: 33, lakt: 33 } }, menge: { g_x: 5 }, wetter: { tmax: 8, rh: 80, regen: 0 } };
  const cfg = { an: true, restNullBereinigt: "2026-11-20T08:00:00.000Z", eigeneStaelle: [{ id: "eigen_a", name: "Halle A", anzahl: 20, klasse: "kuh" }, { id: "eigen_b", name: "Halle B", anzahl: 13, klasse: "kuh" }],
    gruppen: [{ id: "g_kuehe", name: "Kühe", karte: "kuehe", art: "rest", staelle: ["eigen_a", "eigen_b"], auswerten: true, zuschlag: 4 }] };
  const betrieb = `tage-${Date.now()}`; await zugang.adminSchreiben(`betriebe/${betrieb}`, { name: "Gemerkte Tage" });
  const TAGE = `test/${betrieb}/fmTage`; let A, B;
  try {
    await pruefe("Fressmenge aus: nichts wird gelesen oder geschickt", async () => {
      const X = await geraet(betrieb, "aus"); await X.page.evaluate(() => { fmTag(fmIso(new Date())).rest = { kuehe: 5 }; fmTageMerken(); }); await X.page.waitForTimeout(5000);
      assert.strictEqual(await X.page.evaluate(() => fmAn() || !!fmTageSync.ref), false); assert.deepStrictEqual(await roh(TAGE), []); await X.context.close();
    });
    await pruefe("Gerät mit älteren Tagen schickt sie in den Betrieb (Tierzahl, Rest, Rationsdatum – ohne Wetter, ohne alte Mengen)", async () => {
      A = await geraet(betrieb, "Tablet", { fressmenge: cfg, fmTage });
      await A.page.evaluate(async h => { historyData = h; saveHistoryStorage(); const it = data.kuehe.items; it[0].name = "Mais"; it[0].kg = 20; it[1].name = "Gras"; it[1].kg = 20; data.kuehe.anz = 41; save(); buildCalc(); await cloudSyncFertig(); }, history);
      await A.page.evaluate(d => { fmBauen(); fmCfg.rationStand.kuehe.datum = d; fmCfgMerken(); }, tag(-14)); await schicken(A.page);
      const t = await teile(TAGE); assert.deepStrictEqual(t[tag(-5) + "|tiere"], { g_kuehe: { anzahl: 33, lakt: 33 } }); assert.deepStrictEqual(t[tag(-5) + "|rest"], { kuehe: 65 });
      assert.strictEqual(t["ration|kuehe"].datum, tag(-14)); assert(!Object.keys(t).some(k => /wetter/.test(k)) && !(tag(-5) + "|menge" in t), Object.keys(t).join(" "));
    });
    await pruefe("Neues Gerät: dieselbe Tierzahl, derselbe Rest, dieselben kg je Tier wie auf dem ersten (vorher 41 statt 33)", async () => {
      B = await geraet(betrieb, "Handy"); await warte(B.page, d => fmAn() && !!(fmTage[d] || {}).tiere, tag(-5)); await abgeglichen(B.page); await warte(B.page, () => historyData.length > 20);
      const a = await reihe(A.page), b = await reihe(B.page); assert.deepStrictEqual(b, a); const r = b[0][1]; assert(r.length === 12 && r.every(x => x[2] === 33) && r.some(x => x[1] > 60 && x[3] > 45), JSON.stringify(r));
    });
    await pruefe("Rationsdatum: das neue Gerät übernimmt das ältere Datum und dreht es nicht auf heute", async () => {
      assert.strictEqual(await ration(B.page), await ration(A.page)); assert.strictEqual((await teile(TAGE))["ration|kuehe"].datum, tag(-14));
    });
    await pruefe("Ration deutlich geändert: neues Datum auf beiden Geräten, zurückgeändert auch – kein Hin und Her", async () => {
      await B.page.evaluate(async () => { data.kuehe.items[0].kg = 30; save(); buildCalc(); fmBauen(); await cloudSyncFertig(); }); await warte(A.page, h => data.kuehe.items[0].kg === 30 && fmCfg.rationStand.kuehe.datum === h, heute);
      await A.page.waitForTimeout(8000); assert.strictEqual(await ration(A.page), await ration(B.page)); const z = await zeiten(TAGE); await A.page.waitForTimeout(10000); assert.strictEqual(await zeiten(TAGE), z, "schickt ohne Änderung weiter");
      await A.page.evaluate(async () => { data.kuehe.items[0].kg = 20; save(); buildCalc(); fmBauen(); await cloudSyncFertig(); }); await warte(B.page, () => data.kuehe.items[0].kg === 20); await B.page.waitForTimeout(8000);
      assert.strictEqual(await ration(A.page), await ration(B.page)); assert.strictEqual((await teile(TAGE))["ration|kuehe"].datum, heute);
    });
    await pruefe("„Heute anders abgeladen“ gilt auf beiden Geräten; gleichzeitig für verschiedene Ställe: beides bleibt", async () => {
      const setz = (p, st, kg) => p.evaluate(([st, kg]) => { const t = fmTag(fmIso(new Date())); ((t.abladen = t.abladen || {}).g_kuehe = t.abladen.g_kuehe || {})[st] = kg; fmTageMerken(); }, [st, kg]);
      await setz(A.page, "eigen_a", 700); await setz(B.page, "eigen_b", 500); const soll = JSON.stringify({ g_kuehe: { eigen_a: 700, eigen_b: 500 } });
      for (const g of [A, B]) await warte(g.page, s => gleicherStand((fmTage[fmIso(new Date())] || {}).abladen) === s, soll); await setz(B.page, "eigen_a", 650);
      await warte(A.page, () => fmTage[fmIso(new Date())].abladen.g_kuehe.eigen_a === 650); assert.strictEqual(await A.page.evaluate(() => fmTage[fmIso(new Date())].abladen.g_kuehe.eigen_b), 500);
    });
    await pruefe("Tierzahl heute geändert → anderes Gerät; ein Gerät mit alten Stallzahlen überschreibt sie beim Öffnen nicht", async () => {
      await B.page.evaluate(() => fmTiereMerken()); await schicken(B.page); await B.page.goto("about:blank");   // Handy ist zu
      await A.page.evaluate(() => { fmCfg.eigeneStaelle[0].anzahl = 25; fmTiereMerken(); fmSpeichern(); }); await schicken(A.page);
      assert.strictEqual((await teile(TAGE))[heute + "|tiere"].g_kuehe.anzahl, 38);
      await B.page.goto(URL); await zugang.warteAufApp(B.page, "emulator", true); await warte(B.page, () => fmTage[fmIso(new Date())].tiere.g_kuehe.anzahl === 38); await abgeglichen(B.page); await B.page.waitForTimeout(4000);
      assert.strictEqual((await teile(TAGE))[heute + "|tiere"].g_kuehe.anzahl, 38);
    });
    await pruefe("Rest nachgetragen gilt überall; ein nur beobachteter Rest füllt höchstens Lücken", async () => {
      await A.page.evaluate(d => { fmTag(d).rest = { kuehe: 111 }; fmTageMerken(); }, tag(-3)); await warte(B.page, d => fmTage[d].rest.kuehe === 111, tag(-3));
      await B.page.evaluate(d => { fmRestZuletzt = "{}"; fmRestBeobachten({ restbullen: { rest: 7, rest2: 0 } }, new Date(d + "T12:00:00")); }, tag(-3)); await B.page.waitForTimeout(6000);
      for (const g of [A, B]) assert.strictEqual(await g.page.evaluate(d => fmTage[d].rest.kuehe, tag(-3)), 111);
      await B.page.evaluate(d => { fmRestZuletzt = "{}"; fmRestBeobachten({ restbullen: { rest: 9, rest2: 0 } }, new Date(d + "T12:00:00")); }, tag(-20)); await warte(A.page, d => ((fmTage[d] || {}).rest || {}).kuehe === 9, tag(-20));
    });
    await pruefe("Ohne Netz geändert, App geschlossen, später mit Netz geöffnet → kommt an", async () => {
      await B.context.route(/:(8080|9099)\//, r => r.abort()); await B.page.reload(); await zugang.warteAufApp(B.page, "emulator", true);
      await B.page.evaluate(d => { fmTag(d).rest = { kuehe: 222 }; fmTageMerken(); }, tag(-4)); await B.page.waitForTimeout(4000); await B.page.goto("about:blank");
      await B.context.unroute(/:(8080|9099)\//); await B.page.goto(URL); await zugang.warteAufApp(B.page, "emulator", true); await warte(A.page, d => fmTage[d].rest.kuehe === 222, tag(-4)); await abgeglichen(B.page);
    });
    await pruefe("Unsinn im Betrieb wird nicht übernommen, Prüfung der Teile", async () => {
      await zugang.adminSchreiben(`${TAGE}/2026-01`, { teile: { "2026-01-05|tiere": "[1,2]", "2026-01-05|rest": "{\"kuehe\":-5}", "2026-01-06|tiere": "kaputt", "__proto__|tiere": "{}", "2026-01-07|rest": "{\"kuehe\":12}" } });
      await warte(A.page, () => ((fmTage["2026-01-07"] || {}).rest || {}).kuehe === 12); assert.deepStrictEqual(await A.page.evaluate(() => [fmTage["2026-01-05"], fmTage["2026-01-06"], ({}).tiere].map(x => x === undefined)), [true, true, true]);
      const r = await A.page.evaluate(() => [["2026-01-05|wetter", "{}"], ["ration|kuehe", '{"sig":"x"}'], ["ration|foo", '{"sig":"x","datum":"2026-01-01"}'], ["ration|kuehe", '{"sig":"x","datum":"2026-01-01","basis":[{"typ":"futter","kg":2}]}'], ["2026-01-05|abladen|g|s", "5"], ["2026-01-05|abladen|g|s", '"5"'], ["2026-01-05|abladen|g", "5"]].map(([k, t]) => fmTageLesen(k, t) !== undefined));
      assert.deepStrictEqual(r, [false, false, false, true, true, false, false]);
    });
    await pruefe("Backup laden: Tage aus dem Backup gelten auf beiden Geräten", async () => {
      const b = await A.page.evaluate(() => JSON.stringify({ data, globalCfg, historyData, lagerData, lieferungen, hiddenWarnings, historyCollapsed, zusatz: { fressmenge: fmCfg, fmTage: { ...fmTage, "2026-02-03": { rest: { kuehe: 44 }, tiere: { g_kuehe: { anzahl: 31, lakt: 31 } } } } } }));
      await A.page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(b) }); await warte(B.page, () => ((fmTage["2026-02-03"] || {}).tiere || {}).g_kuehe && fmTage["2026-02-03"].rest.kuehe === 44);
    });
    await pruefe("Bereich Bullenmast: eigene gemerkte Tage, Milchvieh bleibt unberührt, zweites Gerät gleich", async () => {
      const vorher = await zeiten(TAGE), wechseln = async p => { await p.evaluate(() => { bereichWechseln("bullen"); }).catch(() => {}); await p.waitForFunction(() => typeof BEREICH !== "undefined" && BEREICH === "bullen" && cloud.aktiv && !!fmSync.stand && fmSync.vomServer, null, { timeout: 60000 }); };
      await wechseln(A.page); await A.page.evaluate(d => { fmCfg.an = true; fmCfg.eigeneStaelle = [{ id: "eigen_b1", name: "Bullen", anzahl: 40, klasse: "bulle2" }]; fmCfg.gruppen = [{ id: "g_b", name: "Endmast", karte: "kuehe", art: "ohne", staelle: ["eigen_b1"], auswerten: true }]; fmTiereMerken(); fmTag(d).tiere = { g_b: { anzahl: 39, lakt: 0 } }; fmTageMerken(); fmSpeichern(); }, tag(-1)); await schicken(A.page);
      const t = await teile(`test/${betrieb}/bereiche/bullen/fmTage`); assert.strictEqual(t[tag(-1) + "|tiere"].g_b.anzahl, 39); assert.strictEqual(await zeiten(TAGE), vorher, "Milchvieh verändert");
      await wechseln(B.page); await warte(B.page, d => ((fmTage[d] || {}).tiere || {}).g_b && fmTage[d].tiere.g_b.anzahl === 39 && !(fmTage[d].tiere.g_kuehe), tag(-1));
    });
    await pruefe("Gerät entfernt: auch der Merker der offenen Tage ist weg", async () => { await B.page.evaluate(() => { localStorage.setItem("fmTageOffen", "{\"x\":1}"); betriebDatenWeg(); }); assert.deepStrictEqual(await B.page.evaluate(() => [bereichRoh("fmTageOffen~bullen"), bereichRoh("fmTageOffen"), bereichRoh("fmTage")]), [null, null, null]); });
    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(seitenfehler, []));
  } finally { await browser.close(); server.close(); }
  console.log(fehler ? `\n${fehler} FEHLER` : "\nGEMERKTE TAGE GRÜN"); process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
