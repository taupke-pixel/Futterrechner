// Bullenmast zum ersten Mal öffnen, während die Datenbank nicht antwortet (Fund des Dauertests 26.12.2026): Ändert man dabei etwas, kam nur dieser
// Teil im Betrieb an – ohne Tierzahl. Danach stand im Rechner auf allen Geräten „NaN“, und die Karten hießen „Kühe“ statt „Endmast“.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/schlechtes-netz.js"
const path = require("path"), assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const PORT = 5153, DATENBANK = /:8080[/]/;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const seitenfehler = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); } };
  const geraet = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" }), page = await context.newPage();
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" })); page.on("dialog", d => d.accept()); page.on("pageerror", e => seitenfehler.push(e.message));
    await zugang.vorbereiten(context, page, "emulator"); await page.goto(`http://localhost:${PORT}/?emulator=1`); return { context, page };
  };
  const wechseln = async page => { await Promise.all([page.waitForEvent("load", { timeout: 45000 }), page.evaluate(() => { bereichWechseln("bullen"); })]); await zugang.warteAufApp(page, "emulator", true); await page.waitForFunction(() => BEREICH === "bullen" && cloud.aktiv, null, { timeout: 40000 }); };
  const zeigt = page => page.evaluate(() => { data.kuehe.collapsed = data.kuehe2.collapsed = data.bullen.collapsed = false; buildCalc(); return {
    tiere: ["kuehe", "kuehe2", "faersen", "bullen", "trocken", "kaelber"].map(k => data[k].anz), listen: ["kuehe", "kuehe2", "faersen", "bullen", "trocken", "kaelber"].every(k => Array.isArray(data[k].items) && data[k].items.length > 2),
    namen: [globalCfg.kueheName, globalCfg.kuehe2Name, globalCfg.bullenName], aus: (globalCfg.kategorienAus || []).join(), kaputt: /NaN|undefined/.test(document.getElementById("calc").innerHTML), mais: (data.kuehe.items.find(i => i.name === "Mais") || {}).kg }; });
  const soll = { tiere: [100, 0, 30, 10, 5, 20], listen: true, namen: ["Stall Süd", "Mittelmast", "Anfangsmast"], aus: "faersen,trocken,kaelber,restbullen", kaputt: false, mais: 12 };
  try {
    const A = await geraet(); await zugang.warteAufApp(A.page, "emulator"); await A.page.waitForFunction(() => cloud.aktiv); await A.page.evaluate(() => { fmHauptschalter(true); lagerData.agf.bestand = 800; saveLagerStorage(); }); await A.page.waitForTimeout(1500);   // das gemeinsame Lager liegt danach auf dem Gerät – ohne Lager wartet die App auf die Datenbank
    const betrieb = await A.page.evaluate(() => betriebId);
    await pruefe("Bullenmast öffnet auch ohne Antwort der Datenbank; Futter, Name und Klappen ändern geht", async () => {
      await A.context.route(DATENBANK, r => r.abort()); await wechseln(A.page);
      assert.strictEqual(await A.page.evaluate(() => !!cloud.unklar.futter), true, "Der Fall ist nicht eingetreten (Datenbank hat doch geantwortet)");
      await A.page.evaluate(() => { data.kuehe.items[0] = { name: "Mais", kg: 12 }; data.kuehe2.collapsed = !data.kuehe2.collapsed; globalCfg.kueheName = "Stall Süd"; save(); saveGlobal(); buildCalc(); }); await A.page.waitForTimeout(1200);
    });
    await pruefe("Datenbank wieder da: dieses Gerät zeigt alles vollständig, auch nach dem Neuladen", async () => {
      await A.context.unroute(DATENBANK); await A.page.waitForFunction(() => cloud.vomServer.futter && cloud.vomServer.einstellungen && !cloud.unterwegs, null, { timeout: 60000 }); await A.page.waitForTimeout(1500);
      assert.deepStrictEqual(await zeigt(A.page), soll); await A.page.reload(); await zugang.warteAufApp(A.page, "emulator", true); await A.page.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter); await A.page.waitForTimeout(800); assert.deepStrictEqual(await zeigt(A.page), soll);
    });
    const B = await geraet(), uid = await zugang.warteAufUid(B.page); await B.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
    await zugang.geraetEintragenOeffentlich(betrieb, uid, "Zweites"); await B.page.reload(); await zugang.warteAufApp(B.page, "emulator", true); await B.page.waitForFunction(() => cloud.aktiv && fmAn(), null, { timeout: 30000 });
    await pruefe("Zweites Gerät: gleiche Tierzahlen, Namen und Futter, kein NaN", async () => { await wechseln(B.page); await B.page.waitForFunction(() => cloud.vomServer.futter); await B.page.waitForTimeout(800); assert.deepStrictEqual(await zeigt(B.page), soll); });
    await pruefe("Zweites Gerät ändert ein Futter: danach steht die Karte vollständig im Betrieb, die Tierzahl gilt nicht als Eingabe", async () => {
      await B.page.evaluate(() => { data.kuehe.items[1] = { name: "Gras", kg: 5 }; save(); }); await B.page.evaluate(() => cloudSyncFertig()); await B.page.waitForTimeout(1000);
      const d = await B.page.evaluate(async () => { const x = (await datenDok("futter").get({ source: "server" })).data(); return [x.inhalt.kuehe.anz, x.inhalt.kuehe.items.length > 2, Object.keys(x.gesetzt || {}).some(k => k === "kuehe" + FELD_TRENNER + "anz")]; }); assert.deepStrictEqual(d, [100, true, false]);
      await A.page.waitForFunction(() => data.kuehe.items.some(i => i.name === "Gras" && i.kg === 5), null, { timeout: 15000 }); assert.deepStrictEqual(await zeigt(A.page), soll);
    });
    await pruefe("Hauptschalter ohne Netz aus- und wieder eingeschaltet, dann gleich zu Bullen: der Betrieb erfährt es, kein Gerät fliegt aus dem Bereich", async () => {
      const zuMilch = async p => { await Promise.all([p.waitForEvent("load", { timeout: 45000 }), p.evaluate(() => { bereichWechseln("milch"); })]); await zugang.warteAufApp(p, "emulator", true); await p.waitForFunction(() => BEREICH === "milch" && cloud.aktiv && fmSync.stand, null, { timeout: 40000 }); };
      await zuMilch(A.page); await A.page.evaluate(() => { fmHauptschalter(false); }); await A.page.waitForTimeout(1500);
      await A.context.route(DATENBANK, r => r.abort()); await A.page.evaluate(() => { fmSync.stand = null; fmHauptschalter(true); }); await A.page.waitForTimeout(600);
      await Promise.all([A.page.waitForEvent("load", { timeout: 45000 }), A.page.evaluate(() => { bereichWechseln("bullen"); })]); await zugang.warteAufApp(A.page, "emulator", true); await A.context.unroute(DATENBANK);
      const an = () => A.page.evaluate(async () => { const x = (await db.collection("test").doc(betriebId).collection("daten").doc("fressmenge").get({ source: "server" })).data(); return x.teile.an; }).catch(() => "?");
      let w = ""; for (let i = 0; i < 60 && w !== "true"; i++) { await A.page.waitForTimeout(500); w = await an(); } assert.strictEqual(w, "true"); assert.strictEqual(await A.page.evaluate(() => BEREICH), "bullen");
    });
    await pruefe("Hauptschalter auf einem anderen Gerät aus: dieses Gerät verlässt den Bereich Bullen", async () => {
      const C = await geraet(), u = await zugang.warteAufUid(C.page); await C.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 }); await zugang.geraetEintragenOeffentlich(betrieb, u, "Drittes");
      await C.page.reload(); await zugang.warteAufApp(C.page, "emulator", true); await C.page.waitForFunction(() => cloud.aktiv && fmAn(), null, { timeout: 30000 }); await C.page.evaluate(() => { fmHauptschalter(false); });
      await A.page.waitForFunction(() => typeof BEREICH !== "undefined" && BEREICH === "milch" && typeof cloud !== "undefined" && cloud.aktiv && !fmAn(), null, { timeout: 45000 });
    });
    await pruefe("Fressmenge eingeschaltet, bevor der Server geantwortet hat: „Restmischung“ heißt danach ohne neuen Start richtig", async () => {
      await A.context.route(DATENBANK, r => r.abort()); await A.page.reload(); await A.page.waitForFunction(() => typeof cloud !== "undefined" && cloud.aktiv, null, { timeout: 45000 });
      assert.strictEqual(await A.page.evaluate(() => { fmHauptschalter(true); return !!cloud.vomServer.einstellungen; }), false); await A.page.waitForTimeout(500); await A.context.unroute(DATENBANK);
      await A.page.waitForFunction(() => cloud.vomServer.einstellungen && globalCfg.restbullenName === "Restmischung", null, { timeout: 60000 });
    });
    await pruefe("Während die Seite neu lädt, geht kein Meldungsfenster auf (Chrome blieb sonst hängen), danach wieder", async () => {
      let fenster = 0; const D = await geraet(); D.page.on("dialog", () => { fenster++; }); await D.page.waitForFunction(() => typeof cloud !== "undefined");
      const r = await D.page.evaluate(() => { window.dispatchEvent(new Event("beforeunload")); const x = [alert("a"), confirm("b"), prompt("c")]; window.dispatchEvent(new Event("pageshow")); return JSON.stringify([x[0] === undefined, x[1], x[2]]); });
      assert.strictEqual(r, "[true,false,null]"); assert.strictEqual(fenster, 0); await D.page.evaluate(() => { confirm("d"); }); assert.strictEqual(fenster, 1); await D.context.close();
    });
    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(seitenfehler, []));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `ROT (${fehler})` : "ALLES GRÜN"); process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
