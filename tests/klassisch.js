// Test Paket 3 (Fritz 25.12.2026): Schalter „Fressmenge“ aus = sieht aus und rechnet wie die jetzige App.
// 1. Bild für Bild: die jetzige App (main, 9310ae2) und die neue Fassung bekommen dieselben Daten und dieselben Handgriffe;
//    nach jedem Schritt müssen die Bildschirmfotos (4 Größen, alle Reiter) und die Daten gleich sein.
// 2. Schalter: gilt für den ganzen Betrieb, löscht nichts, Bullen-Bereich geht mit zu und wieder auf.
// Ausnahme: Fehler, deren Korrektur Fritz freigegeben hat (D1 29.11., R7 25.12.), sind in der Vergleichs-Fassung mit behoben (FREIGEGEBEN).
// Start: powershell -File tests\emulator.ps1 "node tests/klassisch.js"      Unterschiede liegen als Bilder in tests/.tmp/klassisch
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { execSync } = require("child_process");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const S1 = require("./szenarien")[0];

const JETZIGE_APP = "9310ae2";
const PORT_ALT = 5135, PORT_NEU = 5136;
const PORTS = { fs: "8080", auth: "9099" };           // Emulator-Ports (die alte Fassung bekommt dieselben)
const ORDNER = path.join(__dirname, ".tmp", "klassisch"), ALT = path.join(ORDNER, "alt");
const GROESSEN = [[360, 640], [412, 915], [800, 1280], [1280, 800]];
const BACKUP = JSON.parse(JSON.stringify(S1.backup));
BACKUP.lieferungen = [{ id: "l2", produkt: "agf", datum: "12.05.2026", menge: 2500 }, { id: "l1", produkt: "mlf", datum: "02.05.2026", menge: 900.5 }];

// Teile, die es in der jetzigen App nicht gibt oder die je Gerät verschieden sind, zählen beim Bild nicht mit
const AUSBLENDEN = "#module,#betrieb,#sync-status{display:none!important} *{caret-color:transparent!important;transition:none!important;animation:none!important}";

