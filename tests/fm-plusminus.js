// Test Wunsch Fritz 27.12.2026: Prozent neben der Tierzahl antippen → „+“ und „−“ zum Auswählen (auf vielen Handy-Tastaturen fehlt das Minus).
//  Mit dem Finger bedient (Handy 360 px), alle Karten: Kühe (Rest-Zuschlag, jetzt −50 … 50), Restmischung, Trockensteher, zusammen-Karte.
//  Dazu: Steht der Zuschlag im Minus, macht ein Vorschlag „weniger“ nie mehr, und kilo-Gesamt lässt das Minus stehen.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/fm-plusminus.js"
const path = require("path"), fs = require("fs"), assert = require("assert"); const { chromium } = require("playwright"); const { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5158, BILDER = path.join(__dirname, ".tmp", "plusminus");
async function main() {
  fs.mkdirSync(BILDER, { recursive: true });
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0; const meldungen = [], dialoge = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 14).join("\n   ")); } };
  const context = await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin", viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await context.newPage();
  p.on("dialog", d => { dialoge.push(d.message()); d.accept(); }); p.on("pageerror", e => meldungen.push(e.message));
  await context.route(/api\.open-meteo\.com|herdenmanager/, r => r.fulfill({ status: 503, body: "" }));
  const karte = k => `#calc .category:has(.cat-header.cat-${k})`;
  const plakette = (k, i = 0) => p.locator(karte(k) + " .fm-prozent").nth(i);
  const lage = k => p.evaluate(k => ({ anz: k === "restbullen" ? data.restbullen.anz : data[k].anz, z: fmGruppen().find(g => g.karte === k).zuschlag, prozent: fmGruppen().find(g => g.karte === k).prozent }), k);
  const fertig = async () => { await p.locator("header, .app-header, h1").first().tap({ position: { x: 5, y: 5 } }).catch(() => {}); await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForTimeout(250); };
  const gedrueckt = k => p.locator(karte(k) + " .fm-vz").evaluateAll(l => l.map(b => b.getAttribute("aria-pressed")));
  const passt = async wo => { const r = await p.evaluate(() => { const b = [...document.querySelectorAll("#calc .fm-prozent-offen, #calc .fm-prozent-offen > *")].map(e => e.getBoundingClientRect()); return { rechts: Math.max(...b.map(x => x.right)), links: Math.min(...b.map(x => x.left)), breit: document.documentElement.scrollWidth, schirm: innerWidth, knopf: Math.min(...[...document.querySelectorAll("#calc .fm-vz")].map(e => Math.min(e.offsetWidth, e.offsetHeight))) }; });
    assert(r.links >= 0 && r.rechts <= r.schirm && r.breit <= r.schirm, wo + ": ragt heraus " + JSON.stringify(r)); assert(r.knopf >= 40, wo + ": Knopf zu klein " + r.knopf); };
  try {
    await zugang.vorbereiten(context, p, "emulator"); await p.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(p, "emulator"); await p.waitForFunction(() => cloud.aktiv && !fmSync.erst);
    await p.evaluate(() => {
      fmHauptschalter(true); globalCfg.kategorienAus = []; saveGlobal();
      const ration = (k, kg) => { data[k].items[0].name = "Mais"; data[k].items[0].kg = kg; }; ration("kuehe", 50); ration("trocken", 20); ration("kuehe2", 40);
      restRation(); data.restRation.items[0].name = "Mais"; data.restRation.items[0].kg = 10; save();
      fmCfg.eigeneStaelle = [["eigen_1", "Kuhstall", 60, "laktierend"], ["eigen_2", "Trockenstall", 10, "trocken"], ["eigen_3", "Bullenstall", 20, "bulle"], ["eigen_4", "Stall 2", 30, "laktierend"]].map(x => ({ id: x[0], name: x[1], anzahl: x[2], klasse: x[3] }));
      [["kuehe", "eigen_1"], ["trocken", "eigen_2"], ["restbullen", "eigen_3"], ["kuehe2", "eigen_4"]].forEach(([k, s]) => { const g = fmGruppeZuKarte(k); g.staelle = [s]; g.auswerten = true; });
      const setze = (k, n) => { const g = fmGruppeZuKarte(k); g.hmBasis = n; fmAnzAnwenden(k, n * (1 + (g.art === "rest" ? fmZuschlag(g) : 0) / 100)); }; setze("kuehe", 60); setze("trocken", 10); setze("restbullen", 20); setze("kuehe2", 30);
      fmSpeichern(); ALLE_KATEGORIEN.forEach(c => { if (data[c]) data[c].collapsed = false; }); save(); showTab("calc"); buildCalc();
    });
    await pruefe("Kühe: antippen zeigt „+“ (an) und „−“, Zahl ohne Vorzeichen; „−“ antippen lässt das Feld offen und ändert noch nichts", async () => {
      assert.strictEqual(await plakette("kuehe").textContent(), "+4 %"); const vor = await lage("kuehe");
      await plakette("kuehe").tap(); assert.deepStrictEqual(await gedrueckt("kuehe"), ["true", "false"]); assert.strictEqual(await p.locator(".fm-prozent-input").inputValue(), "4"); await passt("Kühe");
      await p.screenshot({ path: path.join(BILDER, "1-plus.png") });
      await p.locator(karte("kuehe") + " .fm-vz").nth(1).tap(); await p.waitForTimeout(150);
      assert.deepStrictEqual(await gedrueckt("kuehe"), ["false", "true"]); assert.strictEqual(await p.locator(".fm-prozent-input").count(), 1); assert.deepStrictEqual(await lage("kuehe"), vor);
      assert(await p.evaluate(() => document.activeElement.classList.contains("fm-prozent-input")), "Zahlenfeld nicht mehr aktiv");
      await p.screenshot({ path: path.join(BILDER, "2-minus.png") });
    });
    await pruefe("Kühe: 5 eintippen → −5 %, 60 Tiere werden als 57 gerechnet (2850 kg)", async () => {
      await p.locator(".fm-prozent-input").fill("5"); await fertig();
      assert.strictEqual(await plakette("kuehe").textContent(), "−5 %"); const l = await lage("kuehe"); assert.deepStrictEqual([l.anz, l.z], [57, -5]);
      assert.strictEqual(await p.evaluate(() => parseFloat(document.getElementById("total-kuehe").dataset.val)), 2850); assert.strictEqual(await p.locator(karte("kuehe") + " .fm-tiere-feld").first().inputValue(), "60");
      await p.screenshot({ path: path.join(BILDER, "3-danach.png") });
    });
    await pruefe("Kühe: wieder antippen → „−“ ist an, Zahl 5; nur „+“ antippen → +5 %", async () => {
      await plakette("kuehe").tap(); assert.deepStrictEqual(await gedrueckt("kuehe"), ["false", "true"]); assert.strictEqual(await p.locator(".fm-prozent-input").inputValue(), "5");
      await p.locator(karte("kuehe") + " .fm-vz").nth(0).tap(); await fertig(); const l = await lage("kuehe"); assert.deepStrictEqual([l.anz, l.z, await plakette("kuehe").textContent()], [63, 5, "+5 %"]);
    });
    await pruefe("Minus auf der Tastatur geht auch: „-3“ tippen → „−“ an, 3 im Feld, −3 %", async () => {
      await plakette("kuehe").tap(); await p.locator(".fm-prozent-input").fill(""); await p.locator(".fm-prozent-input").pressSequentially("-3"); assert.deepStrictEqual(await gedrueckt("kuehe"), ["false", "true"]); assert.strictEqual(await p.locator(".fm-prozent-input").inputValue(), "3");
      await fertig(); const l = await lage("kuehe"); assert.deepStrictEqual([l.anz, l.z], [58.2, -3]);
    });
    await pruefe("Nichts geändert oder leer → bleibt; 60 → Hinweis (−50 bis 50), bleibt", async () => {
      const vor = await lage("kuehe"); await plakette("kuehe").tap(); await fertig(); assert.deepStrictEqual(await lage("kuehe"), vor);
      await plakette("kuehe").tap(); await p.locator(".fm-prozent-input").fill(""); await fertig(); assert.deepStrictEqual(await lage("kuehe"), vor); assert.strictEqual(dialoge.length, 0);
      await plakette("kuehe").tap(); await p.locator(".fm-prozent-input").fill("60"); await fertig(); assert.deepStrictEqual(await lage("kuehe"), vor); assert(/−50 bis 50/.test(dialoge[0] || ""), "Hinweis: " + dialoge[0]);
    });
    await pruefe("Restmischung und Trockensteher (ohne Reste): „−“ und 10 → −10 %, zurück auf „+“ → +10 %", async () => {
      for (const [k, n] of [["restbullen", 20], ["trocken", 10]]) {
        await plakette(k).tap(); await passt(k); await p.screenshot({ path: path.join(BILDER, "4-" + k + ".png") });
        await p.locator(karte(k) + " .fm-vz").nth(1).tap(); await p.locator(".fm-prozent-input").fill("10"); await fertig(); let l = await lage(k); assert.deepStrictEqual([l.anz, l.prozent, await plakette(k).textContent()], [n * 0.9, -10, "−10 %"], k);
        await plakette(k).tap(); await p.locator(karte(k) + " .fm-vz").nth(0).tap(); await fertig(); l = await lage(k); assert.deepStrictEqual([l.anz, l.prozent, await plakette(k).textContent()], [n * 1.1, 10, "+10 %"], k);
      }
    });
    await pruefe("Zusammen-Karte: beide Ställe einzeln, dunkel, große Schrift und 320 px – nichts ragt heraus", async () => {
      await p.evaluate(() => { kuehe2ModusSetzen("zusammen"); data.kuehe.collapsed = false; buildCalc(); });
      const alle = p.locator("#calc .zusammen-karte .fm-prozent"); assert.strictEqual(await alle.count(), 2);
      await alle.nth(1).tap(); await passt("Stall 2"); await p.locator("#calc .zusammen-karte .fm-vz").nth(1).tap(); await p.locator(".fm-prozent-input").fill("2"); await p.screenshot({ path: path.join(BILDER, "5-zusammen.png") }); await fertig();
      assert.deepStrictEqual([(await lage("kuehe2")).prozent, (await lage("kuehe2")).anz, (await lage("kuehe")).z], [-2, 29.4, -3]);
      await p.evaluate(() => { document.documentElement.classList.add("dunkel"); }); await alle.nth(0).tap(); await p.screenshot({ path: path.join(BILDER, "6-dunkel.png") }); await fertig(); await p.evaluate(() => document.documentElement.classList.remove("dunkel"));
      await p.setViewportSize({ width: 320, height: 640 }); await p.locator("header button, button").filter({ hasText: "Aa" }).first().tap(); await alle.nth(0).tap(); await passt("320 px groß"); await p.screenshot({ path: path.join(BILDER, "7-320.png") }); await fertig();
      await p.locator("header button, button").filter({ hasText: "Aa" }).first().tap(); await p.setViewportSize({ width: 360, height: 740 }); await p.evaluate(() => { kuehe2ModusSetzen("normal"); buildCalc(); });
    });
    // Vorschlag aus den Resten, wenn der Zuschlag schon vor der Mischung im Minus stand (−3 %: 58,2 Tiere, 2910 kg)
    const mitRest = rest => p.evaluate(rest => { const g = fmGruppen().find(x => x.karte === "kuehe"), t = fmTagPlus(fmIso(new Date()), -1); g.zuschlag = -3; fmCfg.protokoll = []; delete g.zuschlagSeit; data.kuehe.anz = 58.2; const h = fmIso(new Date());
      historyData = [{ id: "a1", datum: t.split("-").reverse().join("."), kategorie: "kuehe", tiere: 58.2, gesamt: 2910, agf: 0, mlf: 0, futter: [{ name: "Mais", kg: 2910 }], zeit: t + "T09:00:00.000Z" }, { id: "a2", datum: h.split("-").reverse().join("."), kategorie: "restbullen", tiere: 20, gesamt: 200, agf: 0, mlf: 0, futter: [{ name: "Mais", kg: 200 }], reste: { kuehe: rest }, zeit: t + "T09:00:00.000Z" }];
      saveHistoryStorage(); save(); buildCalc(); const v = fmVorschlagRest(g, "kuehe"), b = fmBewertung(g, fmReihe(g)); return { v: v && [v.art, v.neu], text: b.text }; }, rest);
    await pruefe("Zuschlag −3 %, zu wenig Rest (1 %) → „3 % mehr“ auf 0 %; zu viel Rest (8 %) → nie „mehr“, bleibt bei −3 %", async () => {
      const w = await mitRest(29.1); assert.deepStrictEqual(w.v, ["mehr", 0], w.text); const z = await mitRest(232.8); assert.strictEqual(z.v, null, z.text); assert(/zu viel übrig/.test(z.text) && !/\+/.test(z.text), z.text);
    });
    await pruefe("kilo-Gesamt bei −3 %: 2850 kg eintragen → −5 % (nicht auf 0 zurück); bei +4 % wie bisher auf 0 begrenzt", async () => {
      const gesamt = async (z, anz, kg) => { await p.evaluate(([z, anz]) => { fmGruppen().find(x => x.karte === "kuehe").zuschlag = z; data.kuehe.anz = anz; kiloMode.kuehe = true; fmSpeichern(); save(); buildCalc(); }, [z, anz]); await p.waitForTimeout(1500); assert.strictEqual((await lage("kuehe")).z, z); await p.locator("#total-kuehe").tap(); await p.locator("#total-kuehe input").fill(String(kg)); await fertig(); await p.waitForTimeout(150); return (await lage("kuehe")).z; };
      assert.strictEqual(await gesamt(-3, 58.2, 2850), -5); assert.strictEqual(await gesamt(4, 62.4, 2850), 0);
    });
    await pruefe("Keine Seitenfehler", async () => assert.deepStrictEqual(meldungen, []));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `PLUSMINUS ROT (${fehler})` : "PLUSMINUS GRÜN"); process.exit(fehler ? 1 : 0);
}
main();
