// Nichts ragt auf dem Handy über den Bildschirm: kleine Handys (320–412 px), normale und große Schrift, Fressmenge aus/an,
// Milchvieh und Bullen, alles aufgeklappt, mit sehr langen Namen, Diagramme offen. Nur gegen den Emulator.
// Start: powershell -File tests\emulator.ps1 "node tests/breite.js"
const path = require("path");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5154;
const LANG = "Rapsextraktionsschrotmischung";           // ein Wort ohne Lücke, das kann nicht von selbst umbrechen
let fehler = 0;
const schreiben = (ok, t) => { if (!ok) fehler++; console.log((ok ? "✔ " : "✘ ") + t); };

// Was ragt heraus? Elemente in einem Kasten, den man schieben kann, zählen nicht
const messen = page => page.evaluate(() => {
  const w = document.documentElement.clientWidth, seite = document.documentElement.scrollWidth - w;
  const frei = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return false; return true; };
  const r = [...document.querySelectorAll("body *")].filter(e => e.offsetParent && e.getBoundingClientRect().right > w + 2 && frei(e));
  return { seite, liste: r.filter(e => !r.some(x => x !== e && e.contains(x))).slice(0, 6).map(e => `${e.tagName}${e.id ? "#" + e.id : ""}${e.className ? "." + String(e.className).split(" ")[0] : ""} bis ${Math.round(e.getBoundingClientRect().right)}: „${(e.value || e.textContent || "").trim().split("\n")[0].slice(0, 50)}“`) };
});

