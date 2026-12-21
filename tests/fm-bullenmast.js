// Test Bullenmast-Vorarbeit (Wunsch Fritz 21.12.2026): Schalter fmBullenmast() (noch ohne Knopf; im Test über fmCfg.betriebsart).
// Bei Milchvieh alles wie bisher; bei Bullenmast Milch-Teile ausgeblendet, „Kuh“ → „Tier“, Ställe von Hand mit „Ø kg“,
// Rechner/Abladen/Diagramme ohne Herdenmanager ohne Fehler; zurück auf Milchvieh = genau wie vorher; zweites Gerät bekommt Ø kg.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fm-bullenmast.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5143;   // 5141 ist auf Fritz' PC von einem Acer-Dienst belegt
const URL = `http://localhost:${PORT}/?emulator=1`;
const umgebung = (t, w) => { const i = t.indexOf(w); return i < 0 ? "" : JSON.stringify(t.slice(Math.max(0, i - 60), i + 40)); };

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); }
  };
  const neuerKontext = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage();
    const meldungen = [];
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    return { context, page, meldungen };
  };
  const abgeglichen = p => p.waitForFunction(() => typeof fmSync !== "undefined" && !fmSync.erst && !!fmSync.stand, null, { timeout: 30000 });
  const { page, meldungen } = await neuerKontext();
  const seitenfehler = () => meldungen.filter(m => m.startsWith("SEITENFEHLER"));
  const art = a => page.evaluate(a => { fmCfg.betriebsart = a; fmSpeichern(); buildCalc(); }, a);
  // Reiter Fressmenge mit offener Einrichtung und offenem „Erweitert“ (alle Gruppen nacheinander lesbar)
  const fmText = () => page.evaluate(() => {
    fmEinrichtungZu = false; fmErweitertZu = false; showTab("fressmenge"); fmBauen();
    const t = []; [...document.querySelectorAll("#fressmenge .fm-erw-kopf")].map(k => k.dataset.gruppe).forEach(g => { fmErwOffen = g; fmBauen(); t.push(document.getElementById("fressmenge").innerText); });
    fmErwOffen = null; fmBauen(); return document.getElementById("fressmenge").innerText + "\n" + t.join("\n");
  });
  const calcText = () => page.evaluate(() => { showTab("calc"); buildCalc(); return document.getElementById("calc").innerText; });
  const breite = () => page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen();
    return { breit: [...document.querySelectorAll("#fm-staelle *")].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).map(e => e.tagName + "." + e.className + ":" + Math.round(e.getBoundingClientRect().right)).slice(0, 6), scroll: document.documentElement.scrollWidth }; });
  const ersteAbweichung = (a, b) => { const x = a.split("\n"), y = b.split("\n"); for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return `Zeile ${i}: ${JSON.stringify(x[i])} ≠ ${JSON.stringify(y[i])}`; return ""; };

  try {
    await page.goto(URL);
    await zugang.warteAufApp(page, "emulator");
    await abgeglichen(page);
    // Ausgedachter Betrieb ohne Herdenmanager: Fressmenge an, zwei Ställe von Hand für die Karte „Bullen“ (ohne Reste),
    // Ration mit Futterwerten und Preisen (für TM-Linie und Futterkosten)
    await page.evaluate(() => {
      fmCfg.an = true; fmCfg.kopplung = ""; fmStall = null;
      fmCfg.komponenten = {
        Maissilage: [{ ab: "2026-11-05", ts: 35, nel: 2.3, rp: 28, nxp: 46, rnb: -3, ca: 0.6, p: 0.7, preis: 45, quelle: "test" }],
        Rapsschrot: [{ ab: "2026-11-05", ts: 89, nel: 6.4, rp: 310, nxp: 200, rnb: 17, ca: 7, p: 10, preis: 380, quelle: "test" }],
        agf: [{ ab: "2026-11-05", ts: 89, nel: 6.9, rp: 287, nxp: 202, rnb: 14, ca: 21, p: 8, preis: 370, quelle: "test" }]
      };
      const b = data.bullen.items; b.forEach(i => i.kg = 0); b[0].name = "Maissilage"; b[0].kg = 20; b[1].name = "Rapsschrot"; b[1].kg = 1.5;
      data.bullen.anz = 70; data.bullen.collapsed = false;
      fmCfg.eigeneStaelle = [{ id: "eigen_a", name: "Halle A", anzahl: 40, klasse: "bulle3" }, { id: "eigen_b", name: "Halle B", anzahl: 30, klasse: "bulle2" }];
      fmCfg.gruppen = [{ id: "g_bullen", name: globalCfg.bullenName, karte: "bullen", art: "ohne", staelle: ["eigen_a", "eigen_b"], auswerten: true }];
      fmCfg.lern = { g_bullen: { faktor: 2.5, seit: fmIso(new Date()), std: FM_STANDARD_STAND } };
      fmTiereMerken(); fmSpeichern(); save(); buildCalc();
    });
    const vorherFm = await fmText(), vorherCalc = await calcText(), vorherBreite = await breite();

    await pruefe("Milchvieh (Standard): Schalter aus, Milchpreis/Fett/Eiweiß/„Milch möglich“ wie bisher, keine Spalte „Ø kg“", async () => {
      assert.strictEqual(await page.evaluate(() => fmBullenmast()), false);
      assert(vorherFm.includes("Milchpreis") && vorherFm.includes("Fett ohne MLP") && vorherFm.includes("Ration und Milch"), "Milchteile fehlen bei Milchvieh");
      assert(!vorherFm.includes("Ø kg"), "Ø kg bei Milchvieh sichtbar");
      assert.strictEqual(await page.locator(".fm-eigen-kg").count(), 0);
    });

    await pruefe("Bullenmast: Milch, MLP, ECM, Milchpreis, Fett/Eiweiß ausgeblendet; „Kuh“-Wörter → „Tier“; Gruppe „Ration“", async () => {
      await art("bullenmast");
      const t = (await fmText()).split("(ohne Milch)").join("");   // Tierart „Kalb 0–29 Tage (ohne Milch)“ meint Kälber, bleibt
      for (const w of ["Milch", "MLP", "ECM", "Fett ohne", "Eiweiß ohne", "Erhaltungsbedarf", "Laktierende Kuh", " je Kuh", "nXP je kg"]) assert(!t.includes(w), "noch sichtbar: " + w + " " + umgebung(t, w));
      assert(t.includes("Lebendgewicht (für „Fressmenge höchstens“)"), "Lebendgewicht-Feld fehlt");
      assert(t.includes("Fressmenge höchstens"), "Obergrenze fehlt");
      assert.strictEqual(await page.locator("#fm-milchpreis").count(), 0);
      const opt = await page.evaluate(() => [...document.querySelectorAll(".fm-eigen-art option")].map(o => o.value));
      assert(opt.length && opt.every(v => /^(kalb|bulle)/.test(v)), "Tierarten: " + opt.join(","));
    });

    await pruefe("Ställe-Tabelle: Spalte „Ø kg“; Eingabe 455 gemerkt in fmCfg.eigeneStaelle; falsche Eingabe → Hinweis, leer → gelöscht", async () => {
      await page.evaluate(() => { fmEinrichtungZu = false; fmBauen(); });
      const kopf = await page.locator("#fm-staelle table tr").first().innerText();
      assert(/Tiere\s+Ø kg\s+kg am Tag/.test(kopf), kopf);
      const setze = async (id, v) => { const f = page.locator(`.fm-eigen-kg[data-platz="${id}"]`); await f.fill(v); await f.dispatchEvent("change"); };
      const kg = id => page.evaluate(id => fmCfg.eigeneStaelle.find(x => x.id === id).kg, id);
      await setze("eigen_a", "455");
      assert.strictEqual(await kg("eigen_a"), 455);
      assert.strictEqual(await page.locator('.fm-eigen-kg[data-platz="eigen_a"]').inputValue(), "455");
      const n = meldungen.length;
      await setze("eigen_a", "abc");
      assert(meldungen.slice(n).some(m => m.includes("Durchschnittsgewicht")), "kein Hinweis");
      assert.strictEqual(await kg("eigen_a"), 455);
      await setze("eigen_b", "280,4"); assert.strictEqual(await kg("eigen_b"), 280);
      await setze("eigen_b", ""); assert.strictEqual(await kg("eigen_b"), undefined);
      assert.strictEqual(await page.evaluate(() => fmTeilOk("eigeneStaelle", fmCfg.eigeneStaelle)), true);
      assert.strictEqual(await page.evaluate(() => fmTeilOk("eigeneStaelle", [{ id: "eigen_x", name: "x", anzahl: 1, kg: "viel" }])), false);
    });

    await pruefe("Ø kg ändert keine Rechnung: Bedarf und Menge der Gruppe gleich mit und ohne Ø kg", async () => {
      const r = await page.evaluate(() => {
        const g = fmCfg.gruppen[0], m = () => JSON.stringify([fmGruppeBedarf(g).staelle.map(x => x.b.tm), fmGruppeMenge(g).kg]);
        const mit = m(); const e = fmCfg.eigeneStaelle[0], kg = e.kg; delete e.kg; const ohne = m(); e.kg = kg; return [mit, ohne];
      });
      assert.strictEqual(r[0], r[1]);
    });

    await pruefe("Neuer Stall mit Ø kg über „+ Stall hinzufügen“ (Standard-Tierart Mastbulle 12–18 Monate)", async () => {
      await page.click("#fm-stall-neu");
      assert.strictEqual(await page.locator("#fm-neu-art").inputValue(), "bulle3");
      await page.fill("#fm-neu-name", "Kälberstall"); await page.fill("#fm-neu-anz", "25"); await page.fill("#fm-neu-kg", "180");
      await page.locator("#fm-neu-stall button.save-btn").click();
      const e = await page.evaluate(() => fmCfg.eigeneStaelle.find(x => x.name === "Kälberstall"));
      assert(e && e.kg === 180 && e.anzahl === 25 && e.klasse === "bulle3", JSON.stringify(e));
      assert.strictEqual(await page.locator(`.fm-eigen-kg[data-platz="${e.id}"]`).inputValue(), "180");
      // falsches Gewicht: nichts angelegt
      const n = await page.evaluate(() => fmCfg.eigeneStaelle.length);
      await page.click("#fm-stall-neu"); await page.fill("#fm-neu-name", "Zu schwer"); await page.fill("#fm-neu-anz", "5"); await page.fill("#fm-neu-kg", "5000");
      await page.locator("#fm-neu-stall button.save-btn").click();
      assert.strictEqual(await page.evaluate(() => fmCfg.eigeneStaelle.length), n);
      await page.evaluate(id => { fmNeuStallOffen = false; fmEigenerStallWeg(id); }, e.id);   // wieder weg (Bestätigung wird angenommen)
    });

    await pruefe("Handy-Breite: Ställe-Tabelle mit „Ø kg“ nicht breiter als bei Milchvieh (höchstens 400 px)", async () => {
      const r = await breite();
      console.log("   Breite Milchvieh", vorherBreite.scroll, "Bullenmast", r.scroll); assert(r.scroll <= Math.max(400, vorherBreite.scroll), `Seite ${r.scroll} (Milchvieh ${vorherBreite.scroll}) ${r.breit.join(" ")}`);
      assert(r.breit.length <= vorherBreite.breit.length, r.breit.join(" ") + " | Milchvieh: " + vorherBreite.breit.join(" "));
    });

    await pruefe("Rechner ohne Herdenmanager: Abladen je Stall (Halle A / Halle B), keine Kopplungs-Fehler, keine Milchpreis-Karte", async () => {
      const t = await calcText();
      const ab = await page.locator("#calc .fm-abladen").first().innerText().catch(() => "");
      assert(ab.includes("Halle A") && ab.includes("Halle B"), "Abladen: " + ab);
      assert(!/Kopplung|Herdenmanager nicht|Milchpreis|Milchkontrolle/.test(t), t.slice(0, 400));
      assert(!/ Kuh | Kühe (mehr|weniger)/.test(t), "Kuh-Wort im Rechner");
    });

    await pruefe("Fressmenge-Reiter: Kachel „Futter je Tier“ statt „Milch möglich“, Diagramm „Gefressen je Tier“ mit TM, nichts Rotes zur Kopplung", async () => {
      await page.evaluate(() => {
        fmDemo = true; fmCfg.gruppen.push({ id: "g_kuehe", name: globalCfg.kueheName, karte: "kuehe", art: "rest", staelle: [], auswerten: true });
        fmBullenKuehe = data.kuehe.items.map(i => ({ ...i }));
        const k = data.kuehe.items; k.forEach(i => i.kg = 0); k[0].name = "Maissilage"; k[0].kg = 30; k[1].name = "Rapsschrot"; k[1].kg = 3;
        fmOffen = "g_kuehe"; fmAnsicht = "diagramm"; showTab("fressmenge"); fmBauen();
      });
      await page.waitForFunction(() => window.Chart && fmCharts.length >= 2, null, { timeout: 30000 });
      const t = (await page.locator("#fressmenge").innerText()).split("(ohne Milch)").join("");
      const drei = await page.locator(".fm-drei").first().innerText();
      assert(drei.includes("Futter je Tier") && drei.includes("€/Tag") && !drei.includes("Milch"), drei);
      const linien = await page.evaluate(() => fmCharts.map(c => c.data.datasets.map(d => d.label).join("|")).join(" / "));
      assert(/TM/.test(linien), "keine TM-Linie: " + linien);
      const rot = await page.evaluate(() => [...document.querySelectorAll("#fressmenge [style*='c40000']")].map(e => e.innerText).filter(x => /Kopplung|Herdenmanager/.test(x)));
      assert.deepStrictEqual(rot, []);
      assert(!/Milch|MLP/.test(t), "Milch im Reiter " + umgebung(t, "Milch") + umgebung(t, "MLP"));
    });

    await pruefe("Zurück auf Milchvieh: Reiter Fressmenge und Rechner genau wie vorher (Ø kg bleibt gemerkt, unsichtbar)", async () => {
      await page.evaluate(() => {
        fmDemo = false; fmOffen = null; fmAnsicht = "liste"; fmCfg.gruppen = fmCfg.gruppen.filter(g => g.id !== "g_kuehe");
        data.kuehe.items = fmBullenKuehe;
      });
      await art("milchvieh");
      const nachFm = await fmText(), nachCalc = await calcText();
      assert.strictEqual(nachFm, vorherFm, "Fressmenge-Reiter anders – " + ersteAbweichung(vorherFm, nachFm));
      assert.strictEqual(nachCalc, vorherCalc, "Rechner anders – " + ersteAbweichung(vorherCalc, nachCalc));
      assert.strictEqual(await page.evaluate(() => fmCfg.eigeneStaelle.find(x => x.id === "eigen_a").kg), 455);
    });

    await pruefe("Zweites Gerät im Betrieb bekommt Ø kg und Schalter (über die Fressmenge-Einstellungen des Betriebs)", async () => {
      await art("bullenmast");
      await page.evaluate(async () => { if (typeof fmSendenJetzt === "function") fmSendenJetzt(); await db.waitForPendingWrites(); });
      const betrieb = await page.evaluate(() => betriebId);
      const B = await neuerKontext();
      await B.page.goto(URL);
      await B.page.waitForFunction(() => typeof geraeteUid !== "undefined" && geraeteUid, null, { timeout: 30000 });
      const uid = await B.page.evaluate(() => geraeteUid);
      await B.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Testgerät 2");
      await B.page.reload();
      await zugang.warteAufApp(B.page, "emulator", true);
      await B.page.waitForFunction(() => typeof fmSync !== "undefined" && !fmSync.erst && !!fmSync.stand && fmBullenmast() && (fmCfg.eigeneStaelle || []).length > 0, null, { timeout: 30000 }).catch(() => {});
      const r = await B.page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); const f = document.querySelector('.fm-eigen-kg[data-platz="eigen_a"]');
        return { bm: fmBullenmast(), kg: (fmCfg.eigeneStaelle || []).map(x => x.name + ":" + x.kg).join(","), feld: f ? f.value : null, teile: Object.keys((fmSync.stand || {}).teile || {}).join(",") }; });
      assert(r.bm && r.kg.includes("Halle A:455") && r.feld === "455", JSON.stringify(r));
      assert.deepStrictEqual(B.meldungen.filter(m => m.startsWith("SEITENFEHLER")), []);
      await B.context.close();
    });

    await pruefe("Keine Seitenfehler", async () => { assert.deepStrictEqual(seitenfehler(), []); });
  } finally {
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) FEHLGESCHLAGEN` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
