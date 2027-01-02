// Test Bereiche Milchvieh | Bullenmast (Wunsch Fritz 21.12.2026): Umschalten je Gerät, getrennte Daten (Karten, Rationen,
// History, Fressmenge), Milch-Teile im Bullen-Bereich ausgeblendet, Ställe von Hand mit „etwa kg“ (mit Datum), Lager + Lieferungen
// gemeinsam/getrennt inkl. Umstellen, Backup beider Bereiche, zweites Gerät, offline. Milchvieh bleibt dabei unverändert.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fm-bullenmast.js"
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5143;   // 5141 ist auf Fritz' PC von einem Acer-Dienst belegt
const URL = `http://localhost:${PORT}/?emulator=1`;
const FS = "http://127.0.0.1:8080/v1/projects/demo-futterrechner/databases/(default)/documents";
const TMP = path.join(__dirname, ".tmp", "fm-bullenmast"); fs.mkdirSync(TMP, { recursive: true });
const umgebung = (t, w) => { const i = t.indexOf(w); return i < 0 ? "" : JSON.stringify(t.slice(Math.max(0, i - 60), i + 40)); };
const ersteAbweichung = (a, b) => { const x = a.split("\n"), y = b.split("\n"); for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return `Zeile ${i}: ${JSON.stringify(x[i])} ≠ ${JSON.stringify(y[i])}`; return ""; };
const dok = async p => { const r = await fetch(`${FS}/${p}`, { headers: { Authorization: "Bearer owner" } }); return r.status === 404 ? null : r.json(); };
const sammlung = async p => { const r = await fetch(`${FS}/${p}?pageSize=300`, { headers: { Authorization: "Bearer owner" } }); const d = await r.json(); return (d.documents || []).map(x => ({ name: x.name.split("/").pop(), fields: x.fields })); };
const eintraegeZahl = docs => docs.reduce((s, d) => s + (((d.fields.eintraege || {}).arrayValue || {}).values || []).length, 0);

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); }
  };
  const neuerKontext = async (bereich) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true, acceptDownloads: true });
    await context.route(/api\.open-meteo\.com|firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    if (bereich) await context.addInitScript(b => { if (!sessionStorage.getItem("bmInit")) { sessionStorage.setItem("bmInit", "1"); localStorage.setItem("bereich", b); localStorage.setItem("fressmenge", '{"an":true}'); }   // den Bullen-Bereich gibt es nur bei eingeschalteter Fressmenge (25.12.)
    }, bereich);
    const page = await context.newPage();
    const meldungen = [];
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    return { context, page, meldungen };
  };
  const bereit = p => p.waitForFunction(() => typeof cloud !== "undefined" && cloud.aktiv && document.querySelector("html:not(.laedt) #calc .category") && typeof fmSync !== "undefined" && !fmSync.erst && !!fmSync.stand, null, { timeout: 45000 });
  const wechseln = async (p, ziel) => {
    await Promise.all([p.waitForEvent("load", { timeout: 45000 }), p.evaluate(z => { bereichWechseln(z); }, ziel)]);
    await zugang.warteAufApp(p, "emulator", true); await bereit(p);
    assert.strictEqual(await p.evaluate(() => BEREICH), ziel);
  };
  const neuLaden = async p => { await Promise.all([p.waitForEvent("load", { timeout: 45000 }), Promise.resolve()]); await zugang.warteAufApp(p, "emulator", true); await bereit(p); };
  const { page, meldungen, context } = await neuerKontext();
  const seitenfehler = () => meldungen.filter(m => m.startsWith("SEITENFEHLER"));
  const fmText = () => page.evaluate(() => {
    fmEinrichtungZu = false; fmErweitertZu = false; showTab("fressmenge"); fmBauen();
    const t = []; [...document.querySelectorAll("#fressmenge .fm-erw-kopf")].map(k => k.dataset.gruppe).forEach(g => { fmErwOffen = g; fmBauen(); t.push(document.getElementById("fressmenge").innerText); });
    fmErwOffen = null; fmBauen(); return document.getElementById("fressmenge").innerText + "\n" + t.join("\n");
  });
  const calcText = () => page.evaluate(() => { showTab("calc"); buildCalc(); return document.getElementById("calc").innerText; });
  const breite = (p = page) => p.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen();
    return { breit: [...document.querySelectorAll("body *")].filter(e => (e.offsetParent || e.tagName === "BODY") && !e.closest("header")).filter(e => e.getBoundingClientRect().right > 401).map(e => e.tagName + "." + e.className + "<" + (e.parentElement && (e.parentElement.id || e.parentElement.className)) + "<" + (e.closest("[id]") || {}).id + " " + JSON.stringify((e.innerText || "").slice(0, 30)) + ":" + Math.round(e.getBoundingClientRect().right)).slice(-8), scroll: document.documentElement.scrollWidth }; });
  // Beispiel-Einrichtung (ausgedacht, ohne Herdenmanager): Fressmenge an, zwei Ställe von Hand für die dritte Karte (ohne Reste)
  const einrichten = (p, s) => p.evaluate(s => {
    fmCfg.an = true; fmCfg.kopplung = ""; fmStall = null;
    fmCfg.komponenten = {
      Maissilage: [{ ab: "2026-11-05", ts: 35, nel: 2.3, rp: 28, nxp: 46, rnb: -3, ca: 0.6, p: 0.7, preis: 45, quelle: "test" }],
      Rapsschrot: [{ ab: "2026-11-05", ts: 89, nel: 6.4, rp: 310, nxp: 200, rnb: 17, ca: 7, p: 10, preis: 380, quelle: "test" }]
    };
    const b = data.bullen.items; b.forEach(i => i.kg = 0); b[0].name = "Maissilage"; b[0].kg = 20; b[1].name = "Rapsschrot"; b[1].kg = 1.5;
    b.find(i => i.type === "agf").kg = 0.2;
    data.bullen.anz = 70; data.bullen.collapsed = false;
    fmCfg.eigeneStaelle = [{ id: "eigen_a", name: s[0], anzahl: 40, klasse: "bulle3" }, { id: "eigen_b", name: s[1], anzahl: 30, klasse: "bulle2" }];
    fmCfg.gruppen = [{ id: "g_bullen", name: globalCfg.bullenName, karte: "bullen", art: "ohne", staelle: ["eigen_a", "eigen_b"], auswerten: true }];
    fmCfg.lern = { g_bullen: { faktor: 2.5, seit: fmIso(new Date()), std: FM_STANDARD_STAND } };
    fmTiereMerken(); fmSpeichern(); save(); buildCalc();
  }, s);
  const milchStand = async b => JSON.stringify([await dok(`betriebe/${b}/daten/futter`), await dok(`betriebe/${b}/daten/einstellungen`),
    await sammlung(`betriebe/${b}/history`), await dok(`test/${b}/daten/fressmenge`)].map(x => x && (x.fields || x)));
  const milchGeraet = p => p.evaluate(() => JSON.stringify(["futter", "gCfg", "history", "fressmenge", "fmTage"].map(k => bereichRoh(k))));
  let betrieb, vorherFm, vorherCalc, vorherCloud, vorherGeraet, B;

  try {
    await page.goto(URL);
    await zugang.warteAufApp(page, "emulator");
    await bereit(page);
    betrieb = await page.evaluate(() => betriebId);
    await einrichten(page, ["Halle A", "Halle B"]);
    await page.evaluate(() => { globalCfg.bundesland = "Bayern"; saveGlobal(); saveHistory("bullen"); });
    await page.evaluate(async () => { await cloudSyncFertig(); fmSendenJetzt(); await db.waitForPendingWrites(); });
    vorherFm = await fmText(); vorherCalc = await calcText();
    vorherCloud = await milchStand(betrieb); vorherGeraet = await milchGeraet(page);

    await pruefe("Milchvieh: Umschalter oben im Kopf („Milchvieh“ an, auch auf dem Rechner), kein Kasten in den Einstellungen, Speicherstatus nicht abgeschnitten, Milch-Teile wie bisher, keine Spalte „Ø kg“", async () => {
      await page.evaluate(() => showTab("settings"));
      assert(await page.locator("#bereich-kopf").isVisible(), "Umschalter im Kopf fehlt"); assert(!(await page.locator("#bereich-wahl").isVisible()), "Kasten in den Einstellungen bei Milchvieh");
      assert.strictEqual(await page.locator('.bereich-knopf.an').getAttribute("data-bereich"), "milch");
      assert.strictEqual(await page.evaluate(() => document.querySelector("header").firstChild.nodeValue.includes("🐄") && getComputedStyle(document.querySelector(".tab[onclick*=fressmenge]"), "::before").content), "\"🐄\"");
      assert.strictEqual(await page.evaluate(() => fmBullenmast()), false);
      assert(vorherFm.includes("Milchpreis") && vorherFm.includes("Fett ohne MLP") && vorherFm.includes("Ration und Milch"));
      assert(!vorherFm.includes("etwa kg"));
      await page.evaluate(() => showTab("calc"));
      assert(await page.locator("#bereich-kopf").isVisible(), "Umschalter auf dem Rechner nicht sichtbar"); const st = await page.evaluate(() => { const s = document.getElementById("sync-status"); return [s.scrollWidth, s.parentElement.clientWidth, s.innerText]; }); assert(st[0] <= st[1], "Speicherstatus abgeschnitten " + JSON.stringify(st));
    });

    await pruefe("Ställe-Tabelle bei Milchvieh nicht breiter als der Bildschirm (Mischung unter dem Namen)", async () => {
      const r = await breite();
      assert(r.scroll <= 400 && !r.breit.length, `Seite ${r.scroll} ${r.breit.join(" ")}`);
      assert.strictEqual(await page.locator('#fm-staelle .fm-zuordnung-zeile select.fm-zuordnung').count(), 2);
    });

    await pruefe("Umschalten auf Bullenmast: neuer Bereich mit 3 Mischungen (Endmast, Mittelmast, Anfangsmast), leere History, 🐂 im Kopf und am Reiter, Milchvieh unberührt", async () => {
      await wechseln(page, "bullen");
      assert.strictEqual(await page.evaluate(() => document.querySelector("header").firstChild.nodeValue.includes("🐂") && getComputedStyle(document.querySelector(".tab[onclick*=fressmenge]"), "::before").content), "\"🐂\""); const st = await page.evaluate(() => { const s = document.getElementById("sync-status"); return [s.scrollWidth, s.parentElement.clientWidth, s.innerText]; }); assert(st[0] <= st[1], "Speicherstatus abgeschnitten " + JSON.stringify(st));
      const k = await page.evaluate(() => [...document.querySelectorAll("#calc .category .cat-header")].map(h => h.innerText.split("\n")[0].trim()).filter(Boolean));
      assert(k.length === 3 && ["Endmast", "Mittelmast", "Anfangsmast"].every(n => k.some(x => x.includes(n))), k.join(" | "));
      assert.deepStrictEqual(await page.evaluate(() => [historyData.length, fmAn(), (fmCfg.eigeneStaelle || []).length]), [0, true, 0]);   // 26.12.2026: Reiter Fressmenge gleich da
      assert.strictEqual(await page.evaluate(() => globalCfg.bundesland), "Bayern");
      await page.evaluate(() => showTab("settings"));
      assert(await page.evaluate(() => [...document.querySelectorAll("#settings select")].some(s => s.disabled && /bundesland/.test(s.getAttribute("onchange")))), "Bundesland nicht gesperrt");
      assert.strictEqual(await page.locator('.bereich-knopf.an').getAttribute("data-bereich"), "bullen"); assert(await page.locator("#bm-lager-gemeinsam").isVisible(), "Bullen-Kasten in den Einstellungen fehlt");
      assert.strictEqual(await milchStand(betrieb), vorherCloud, "Milchvieh im Betrieb verändert");
      assert.strictEqual(await milchGeraet(page), vorherGeraet, "Milchvieh im Gerät verändert");
    });

    await pruefe("Bullen-Bereich: Milch, MLP, ECM, Milchpreis, Fett/Eiweiß ausgeblendet; „Kuh“ → „Tier“; Kachel „Futter je Tier“", async () => {
      await einrichten(page, ["Stall Nord", "Stall Süd"]);
      const t = (await fmText()).split("(ohne Milch)").join("").split("Milchvieh").join("");
      for (const w of ["Milch", "MLP", "ECM", "Fett ohne", "Eiweiß ohne", "Erhaltungsbedarf", "Laktierende Kuh", " je Kuh", "nXP je kg"]) assert(!t.includes(w), "noch sichtbar: " + w + " " + umgebung(t, w));
      // Kuh-Werte „Fressmenge höchstens (vom Lebendgewicht)“, „bei Lebendgewicht“ und Richtwerte Ration gelten bei Bullen nicht (LfL-Tabellen)
      for (const w of ["vom Lebendgewicht", "bei Lebendgewicht", "Calcium mindestens", "Rohprotein (XP) mindestens"]) assert(!t.includes(w), "Kuh-Wert sichtbar: " + w);
      assert.strictEqual(await page.evaluate(() => /id="fm-rw(TsMin|CaMin|XpMin)"/.test(fmErweitertGruppenHtml())), false, "Kuh-Richtwerte TS/Ca/XP sichtbar");
      assert.strictEqual(await page.locator("#fm-milchpreis").count(), 0);
      const opt = await page.evaluate(() => [...document.querySelectorAll(".fm-eigen-art option")].map(o => o.value));
      assert(opt.length && opt.every(v => /^(kalb|bulle)/.test(v)), "Tierarten: " + opt.join(","));
    });

    await pruefe("etwa kg: Eingabe 455 mit Datum (kgVerlauf), falsch → Hinweis, leer → gelöscht; neuer Stall mit Ø kg; keine Rechnung ändert sich", async () => {
      await page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      const kopf = await page.locator("#fm-staelle table tr").first().innerText();
      assert(/Tiere\s+etwa kg\s+kg am Tag/.test(kopf), kopf);
      const vorher = await page.evaluate(() => JSON.stringify([fmGruppeBedarf(fmCfg.gruppen[0]).staelle.map(x => x.b.tm), fmGruppeMenge(fmCfg.gruppen[0]).kg]));
      const setze = async (id, v) => { const f = page.locator(`.fm-eigen-kg[data-platz="${id}"]`); await f.fill(v); await f.dispatchEvent("change"); };
      const e = id => page.evaluate(id => JSON.parse(JSON.stringify(fmCfg.eigeneStaelle.find(x => x.id === id))), id);
      await setze("eigen_a", "455");
      const a = await e("eigen_a"), heute = await page.evaluate(() => fmIso(new Date()));
      assert(a.kg === 455 && a.kgVerlauf.length === 1 && a.kgVerlauf[0].datum === heute && a.kgVerlauf[0].kg === 455, JSON.stringify(a));
      await setze("eigen_a", "460"); assert.strictEqual((await e("eigen_a")).kgVerlauf.length, 1, "je Tag nur ein Eintrag");
      await setze("eigen_a", "455");
      const n = meldungen.length; await setze("eigen_a", "abc");
      assert(meldungen.slice(n).some(m => m.includes("geschätzte Gewicht"))); assert.strictEqual((await e("eigen_a")).kg, 455);
      await setze("eigen_b", "280,4"); assert.strictEqual((await e("eigen_b")).kg, 280);
      await setze("eigen_b", ""); assert.strictEqual((await e("eigen_b")).kg, undefined);
      assert.strictEqual(await page.evaluate(() => fmTeilOk("eigeneStaelle", fmCfg.eigeneStaelle)), true);
      assert.strictEqual(await page.evaluate(() => fmTeilOk("eigeneStaelle", [{ id: "eigen_x", name: "x", anzahl: 1, kgVerlauf: [{ datum: 1, kg: 2 }] }])), false);
      assert.strictEqual(await page.evaluate(() => JSON.stringify([fmGruppeBedarf(fmCfg.gruppen[0]).staelle.map(x => x.b.tm), fmGruppeMenge(fmCfg.gruppen[0]).kg])), vorher, "Rechnung geändert");
      await page.click("#fm-stall-neu");
      assert.strictEqual(await page.locator("#fm-neu-art").inputValue(), "bulle3");
      await page.fill("#fm-neu-name", "Kälberstall"); await page.fill("#fm-neu-anz", "25"); await page.fill("#fm-neu-kg", "180");
      await page.locator("#fm-neu-stall button.save-btn").click();
      const k = await page.evaluate(() => fmCfg.eigeneStaelle.find(x => x.name === "Kälberstall"));
      assert(k && k.kg === 180 && k.kgVerlauf.length === 1, JSON.stringify(k));
      await page.evaluate(id => { fmNeuStallOffen = false; fmEigenerStallWeg(id); }, k.id);
    });

    await pruefe("Bullen: gewünschte Zunahme 1400 g je Mischung (Wiegungen zählen nicht), Kasten „Bullen je Mischung“ mit Bedarf und Ration, Formeln wie in bullen-formeln.md", async () => {
      await page.evaluate(() => {
        const d = n => fmIso(new Date(Date.now() - n * 864e5)), e = fmCfg.eigeneStaelle.find(x => x.id === "eigen_a");
        e.kg = 450; e.kgVerlauf = [{ datum: d(30), kg: 420 }, { datum: d(0), kg: 450 }]; fmGruppen().find(x => x.id === "g_bullen").bmZunahme = 1400; fmSpeichern();
      });
      // Werte 1:1 aus der LfL Gruber Tabelle Rindermast 2024: Tab. 12/13 (Mastbullen), Tab. 1/2 (Fresser), Tab. 10 (TM), Tab. 18 (Ca/P)
      const f = await page.evaluate(() => { const r = (x, d) => Math.round(x * Math.pow(10, d || 0)) / Math.pow(10, d || 0);
        return { t1: [r(bmMeBedarf(450, 1470), 1), r(bmXpBedarf(450, 1470))], t2: [r(bmMeBedarf(400, 1500), 1), r(bmXpBedarf(400, 1500)), r(bmTmErwartung(400, 1500), 1)],
          t3: [r(bmMeBedarf(800, 1070), 1), r(bmXpBedarf(800, 1070)), r(bmTmErwartung(800, 1070), 1)], t4: [r(bmMeBedarf(160, 1460), 1), r(bmXpBedarf(160, 1460)), r(bmTmErwartung(160, 1460), 1)],
          t5: [r(bmMeBedarf(250, 1250), 1), r(bmMeBedarf(250, 1350), 1)], ca: bmMineralBedarf(400, 8), sprung: [r(bmMeBedarf(199, 1400), 1), r(bmMeBedarf(201, 1400), 1)],
          me: bmMeBedarf(450, 1400), xp: bmXpBedarf(450, 1400), tm: bmTmErwartung(450, 1400), nel: r(bmMeAusNel(7.0), 2),
          z: bmGruppeTiere(fmGruppen().find(x => x.id === "g_bullen")).zunahme }; });
      assert.deepStrictEqual([f.t1, f.t2, f.t3, f.t4], [[101, 1109], [94.2, 1050, 8.2], [132.2, 1415, 11.7], [49.3, 626, 4.1]], JSON.stringify(f));
      assert.deepStrictEqual(f.t5, [63.1, 65.6], "unter der ersten Spalte mit deren Steigung weiter: " + JSON.stringify(f.t5));
      assert.deepStrictEqual(f.ca, { ca: 53, p: 26 }, JSON.stringify(f.ca));
      assert(Math.abs(f.sprung[1] - f.sprung[0]) < 1, "kein Sprung bei 200 kg: " + f.sprung);
      assert(Math.abs(f.me - 98.69) < 0.01 && Math.abs(f.xp - 1080.4) < 0.2 && Math.abs(f.tm - 8.62) < 0.01 && f.nel === 11.43 && f.z === 1400, JSON.stringify(f));
      await page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      assert.strictEqual(await page.locator(".bm-zunahme").count(), 0, "keine Zunahme aus Wiegungen mehr");
      const k = await page.locator("#bm-bullen").innerText();
      assert(/etwa 450 kg/.test(k) && /Energie \(MJ ME\)\s+99\s/.test(k) && /Eiweiß \(g XP\)\s+1080\s/.test(k) && /Calcium \(g\)\s+53\s/.test(k) && /Phosphor \(g\)\s+27\s/.test(k) && /Fressmenge \(kg TM\)\s+8,6 bis 9,5\s/.test(k) && !/wieg|Ø/i.test(k) && /LfL Gruber Tabelle Rindermast 2024/.test(k), k);
      const r = await breite(); assert(r.scroll <= 400 && !r.breit.length, `Seite ${r.scroll} ${r.breit.join(" ")}`);
    });

    await pruefe("Gewünschte Zunahme wählen (28.12.2026): Bedarf folgt, „Ration reicht für …“ stimmt mit den Tabellen, „üblich“ = nichts gespeichert, fehlende Futterwerte und fehlendes Gewicht, Prüfung, Mengen gleich", async () => {
      const G = '#bm-bullen .bm-gruppe[data-gruppe="g_bullen"] ', wahl = page.locator(G + "select.bm-wunsch"), text = s => page.locator(G + s).innerText(), wert = () => page.evaluate(() => fmGruppen().find(x => x.id === "g_bullen").bmZunahme ?? null);
      const mengen = () => page.evaluate(() => JSON.stringify([data.bullen, fmGruppeMenge(fmCfg.gruppen[0]).kg])), m0 = await mengen();
      // unabhängig nachgerechnet: 20 kg Mais (35 % TS, 2,3 NEL, 28 XP), 1,5 kg Raps (89 %, 6,4, 310); Mineralfutter 0,2 kg ohne Werte zählt nicht als fehlend
      const tm = 20 * .35 + 1.5 * .89, nel = (20 * 2.3 + 1.5 * 6.4) / tm, a = .0024 * 100 / 18.4, b = .6 * (1 - .228), me = tm * (-b + Math.sqrt(b * b + 4 * a * nel)) / (2 * a), xp = 20 * 28 + 1.5 * 310;
      const zMe = 1370 + (me - 97.7) / 3.3 * 100, zXp = 1370 + (xp - 1068) / 41 * 100;   // LfL Tab. 12/13 bei 450 kg, Steigung der ersten Spalten
      const r = await page.evaluate(() => { const g = fmGruppen().find(x => x.id === "g_bullen"), t = bmGruppeTiere(g), x = bmAbgleich(g, t); return { ...x, kurz: x.zMe.g, xpg: x.zXp.g }; });
      assert(Math.abs(r.me - me) < .01 && Math.abs(r.xp - xp) < .01 && Math.abs(r.tm - tm) < 1e-9 && !r.fehlt.length, JSON.stringify([r, me, xp, tm]));
      assert(Math.abs(r.kurz - Math.max(1170, zMe)) < 1 && Math.abs(r.xpg - Math.max(1170, zXp)) < 1, JSON.stringify([r.kurz, zMe, r.xpg, zXp]));
      assert.strictEqual(await wahl.inputValue(), "1400"); const s1 = await text(".bm-reicht"); assert(new RegExp("Ration reicht für (etwa|weniger als) " + Math.round(Math.min(r.kurz, r.xpg) / 10) * 10 + " g am Tag").test(s1), s1);
      // rückwärts = vorwärts, für alle Tierarten, Rassen und Gewichte; mehr Futter reicht nie für weniger Zunahme
      const w = await page.evaluate(() => { const f = []; for (const [typ, rasse] of [["bulle"], ["bulle", "sbt"], ["bulle", "kreuz"], ["ochse"], ["faerse"]]) for (let lm = 80; lm <= 800; lm += 15) { const t = { lm, typ, rasse }; if (!bmPasst(t)) continue; const [u, o] = bmSpanne(t); if (!(u < o)) f.push(["Spanne", typ, lm, u, o]);
        for (const z of [u + 1, (u + o) / 2, o - 1]) for (const k of ["me", "xp"]) { const x = bmZunahmeAus(t, k, bmBedarf({ ...t, zunahme: z })[k]); if (x.art || Math.abs(x.g - z) > .01) f.push([typ, rasse, lm, z, k, x]); }
        for (const k of ["me", "xp"]) { if (bmZunahmeAus(t, k, 0).art !== "unter" || bmZunahmeAus(t, k, 1e5).art !== "über") f.push(["Rand", typ, lm, k]); } } return f.slice(0, 5); });
      assert.deepStrictEqual(w, []);
      await wahl.selectOption("1800"); assert.strictEqual(await wert(), 1800); assert(/⚠ Ration reicht/.test(await text(".bm-reicht"))); const hoch = await text(".bm-abgleich");
      await wahl.selectOption("700"); assert.strictEqual(await wert(), 700); assert(/✓ Ration reicht/.test(await text(".bm-reicht")), await text(".bm-reicht")); assert(await text(".bm-abgleich") !== hoch);
      await wahl.selectOption(""); assert.strictEqual(await wert(), null); assert(/^üblich \(1470 g\)$/.test((await wahl.locator("option").first().innerText()).trim())); assert.strictEqual(await page.evaluate(() => bmBedarf(bmGruppeTiere(fmGruppen().find(x => x.id === "g_bullen"))).zunahme), 1470);
      await page.evaluate(() => { window.__k = fmCfg.komponenten.Rapsschrot; delete fmCfg.komponenten.Rapsschrot; fmBauen(); }); assert(/Futterwerte fehlen: Rapsschrot/.test(await text(".bm-reicht")), await text(".bm-reicht"));
      await page.evaluate(() => { fmCfg.komponenten.Rapsschrot = window.__k; const e = fmCfg.eigeneStaelle.find(x => x.id === "eigen_a"); window.__kg = e.kg; delete e.kg; fmBauen(); }); assert(/etwa kg/.test(await page.locator("#bm-bullen .bm-ohne-kg").innerText()));
      await page.evaluate(() => { fmCfg.eigeneStaelle.find(x => x.id === "eigen_a").kg = window.__kg; fmSpeichern(); fmBauen(); }); await wahl.selectOption("1400");
      assert.deepStrictEqual(await page.evaluate(() => [1400, 1350.5, 0, -5, "1400", null, 9999].map(z => fmTeilOk("gruppen", [{ id: "g1", bmZunahme: z }]))), [true, true, false, false, false, false, false]);
      assert.strictEqual(await mengen(), m0, "Mengen verändert"); const q = await breite(); assert(q.scroll <= 400 && !q.breit.length, JSON.stringify(q));
      await page.evaluate(async () => { fmSendenJetzt(); await db.waitForPendingWrites(); }); assert(JSON.stringify(await sammlung(`test/${betrieb}/bereiche/bullen/daten`)).includes("bmZunahme"), "nicht im Betrieb gespeichert");
      fs.mkdirSync(__dirname + "/.tmp/bilder", { recursive: true }); await page.locator("#bm-bullen").screenshot({ path: __dirname + "/.tmp/bilder/bullen-abgleich.png" });
    });

    await pruefe("Gewicht jeden Tag hochrechnen (28.12.2026): 450 kg + 30 Tage × 1400 g = 492 kg, Änderung gilt erst ab heute, ausschaltbar, Ende der Tabelle, ohne Datum nichts, Mengen gleich", async () => {
      const G = '#bm-bullen .bm-gruppe[data-gruppe="g_bullen"] ', schalter = page.locator(G + ".bm-waechst"), vorher = await page.evaluate(() => JSON.stringify(fmCfg.eigeneStaelle));
      const stand = () => page.evaluate(() => { const g = fmGruppen().find(x => x.id === "g_bullen"); return { kg: bmKgHeute("eigen_a"), gespeichert: bmKgVon("eigen_a"), lm: bmGruppeTiere(g).lm, tag: bmKgEintrag("eigen_a").kgVerlauf.slice(-1)[0].datum === fmIso(new Date()), aus: g.bmWaechst ?? null }; });
      const vor = (tage, kg) => page.evaluate(([tage, kg]) => { const e = fmCfg.eigeneStaelle.find(x => x.id === "eigen_a"); e.kg = kg; e.kgVerlauf = [{ datum: fmTagPlus(fmIso(new Date()), -tage), kg }]; fmSpeichern(); fmBauen(); }, [tage, kg]);
      const mengen = () => page.evaluate(() => JSON.stringify([data.bullen, fmGruppeMenge(fmCfg.gruppen[0]).kg])), m0 = await mengen();
      const feld = page.locator('.fm-eigen-kg[data-platz="eigen_a"]').first();
      assert(await schalter.isChecked(), "von sich aus an");
      await vor(0, 450); assert.strictEqual((await stand()).kg, 450);
      await vor(30, 450); let s = await stand(); assert.deepStrictEqual([s.kg, s.gespeichert, s.lm], [492, 450, 492]); assert.strictEqual(await feld.inputValue(), "492"); assert(/etwa 492 kg/.test(await page.locator('#bm-bullen .bm-gruppe[data-gruppe="g_bullen"]').innerText()));
      await page.locator(G + "select.bm-wunsch").selectOption("1000"); s = await stand(); assert(s.kg === 492 && s.gespeichert === 492 && s.tag, "alte Zunahme bis heute festgehalten: " + JSON.stringify(s));
      await page.locator(G + "select.bm-wunsch").selectOption(""); await vor(30, 450); s = await stand(); assert(Math.abs(s.kg - 494) <= 1, "üblich (1470 g, fällt langsam): " + s.kg);
      await page.locator(G + "select.bm-wunsch").selectOption("1400"); await vor(30, 450); await schalter.click(); s = await stand(); assert(s.aus === false && s.kg === 492, "beim Ausschalten bleibt das heutige Gewicht: " + JSON.stringify(s));
      await vor(30, 450); assert.strictEqual((await stand()).kg, 450, "aus = bleibt stehen"); await schalter.click(); s = await stand(); assert(s.aus === null && s.kg === 450 && s.tag, "wieder an: ab heute, nicht rückwirkend " + JSON.stringify(s));
      await vor(30, 790); assert.strictEqual((await stand()).kg, 800, "Ende der Tabelle"); await vor(30, 900); assert.strictEqual((await stand()).kg, 900); await vor(-5, 450); assert.strictEqual((await stand()).kg, 450, "Datum in der Zukunft");
      await page.evaluate(() => { const e = fmCfg.eigeneStaelle.find(x => x.id === "eigen_a"); e.kg = 450; delete e.kgVerlauf; fmBauen(); }); assert.strictEqual(await page.evaluate(() => bmKgHeute("eigen_a")), 450, "ohne Datum");
      await vor(30, 450); await page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); }); await feld.fill("abc"); await feld.dispatchEvent("change"); assert.strictEqual(await feld.inputValue(), "492"); await feld.fill("200"); await feld.dispatchEvent("change"); s = await stand(); assert(s.kg === 200 && s.gespeichert === 200 && s.tag, "neue Gruppe eingetragen");
      assert.deepStrictEqual(await page.evaluate(() => [true, false, "ja", 1].map(x => fmTeilOk("gruppen", [{ id: "g1", bmWaechst: x }]))), [true, true, false, false]);
      assert.strictEqual(await mengen(), m0, "Mengen verändert"); const q = await breite(); assert(q.scroll <= 400 && !q.breit.length, JSON.stringify(q));
      await vor(30, 450); await page.locator("#bm-bullen").screenshot({ path: __dirname + "/.tmp/bilder/bullen-hochrechnen.png" });
      await page.evaluate(v => { fmCfg.eigeneStaelle = JSON.parse(v); fmSpeichern(); fmBauen(); }, vorher);
    });

    await pruefe("Bullen: Rations-Hinweise Energie/XP knapp und zu viel TM (gleiches Aussehen wie bei Kühen), Kuh-Rohprotein-% entfällt", async () => {
      const h = await page.evaluate(() => { const g = fmGruppen().find(x => x.id === "g_bullen");
        return { wenig: fmRationHinweise({ komplett: [{ name: "Maissilage", typ: "futter", kg: 15 }] }, g), viel: fmRationHinweise({ komplett: [{ name: "Maissilage", typ: "futter", kg: 30 }, { name: "Rapsschrot", typ: "futter", kg: 2 }] }, g) }; });
      assert(h.wenig.some(x => /^Energie knapp: 57 MJ ME je Tier, Bedarf 99 MJ \(etwa 450 kg, 1400 g\/Tag\)/.test(x)), h.wenig.join(" | "));
      assert(h.wenig.some(x => /^TS der Mischung niedrig \(35,0 %, Bullen 38–42 %\)/.test(x)), "TS nach LfL: " + h.wenig.join(" | "));
      assert(!h.wenig.concat(h.viel).some(x => /g\/kg TM\)|^TS der Mischung (niedrig|hoch) \([0-9,]+ %\)$/.test(x)), "Kuh-Richtwerte bei Bullen: " + h.wenig.join(" | "));
      assert(h.wenig.some(x => /^Calcium knapp: \d+ g je Tier, Bedarf 53 g$/.test(x)) && h.wenig.some(x => /^Phosphor knapp: \d+ g je Tier, Bedarf 27 g$/.test(x)), h.wenig.join(" | "));
      // „Fressmenge hoch“ bei Bullen aus Ø kg der Mischung (nicht mehr 3,8 % von 650 kg Kuhgewicht)
      const gr = await page.evaluate(() => { const g = fmGruppen().find(x => x.id === "g_bullen"); const a = fmGrenzen(g, []); return { lg: a.lg, p: a.p, max: Math.round(a.max * 100) / 100, tmHoch: a.tmHoch }; });
      assert.deepStrictEqual(gr, { lg: 450, p: 2.1, max: 9.48, tmHoch: false }, JSON.stringify(gr));
      // Ø kg auch für Ställe aus dem Herdenmanager (fmCfg.hmKg), Prüfung der Daten
      const hm = await page.evaluate(() => [fmTeilOk("hmKg", { s1: { kg: 300, kgVerlauf: [{ datum: "2026-12-01", kg: 300 }] } }), fmTeilOk("hmKg", { s1: { kg: -1 } }), fmTeilOk("hmKg", [])]);
      assert.deepStrictEqual(hm, [true, false, false]);
      assert(h.wenig.some(x => /^Eiweiß \(XP\) knapp/.test(x)) && !h.wenig.some(x => /^Rohprotein/.test(x)), h.wenig.join(" | "));
      assert(h.viel.some(x => /^Mehr TM als erwartet: 12,3 kg je Tier/.test(x)), h.viel.join(" | "));
      await page.evaluate(() => { fmVergleichOffen = "bullen"; fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      const t = await page.locator('#bm-bullen .fm-ration[data-karte="bullen"]').innerText().catch(() => "");
      assert(/Ration:/.test(t) && /Hinweis|unauffällig/.test(t), "Rationszeile fehlt: " + t);
      await page.evaluate(() => { fmOffen = null; fmVergleichOffen = null; fmBauen(); });
    });

    await pruefe("Tierart je Mischung (Bullen/Ochsen/Färsen nach LfL Tab. 42/43, 47/48) und einstellbare Werte unter „Erweitert › Bullen: Bedarf (LfL)“", async () => {
      // LfL-Werte 1:1 (Tabellenpunkte), Ochsen/Färsen ohne Ca/P (LfL gibt dafür keine Werte), angenommene Zunahme je Tierart
      const f = await page.evaluate(() => { const r = (x, d) => x === null ? null : Math.round(x * Math.pow(10, d || 0)) / Math.pow(10, d || 0), b = t => { const x = bmBedarf(t); return [r(x.me, 1), r(x.xp), r(x.tm, 1), x.ca, x.zunahme]; };
        return { o1: b({ lm: 450, zunahme: 1060, typ: "ochse" }), o2: b({ lm: 650, zunahme: 1040, typ: "ochse" }), o3: b({ lm: 300, zunahme: null, typ: "ochse" }),
          f1: b({ lm: 400, zunahme: 974, typ: "faerse" }), f2: b({ lm: 150, zunahme: 885, typ: "faerse" }), f3: b({ lm: 500, zunahme: null, typ: "faerse" }),
          bu: b({ lm: 450, zunahme: null }), ab: [bmAb({ typ: "ochse" }), bmAb({ typ: "faerse" }), bmAb({})],
          ok: [fmTeilOk("gruppen", [{ id: "g1", bmTyp: "ochse" }]), fmTeilOk("gruppen", [{ id: "g1", bmTyp: "kuh" }])] }; });
      assert.deepStrictEqual(f.o1.slice(0, 2), [91.9, 1054], JSON.stringify(f));
      assert.deepStrictEqual(f.o2.slice(0, 2), [117.3, 1351], JSON.stringify(f));
      assert(f.o1[3] === null && f.o3[4] === 1000 && f.o3[0] === 68.3, JSON.stringify(f));
      assert.deepStrictEqual(f.f1.slice(0, 3), [85.8, 987, 8], JSON.stringify(f));
      assert.deepStrictEqual(f.f2.slice(0, 3), [43.1, 487, 3.7], JSON.stringify(f));
      assert(f.f3[4] === 900 && f.f3[3] === null && f.bu[4] === 1470 && f.bu[3] !== null, JSON.stringify(f));
      assert.deepStrictEqual(f.ab, [150, 150, 80]); assert.deepStrictEqual(f.ok, [true, false]);
      // Auswahl im Kasten → Ochsen: Bedarf ohne Ca/P, Hinweise mit „Ochsen“, keine Ca/P-Hinweise; zurück auf Bullen = nichts gespeichert
      await page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      const sel = page.locator('#bm-bullen .bm-gruppe[data-gruppe="g_bullen"] select.bm-typ');
      assert.strictEqual(await sel.inputValue(), "bulle");
      await sel.selectOption("ochse");
      assert.strictEqual(await page.evaluate(() => fmGruppen().find(x => x.id === "g_bullen").bmTyp), "ochse");
      const k = await page.locator('#bm-bullen .bm-gruppe[data-gruppe="g_bullen"]').innerText();
      assert(/Energie \(MJ ME\)\s+\d+\s+\d+/.test(k) && !/Calcium/.test(k) && await page.locator('#bm-bullen .bm-gruppe[data-gruppe="g_bullen"] select.bm-wunsch').inputValue() === "1400", k);
      const h = await page.evaluate(() => fmRationHinweise({ komplett: [{ name: "Maissilage", typ: "futter", kg: 15 }] }, fmGruppen().find(x => x.id === "g_bullen")));
      assert(h.some(x => /^TS der Mischung niedrig \(35,0 %, Ochsen 38–42 %\)/.test(x)) && h.some(x => /^Energie knapp/.test(x)) && !h.some(x => /^(Calcium|Phosphor)/.test(x)), h.join(" | "));
      await page.locator('#bm-bullen .bm-gruppe[data-gruppe="g_bullen"] select.bm-typ').selectOption("bulle");
      assert.strictEqual(await page.evaluate(() => "bmTyp" in fmGruppen().find(x => x.id === "g_bullen")), false);
      // Erweitert: eigene Gruppe nur bei Bullen; Energie −5 % wirkt auf den Bedarf und steht unter dem Kasten; TS-Bereich einstellbar
      assert(await page.evaluate(() => fmErweitertGruppenHtml().includes("Bullen: Bedarf (LfL)") && !fmErweitertGruppenHtml().includes("Fressmenge höchstens (vom Lebendgewicht)")));
      const setze = (k, v) => page.evaluate(([k, v]) => fmWertSetzen(k, { value: v }), [k, v]);
      const me0 = await page.evaluate(() => bmBedarf({ lm: 450, zunahme: 1400 }).me);
      await setze("bmEnergie", "-5"); await setze("bmTsMin", "34");
      const n = await page.evaluate(() => ({ me: bmBedarf({ lm: 450, zunahme: 1400 }).me, k: document.getElementById("bm-bullen").innerText,
        h: fmRationHinweise({ komplett: [{ name: "Maissilage", typ: "futter", kg: 15 }] }, fmGruppen().find(x => x.id === "g_bullen")) }));
      assert(Math.abs(n.me - me0 * 0.95) < 1e-9 && /angepasst: Energie -5 %, Eiweiß 0 %/.test(n.k) && !n.h.some(x => /^TS der Mischung/.test(x)), JSON.stringify(n));
      const meld = meldungen.length; await setze("bmTsMin", "45");
      assert(meldungen.slice(meld).some(m => /TS Bullen/.test(m)), "mindestens > höchstens nicht abgefangen");
      await setze("bmEnergie", "0"); await setze("bmTsMin", "38");
      assert.deepStrictEqual(await page.evaluate(() => Object.keys(fmCfg.werte || {}).filter(k => /^bm/.test(k))), []);
    });

    await pruefe("Rasse der Bullen: Fleckvieh/Rotbunt genau wie bisher, Schwarzbunt nach GfE-Tabelle mit 5 % Abschlag ab 400 kg, Kreuzung = Mitte, keine Sprünge, Auswahl im Kasten", async () => {
      const f = await page.evaluate(() => { const r = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d, b = (lm, zunahme, rasse, typ) => bmBedarf({ lm, zunahme, rasse, typ }), k = (lm, z, x) => { const e = b(lm, z, x); return [r(e.me, 1), r(e.xp), r(e.tm, 2), r(e.ca), r(e.p)]; };
        const gleich = [], sprung = [], e = {};
        for (let lm = 80; lm <= 800; lm += 7) for (const z of [null, 900, 1200, 1500]) { const alt = b(lm, z), fl = b(lm, z, "fleck"), oc = [b(Math.max(150, lm), z, undefined, "ochse"), b(Math.max(150, lm), z, "sbt", "ochse")]; if (JSON.stringify(alt) !== JSON.stringify(fl) || JSON.stringify(oc[0]) !== JSON.stringify(oc[1])) gleich.push(lm + "/" + z); }
        for (const x of ["sbt", "kreuz"]) for (let lm = 80; lm < (x === "sbt" ? 550 : 800); lm++) for (const z of [null, 1000, 1300]) { const u = b(lm, z, x), v = b(lm + 1, z, x); if (Math.abs(u.me - v.me) > 0.8 || Math.abs(u.xp - v.xp) > 9 || Math.abs(u.tm - v.tm) > 0.08) sprung.push([x, lm, z, r(u.me, 1), r(v.me, 1), r(u.xp), r(v.xp)]); }
        e.sbt = [k(275, 1200, "sbt"), k(325, 1400, "sbt"), k(425, 1000, "sbt"), k(475, 1200, "sbt"), k(525, 1000, "sbt")];
        e.ohne = [225, 325, 425, 500].map(lm => r(b(lm, null, "sbt").zunahme));
        e.mitte = [300, 400, 480].map(lm => ["me", "xp", "tm", "ca", "p"].every(w => Math.abs(b(lm, 1200, "kreuz")[w] - (b(lm, 1200)[w] + b(lm, 1200, "sbt")[w]) / 2) < 1e-9));
        e.schwer = JSON.stringify(b(650, 1200, "kreuz")) === JSON.stringify(b(650, 1200));
        e.passt = [bmPasst({ lm: 551, rasse: "sbt" }), bmPasst({ lm: 550, rasse: "sbt" }), bmPasst({ lm: 700, rasse: "kreuz" }), bmPasst({ lm: 700 }), bmPasst({ lm: 700, rasse: "sbt", typ: "ochse" }), bmPasst({ lm: 79, rasse: "sbt" })];
        e.ok = ["sbt", "kreuz", "limousin", 5].map(x => fmTeilOk("gruppen", [{ id: "g1", bmRasse: x }])); return { ...e, gleich, sprung: sprung.slice(0, 5) }; });
      assert.deepStrictEqual(f.gleich, []); assert.deepStrictEqual(f.sprung, []);
      assert.deepStrictEqual(f.sbt, [[65.2, 800, 5.95, 42, 20], [83.1, 980, 6.65, 47, 23], [78.9, 920, 8.5, 41, 21], [100.8, 1130, 9.5, 45, 23], [97.4, 1040, 10.25, 43, 22]]);
      assert.deepStrictEqual(f.ohne, [1125, 1188, 1113, 1000]); assert.deepStrictEqual([f.mitte, f.schwer], [[true, true, true], true]);
      assert.deepStrictEqual(f.passt, [false, true, true, true, true, false]); assert.deepStrictEqual(f.ok, [true, true, false, false]);
      await page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      const kasten = '#bm-bullen .bm-gruppe[data-gruppe="g_bullen"] ', rasse = page.locator(kasten + "select.bm-rasse"), wert = () => page.evaluate(() => fmGruppen().find(x => x.id === "g_bullen").bmRasse || null);
      assert.strictEqual(await rasse.inputValue(), "fleck"); const vorher = await page.locator("#bm-bullen").innerText();
      await rasse.selectOption("sbt"); assert.strictEqual(await wert(), "sbt"); const sbt = await page.locator("#bm-bullen").innerText();
      assert(sbt !== vorher && /Schwarzbunt nach GfE/.test(sbt), sbt); await page.locator(kasten + "select.bm-typ").selectOption("ochse"); assert.strictEqual(await rasse.count(), 0); await page.locator(kasten + "select.bm-typ").selectOption("bulle");
      await rasse.selectOption("kreuz"); assert.strictEqual(await wert(), "kreuz"); assert(/Mitte aus beiden/.test(await page.locator("#bm-bullen").innerText())); const w = await breite(); assert.deepStrictEqual(w.breit, []);
      await rasse.selectOption("fleck"); assert.strictEqual(await wert(), null); assert.strictEqual(await page.locator("#bm-bullen").innerText(), vorher);
    });

    await pruefe("Bullen-Bereich: Ställe-Tabelle mit Ø kg nicht breiter als der Bildschirm", async () => {
      const r = await breite();
      assert(r.scroll <= 400 && !r.breit.length, `Seite ${r.scroll} ${r.breit.join(" ")}`);
    });

    await pruefe("Rechner ohne Herdenmanager: Abladen je Stall, keine Kopplungs-Fehler, keine Milchpreis-Karte; Diagramm „Gefressen je Tier“ mit TM", async () => {
      const t = await calcText();
      const ab = await page.locator("#calc .fm-abladen").first().innerText().catch(() => "");
      assert(ab.includes("Stall Nord") && ab.includes("Stall Süd"), "Abladen: " + ab);
      assert(!/Kopplung|Herdenmanager nicht|Milchpreis|Milchkontrolle/.test(t));
      await page.evaluate(() => { fmDemo = true; globalCfg.restQuellen = ["kuehe"]; /* seit 02.01.2027 bei den Bullen erst nach dem Einschalten */ fmCfg.gruppen.push({ id: "g_kuehe", name: globalCfg.kueheName, karte: "kuehe", art: "rest", staelle: [], auswerten: true });
        const k = data.kuehe.items; k.forEach(i => i.kg = 0); k[0].name = "Maissilage"; k[0].kg = 30; k[1].name = "Rapsschrot"; k[1].kg = 3;
        fmOffen = "g_kuehe"; fmAnsicht = "diagramm"; showTab("fressmenge"); fmBauen(); });
      await page.waitForFunction(() => window.Chart && fmCharts.length >= 2, null, { timeout: 30000 });
      const drei = await page.locator(".fm-drei").first().innerText();
      assert(drei.includes("Futter je Tier") && !drei.includes("Milch"), drei);
      assert(/TM/.test(await page.evaluate(() => fmCharts.map(c => c.data.datasets.map(d => d.label).join("|")).join(" / "))));
      const rot = await page.evaluate(() => [...document.querySelectorAll("#fressmenge [style*='c40000']")].map(e => e.innerText).filter(x => /Kopplung|Herdenmanager/.test(x)));
      assert.deepStrictEqual(rot, []);
      await page.evaluate(() => { fmDemo = false; fmOffen = null; fmAnsicht = "liste"; delete globalCfg.restQuellen; fmCfg.gruppen = fmCfg.gruppen.filter(g => g.id !== "g_kuehe"); fmSpeichern(); });
    });

    await pruefe("Zurück auf Milchvieh: alles genau wie vorher (Reiter Fressmenge, Rechner, Betrieb, Gerät); wieder Bullenmast: Bullen-Daten noch da", async () => {
      await wechseln(page, "milch");
      assert.strictEqual(await page.locator(".bereich-knopf.an").getAttribute("data-bereich"), "milch");
      assert(await page.evaluate(() => !fmErweitertGruppenHtml().includes("Bullen: Bedarf") && !/id="fm-bm[A-Z]/.test(fmErweitertGruppenHtml())), "Bullen-Werte bei Milchvieh sichtbar");
      const nachFm = await fmText(), nachCalc = await calcText();
      assert.strictEqual(nachFm, vorherFm, "Fressmenge anders – " + ersteAbweichung(vorherFm, nachFm));
      assert.strictEqual(nachCalc, vorherCalc, "Rechner anders – " + ersteAbweichung(vorherCalc, nachCalc));
      assert.strictEqual(await milchStand(betrieb), vorherCloud, "Milchvieh im Betrieb verändert");
      await wechseln(page, "bullen");
      const b = await page.evaluate(() => [globalCfg.kueheName, fmCfg.eigeneStaelle.map(x => x.name + ":" + (x.kg || "")).join(","), fmAn()]);
      assert.deepStrictEqual(b, ["Endmast", "Stall Nord:450,Stall Süd:", true]);
    });

    await pruefe("History getrennt: Speichern im Bullen-Bereich landet nur unter test/…/bereiche/bullen/history; Lager gemeinsam: Abzug im gemeinsamen Lager", async () => {
      const lagerVor = await page.evaluate(() => lagerData.agf.bestand);
      await page.evaluate(() => saveHistory("bullen"));
      await page.evaluate(async () => { await cloudSyncFertig(); });
      assert.strictEqual(eintraegeZahl(await sammlung(`test/${betrieb}/bereiche/bullen/history`)), 1);
      assert.strictEqual(eintraegeZahl(await sammlung(`betriebe/${betrieb}/history`)), 1, "Milchvieh-History verändert");
      const lagerNach = await page.evaluate(() => lagerData.agf.bestand);
      assert(lagerNach < lagerVor, `AGF ${lagerVor} → ${lagerNach}`);
      assert.strictEqual(await page.evaluate(() => datenDok("lager").path), `betriebe/${betrieb}/daten/lager`);
    });

    await pruefe("Zweites Gerät im Bullen-Bereich sieht die Bullen-Daten (Karten, Ställe mit Ø kg, History); Milchvieh dort unberührt", async () => {
      B = await neuerKontext("bullen");
      await B.page.goto(URL);
      await B.page.waitForFunction(() => typeof geraeteUid !== "undefined" && geraeteUid, null, { timeout: 30000 });
      const uid = await B.page.evaluate(() => geraeteUid);
      await B.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Testgerät 2");
      await B.page.reload(); await zugang.warteAufApp(B.page, "emulator", true); await bereit(B.page);
      await B.page.waitForFunction(() => (fmCfg.eigeneStaelle || []).length === 2 && historyData.length === 1, null, { timeout: 30000 }).catch(() => {});
      const r = await B.page.evaluate(() => ({ b: BEREICH, n: globalCfg.kueheName, s: (fmCfg.eigeneStaelle || []).map(x => x.name + ":" + (x.kg || "")).join(","), h: historyData.length }));
      assert.deepStrictEqual(r, { b: "bullen", n: "Endmast", s: "Stall Nord:450,Stall Süd:", h: 1 });
      assert.deepStrictEqual(B.meldungen.filter(m => m.startsWith("SEITENFEHLER")), []);
    });

    let gemeinsamVor = 0;
    await pruefe("Lager getrennt: Bullen startet mit 0, Startbestand 500 eintragen; gemeinsames Lager bleibt; zweites Gerät stellt sich mit um", async () => {
      gemeinsamVor = await page.evaluate(() => lagerData.agf.bestand);
      await page.evaluate(() => showTab("settings"));
      await Promise.all([page.waitForEvent("load", { timeout: 45000 }), page.click("#bm-lager-getrennt")]);
      await zugang.warteAufApp(page, "emulator", true); await bereit(page);
      const id = await page.evaluate(() => BEREICH_LAGER);
      assert(/^[a-z0-9]+$/.test(id), "Kennung " + id);
      assert.strictEqual(await page.evaluate(() => lagerData.agf.bestand), 0);
      await page.evaluate(() => showTab("settings"));
      await page.fill("#bm-start-agf", "500"); await page.click("#bm-startbestand button.save-btn");
      assert.strictEqual(await page.evaluate(() => lagerData.agf.bestand), 500);
      assert.strictEqual(await page.locator("#bm-startbestand").count(), 0);
      await page.evaluate(() => { lieferungen.unshift({ id: "bmtest1", produkt: "agf", datum: "20.12.2026", menge: 100 }); saveLieferungen(); });
      await page.evaluate(async () => { await cloudSyncFertig(); });
      assert(await dok(`test/${betrieb}/bereiche/bullen/daten/lager-${id}`), "getrenntes Lager fehlt");
      assert.strictEqual(eintraegeZahl(await sammlung(`test/${betrieb}/bereiche/bullen/lieferungen-${id}`)), 1);
      assert(!(await sammlung(`betriebe/${betrieb}/lieferungen`)).some(d => JSON.stringify(d).includes("bmtest1")), "Lieferung im gemeinsamen Bereich");
      await B.page.waitForFunction(i => BEREICH_LAGER === i && cloud.aktiv, id, { timeout: 45000 });
      await bereit(B.page);
      await B.page.waitForFunction(() => lagerData.agf.bestand === 500, null, { timeout: 20000 }).catch(() => {}); assert.strictEqual(await B.page.evaluate(() => lagerData.agf.bestand), 500);
    });

    await pruefe("Zurück zu gemeinsam: Backup wird heruntergeladen, Bestand 500 zum gemeinsamen Lager dazu, Lieferung ohne doppelte übernommen, Archiv bleibt", async () => {
      const id = await page.evaluate(() => BEREICH_LAGER);
      await page.evaluate(() => showTab("settings"));
      const dl = page.waitForEvent("download", { timeout: 30000 });
      const geladen = page.waitForEvent("load", { timeout: 45000 });
      await page.click("#bm-lager-gemeinsam");
      const d = await dl; const datei = path.join(TMP, "vor-zusammen.json"); await d.saveAs(datei);
      const bk = JSON.parse(fs.readFileSync(datei, "utf8"));
      assert(bk.bereichBullen && bk.bereichBullen.lagerData.agf.bestand === 500, "Backup ohne getrennten Bestand");
      await geladen; await zugang.warteAufApp(page, "emulator", true); await bereit(page);
      await page.waitForFunction(() => localStorage.getItem("bereichLagerZusammen") === null, null, { timeout: 20000 });
      const r = await page.evaluate(() => ({ id: BEREICH_LAGER, agf: lagerData.agf.bestand, lief: lieferungen.filter(x => x.id === "bmtest1").length }));
      assert.deepStrictEqual(r, { id: "", agf: Math.round((gemeinsamVor + 500) * 1000) / 1000, lief: 1 });
      await page.evaluate(async () => { await cloudSyncFertig(); });
      assert(await dok(`test/${betrieb}/bereiche/bullen/daten/lager-${id}`), "Archiv gelöscht");
      await B.page.waitForFunction(() => BEREICH_LAGER === "" && cloud.aktiv, null, { timeout: 45000 });
      await bereit(B.page);
      await B.page.waitForFunction(a => Math.abs(lagerData.agf.bestand - a) < 1e-6, r.agf, { timeout: 20000 });
    });

    await pruefe("Backup beider Bereiche: oben Milchvieh (wie bisher), dazu bereichBullen; Laden spielt Bullen sofort und Milchvieh beim nächsten Öffnen zurück", async () => {
      const dl = page.waitForEvent("download", { timeout: 30000 });
      await page.evaluate(() => { exportBackup(); });
      const datei = path.join(TMP, "beide.json"); await (await dl).saveAs(datei);
      const bk = JSON.parse(fs.readFileSync(datei, "utf8"));
      assert.strictEqual(bk.globalCfg.kueheName, "Kühe"); assert.strictEqual(bk.historyData.length, 1);
      assert.strictEqual(bk.bereichBullen.globalCfg.kueheName, "Endmast"); assert.strictEqual(bk.bereichBullen.historyData.length, 1);
      assert.strictEqual(bk.bereichBullen.zusatz.fressmenge.eigeneStaelle[0].kg, 450);
      await page.evaluate(() => { data.bullen.anz = 77; save(); });
      await page.setInputFiles("#backupFile", datei);
      await page.waitForFunction(() => data.bullen.anz === 70, null, { timeout: 20000 });
      assert(await page.evaluate(() => !!localStorage.getItem("bereichImport")), "Milchvieh-Teil nicht vorgemerkt");
      await page.evaluate(() => { data.kuehe.anz = 99; });   // nur im Speicher – beim Öffnen von Milchvieh kommt der Stand aus dem Backup
      await wechseln(page, "milch");
      await page.waitForFunction(() => localStorage.getItem("bereichImport") === null, null, { timeout: 20000 });
      assert.strictEqual(await page.evaluate(() => [globalCfg.kueheName, historyData.length, data.bullen.anz].join("|")), "Kühe|1|70");
      assert(meldungen.some(m => m.includes("Alle Daten des Betriebs durch dieses Backup ersetzen")));
    });

    await pruefe("Altes Backup (ohne Bullen-Bereich) im Milchvieh-Bereich: wie bisher, kein Bullen-Teil vorgemerkt", async () => {
      const alt = path.join(TMP, "alt.json");
      const bk = JSON.parse(fs.readFileSync(path.join(TMP, "beide.json"), "utf8")); delete bk.bereichBullen; fs.writeFileSync(alt, JSON.stringify(bk));
      await page.setInputFiles("#backupFile", alt);
      await page.waitForTimeout(1500);
      assert.strictEqual(await page.evaluate(() => localStorage.getItem("bereichImport")), null);
    });

    // Herdenmanager (ausgedacht): Stall 1 (33), Stall 2 (49), Stall 3 mit zwei Buchten (10 + 12)
    const HM = { bid: "TEST", stand: "2026-12-22T06:00:00Z", eintraege: {
      s1: { id: "s1", name: "Stall 1", typ: "stall", stall: null, anzahl: 33, gruppen: [] },
      s2: { id: "s2", name: "Stall 2", typ: "stall", stall: null, anzahl: 49, gruppen: [] },
      s3: { id: "s3", name: "Stall 3", typ: "stall", stall: null, anzahl: 22, gruppen: [] },
      "s3:a": { id: "s3:a", name: "Bucht A", typ: "bucht", stall: "s3", anzahl: 10, gruppen: [] },
      "s3:b": { id: "s3:b", name: "Bucht B", typ: "bucht", stall: "s3", anzahl: 12, gruppen: [] } } };
    const hmRein = (p) => p.evaluate(hm => { fmStall = JSON.parse(JSON.stringify(hm)); fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); }, HM);
    const zeilen = p => p.evaluate(() => [...document.querySelectorAll("#fm-staelle tr.fm-zeile")].map(t => t.dataset.platz).filter(x => !/^eigen_/.test(x)).sort().join(","));
    const offen = p => p.evaluate(() => fmOffenePlaetze().map(x => x.id).filter(x => !/^eigen_/.test(x)).sort().join(","));

    await pruefe("Ställe nie doppelt: in Milchvieh zugeordnet (Stall 1, Bucht A) → im Bullen-Bereich eines anderen Geräts (nie Milchvieh offen) weg, nicht „ohne Mischung“, nicht wählbar", async () => {
      await hmRein(page);
      assert.strictEqual(await page.evaluate(() => BEREICH), "milch");
      assert.strictEqual(await zeilen(page), "s1,s2,s3", "Milchvieh vorher");
      await page.evaluate(() => { fmZuordnen("s1", "k:kuehe"); fmAufteilen.add("s3"); fmZuordnen("s3:a", "k:kuehe2"); fmZuordnen("s2", "nf"); });
      await page.evaluate(async () => { fmSendenJetzt(); await db.waitForPendingWrites(); });
      await hmRein(B.page);
      await B.page.waitForFunction(() => bmAndereCloud && bmAndereCloud.has("s1") && bmAndereCloud.has("s3:a"), null, { timeout: 30000 });
      await hmRein(B.page);
      assert.strictEqual(await zeilen(B.page), "s2,s3", "Bullen-Tabelle");
      assert.strictEqual(await offen(B.page), "s2,s3", "offen im Bullen-Bereich");
      assert.strictEqual(await B.page.evaluate(() => fmOffeneTiere(fmPlatz("s3"))), 12);
      assert(!(await B.page.evaluate(() => fmPlaetze().some(p => p.id === "s1" || p.id === "s3:a"))));
    });

    await pruefe("…und umgekehrt: im Bullen-Bereich zugeordnet (Stall 2, Bucht B) → in Milchvieh weg (auch „nicht füttern“ von Stall 2), Reiter nicht orange deswegen", async () => {
      await B.page.evaluate(() => { fmZuordnen("s2", "k:bullen"); fmAufteilen.add("s3"); fmZuordnen("s3:b", "k:bullen"); });
      await B.page.evaluate(async () => { fmSendenJetzt(); await db.waitForPendingWrites(); });
      await page.waitForFunction(() => bmAndereCloud && bmAndereCloud.has("s2") && bmAndereCloud.has("s3:b"), null, { timeout: 30000 });
      await hmRein(page);
      assert.strictEqual(await zeilen(page), "s1,s3,s3:a", "Milchvieh-Tabelle");
      assert.strictEqual(await offen(page), "", "offen in Milchvieh");
      assert.strictEqual(await page.evaluate(() => fmOffeneTiere(fmPlatz("s3"))), 0);
      assert.strictEqual(await page.evaluate(() => document.getElementById("fm-tab").classList.contains("tab-orange") && fmOffenePlaetze().length > 0), false);
      assert.strictEqual(await zeilen(B.page), "s2,s3,s3:b", "Bullen-Tabelle danach");
      // Ø kg auch für Ställe aus dem Herdenmanager (Fritz 22.12.): Feld in der Zeile, gemerkt in fmCfg.hmKg, zählt für Bedarf und Hinweise
      await B.page.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      const tiere = () => B.page.evaluate(() => { const t = bmGruppeTiere(fmGruppen().find(x => x.karte === "bullen")); return t ? t.tiere : 0; });
      const vorher = await tiere();
      const f = B.page.locator('.fm-eigen-kg[data-platz="s2"]'); await f.fill("380"); await f.dispatchEvent("change");
      const k = await B.page.evaluate(() => ({ kg: fmCfg.hmKg.s2.kg, verlauf: fmCfg.hmKg.s2.kgVerlauf.length, von: bmKgVon("s2"), ok: fmTeilOk("hmKg", fmCfg.hmKg) }));
      assert.deepStrictEqual(k, { kg: 380, verlauf: 1, von: 380, ok: true }, JSON.stringify(k));
      assert.strictEqual(await tiere(), vorher + await B.page.evaluate(() => fmPlatz("s2").anzahl), "Stall 2 zählt jetzt für den Bedarf mit");
      assert.strictEqual(await page.evaluate(() => document.querySelectorAll(".fm-eigen-kg").length), 0, "Milchvieh ohne Ø kg");
    });

    await pruefe("Offline: Umschalten auf Bullenmast ohne Verbindung zeigt den Bereich aus dem Gerätespeicher", async () => {
      await page.evaluate(async () => { await cloudSyncFertig(); });
      await context.route(/127\.0\.0\.1:8080|localhost:8080|127\.0\.0\.1:9099|localhost:9099/, r => r.abort());
      await Promise.all([page.waitForEvent("load", { timeout: 45000 }), page.evaluate(() => { bereichWechseln("bullen"); })]);
      await page.waitForFunction(() => document.querySelector("html:not(.laedt) #calc .category") && BEREICH === "bullen" && globalCfg.kueheName === "Endmast", null, { timeout: 45000 });
      const k = await page.evaluate(() => [...document.querySelectorAll("#calc .category .cat-header")].map(h => h.innerText.split("\n")[0].trim()).join("|"));
      assert(k.includes("Endmast"), k);
      await context.unroute(/127\.0\.0\.1:8080|localhost:8080|127\.0\.0\.1:9099|localhost:9099/);
    });

    await pruefe("Keine Seitenfehler", async () => { assert.deepStrictEqual(seitenfehler(), []); });
  } finally {
    if (B) await B.context.close().catch(() => {});
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) FEHLGESCHLAGEN` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