(async () => {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch();
  for (const breite of [320, 360, 375, 412]) {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: breite, height: 780 }, hasTouch: true });
    await context.addInitScript(() => { window.einstGruppenTestOffen = true; });
    const page = await context.newPage();
    page.on("dialog", d => d.accept());
    page.on("pageerror", e => schreiben(false, "Absturz: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.waitForFunction(() => cloud.aktiv);
    await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(szenarien[0].backup)) });
    await page.waitForFunction(() => historyData.length > 10);

    const runde = async name => {
      const funde = [];
      for (const gross of [false, true]) {
        await page.evaluate(g => { ansichtGrossSetzen(g); }, gross);
        for (const tab of ["calc", "settings", "calc2", "history", "fressmenge"]) {
          if (tab === "fressmenge" && !(await page.evaluate(() => fmAn()))) continue;
          const lagen = tab === "fressmenge" ? ["einrichtung", "erweitert", "diagramm", "liste"] : [""];
          for (const lage of lagen) {
            const gruppen = lage === "erweitert" ? await page.evaluate(() => [...FM_ERW_GRUPPEN.map(g => g[0]), "Herdenmanager", "Standard-Fressmengen (Gruppen ohne Reste)"]) : lage === "diagramm" || lage === "liste" ? await page.evaluate(() => fmGruppen().map(g => g.id)) : [""];
            for (const g of gruppen) {
              await page.evaluate(([tab, lage, g]) => {
                document.querySelectorAll("details").forEach(d => { d.open = true; });
                Object.keys(data).forEach(k => { if (data[k] && "collapsed" in data[k]) data[k].collapsed = false; });
                if (typeof einstellungenZu === "object") Object.keys(einstellungenZu).forEach(k => { einstellungenZu[k] = false; });
                Object.keys(historyCollapsed).forEach(k => { if (typeof historyCollapsed[k] === "boolean") historyCollapsed[k] = false; else if (historyCollapsed[k]) Object.keys(historyCollapsed[k]).forEach(x => { historyCollapsed[k][x] = false; }); });
                if (tab === "fressmenge") {
                  fmDemo = lage === "diagramm" || lage === "liste"; fmEinrichtungZu = lage !== "einrichtung"; fmNeuStallOffen = lage === "einrichtung"; fmErweitertZu = lage !== "erweitert";
                  if (typeof fmZu === "object" && fmZu) Object.keys(fmZu).forEach(k => { fmZu[k] = false; });
                  if (lage === "erweitert") fmErwOffen = g; else fmErwOffen = null;
                  fmAnsicht = lage === "liste" ? "liste" : "diagramm"; fmOffen = fmDemo ? g : null;
                }
                if (tab === "settings") buildSettings(); if (tab === "history") buildHistory(); if (tab === "calc") buildCalc();
                showTab(tab); if (tab === "fressmenge") fmBauen();
              }, [tab, lage, g]);
              if (lage === "diagramm") { await page.waitForFunction(() => window.Chart && fmCharts.length > 0, null, { timeout: 20000 }).catch(() => funde.push("Diagramm kommt nicht")); const s = await messen(page); if (s.seite > 1) funde.push(`Diagramm gleich nach dem Öffnen${gross ? ", große Schrift" : ""}: ${s.seite} px zu breit – ${s.liste.join(" | ")}`); }
              await page.waitForTimeout(lage === "diagramm" ? 350 : 60);
              const m = await messen(page);
              if (lage === "diagramm") { const k = await page.evaluate(() => [...document.querySelectorAll(".fm-diagramm,div:has(> canvas)")].filter(d => d.offsetParent).map(d => { const a = d.getBoundingClientRect(), c = d.querySelector("canvas").getBoundingClientRect(); return Math.round(a.width - c.width) + "/" + Math.round(a.height - c.height); }).filter(z => z.split("/").some(n => Math.abs(n) > 2))); if (k.length) funde.push(`Diagramm füllt seinen Kasten nicht${gross ? ", große Schrift" : ""}: ${k.join(", ")}`); }
              if (tab === "history") {   // alles aufgeklappt: Karten, Jahre, Monate, Wochen und jeder einzelne Tag (27.12.: „708.0 kg“ ragte bei großer Schrift heraus)
                await page.evaluate(() => { const zu = historyCollapsed, auf = { ...zu }; ["kategorien", "jahre", "monate", "wochen"].forEach(k => { auf[k] = new Proxy({}, { get: () => true }); }); historyCollapsed = auf; buildHistory(); historyCollapsed = zu; document.querySelectorAll("#history .klapp-pfeil").forEach(x => { const kopf = x.closest("[onclick]"), n = kopf && kopf.nextElementSibling; if (n && n.style.display === "none") n.style.display = "block"; }); });
                await page.waitForTimeout(100); const h = await messen(page), eng = await page.evaluate(() => [...document.querySelectorAll("#history div")].filter(d => d.offsetParent && getComputedStyle(d).display === "flex" && d.scrollWidth > d.clientWidth + 2).slice(0, 3).map(d => d.textContent.trim().replace(/s+/g, " ").slice(0, 60) + " (" + (d.scrollWidth - d.clientWidth) + " px)"));
                if (h.seite > 1 || eng.length) funde.push(`History ganz aufgeklappt${gross ? ", große Schrift" : ""}: ${h.seite} px zu breit – ${[...h.liste, ...eng].join(" | ")}`);
              }
              if (m.seite > 1) funde.push(`${tab}${lage ? " " + lage : ""}${g ? " (" + g + ")" : ""}${gross ? ", große Schrift" : ""}: ${m.seite} px zu breit – ${m.liste.join(" | ")}`);
            }
          }
        }
      }
      // Große Schrift umschalten, während ein Diagramm offen ist
      if (await page.evaluate(() => fmAn())) for (const gross of [true, false, true]) {
        await page.evaluate(g => { showTab("fressmenge"); fmDemo = true; fmAnsicht = "diagramm"; fmOffen = (fmGruppen()[0] || {}).id; if (g) fmBauen(); ansichtGrossSetzen(g); }, gross);
        await page.waitForTimeout(400); const m = await messen(page);
        if (m.seite > 1) funde.push(`Diagramm offen, Schrift umgeschaltet auf ${gross ? "groß" : "normal"}: ${m.seite} px zu breit – ${m.liste.join(" | ")}`);
      }
      await page.evaluate(() => { fmDemo = false; ansichtGrossSetzen(false); });
      schreiben(!funde.length, `${breite} px, ${name}`); [...new Set(funde)].forEach(f => console.log("     " + f));
    };

    // Diagramm, bevor Chart.js da ist bzw. ohne Internet: der leere Kasten darf auch nicht herausragen
    const leererKasten = await page.evaluate(() => { const d = document.createElement("div"); d.innerHTML = '<div class="fm-diagramm" style="--hoch:100px"><canvas></canvas></div>'; const p = document.querySelector(".panel:not(.hidden)"); p.appendChild(d); const r = [false, true].map(g => { document.documentElement.classList.toggle("gross", g); return document.documentElement.scrollWidth - document.documentElement.clientWidth; }); document.documentElement.classList.remove("gross"); d.remove(); return r; });
    schreiben(leererKasten.every(z => z <= 1), `${breite} px, Diagramm noch nicht geladen (${leererKasten.join(" / ")} px)`);
    await runde("Fressmenge aus");
    await page.evaluate(() => { fmHauptschalter(true); einfMerken("milch"); einfOffen = null; einfBauen(); }); await page.waitForTimeout(700);
    await runde("Fressmenge an");
    await page.evaluate(async lang => {
      ["kuehe", "kuehe2", "faersen", "bullen", "trocken", "kaelber"].forEach(k => { globalCfg[k + "Name"] = lang; data[k].items.forEach(i => { if (!i.type) i.name = lang; }); });
      globalCfg.agfName = lang; globalCfg.mlfName = lang; globalCfg.restbullenName = lang; saveGlobal(); save();
      await db.collection("betriebe").doc(betriebId).collection("geraete").doc(geraeteUid).update({ name: lang + lang });
      historyData.forEach(e => (e.futter || []).forEach(f => { f.name = lang; }));
      lieferungen.push({ id: 987654321, produkt: "agf", menge: 12345, datum: "2026-12-01" });
      document.getElementById("fm-neu-name") || (fmNeuStallOffen = true, showTab("fressmenge"), fmBauen()); document.getElementById("fm-neu-name").value = lang; document.getElementById("fm-neu-anz").value = "9999"; fmEigenerStallNeu();
      buildCalc(); buildSettings(); buildHistory();
    }, LANG); await page.waitForTimeout(900);
    await runde("Fressmenge an, sehr lange Namen");
    await Promise.all([page.waitForEvent("load", { timeout: 40000 }), page.evaluate(() => { showTab("settings"); bereichWechseln("bullen"); })]);
    await zugang.warteAufApp(page, "emulator", true); await page.waitForTimeout(1500);
    await page.evaluate(() => { einfMerken("bullen"); einfOffen = null; einfBauen(); });
    await runde("Bullen");
    await Promise.all([page.waitForEvent("load", { timeout: 40000 }), page.evaluate(() => { bmLagerUmstellen(true); })]);   // lädt neu
    await zugang.warteAufApp(page, "emulator", true); await page.waitForFunction(() => bereichLagerGetrennt(), null, { timeout: 20000 }); await page.waitForTimeout(1500);
    await page.evaluate(async lang => {
      einfOffen = null; einfBauen();
      for (const k of ["kuehe", "kuehe2", "faersen", "trocken", "kaelber"]) { if (!data[k]) continue; globalCfg[k + "Name"] = lang; data[k].items.forEach(i => { if (!i.type) i.name = lang; }); }
      globalCfg.agfName = lang; globalCfg.mlfName = lang; globalCfg.wasserName = lang; globalCfg.restbullenName = lang; saveGlobal(); save(); buildCalc(); buildSettings(); buildHistory();
      ["kuehe", "kuehe2", "bullen"].forEach(k => restQuelleSetzen(k, true));   // Reste auch bei den Bullen auswerten (02.01.2027)
    }, LANG); await page.waitForTimeout(900);
    if (!(await page.evaluate(() => { showTab("settings"); buildSettings(); return !!document.getElementById("bm-start-agf"); }))) schreiben(false, breite + " px: Felder „Startbestand“ nicht da");
    await runde("Bullen, Lager getrennt, sehr lange Namen");
    await context.close();
  }
  await browser.close(); server.close();
  console.log(fehler ? `BREITE ROT (${fehler})` : "BREITE GRÜN"); process.exit(fehler ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