async function main() {
  fs.rmSync(ORDNER, { recursive: true, force: true }); fs.mkdirSync(ALT, { recursive: true });
  let alt = execSync(`git show ${JETZIGE_APP}:index.html`, { cwd: path.join(__dirname, ".."), maxBuffer: 64 << 20 }).toString();
  // D1: wird nichts geladen (Differenz ≤ 0), keine Ladezeit · R7: Gruppe 2 „Aufwerten“ – zu viel im Wagen zählt bei der Summe nicht ab
  const FREIGEGEBEN = [["    lauf+=diff;\n", "    lauf+=Math.max(0,diff);\n"]];
  for (const x of ["agf", "mlf", "wasser"]) for (const nach of ["\nzeit=", " zeit=`<span class=\"" + x + "\">${fmt(Math.abs(diff)"]) FREIGEGEBEN.push([`if(it.type==="${x}")${nach}`, `if(diff>0 && it.type==="${x}")${nach}`]);
  for (const [a, b] of FREIGEGEBEN) { assert.strictEqual(alt.split(a).length, 2, "Stelle in der jetzigen App nicht gefunden: " + a); alt = alt.replace(a, () => b); }
  fs.writeFileSync(path.join(ALT, "index.html"), alt.split("80" + "80").join(PORTS.fs).split("90" + "99").join(PORTS.auth));
  const sAlt = await starteServer(ALT, PORT_ALT), sNeu = await starteServer(path.join(__dirname, ".."), PORT_NEU);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 12).join("\n   ")); }
  };
  const geraet = async (port, laden, zeit) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 412, height: 915 } });
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily: { time: [], temperature_2m_max: [], relative_humidity_2m_mean: [], precipitation_sum: [] } }) }));
    const page = await context.newPage(), meldungen = [];
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    if (zeit) await page.clock.setFixedTime(new Date(S1.heute));
    await zugang.vorbereiten(context, page, "emulator");
    // Test-Schalter aus: hier zählt genau das, was der Landwirt sieht
    await context.addInitScript(() => { window.einstGruppenTestOffen = false; window.rechnerUebersichtTestAus = false; window.einfuehrungTestAus = false;
      if (!localStorage.getItem("einfuehrung")) localStorage.setItem("einfuehrung", JSON.stringify({ neu: "2026-12" })); });   // „Neu im Futterrechner“ schon gesehen (kommt einmal, auch bei Fressmenge aus; geprüft in neuer-betrieb.js)
    await page.goto(`http://localhost:${port}/?emulator=1`);
    if (laden) {
      await zugang.warteAufApp(page, "emulator");
      await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(BACKUP)) });
      await page.waitForFunction(() => historyData.length > 10);
      await page.evaluate(() => cloudSyncFertig());
    }
    return { page, context, meldungen };
  };

  // Zwei Bilder vergleichen (im Browser): Zahl der verschiedenen Bildpunkte und ihr Bereich
  const vergleicher = await (await browser.newContext()).newPage();
  const bildVergleich = (a, b) => vergleicher.evaluate(async ([a, b]) => {
    const lade = x => new Promise(f => { const i = new Image(); i.onload = () => f(i); i.src = "data:image/png;base64," + x; });
    const [i, j] = [await lade(a), await lade(b)];
    if (i.width !== j.width || i.height !== j.height) return `Größe alt ${i.width}x${i.height}, neu ${j.width}x${j.height}`;
    const px = im => { const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    const p = px(i), q = px(j); let n = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
    for (let k = 0; k < p.length; k += 4) if (p[k] !== q[k] || p[k + 1] !== q[k + 1] || p[k + 2] !== q[k + 2]) { n++; const x = (k / 4) % i.width, y = Math.floor(k / 4 / i.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (n <= 80 && x1 - x0 <= 12 && y1 - y0 <= 20) return "";   // ein einzelner Buchstabe anders geglättet (nicht sichtbar)
    return n ? `${n} Bildpunkte verschieden (von ${x0},${y0} bis ${x1},${y1})` : "";
  }, [a.toString("base64"), b.toString("base64")]);

  const REITER = ["calc", "settings", "calc2", "history"];
  let nr = 0;
  const gleichesBild = async (A, N, name, reiter = REITER, groessen = GROESSEN) => {
    const fehlerListe = [];
    for (const [w, h] of groessen) for (const t of reiter) {
      const bilder = [];
      for (const g of [A, N]) {
        await g.page.setViewportSize({ width: w, height: h });
        await g.page.evaluate(t => { showTab(t); window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur(); }, t);
        await g.page.mouse.move(0, 0);
        bilder.push(await g.page.screenshot({ fullPage: true, style: AUSBLENDEN }));
      }
      if (bilder[0].equals(bilder[1])) continue;
      const u = await bildVergleich(...bilder); if (!u) continue;
      nr++;
      ["alt", "neu"].forEach((x, i) => fs.writeFileSync(path.join(ORDNER, `${nr}-${t}-${w}-${x}.png`), bilder[i]));
      fehlerListe.push(`${t} ${w}x${h}: ${u} → Bild ${nr}`);
    }
    assert.deepStrictEqual(fehlerListe, [], name + "\n" + fehlerListe.join("\n"));
  };
  // Daten ohne Kennungen und Zeitstempel; das dritte Futter und die eigene Ration der Restmischung ergänzt die neue Fassung
  const daten = g => g.page.evaluate(() => {
    const s = o => Array.isArray(o) ? o.map(s) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).filter(k => !["id", "restRation", "restWert", "restTag", "zusAbgeglichen", "restNameGeprueft", "collapsed"].includes(k)).sort().map(k => [k, s(o[k])])) : typeof o === "number" ? Math.round(o * 1e6) / 1e6 : o;
    return JSON.stringify(s({ data, globalCfg, historyData, lagerData, lieferungen }), null, 1);
  });
  const gleicheDaten = async (A, N) => {
    const a = (await daten(A)).split("\n"), n = (await daten(N)).split("\n");
    const i = a.findIndex((z, k) => z !== n[k]);
    assert(i < 0 && a.length === n.length, `Daten verschieden: alt ${a.slice(Math.max(0, i - 3), i + 2).join(" ")} | neu ${n.slice(Math.max(0, i - 3), i + 2).join(" ")}`);
  };
  const beide = async (A, N, fn, arg) => { for (const g of [A, N]) { await g.page.evaluate(fn, arg); await g.page.waitForTimeout(150); } };
  const feld = (A, N, sel, wert) => beide(A, N, ([sel, wert]) => { showTab("calc"); const e = document.querySelector(sel); if (!e) throw new Error("Feld fehlt: " + sel); e.focus(); e.value = wert; e.dispatchEvent(new Event("input")); e.dispatchEvent(new Event("change")); e.blur(); }, [sel, wert]);

  try {
    const A = await geraet(PORT_ALT, true, true), N = await geraet(PORT_NEU, true, true);
    await beide(A, N, () => { ["kuehe", "faersen", "bullen", "trocken", "kaelber", "kuehe2", "restbullen"].forEach(k => { if (data[k]) data[k].collapsed = false; }); save(); buildCalc(); });

    await pruefe("Frisch installiert: Fressmenge ist aus, der Schalter steht in den Einstellungen", async () => {
      assert.strictEqual(await N.page.evaluate(() => fmAn() || neuAn()), false);
      await N.page.evaluate(() => showTab("settings"));
      assert(await N.page.locator("#fm-haupt").isVisible() && !(await N.page.locator("#fm-haupt").isChecked()));
      for (const s of ["#bereich-kopf", "#ansicht-knoepfe", "#ts-knopf", "#fm-tab"]) assert(!(await N.page.locator(s).isVisible()), s + " ist zu sehen");
    });
    await pruefe("Alles aufgeklappt: gleiches Bild in allen Reitern und Größen", () => gleichesBild(A, N, "aufgeklappt"));
    await pruefe("Gleiche Daten nach dem Laden", () => gleicheDaten(A, N));

    await pruefe("Bereich Betrieb: gleiche Texte und Knöpfe", async () => {
      const t = g => g.page.evaluate(() => { showTab("settings"); return document.getElementById("betrieb").innerText.replace(/[A-Za-z0-9]{28}/g, "KENNUNG").replace(/Testbetrieb [a-z0-9-]+/g, "BETRIEB").replace(/localhost:\d+/g, "ADRESSE").replace(/\d\d\.\d\d\.\d{4},? \d\d:\d\d/g, "ZEIT"); });
      assert.strictEqual(await t(N), await t(A));
    });

    for (const [rest, ziel, soll] of [[850, 1500], [300, 1000], [0, 900]]) await pruefe(`Restmischung Rest ${rest} / Ziel ${ziel}: gleiche Karte, gleiche Mengen`, async () => {
      await feld(A, N, "#calc input[oninput*='data.restbullen.rest=']", String(rest));
      await feld(A, N, "#calc input[oninput*='data.restbullen.ziel']", String(ziel));
      await gleichesBild(A, N, "Restmischung", ["calc"], [[412, 915]]);
      await gleicheDaten(A, N);
    });
    await pruefe("Zwei Reste (Kühe und Färsen) und Restmischung für Färsen: gleich", async () => {
      await beide(A, N, () => { restQuelleUmschalten("faersen", { checked: true }); buildCalc(); });
      await feld(A, N, "#calc input[oninput*='data.restbullen.rest2=']", "120");
      await gleichesBild(A, N, "zwei Reste", ["calc", "settings"], [[412, 915]]);
      await beide(A, N, () => restZielUmschalten("faersen"));
      await gleichesBild(A, N, "Ziel Färsen", ["calc", "settings"], [[412, 915]]);
      await beide(A, N, () => { restZielUmschalten("bullen"); restQuelleUmschalten("faersen", { checked: false }); buildCalc(); });
      await gleicheDaten(A, N);
    });

    await pruefe("Tierzahl ändern, kilo, alle Karten speichern: gleiches Bild, gleiche History, gleiches Lager", async () => {
      await feld(A, N, "#calc input[oninput*='data.kuehe.anz']", "57");
      await beide(A, N, () => { showTab("calc"); toggleKilo("kuehe"); });
      await gleichesBild(A, N, "kilo", ["calc"], [[360, 640], [800, 1280]]);
      await beide(A, N, () => { toggleKilo("kuehe"); ["kuehe", "faersen", "bullen", "trocken", "kaelber"].forEach(saveHistory); saveRestBullenHistory(); buildHistory(); });
      await gleicheDaten(A, N);
      await gleichesBild(A, N, "gespeichert");
    });
    await pruefe("Gruppe 2 an, „Rest der Mischung + Zugabe“: gleich", async () => {
      await beide(A, N, () => { kategorieUmschalten("kuehe2", { checked: true }); data.kuehe2.anz = 20; data.kuehe2.collapsed = false; data.kuehe2.items[0].kg = 12; save(); kuehe2ModusSetzen("aufwerten"); });
      await gleichesBild(A, N, "Gruppe 2", ["calc", "settings"], [[412, 915]]);
      await gleicheDaten(A, N);
      await beide(A, N, () => kuehe2ModusSetzen("normal"));
    });
    await pruefe("Timer und Taschenrechner wie bisher", async () => {
      await beide(A, N, () => { showTab("calc"); timerPlus(60); timer.zu = true; timerMerken(); buildCalc(); });
      await gleichesBild(A, N, "Timer zu", ["calc"], [[412, 915]]);
      await beide(A, N, () => { timer.zu = false; timerMerken(); buildCalc(); showTab("calc2"); "12*3".split("").forEach(press); press("="); });
      await gleichesBild(A, N, "Timer offen", ["calc", "calc2"], [[412, 915]]);
    });
    await pruefe("Nach dem Neuladen: gleich", async () => {
      for (const g of [A, N]) { await g.page.evaluate(() => cloudSyncFertig()); await g.page.reload(); await zugang.warteAufApp(g.page, "emulator", true); await g.page.waitForTimeout(1200); }
      await gleicheDaten(A, N);
      await gleichesBild(A, N, "neu geladen");
    });

    await pruefe("Fressmenge an und wieder aus: neue Ansicht da und wieder weg, danach wieder Bild für Bild wie bisher, nichts gelöscht", async () => {
      const an = await N.page.evaluate(() => { fmHauptschalter(true); showTab("calc"); fmCfg.milchpreis = 47; fmSpeichern(); data.restRation.items[0].kg = 11; save(); return { klassisch: document.documentElement.classList.contains("klassisch"), knopf: !!document.getElementById("ts-knopf"), rest: data.restRation.items.length }; });
      assert.deepStrictEqual([an.klassisch, an.knopf, an.rest > 0], [false, true, true]);
      assert(await N.page.locator("#bereich-kopf").isVisible() && await N.page.locator("#fm-tab").isVisible() && await N.page.locator("#ts-knopf").isVisible());
      const pos = await N.page.evaluate(() => getComputedStyle(document.querySelector(".tabs")).position); assert.strictEqual(pos, "fixed");
      await N.page.evaluate(() => { showTab("settings"); tsFensterAuf("rechner"); tsFensterZu(); fmHauptschalter(false); });
      assert.deepStrictEqual(await N.page.evaluate(() => [fmCfg.milchpreis, data.restRation.items[0].kg, fmCfg.an]), [47, 11, false]);
      await gleichesBild(A, N, "wieder aus");
      await gleicheDaten(A, N);
    });

    // ---- Schalter für den ganzen Betrieb (zwei Geräte der neuen Fassung, echte Uhr) ----
    const G = await geraet(PORT_NEU, true, false), H = await geraet(PORT_NEU, false, false);
    const uid = await H.page.evaluate(async () => { while (typeof geraeteUid === "undefined" || !geraeteUid) await new Promise(r => setTimeout(r, 50)); return geraeteUid; });
    await zugang.geraetEintragenOeffentlich(await G.page.evaluate(() => betriebId), uid, "Handy");
    await H.page.reload(); await zugang.warteAufApp(H.page, "emulator", true);
    await H.page.waitForFunction(() => fmSync.stand && !fmSync.erst); await G.page.waitForFunction(() => fmSync.stand && !fmSync.erst);

    await pruefe("Schalter gilt für den ganzen Betrieb: an und aus kommt auf dem zweiten Gerät ohne Neuladen an", async () => {
      await G.page.evaluate(() => { showTab("settings"); document.getElementById("fm-haupt").click(); });
      await H.page.waitForFunction(() => fmAn() && !document.documentElement.classList.contains("klassisch") && document.getElementById("ts-knopf"), null, { timeout: 20000 });
      await G.page.evaluate(() => fmHauptschalter(false));
      await H.page.waitForFunction(() => !fmAn() && document.documentElement.classList.contains("klassisch") && !document.getElementById("ts-knopf"), null, { timeout: 20000 });
      await G.page.evaluate(() => fmHauptschalter(true));
      await H.page.waitForFunction(() => fmAn(), null, { timeout: 20000 });
    });
    await pruefe("Ausschalten nimmt den heute übernommenen Regen-Zuschlag zurück", async () => {
      const r = await G.page.evaluate(() => {
        const it = data.kuehe.items.find(i => i.kg > 0 && !i.type), vor = it.kg;
        fmWetterKarteUebernehmen("kuehe", { art: "regen", prozent: 7, prozentFuer: x => x.name === it.name ? 7 : 0, passt: x => x.name === it.name }); save();
        const mit = data.kuehe.items.find(i => i.name === it.name).kg; fmHauptschalter(false);
        return [mit > vor, data.kuehe.items.find(i => i.name === it.name).kg === vor];
      });
      assert.deepStrictEqual(r, [true, true]);
    });
    await pruefe("„zusammen mischen“ bei Gruppe 2 bleibt gemerkt, rechnet bei Fressmenge aus aber als eigene Mischung", async () => {
      const r = await G.page.evaluate(() => { fmHauptschalter(true); kategorieUmschalten("kuehe2", { checked: true }); data.kuehe2.anz = 20; kuehe2ModusSetzen("zusammen"); const an = !!document.querySelector(".zusammen-karte"); fmHauptschalter(false); const aus = !!document.querySelector(".zusammen-karte"), karte = !!document.querySelector("#calc .cat-kuehe2"); return [an, aus, karte, globalCfg.kuehe2Modus]; });
      assert.deepStrictEqual(r, [true, false, true, "zusammen"]);
    });
    await pruefe("Zweites Gerät im Bullen-Bereich: beim Ausschalten zurück zu Milchvieh, Daten der Bullen bleiben und sind nach dem Einschalten wieder da", async () => {
      await G.page.evaluate(() => fmHauptschalter(true));
      await H.page.waitForFunction(() => fmAn(), null, { timeout: 20000 });
      await H.page.evaluate(() => bereichWechseln("bullen")).catch(() => {});
      await H.page.waitForFunction(() => typeof BEREICH !== "undefined" && BEREICH === "bullen" && cloud.aktiv && betriebId, null, { timeout: 60000 });
      await H.page.evaluate(async () => { data.bullen.anz = 77; save(); await cloudSyncFertig(); });
      await H.page.waitForTimeout(1500);
      await G.page.evaluate(() => fmHauptschalter(false));
      await H.page.waitForFunction(() => typeof BEREICH !== "undefined" && BEREICH === "milch" && cloud.aktiv && document.documentElement.classList.contains("klassisch"), null, { timeout: 60000 });
      await G.page.evaluate(() => fmHauptschalter(true));
      await H.page.waitForFunction(() => fmAn(), null, { timeout: 20000 });
      await H.page.evaluate(() => bereichWechseln("bullen")).catch(() => {});
      await H.page.waitForFunction(() => typeof BEREICH !== "undefined" && BEREICH === "bullen" && cloud.aktiv && data.bullen.anz === 77, null, { timeout: 60000 });
    });
    await pruefe("Gerät war im Bullen-Bereich aus, inzwischen ausgeschaltet: öffnet in Milchvieh wie bisher", async () => {
      await H.page.evaluate(() => { const c = JSON.parse(bereichRoh("fressmenge")); c.an = false; bereichRohSetzen("fressmenge", JSON.stringify(c)); });
      await G.page.evaluate(() => fmHauptschalter(false));
      await H.page.reload();
      await H.page.waitForFunction(() => typeof BEREICH !== "undefined" && BEREICH === "milch" && cloud.aktiv && document.documentElement.classList.contains("klassisch"), null, { timeout: 60000 });
    });

    await pruefe("Keine Seitenfehler", async () => {
      const f = [A, N, G, H].flatMap((g, i) => g.meldungen.filter(m => m.startsWith("SEITENFEHLER")).map(m => "ANGH"[i] + ": " + m));
      assert.deepStrictEqual(f, [], f.join(" | "));
    });
  } finally {
    await browser.close(); sAlt.close(); sNeu.close();
  }
  console.log(fehler ? `\nKLASSISCH-TEST ROT (${fehler} Fehler)` : "\nKLASSISCH-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
