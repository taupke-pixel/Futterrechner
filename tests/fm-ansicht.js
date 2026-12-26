// Test ANSICHT (Wunsch Fritz 14.12.2026) – nur Aussehen/Bedienung: große Schrift, dunkle Ansicht, Taschenrechner als runder Knopf.
//  Knöpfe oben schalten Klassen am <html> + localStorage, Neuladen behält den Zustand, Schalter in Einstellungen › Sonstiges synchron,
//  große Schrift: nichts breiter als der Bildschirm (320/390/412), Abladen-Kasten nur bei großer Schrift, dunkel: Hintergrund dunkel +
//  Diagramm-Schrift hell, Taschenrechner-Knopf öffnet/schließt das Fenster, Rechnen geht darin, showTab('calc2') geht noch.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fm-ansicht.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5233;
const S1 = szenarien[0];

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/api\.open-meteo\.com/, route => route.fulfill({ status: 503, body: "" }));
  const page = await context.newPage();
  await page.setViewportSize({ width: 412, height: 860 });
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await page.clock.setFixedTime(new Date(S1.heute));
  await zugang.neueRechnung(context);   // Ansicht „Aa“ und „🌙“ gehören zum neuen Aussehen (4a, 25.12.)
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(`http://localhost:${PORT}/?emulator=1`);
  await zugang.warteAufApp(page, "emulator");
  await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(S1.backup)) });
  await page.waitForFunction(() => historyData.length > 10);

  const klassen = () => page.evaluate(() => ({ gross: document.documentElement.classList.contains("gross"), dunkel: document.documentElement.classList.contains("dunkel") }));
  const speicher = () => page.evaluate(() => ({ gross: localStorage.getItem("ansichtGross"), dunkel: localStorage.getItem("ansichtDunkel") }));
  const schalter = () => page.evaluate(() => ({ gross: document.getElementById("ansicht-gross-schalter").checked, dunkel: document.getElementById("ansicht-dunkel-schalter").checked,
    knopfGross: document.getElementById("knopf-gross").getAttribute("aria-pressed"), knopfDunkel: document.getElementById("knopf-dunkel").getAttribute("aria-pressed") }));
  // Seite und alle sichtbaren (nicht festen) Elemente höchstens so breit wie der Bildschirm
  const zuBreit = () => page.evaluate(() => {
    const b = document.documentElement.clientWidth, r = [];
    document.querySelectorAll("body *").forEach(e => {
      const x = e.getBoundingClientRect();
      if (x.width > 0 && x.right > b + 1 && getComputedStyle(e).position !== "fixed" && e.offsetParent !== null)
        r.push(e.tagName + (e.textContent||"").trim().slice(0,30) + (e.id ? "#" + e.id : "") + "." + (typeof e.className === "string" ? e.className : "") + " →" + Math.round(x.right));
    });
    return { seite: document.documentElement.scrollWidth, breite: b, elemente: r.slice(0, 6) };
  });
  // Kühe Gruppe 2 „zusammen mit Kühe mischen“ → grüne Abladen-Zeilen (.zusammen-stall) auf dem Rechner (wie tests/zusammen.js)
  const mitAbladen = async () => {
    await page.evaluate(() => {
      const k = data.kuehe.items; k.forEach(i => i.kg = 0);
      [["Maissilage", 29], ["Grassilage", 9.5], ["Stroh", 0.2]].forEach(([n, kg], i) => { k[i].name = n; k[i].kg = kg; });
      data.kuehe.anz = 37; data.kuehe2.anz = 47; data.kuehe.collapsed = false; data.kuehe2.collapsed = false;
      save(); showTab("settings"); buildSettings();
    });
    if (await page.evaluate(() => globalCfg.kuehe2Modus !== "zusammen")) await page.selectOption("#kuehe2-modus select", "zusammen");
    await page.evaluate(() => { showTab("calc"); buildCalc(); });
  };

  try {
    await pruefe("Start: normal, zwei runde Knöpfe oben (≥ 36 px), Taschenrechner-Knopf da, Reiter „Taschenrechner“ ausgeblendet (aber im Seitenaufbau)", async () => {
      assert.deepStrictEqual(await klassen(), { gross: false, dunkel: false });
      for (const id of ["#knopf-gross", "#knopf-dunkel"]) {
        const b = await page.locator(id).boundingBox();
        assert(b && b.width >= 36 && b.height >= 36, id + " zu klein: " + JSON.stringify(b));
      }
      assert(await page.locator("#ts-knopf").isVisible(), "Taschenrechner-Knopf fehlt");
      assert.strictEqual(await page.locator(".tab[onclick*=\"'calc2'\"]").count(), 1, "Reiter calc2 nicht mehr im Seitenaufbau");
      assert(!(await page.locator(".tab[onclick*=\"'calc2'\"]").isVisible()), "Reiter calc2 noch sichtbar");
      assert(await page.locator(".tab[onclick*=\"'calc'\"]").first().isVisible());
    });

    await pruefe("„Aa“ und „🌙“ schalten Klassen + Gerätespeicher, Knöpfe zeigen den Zustand; Schalter in Sonstiges laufen mit", async () => {
      await page.click("#knopf-gross");
      assert.deepStrictEqual(await klassen(), { gross: true, dunkel: false });
      await page.click("#knopf-dunkel");
      assert.deepStrictEqual(await klassen(), { gross: true, dunkel: true });
      assert.deepStrictEqual(await speicher(), { gross: "1", dunkel: "1" });
      assert.deepStrictEqual(await schalter(), { gross: true, dunkel: true, knopfGross: "true", knopfDunkel: "true" });
      assert.strictEqual((await page.textContent("#knopf-dunkel")).trim(), "☀️");
      await page.click("#knopf-dunkel");
      assert.deepStrictEqual(await klassen(), { gross: true, dunkel: false });
      assert.strictEqual(await page.evaluate(() => localStorage.getItem("ansichtDunkel")), "0");
      assert.strictEqual((await page.textContent("#knopf-dunkel")).trim(), "🌙");
      await page.click("#knopf-dunkel");
    });

    await pruefe("Neu laden: große Schrift und dunkel bleiben (schon vor dem Start der App gesetzt)", async () => {
      await zugang.vorNeuladen(page, "emulator");
      await page.reload({ waitUntil: "domcontentloaded" });
      assert.deepStrictEqual(await klassen(), { gross: true, dunkel: true }, "gleich nach dem Laden");
      await zugang.warteAufApp(page, "emulator");
      await page.waitForFunction(() => historyData.length > 10);
      assert.deepStrictEqual(await klassen(), { gross: true, dunkel: true });
      assert.deepStrictEqual(await schalter(), { gross: true, dunkel: true, knopfGross: "true", knopfDunkel: "true" });
    });

    await pruefe("Einstellungen › Sonstiges: Schalter „Große Schrift“/„Dunkle Ansicht“ sichtbar und schalten dasselbe", async () => {
      await page.evaluate(() => { showTab("settings"); if (einstGruppeZu("sonstiges")) einstGruppeUmklappen("sonstiges"); });
      assert(await page.locator("#ansicht-gross-schalter").isVisible() && await page.locator("#ansicht-dunkel-schalter").isVisible());
      assert((await page.textContent("#ansicht-box")).includes("Große Schrift") && (await page.textContent("#ansicht-box")).includes("Dunkle Ansicht"));
      await page.locator("#ansicht-gross-schalter").click();
      assert.deepStrictEqual(await klassen(), { gross: false, dunkel: true });
      assert.deepStrictEqual(await schalter(), { gross: false, dunkel: true, knopfGross: "false", knopfDunkel: "true" });
      assert.strictEqual(await page.evaluate(() => localStorage.getItem("ansichtGross")), "0");
      await page.locator("#ansicht-dunkel-schalter").click();
      assert.deepStrictEqual(await klassen(), { gross: false, dunkel: false });
      assert.deepStrictEqual(await speicher(), { gross: "0", dunkel: "0" });
      // Gruppe zu → Schalter weg; anderer Reiter → Schalter weg
      await page.evaluate(() => einstGruppeUmklappen("sonstiges"));
      assert(!(await page.locator("#ansicht-gross-schalter").isVisible()), "bei zugeklapptem Sonstiges sichtbar");
      await page.evaluate(() => { einstGruppeUmklappen("sonstiges"); showTab("calc"); });
      assert(!(await page.locator("#ansicht-box").isVisible()), "auf dem Rechner sichtbar");
      await page.evaluate(() => { showTab("settings"); buildSettings(); });
      assert(await page.locator("#ansicht-box").isVisible(), "nach buildSettings weg");
      await page.locator("#ansicht-gross-schalter").click();
      assert.deepStrictEqual(await klassen(), { gross: true, dunkel: false });
      await page.click("#knopf-gross");
      assert.strictEqual(await page.locator("#ansicht-gross-schalter").isChecked(), false);
    });

    await pruefe("Abladen-Kasten (große Zahl, kräftiger Rand) nur bei großer Schrift – Text bleibt Zeichen für Zeichen gleich", async () => {
      await mitAbladen();
      assert(await page.locator(".zusammen-stall").count() > 0, "keine Abladen-Zeile");
      const text = () => page.evaluate(() => [...document.querySelectorAll(".zusammen-stall")].map(e => e.textContent).join("|"));
      const rand = () => page.evaluate(() => getComputedStyle(document.querySelector(".zusammen-stall")).borderTopWidth);
      const vorher = await text();
      assert.strictEqual(await rand(), "0px");
      assert.strictEqual(await page.locator(".zusammen-stall .ansicht-zahl").count(), 0);
      await page.click("#knopf-gross");
      await page.waitForTimeout(100);
      assert(parseFloat(await rand()) >= 2, "kein kräftiger Rand: " + await rand());
      const zahl = await page.evaluate(() => { const z = document.querySelector(".zusammen-stall .ansicht-zahl"); return z && { t: z.textContent, fs: parseFloat(getComputedStyle(z).fontSize), block: getComputedStyle(z).display }; });
      assert(zahl && /^-?\d+ kg$/.test(zahl.t) && zahl.fs >= 24 && zahl.block === "block", "große Zahl fehlt: " + JSON.stringify(zahl));
      assert.strictEqual(await text(), vorher, "Text verändert");
      // neu aufgebaut (z. B. nach Eintippen) → wieder groß
      await page.evaluate(() => buildCalc());
      await page.waitForTimeout(100);
      assert(await page.locator(".zusammen-stall .ansicht-zahl").count() > 0, "nach buildCalc keine große Zahl");
      assert.strictEqual(await text(), vorher);
      await page.click("#knopf-gross");
      await page.evaluate(() => buildCalc());
      assert.strictEqual(await rand(), "0px");
      assert.strictEqual(await page.locator(".zusammen-stall .ansicht-zahl").count(), 0);
    });

    await pruefe("Große Schrift: nichts breiter als der Bildschirm (320/390/412 – Rechner, Fressmenge, Einstellungen, History)", async () => {
      await page.evaluate(() => { if (!fmAn()) fmHauptschalter(true); ansichtGrossSetzen(true); });
      const fehlerListe = [];
      for (const breite of [320, 390, 412]) {
        await page.setViewportSize({ width: breite, height: 800 });
        for (const tab of ["calc", "fressmenge", "settings", "history"]) {
          await page.evaluate(t => { if (t === "settings") window.einstGruppenAlleOffen && einstGruppenAlleOffen(); showTab(t); window.scrollTo(0, 0); }, tab);
          await page.waitForTimeout(250);
          const z = await zuBreit();
          if (z.seite > breite || z.elemente.length) fehlerListe.push(`${breite}px ${tab}: Seite ${z.seite} ${z.elemente.join(", ")}`);
          // Reiterleiste: Wörter nicht abgeschnitten
          const abgeschnitten = await page.evaluate(() => [...document.querySelectorAll(".tabs .tab")].filter(t => t.offsetParent !== null).map(t => {
            const s = getComputedStyle(t, "::after"), c = document.createElement("canvas").getContext("2d"); c.font = s.fontWeight + " " + s.fontSize + " " + s.fontFamily;
            return c.measureText(s.content.replace(/"/g, "")).width > t.getBoundingClientRect().width + 0.5 ? s.content : null; }).filter(Boolean));
          if (abgeschnitten.length) fehlerListe.push(`${breite}px Reiter abgeschnitten: ${abgeschnitten.join(", ")}`);
        }
      }
      await page.setViewportSize({ width: 412, height: 860 });
      assert.strictEqual(fehlerListe.length, 0, fehlerListe.join(" ;; "));
      await page.evaluate(() => { ansichtGrossSetzen(false); showTab("calc"); });
    });

    await pruefe("Dunkel: Hintergrund dunkel, Karten dunkel, Warnung rot, Diagramm-Schrift hell (Chart.defaults) – hell wieder zurück", async () => {
      const hell = s => { const m = (s.match(/\d+(\.\d+)?/g) || []).map(Number); return (m[0] + m[1] + m[2]) / 3; };
      await page.click("#knopf-dunkel");
      const f = await page.evaluate(() => ({ body: getComputedStyle(document.body).backgroundColor, karte: getComputedStyle(document.querySelector("#calc .cat-body")).backgroundColor,
        text: getComputedStyle(document.body).color }));
      assert(hell(f.body) < 40 && hell(f.karte) < 50 && hell(f.text) > 200, JSON.stringify(f));
      // Warnung (rote Kachel) bleibt rot mit weißer Schrift
      const w = await page.evaluate(() => { const d = document.createElement("div"); d.className = "warning-banner"; d.textContent = "Test"; document.getElementById("calc").prepend(d);
        const s = getComputedStyle(d), r = { bg: s.backgroundColor, c: s.color }; d.remove(); return r; });
      const rgb = w.bg.match(/\d+/g).map(Number);
      assert(rgb[0] > 150 && rgb[1] < 60 && rgb[2] < 60 && w.c === "rgb(255, 255, 255)", JSON.stringify(w));
      // Diagramm: Fressmenge mit offener Karte → Chart.js geladen, Farben hell; Seite neu gezeichnet ohne Fehler
      const hatChart = await page.evaluate(async () => { showTab("fressmenge"); try { await fmChartJs(); } catch (e) { return false; } return !!window.Chart; });
      if (hatChart) {
        assert.strictEqual(await page.evaluate(() => Chart.defaults.color), "#c3ccd4");
        await page.click("#knopf-dunkel");
        assert.strictEqual(await page.evaluate(() => Chart.defaults.color), "#666");
        await page.click("#knopf-dunkel");
        assert.strictEqual(await page.evaluate(() => Chart.defaults.color), "#c3ccd4");
      } else console.log("   (Chart.js nicht ladbar – ohne Internet, Diagramm-Teil übersprungen)");
      // Dialog-Fenster (PIN) dunkel lesbar
      const pin = await page.evaluate(() => { const d = document.querySelector("#pinDialog > div"); const s = getComputedStyle(d); return { bg: s.backgroundColor, c: s.color }; });
      assert(hell(pin.bg) < 50 && hell(pin.c) > 200, "PIN-Fenster: " + JSON.stringify(pin));
      await page.click("#knopf-dunkel");
      const n = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      assert(hell(n) > 200, "hell zurück: " + n);
      await page.evaluate(() => showTab("calc"));
    });

    await pruefe("Runder Knopf: öffnet das Fenster (erstes Mal Seite ⏱ Timer), Umschalten auf 🔢 Rechner, 2+3=5 mit den Tasten, Verlauf bleibt, ✕ schließt", async () => {
      await page.evaluate(() => { localStorage.removeItem("calcHist"); localStorage.removeItem("tsSeite"); });
      await page.click("#ts-knopf");
      assert(await page.locator("#ts-fenster").isVisible());
      assert(await page.locator("#ts-fenster #timer-box").isVisible(), "erstes Mal: Seite Timer");
      assert(!(await page.locator("#ts-fenster #calc2").isVisible()));
      await page.click(".ts-umschalt button[data-seite='rechner']");
      assert(!(await page.locator("#ts-fenster #timer-box").isVisible()));
      assert(!(await page.locator("#ts-knopf").isVisible()), "Knopf über offenem Fenster");
      assert.match(await page.evaluate(() => document.querySelector(".tab.active").getAttribute("onclick")), /'calc'/, "Reiter gewechselt");
      for (const t of ["C", "2", "+", "3", "="]) await page.click(`#ts-fenster #calc2 button[onclick="press('${t}')"]`);
      assert.strictEqual((await page.textContent("#disp")).trim(), "5");
      assert((await page.textContent("#hist")).includes("2+3 = 5"));
      assert(JSON.parse(await page.evaluate(() => localStorage.getItem("calcHist")))[0] === "2+3 = 5", "Verlauf calcHist");
      await page.click("#ts-fenster .ts-zu");
      assert(!(await page.locator("#ts-fenster").isVisible()));
      assert(await page.locator("#ts-knopf").isVisible());
      // dunkler Hintergrund antippen schließt auch
      await page.click("#ts-knopf");
      await page.mouse.click(200, 40);
      assert(!(await page.locator("#ts-fenster").isVisible()), "Antippen daneben schließt nicht");
    });

    await pruefe("showTab('calc2') (alter Weg) öffnet das Fenster (Reiter calc2 aktiv wie früher); Zurück/✕ schließt es und geht zum vorigen Reiter; anderer Reiter schließt es", async () => {
      await page.evaluate(() => showTab("history"));
      await page.evaluate(() => showTab("calc2"));
      assert(await page.locator("#ts-fenster #calc2 .calc-box").isVisible());
      assert.match(await page.evaluate(() => document.querySelector(".tab.active").getAttribute("onclick")), /'calc2'/);
      assert.strictEqual(await page.evaluate(() => zurueckTaste()), true);
      assert(!(await page.locator("#ts-fenster").isVisible()));
      assert.match(await page.evaluate(() => document.querySelector(".tab.active").getAttribute("onclick")), /'history'/, "Zurück soll das Fenster schließen und zum vorigen Reiter gehen");
      assert(await page.locator("#history").isVisible(), "History nicht wieder sichtbar");
      await page.evaluate(() => showTab("calc2")); await page.click("#ts-fenster .ts-zu");
      assert.match(await page.evaluate(() => document.querySelector(".tab.active").getAttribute("onclick")), /'history'/, "✕ soll zum vorigen Reiter gehen");
      await page.evaluate(() => { showTab("calc2"); showTab("calc"); });
      assert(!(await page.locator("#ts-fenster").isVisible()));
    });

    await pruefe("Fenster ⏱ Timer | 🔢 Rechner bei großer Schrift + dunkler Ansicht: ganz auf dem Bildschirm, nichts zu breit, Umschalter dunkel, Schrift groß", async () => {
      const hell = s => { const m = (s.match(/\d+(\.\d+)?/g) || []).map(Number); return (m[0] + m[1] + m[2]) / 3; };
      await page.evaluate(() => { ansichtGrossSetzen(true); ansichtDunkelSetzen(true); showTab("calc"); });
      await page.click("#ts-knopf"); await page.click(".ts-umschalt button[data-seite='timer']");
      for (const s of ["timer", "rechner"]) {
        await page.click(`.ts-umschalt button[data-seite='${s}']`);
        const r = await page.evaluate(() => { const f = document.getElementById("ts-fenster").getBoundingClientRect(), u = document.querySelector(".ts-umschalt");
          const knoepfe = [...document.querySelectorAll("#ts-fenster button")].filter(b => b.offsetParent !== null).map(b => b.getBoundingClientRect());
          return { oben: f.top, unten: f.bottom, rechts: f.right, h: innerHeight, b: innerWidth, umschaltBg: getComputedStyle(u).backgroundColor,
            aktivFarbe: getComputedStyle(u.querySelector(".aktiv")).color, fensterBg: getComputedStyle(document.getElementById("ts-fenster")).backgroundColor,
            zuBreit: knoepfe.filter(x => x.right > innerWidth + 1 || x.left < -1).length,
            anzeigeGross: document.getElementById("timer-anzeige").getBoundingClientRect().height }; });
        assert(r.oben >= 0 && r.unten <= r.h + 1 && r.rechts <= r.b + 1, s + ": Fenster nicht ganz zu sehen " + JSON.stringify(r));
        assert.strictEqual(r.zuBreit, 0, s + ": Knopf zu breit");
        assert(hell(r.umschaltBg) < 80 && hell(r.fensterBg) < 50 && hell(r.aktivFarbe) > 200, s + ": nicht dunkel " + JSON.stringify(r));
        if (s === "timer") assert(r.anzeigeGross > 60, "Timer-Anzeige nicht groß: " + r.anzeigeGross);
        assert.deepStrictEqual(await zuBreit().then(z => z.elemente), []);
      }
      await page.click("#ts-fenster .ts-zu");
      await page.evaluate(() => { ansichtGrossSetzen(false); ansichtDunkelSetzen(false); });
    });

    await pruefe("Knopf versteckt bei offenem Fragefenster (#fm-frage), Unterfenster und offener Tastatur; unten Platz", async () => {
      await page.evaluate(() => { showTab("fressmenge"); const d = document.createElement("div"); d.id = "fm-frage"; d.textContent = "Frage"; document.getElementById("fressmenge").appendChild(d); });
      assert(!(await page.locator("#ts-knopf").isVisible()), "über #fm-frage sichtbar");
      await page.evaluate(() => { document.getElementById("fm-frage").remove(); showTab("calc"); });
      assert(await page.locator("#ts-knopf").isVisible());
      await page.evaluate(() => { const d = document.createElement("div"); d.id = "fm-hand"; document.body.appendChild(d); });
      assert(!(await page.locator("#ts-knopf").isVisible()), "über #fm-hand sichtbar");
      await page.evaluate(() => { document.getElementById("fm-hand").remove(); });
      assert.strictEqual(await page.evaluate(() => { document.documentElement.classList.add("tastatur-offen"); return getComputedStyle(document.getElementById("ts-knopf")).display === "none" || getComputedStyle(document.getElementById("ts-knopf")).visibility === "hidden"; }), true, "bei Tastatur sichtbar");
      await page.evaluate(() => document.documentElement.classList.remove("tastatur-offen"));
      // ganz unten gescrollt: letzte Zeile liegt über dem Knopf
      const r = await page.evaluate(async () => { window.scrollTo(0, document.documentElement.scrollHeight); await new Promise(r => setTimeout(r, 200));
        const k = document.getElementById("ts-knopf").getBoundingClientRect();
        const inhalt = [...document.querySelectorAll("#calc .category")].pop().getBoundingClientRect();
        return { inhaltUnten: inhalt.bottom, knopfOben: k.top }; });
      assert(r.inhaltUnten <= r.knopfOben, "Knopf verdeckt das Ende: " + JSON.stringify(r));
    });

    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } finally {
    await page.evaluate(() => { try { localStorage.removeItem("ansichtGross"); localStorage.removeItem("ansichtDunkel"); } catch (e) {} }).catch(() => {});
    await browser.close(); server.close();
  }
  console.log(fehler ? `\n${fehler} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
