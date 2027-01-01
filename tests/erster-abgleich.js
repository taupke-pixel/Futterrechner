// Erster Abgleich der Fressmenge-Einstellungen bei schlechtem Netz (Fund des Dauertests 01.01.2027, R26): Ein Gerät, das den Bereich zum ersten Mal öffnet und
// neu geladen wird, bevor der Server geantwortet hat, hielt seine Voreinstellungen für Daten des Betriebs – der Schalter stand danach auf zwei Geräten verschieden oder sprang zurück.
// Dazu: Backup ohne die Schalter (sie standen im Betrieb nie, weil niemand sie geändert hat) schaltet nichts mehr aus.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/erster-abgleich.js"
const path = require("path"), assert = require("assert"), { chromium } = require("playwright"), { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5237, DATENBANK = /:8080[/]/, SCHALTER = ["an", "tierzahlHM", "regen", "hitze", "rationsvergleich"];
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const seitenfehler = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 14).join("\n   ")); } };
  const geraet = async () => { const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" }), page = await context.newPage();
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" })); page.on("dialog", d => d.accept()); page.on("pageerror", e => seitenfehler.push(e.message));
    await zugang.vorbereiten(context, page, "emulator"); await page.goto(`http://localhost:${PORT}/?emulator=1`);
    return { page, zu: () => context.route(DATENBANK, r => r.abort()), auf: () => context.unroute(DATENBANK), ende: () => context.close() }; };
  const erstes = async () => { const A = await geraet(); await zugang.warteAufApp(A.page, "emulator"); await A.page.waitForFunction(() => cloud.aktiv); await A.page.evaluate(() => { fmHauptschalter(true); lagerData.agf.bestand = 800; saveLagerStorage(); }); await A.page.waitForTimeout(1500); return A; };
  const weiteres = async betrieb => { const B = await geraet(), uid = await zugang.warteAufUid(B.page); await B.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
    await zugang.geraetEintragenOeffentlich(betrieb, uid, "Weiteres"); await B.page.reload(); await zugang.warteAufApp(B.page, "emulator", true); await B.page.waitForFunction(() => cloud.aktiv && fmAn() && cloud.vomServer.futter && cloud.vomServer.einstellungen, null, { timeout: 30000 }); await B.page.waitForTimeout(1500); return B; };
  const bereit = async p => { await zugang.warteAufApp(p, "emulator", true); await p.waitForFunction(() => BEREICH === "bullen" && cloud.aktiv, null, { timeout: 40000 }); };
  const wechseln = async p => { await Promise.all([p.waitForEvent("load", { timeout: 45000 }), p.evaluate(() => { bereichWechseln("bullen"); })]); await bereit(p); };
  const neuLaden = async p => { await p.waitForTimeout(600); await p.reload(); await bereit(p); };
  const abgleich = async G => { await G.auf(); await G.page.waitForFunction(() => !fmSync.erst, null, { timeout: 60000 }); await G.page.waitForTimeout(1500); };
  const dok = p => p.evaluate(async () => { const x = (await fmSync.ref.get({ source: "server" })).data() || {}; return { teile: x.teile || {}, zeiten: x.zeiten || {} }; });
  const stall = (p, n) => p.evaluate(n => { fmCfg.eigeneStaelle = [{ id: "eigen_x", name: n, anzahl: 12, klasse: "bulle" }]; fmSpeichern(); }, n);
  const zeigt = p => p.evaluate(() => [fmAn(), (fmCfg.eigeneStaelle || []).map(x => x.name).join()]);
  try {
    await pruefe("Bullen zum ersten Mal ohne Antwort geöffnet und neu geladen: die Voreinstellungen gehen nicht als Eingabe in den Betrieb", async () => {
      const A = await erstes(); await A.zu(); await wechseln(A.page); assert.strictEqual(await A.page.evaluate(() => fmSync.erst), true, "Der Fall ist nicht eingetreten"); await neuLaden(A.page); await neuLaden(A.page); await abgleich(A);
      const d = await dok(A.page); assert.deepStrictEqual(SCHALTER.filter(k => k in d.teile), []); assert.strictEqual(await A.page.evaluate(() => fmAn()), true); assert.strictEqual(await A.page.evaluate(() => localStorage.getItem("fressmengeFrueh")), null); await A.ende(); });
    const A = await erstes(), betrieb = await A.page.evaluate(() => betriebId);
    await pruefe("Schalter aus und Stall angelegt, vor der Antwort neu geladen: beides kommt im Betrieb an, mit Uhrzeit", async () => {
      await A.zu(); await wechseln(A.page); await A.page.evaluate(() => fmHauptschalter(false)); await stall(A.page, "Maststall"); await neuLaden(A.page); assert.deepStrictEqual(await zeigt(A.page), [false, "Maststall"]); await abgleich(A);
      const d = await dok(A.page); assert.strictEqual(d.teile.an, "false"); assert(d.zeiten.an > 1e12, "Zeit " + d.zeiten.an); assert.match(d.teile.eigeneStaelle || "", /Maststall/); assert.deepStrictEqual(await zeigt(A.page), [false, "Maststall"]); });
    await pruefe("Zweites Gerät, auch vor der Antwort neu geladen: der Betrieb gewinnt, der Schalter springt nicht zurück", async () => {
      const B = await weiteres(betrieb); await B.zu(); await wechseln(B.page); await stall(B.page, "Falscher Stall"); await neuLaden(B.page); await abgleich(B); await A.page.waitForTimeout(1500);
      assert.deepStrictEqual(await zeigt(B.page), [false, "Maststall"]); assert.deepStrictEqual(await zeigt(A.page), [false, "Maststall"]); assert.strictEqual((await dok(B.page)).teile.an, "false"); await B.ende(); });
    const teil = (p, n) => p.evaluate(n => { const t = kopie(bmTeilJetzt()); t.bereich = "bullen"; t.zusatz = { fressmenge: { eigeneStaelle: [{ id: "eigen_x", name: n, anzahl: 7, klasse: "bulle" }] } }; return t; }, n);
    await pruefe("Backup, in dem die Schalter fehlen: nach dem Laden stehen sie wie am Anfang (an), nicht aus", async () => {
      await A.page.evaluate(t => _importBackupVorBereiche({ target: { files: [bmAlsDatei(t)] } }), await teil(A.page, "Aus Backup")); await A.page.waitForFunction(() => (fmCfg.eigeneStaelle || [])[0].name === "Aus Backup", null, { timeout: 15000 }); await A.page.waitForTimeout(1500);
      assert.deepStrictEqual(await A.page.evaluate(k => k.map(x => fmCfg[x]), SCHALTER), SCHALTER.map(() => true)); assert.strictEqual((await dok(A.page)).teile.an, "true"); });
    await pruefe("Backup beim ersten Öffnen von Bullen übernommen, vor der Antwort neu geladen: das Backup gilt für den Betrieb", async () => {
      const C = await weiteres(betrieb); await C.page.evaluate(t => bmImportMerken("bullen", t), await teil(C.page, "Zurückgeholt")); await C.zu(); await wechseln(C.page); await C.page.waitForFunction(() => ((fmCfg.eigeneStaelle || [])[0] || {}).name === "Zurückgeholt", null, { timeout: 15000 });
      await neuLaden(C.page); await abgleich(C); await A.page.waitForTimeout(1500); assert.deepStrictEqual(await zeigt(C.page), [true, "Zurückgeholt"]); assert.deepStrictEqual(await zeigt(A.page), [true, "Zurückgeholt"]); await C.ende(); });
    await pruefe("Gerät entfernt: auch der neue Merker ist weg", async () => assert.strictEqual(await A.page.evaluate(() => { localStorage.setItem("fressmengeFrueh", "{}"); betriebDatenWeg(); return bereichRoh("fressmengeFrueh~bullen") + "/" + bereichRoh("fressmengeFrueh"); }), "null/null"));
    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(seitenfehler, []));
  } catch (e) { fehler++; console.log("✘ Abbruch " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `\nERSTER-ABGLEICH-TEST ROT (${fehler} Fehler)` : "\nERSTER-ABGLEICH-TEST GRÜN"); process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
