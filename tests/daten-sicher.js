// Test: Paket 1 „Daten sicher“ (25.12.2026, Prüfbericht F1–F6, F16–F20). Nur gegen den Emulator.
// Start: powershell -File tests\emulator.ps1 "node tests/daten-sicher.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5077;
const URL = `http://localhost:${PORT}/?emulator=1`;
const DATENBANK = /:8080\//;
const FS_URL = "http://127.0.0.1:8080/v1/projects/demo-futterrechner/databases/(default)/documents";

async function neuesGeraet(browser) {
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(URL);
  return { context, page, meldungen };
}
const uidVon = page => page.evaluate(async () => { while (typeof geraeteUid === "undefined" || !geraeteUid) await new Promise(r => setTimeout(r, 50)); return geraeteUid; });
const bis = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms });
const fertig = page => page.evaluate(() => cloudSyncFertig());
const wert = v => v === undefined ? undefined : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, w]) => [k, wert(w)]))
  : "arrayValue" in v ? (v.arrayValue.values || []).map(wert) : "integerValue" in v ? Number(v.integerValue) : Object.values(v)[0];
const dok = async pfad => { const a = await fetch(`${FS_URL}/${pfad}`, { headers: { Authorization: "Bearer owner" } }); return a.ok ? wert({ mapValue: { fields: (await a.json()).fields } }) : null; };

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  try {
    const A = await neuesGeraet(browser);
    await zugang.warteAufApp(A.page, "emulator");
    const betrieb = await A.page.evaluate(() => betriebId);
    const B = await neuesGeraet(browser);
    const uidB = await uidVon(B.page);
    await zugang.geraetEintragenOeffentlich(betrieb, uidB, "Gerät B");
    await B.page.reload();
    await zugang.warteAufApp(B.page, "emulator", true);
    await A.page.evaluate(() => { data.kuehe.anz = 100; data.kuehe.items[0] = { name: "Mais", kg: 20 }; data.kuehe.items[1] = { name: "Gras", kg: 10 }; data.faersen.anz = 30; save(); saveGlobal(); saveLagerStorage(); });
    await fertig(A.page);
    await bis(B.page, () => data.kuehe.items[0].name === "Mais");

    await pruefe("Neuer Betrieb: die erste Eingabe bleibt, auch wenn ein zweites Gerät im selben Augenblick von selbst speichert; ohne Netz gehen nur ganze Karten in den Betrieb", async () => {
      const neu = "neuer-betrieb-" + Date.now(); await zugang.adminSchreiben("betriebe/" + neu, { name: "Neu" });
      const C = await neuesGeraet(browser), D = await neuesGeraet(browser);
      for (const g of [C, D]) { await zugang.geraetEintragenOeffentlich(neu, await uidVon(g.page), "Gerät"); await g.page.reload(); await zugang.warteAufApp(g.page, "emulator", true); await g.page.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter); }
      // D kennt die Eingabe von C noch nicht und speichert von selbst (z. B. weil „Fressmenge an“ zuerst ankommt)
      await C.page.evaluate(() => { data.kuehe.anz = 55; data.kuehe.items[0] = { name: "Mais", kg: 20 }; globalCfg.agfName = "AGF C"; save(); saveGlobal(); cloudSchreiben(); });
      await D.page.evaluate(() => { save(); saveGlobal(); cloudSchreiben(); }); await fertig(C.page); await fertig(D.page);
      for (const g of [C, D]) await bis(g.page, () => data.kuehe.anz === 55 && data.kuehe.items[0].kg === 20 && globalCfg.agfName === "AGF C");
      await D.page.waitForTimeout(1500); for (const g of [C, D]) assert.strictEqual(await g.page.evaluate(() => data.kuehe.items[0].kg), 20);
      // Karte steht noch nicht im Betrieb, Gerät ohne Netz neu geöffnet: Tierzahl geändert → die ganze Karte geht mit
      await D.context.setOffline(true); await D.page.evaluate(() => { data.kaelber.anz = 27; save(); }); await D.page.waitForTimeout(700); await D.context.setOffline(false); await fertig(D.page);
      await bis(C.page, () => data.kaelber.anz === 27);
      const d = await dok("betriebe/" + neu + "/daten/futter"); Object.entries(d.inhalt).forEach(([k, w]) => { if (k !== "restbullen") assert(Array.isArray(w.items) && w.items.length >= 10, k + " nur halb im Betrieb: " + JSON.stringify(w)); });
      await C.context.close(); await D.context.close();
    });

    await pruefe("F2: zwei Geräte ändern gleichzeitig verschiedene Karten und Felder – alles bleibt", async () => {
      await Promise.all([
        A.page.evaluate(() => { data.kuehe.anz = 111; globalCfg.agfName = "AGF Neu"; save(); saveGlobal(); }),
        B.page.evaluate(() => { data.faersen.anz = 33; data.kuehe.items[1].kg = 12; globalCfg.mlfName = "MLF Neu"; save(); saveGlobal(); })
      ]);
      for (const g of [A, B]) await bis(g.page, () => data.kuehe.anz === 111 && data.faersen.anz === 33 && data.kuehe.items[1].kg === 12 && globalCfg.agfName === "AGF Neu" && globalCfg.mlfName === "MLF Neu");
    });

    await pruefe("Auf-/Zuklappen bleibt am Gerät, die Karte klappt nicht auf dem anderen zu", async () => {
      await B.page.evaluate(() => { data.kuehe.collapsed = false; });
      await A.page.evaluate(() => { data.kuehe.collapsed = true; data.kuehe.anz = 112; save(); });
      await bis(B.page, () => data.kuehe.anz === 112);
      assert.strictEqual(await B.page.evaluate(() => data.kuehe.collapsed), false);
    });

    await pruefe("Feld gelöscht (Name ausgetragen) kommt auch gelöscht an", async () => {
      await A.page.evaluate(() => { globalCfg.probeFeld = "x"; saveGlobal(); });
      await bis(B.page, () => globalCfg.probeFeld === "x");
      await A.page.evaluate(() => { delete globalCfg.probeFeld; saveGlobal(); });
      await bis(B.page, () => !("probeFeld" in globalCfg));
    });

    await pruefe("F1: Gerät mit altem Stand öffnet ohne Verbindung – neue Zahlen vom anderen Gerät werden nicht überschrieben", async () => {
      await fertig(B.page);
      // Ration der Restmischung fehlt im Betrieb (alter Stand): genau dann hat die neue Fassung beim Öffnen von selbst gespeichert
      await A.page.evaluate(() => db.collection("betriebe").doc(betriebId).collection("daten").doc("futter").update({ "inhalt.restRation": firebase.firestore.FieldValue.delete() }));
      await B.page.waitForTimeout(1500);
      await B.page.evaluate(() => db.disableNetwork());   // offene Verbindungen kappen, danach auch neue sperren
      await B.context.route(DATENBANK, r => r.abort());
      await A.page.evaluate(() => { data.kuehe.anz = 150; data.bullen.anz = 44; save(); });
      await fertig(A.page);
      await B.page.reload();
      await zugang.warteAufApp(B.page, "emulator", true);
      assert.strictEqual(await B.page.evaluate(() => data.kuehe.anz), 112, "B sollte noch den alten Stand zeigen");
      await B.page.evaluate(() => { data.trocken.anz = 9; save(); });      // echte Eingabe ohne Netz muss dagegen ankommen
      await B.page.waitForTimeout(800);
      await B.context.unroute(DATENBANK);
      for (const g of [A, B]) await bis(g.page, () => data.kuehe.anz === 150 && data.bullen.anz === 44 && data.trocken.anz === 9, null, 60000);
    });

    await pruefe("F1: Zwischenspeicher weg, nur alte Daten im Gerät, keine Verbindung – der Betrieb bleibt unverändert", async () => {
      await fertig(A.page); await fertig(B.page);
      const vorher = await dok(`betriebe/${betrieb}/daten/futter`);
      await B.context.route(DATENBANK, r => r.abort());
      await B.page.evaluate(async () => {
        const alt = JSON.parse(localStorage.getItem("futter")); alt.kuehe.anz = 7; delete alt.restRation; localStorage.setItem("futter", JSON.stringify(alt)); localStorage.removeItem("cloudLeer");
        await db.terminate(); await db.clearPersistence();
      });
      await B.page.reload();
      await B.page.waitForTimeout(12000);
      await B.context.unroute(DATENBANK);
      await bis(B.page, () => cloud.aktiv && data.kuehe.anz === 150, null, 60000);
      await fertig(B.page);
      assert.deepStrictEqual((await dok(`betriebe/${betrieb}/daten/futter`)).inhalt.kuehe, vorher.inhalt.kuehe);
      assert.strictEqual(await A.page.evaluate(() => data.kuehe.anz), 150);
    });

    await pruefe("F3: Uhrzeit und Reste in der History geändert – kommt auf dem anderen Gerät an, kein doppelter Eintrag", async () => {
      await A.page.evaluate(() => saveHistory("kuehe"));
      await bis(B.page, () => historyData.length === 1);
      await A.page.evaluate(() => { historyData[0].zeit = "2026-12-25T07:10:00.000Z"; historyData[0].reste = { kuehe: 130 }; saveHistoryStorage(); });
      await bis(B.page, () => historyData.length === 1 && historyData[0].zeit === "2026-12-25T07:10:00.000Z" && historyData[0].reste.kuehe === 130);
      await B.page.evaluate(() => { historyData[0].reste = { kuehe: 90 }; saveHistoryStorage(); });
      await bis(A.page, () => historyData.length === 1 && historyData[0].reste.kuehe === 90);
    });

    await pruefe("F3: denselben Eintrag gleichzeitig geändert – überall dieselbe Fassung, einmal vorhanden", async () => {
      await Promise.all([
        A.page.evaluate(() => { historyData[0].reste = { kuehe: 11 }; saveHistoryStorage(); }),
        B.page.evaluate(() => { historyData[0].reste = { kuehe: 22 }; saveHistoryStorage(); })
      ]);
      await fertig(A.page); await fertig(B.page); await A.page.waitForTimeout(2500);
      const [a, b] = [await A.page.evaluate(() => historyData.map(e => e.reste.kuehe)), await B.page.evaluate(() => historyData.map(e => e.reste.kuehe))];
      assert.strictEqual(a.length, 1); assert.deepStrictEqual(a, b);
      // die nächste Änderung räumt die überholte Fassung im Betrieb weg
      await A.page.evaluate(() => { historyData[0].reste = { kuehe: 33 }; saveHistoryStorage(); });
      await fertig(A.page);
      const h = await fetch(`${FS_URL}/betriebe/${betrieb}/history`, { headers: { Authorization: "Bearer owner" } }).then(x => x.json());
      const alle = h.documents.flatMap(d => wert({ mapValue: { fields: d.fields } }).eintraege || []);
      assert.strictEqual(alle.length, 1, "überholte Fassung liegt noch im Betrieb: " + alle.length);
    });

    for (const netz of [true, false]) await pruefe("Eintippen und im selben Augenblick neu laden (" + (netz ? "mit" : "ohne") + " Internet) – nichts verloren, nichts doppelt, B bekommt es", async () => {
      const datenbank = u => u.port === "8080" || u.port === "9099";
      const zahl = netz ? 71 : 72, tag = netz ? "bullen" : "trocken";
      await A.page.evaluate(() => { historyData = historyData.filter(e => e.datum !== getToday()); saveHistoryStorage(); }); await A.page.evaluate(() => cloudSyncFertig()); await A.page.waitForTimeout(600);
      const lager = await A.page.evaluate(() => lagerData.agf.bestand), anzahl = await A.page.evaluate(() => historyData.length);
      await A.page.route(datenbank, r => netz ? r.continue() : r.abort());
      await A.page.evaluate(([zahl, tag]) => {
        data.kaelber.anz = zahl; save(); globalCfg.agfName = "AGF " + zahl; saveGlobal();
        data[tag].anz = 10; data[tag].items[0].name = "Mais"; data[tag].items[0].kg = 5; data[tag].items.find(i => i.type === "agf").kg = 1; save(); saveHistory(tag);
        location.reload();
      }, [zahl, tag]);
      await A.page.waitForTimeout(500); await zugang.warteAufApp(A.page, "emulator", true); await A.page.waitForFunction(() => cloud.aktiv, null, { timeout: 60000 });
      const stand = p => p.evaluate(tag => [data.kaelber.anz, globalCfg.agfName, historyData.length, historyData.filter(e => e.kategorie === tag && e.datum === getToday()).length, Math.round(lagerData.agf.bestand * 10) / 10], tag);
      const soll = [zahl, "AGF " + zahl, anzahl + 1, 1, Math.round((lager - 10) * 10) / 10];
      assert.deepStrictEqual(await stand(A.page), soll, "nach dem Neuladen auf A");
      await A.page.unroute(datenbank);
      if (!netz) await A.page.evaluate(() => db.disableNetwork().then(() => db.enableNetwork()));
      await A.page.evaluate(() => cloudSyncFertig());
      for (let i = 0; i < 100 && JSON.stringify(await stand(B.page)) !== JSON.stringify(soll); i++) await B.page.waitForTimeout(200);
      assert.deepStrictEqual(await stand(B.page), soll, "auf B"); assert.deepStrictEqual(await stand(A.page), soll, "auf A nach dem Abgleich");
      await A.page.waitForTimeout(5500); assert.strictEqual(await A.page.evaluate(() => localStorage.getItem("nochOffen")), null);
    });

    await pruefe("F5: Speicher im Gerät voll – Meldung, nichts bricht ab, der Betrieb bekommt die Daten", async () => {
      await A.page.evaluate(() => {
        window.__echt = Storage.prototype.setItem;
        Storage.prototype.setItem = function (n, v) { if (n === "futter") { const e = new Error("voll"); e.name = "QuotaExceededError"; throw e; } return window.__echt.call(this, n, v); };
        data.kaelber.anz = 55; save();
      });
      assert(await A.page.locator("#geraet-voll").isVisible(), "Meldung fehlt");
      await bis(B.page, () => data.kaelber.anz === 55);
      await A.page.evaluate(() => { Storage.prototype.setItem = window.__echt; data.kaelber.anz = 56; save(); });
      assert.strictEqual(await A.page.locator("#geraet-voll").count(), 0);
      await bis(B.page, () => data.kaelber.anz === 56);
    });

    await pruefe("F17: „gespeichert“ steht erst da, wenn es wirklich angekommen ist", async () => {
      await A.context.route(DATENBANK, r => r.abort());
      await A.page.evaluate(() => { data.kaelber.anz = 57; save(); });
      await A.page.waitForTimeout(3000);
      const t = await A.page.textContent("#sync-status");
      assert(!t.includes("gespeichert") || t.includes("wird gespeichert"), "Anzeige: " + t);
      await A.context.unroute(DATENBANK);
      await bis(A.page, () => document.getElementById("sync-status").textContent.includes("☁️ gespeichert"), null, 60000);
      await bis(B.page, () => data.kaelber.anz === 57);
    });

    await pruefe("F16: denselben Tag auf zwei Geräten ohne Netz gespeichert – Hinweis, einer weg, Lager stimmt", async () => {
      await A.page.evaluate(() => { data.faersen.items.find(i => i.type === "agf").kg = 1; save(); });
      await bis(B.page, () => data.faersen.items.find(i => i.type === "agf").kg === 1);
      const vorher = await A.page.evaluate(() => lagerData.agf.bestand);
      for (const g of [A, B]) await g.context.route(DATENBANK, r => r.abort());
      for (const g of [A, B]) await g.page.evaluate(() => saveHistory("faersen"));
      await A.page.waitForTimeout(800);
      for (const g of [A, B]) await g.context.unroute(DATENBANK);
      for (const g of [A, B]) await bis(g.page, v => historyData.filter(e => e.kategorie === "faersen").length === 2 && Math.abs(lagerData.agf.bestand - (v - 66)) < 1e-6, vorher, 60000);
      await bis(A.page, () => document.getElementById("doppelt-hinweis"));
      await A.page.locator("#doppelt-hinweis button").first().click();
      for (const g of [A, B]) await bis(g.page, v => historyData.filter(e => e.kategorie === "faersen").length === 1 && Math.abs(lagerData.agf.bestand - (v - 33)) < 1e-6 && !document.getElementById("doppelt-hinweis"), vorher);
    });

    await pruefe("F19: Sonderzeichen in Namen machen nichts kaputt, kein Programmtext aus Namen", async () => {
      await A.page.evaluate(() => {
        globalCfg.kueheName = `Kühe "O'Neill" <img src=x onerror="window.__boese=1">`; saveGlobal();
        data.faersen.items[0].name = `Heu '); window.__boese=1; ('`; save(); buildSettings(); buildCalc(); buildHistory();
      });
      await bis(B.page, () => /O’Neill/.test(globalCfg.kueheName));
      await B.page.evaluate(() => { showTab("settings"); showTab("history"); showTab("calc"); });
      await B.page.waitForTimeout(500);
      assert.strictEqual(await B.page.evaluate(() => window.__boese), undefined);
      assert.strictEqual(await B.page.evaluate(() => document.querySelectorAll("#calc img[src='x']").length), 0);
      assert.strictEqual(await A.page.evaluate(() => nameSauber("Müller & Sohn – Grün-/Weizen 50%")), "Müller & Sohn – Grün-/Weizen 50%");
      const t = await A.page.evaluate(() => { const i = document.createElement("input"); i.setAttribute("oninput", "window.__n=nameSauber(this.value)"); i.value = `a"b'c<d>`; i.oninput(); return window.__n; });
      assert.strictEqual(t, "a”b’c‹d›");
      await A.page.evaluate(() => { globalCfg.kueheName = "Kühe"; saveGlobal(); });
    });

    await pruefe("F6: Bullen-Bereich gesperrt – das Gerät bleibt im Betrieb und wechselt zurück zu Milchvieh", async () => {
      const zeile = await A.page.evaluate(() => typeof bereichBasis === "function");
      assert(zeile);
      await A.page.evaluate(() => { if (!fmAn()) fmHauptschalter(true); localStorage.setItem("bereich", "bullen"); });   // den Bullen-Bereich gibt es nur bei eingeschalteter Fressmenge
      // „gesperrt“ nachstellen: der Bullen-Bereich liegt in einem fremden Betrieb
      await A.context.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { if (sessionStorage.getItem("frei")) return; window.bereichBasis = () => db.collection(BEREICH === "bullen" ? "test" : "betriebe").doc(BEREICH === "bullen" ? "fremder-betrieb" : betriebId); }); });
      await A.page.reload();
      await bis(A.page, () => localStorage.getItem("bereich") === "milch" && typeof cloud !== "undefined" && cloud.aktiv, null, 60000);
      assert(A.meldungen.some(m => m.includes("noch nicht freigeschaltet")), "Meldung fehlt");
      assert(!A.meldungen.some(m => m.includes("entfernt")), "Gerät wurde entfernt");
      assert.strictEqual(await A.page.evaluate(() => betriebId), betrieb);
    });

    await pruefe("F18: Gerät zieht in einen anderen Betrieb um – Daten und Herdenmanager-Code des alten Betriebs sind weg", async () => {
      const zwei = "zwei-" + Date.now();
      await zugang.adminSchreiben(`betriebe/${zwei}`, { name: "Zweiter Betrieb" });
      await B.page.evaluate(() => { const c = JSON.parse(localStorage.getItem("fressmengeStand") || "{}"); c.kopplung = "geheim.code"; localStorage.setItem("fressmengeStand", JSON.stringify(c)); localStorage.setItem("fmTage", '{"2026-12-24":{"rest":{"kuehe":5}}}'); localStorage.setItem("ansichtGross", "0"); });
      await fertig(B.page);
      await zugang.geraetEintragenOeffentlich(zwei, uidB, "Gerät B");
      await B.page.reload();
      await bis(B.page, z => typeof betriebId !== "undefined" && betriebId === z && cloud.aktiv, zwei, 60000);
      const rest = await B.page.evaluate(() => ({ h: historyData.length, k: JSON.stringify(localStorage).includes("geheim.code"), t: localStorage.getItem("fmTage"), n: data.kuehe.anz, alt: localStorage.getItem("datenVorUmbau"), a: localStorage.getItem("ansichtGross") }));
      assert.deepStrictEqual([rest.h, rest.k, rest.n, rest.alt, rest.a], [0, false, 100, null, "0"], JSON.stringify(rest));
      assert(!rest.t || rest.t === "{}", "Tage vom alten Betrieb: " + rest.t);
    });

    await pruefe("F4: Testversion wird auch bei doppeltem Schrägstrich erkannt, die normale App nicht", async () => {
      const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
      const ausdruck = html.match(/var istTestversion = ([\s\S]*?);\r?\nif \(istTestversion\)/)[1];
      const test = (host, pfad) => new Function("location", "return " + ausdruck)({ hostname: host, pathname: pfad, search: "" });
      for (const p of ["/futterrechner-test/", "//futterrechner-test/", "///Futterrechner-Test/index.html", "/%66utterrechner-test/", "/futterrechner-test"]) assert.strictEqual(test("taupke-pixel.github.io", p), true, p);
      for (const p of ["/Futterrechner/", "//Futterrechner/", "/Futterrechner/futterrechner-test/"]) assert.strictEqual(test("taupke-pixel.github.io", p), false, p);
    });

    await pruefe("Keine Seitenfehler", async () => {
      const alle = [...A.meldungen, ...B.meldungen].filter(m => m.startsWith("SEITENFEHLER"));
      assert.deepStrictEqual(alle, [], alle.join(" | "));
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nDATEN-SICHER ROT (${fehler} Fehler)` : "\nDATEN-SICHER GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
