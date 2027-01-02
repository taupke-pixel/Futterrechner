// Dauertest (Auftrag Fritz 26.12.2026): tippt wahllos durch die ganze App – Knöpfe, Felder mit sinnvollen und unsinnigen Werten, beide Bereiche,
// Neuladen, kurz ohne Netz – und achtet auf Abstürze, Hänger, „NaN/undefined“ auf dem Bildschirm, kaputte Zahlen in den Daten und zu breite Seiten.
// Am Ende neu laden und mit einem zweiten Gerät vergleichen: beide müssen dasselbe zeigen.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/dauertest.js"   [Tipper je Runde] [Startzahl] [Runden]
const path = require("path"), fs = require("fs");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");
const PORT = 5151, TIPPER = Number(process.argv[2]) || 700, START = Number(process.argv[3]) || 1, RUNDEN = Number(process.argv[4]) || 4;
const WERTE = ["", "0", "1", "7", "12,5", "12.5", "33", "58", "100", "250", "1200", "-5", "abc", "3 kg", "0,0001", "  8 ", "1e9", "999999", "1.234,5", "Mais", "Gras", "Mais \"neu\"", "O'Neill & Söhne", "<img src=x onerror=window.__xss=1>", "\\", "🌽", "ein sehr langer Name für ein Futtermittel, der nirgends hineinpasst"];
const TAGE = ["", "2026-12-26", "2026-12-01", "2020-01-01", "2031-05-05"];

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0;
  const schreiben = (ok, t) => { if (!ok) fehler++; console.log((ok ? "✔ " : "✘ ") + t); };
  for (let runde = 0; runde < RUNDEN; runde++) {
    let s = START * 1000 + runde + 1; const zufall = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, aus = l => l[Math.floor(zufall() * l.length)];
    const funde = new Map(), spur = [], getippt = new Set(), neu = (art, t) => { const k = art + ": " + String(t).split("\n")[0].slice(0, 460); if (!funde.has(k)) funde.set(k, spur.slice(-9).join("  →  ")); };
    const geraet = async breite => {
      const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: breite, height: breite > 600 ? 1000 : 800 } });
      await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" })); await context.route(/wa\.me|whatsapp|mailto:/, r => r.abort());
      const page = await context.newPage();
      page.on("dialog", d => { const ja = zufall() < 0.7; spur.push((ja ? "JA: " : "NEIN: ") + d.message().replace(/\s+/g, " ").slice(0, 60)); (ja ? d.accept(d.type() === "prompt" ? aus(WERTE) : undefined) : d.dismiss()).catch(() => { }); });
      page.on("pageerror", e => neu("Absturz", e.message + " " + String(e.stack || "").split("\n").slice(1, 4).map(x => x.trim().replace(/http:\/\/[^)]*\//, "")).join(" < ")));
      page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR|WebChannel|Could not reach Cloud Firestore|status of 503|Backup anderer Bereich.*offline/.test(m.text())) neu("Meldung in der Konsole", m.text()); });
      page.on("request", q => { if (q.isNavigationRequest() && q.frame() === page.mainFrame()) spur.push("(Seite lädt)"); }); page.on("crash", () => neu("Seite abgestürzt", "")); context.on("page", p => { if (p !== page) p.close().catch(() => { }); });
      await zugang.vorbereiten(context, page, "emulator");
      await context.addInitScript(() => { window.einstGruppenTestOffen = false; window.rechnerUebersichtTestAus = false; window.__lang = 0; try { new PerformanceObserver(l => l.getEntries().forEach(e => { window.__lang = Math.max(window.__lang, e.duration); })).observe({ entryTypes: ["longtask"] }); } catch (e) { } });
      return { context, page };
    };
    const { context, page } = await geraet([375, 412, 820, 1280][runde % 4]);
    await page.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(page, "emulator"); await page.waitForFunction(() => cloud.aktiv);
    if (runde % 2 === 0) { await page.evaluate(t => _importBackupVorBereiche({ target: { files: [new File([t], "b.json", { type: "application/json" })] } }), JSON.stringify(szenarien[0].backup)); await page.waitForTimeout(1500); }
    if (runde !== 3) await page.evaluate(() => { fmHauptschalter(true); einfMerken("milch"); einfOffen = null; einfBauen(); });
    if (runde === 1 || runde === 2) await page.evaluate(() => REST_ALLE.forEach(k => { if (!restQuellen().includes(k)) restQuelleSetzen(k, true); }));   // alle Mischungen mit Resten (02.01.2027)
    const betrieb = await page.evaluate(() => betriebId); let langsam = 0, n = 0, offline = false;
    const bereit = async () => { await page.waitForFunction(() => document.readyState === "complete" && typeof cloud !== "undefined" && document.querySelector("html:not(.laedt) #calc") && getComputedStyle(document.getElementById("accessBlock")).display === "none", null, { timeout: 40000 }); };
    // Zustand der Seite beim Fund „Start hängt“ – sonst weiß man nicht, ob es die App oder der Test war
    const lage = async () => { const p = await Promise.race([page.evaluate(() => ({ s: document.readyState, k: document.documentElement.className, sperre: (document.getElementById("accessBlock") || { style: {} }).style.display, cloud: typeof cloud !== "undefined" && cloud.aktiv, text: (document.body ? document.body.innerText : "").replace(/\s+/g, " ").slice(0, 160) })).catch(e => e.message.slice(0, 80)), new Promise(r => setTimeout(() => r("keine Antwort"), 5000))]); await page.screenshot({ path: path.join(__dirname, ".tmp", "dauer-start-" + START + "-" + (runde + 1) + ".png"), timeout: 5000 }).catch(() => { }); return " | " + page.url() + " netz=" + !offline + " " + JSON.stringify(p); };
    // Ohne Netz neu geladen (auch von der App selbst, z. B. beim Wechsel des Bereichs): im Test gibt es keine Ablage auf dem Gerät → Fehlerseite des Browsers, kein Fund
    const fehlerseite = async () => { for (let i = 0; i < 20 && !/^chrome-error/.test(page.url()); i++) { if (!offline) return false; if (await page.evaluate(() => typeof cloud !== "undefined").catch(() => false)) return false; await page.waitForTimeout(150); }
      if (!/^chrome-error/.test(page.url())) return false; spur.push("(Neuladen ohne Netz)"); await context.setOffline(false); offline = false; await page.goto(`http://localhost:${PORT}/?emulator=1`).catch(() => { }); await bereit().catch(async x => neu("Start hängt", x.message.split("\n")[0] + await lage())); return true; };
    const hoechstens = (p, was, ms) => { let uhr; p.catch(() => { }); return Promise.race([p, new Promise((_, r) => { uhr = setTimeout(() => r(new Error("Prüfprogramm wartet: " + was)), ms || 15000); })]).finally(() => clearTimeout(uhr)); };
    for (; n < TIPPER; n++) {
      try { await hoechstens((async () => {
        if (zufall() < 0.012) { spur.push("NEU LADEN"); if (offline) { await context.setOffline(false); offline = false; } await page.waitForTimeout(100); await page.reload(); await bereit(); }
        else if (zufall() < 0.01) { offline = !offline; spur.push(offline ? "OHNE NETZ" : "MIT NETZ"); await context.setOffline(offline); }
        else if (zufall() < 0.06) { const t = aus(["calc", "settings", "history", "fressmenge", "calc2"]); spur.push("Reiter " + t); await page.evaluate(x => { if (x !== "fressmenge" || fmAn()) showTab(x); }, t); }
        // Irgendein sichtbares Bedienteil aussuchen und wie ein Finger antippen
        const ziel = await page.evaluate(z => {
          const sichtbar = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 3 && r.height > 3 && c.visibility !== "hidden" && c.pointerEvents !== "none" && !e.disabled; };
          const oben = document.getElementById("einfuehrung") || document;
          const l = [...oben.querySelectorAll("button,input,select,textarea,summary,[onclick]")].filter(e => sichtbar(e) && e.type !== "file" && !/geraetEntfernen|geraetVerlassen|betriebVerlassen|abmelden|zugangEntfernen/.test(e.getAttribute("onclick") || ""));
          if (!l.length) return null; const e = l[Math.floor(z * l.length)]; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, art: e.tagName + (e.type ? ":" + e.type : ""), text: (e.id ? "#" + e.id + " " : "") + ((e.getAttribute("onclick") || e.getAttribute("onchange") || e.textContent || "").replace(/\s+/g, " ").slice(0, 60)), optionen: e.tagName === "SELECT" ? e.options.length : 0 };
        }, zufall());
        if (!ziel) { spur.push("(nichts da)"); if (await fehlerseite()) return; await page.evaluate(() => showTab("calc")).catch(() => { }); return; }
        spur.push(ziel.art + " " + ziel.text); getippt.add(ziel.art + ziel.text.replace(/[0-9]+|'[^']*'/g, "…")); const t0 = Date.now(); await hoechstens(page.mouse.click(Math.max(1, ziel.x), Math.max(1, ziel.y)), "Antippen");
        if (/^(INPUT:(text|number|tel|search|password)|TEXTAREA)/.test(ziel.art)) { const w = aus(WERTE); spur.push("tippt „" + w.slice(0, 20) + "“"); await page.keyboard.press("Control+A"); if (w) await hoechstens(page.keyboard.insertText(w), "Eintippen"); else await page.keyboard.press("Delete"); if (zufall() < 0.6) await page.keyboard.press(aus(["Enter", "Tab"])); }
        else if (/^INPUT:(date|time)/.test(ziel.art)) await page.evaluate(w => { const a = document.activeElement; if (a && a.type === "date") { a.value = w; a.dispatchEvent(new Event("change", { bubbles: true })); } }, aus(TAGE));
        else if (ziel.optionen) { await page.keyboard.press("Escape").catch(() => { }); await page.evaluate(z => { const a = document.activeElement; if (a && a.tagName === "SELECT" && a.options.length) { a.selectedIndex = Math.floor(z * a.options.length); a.dispatchEvent(new Event("change", { bubbles: true })); } }, zufall()); }
        const dauer = Date.now() - t0; if (dauer > langsam) langsam = dauer;
        if (n % 12 === 0) {
          const p = await Promise.race([page.evaluate(() => {
            const f = [], el = [...document.querySelectorAll("body *")].filter(e => !/^(SCRIPT|STYLE|TEMPLATE|OPTION)$/.test(e.tagName) && e.offsetParent && [...e.childNodes].some(k => k.nodeType === 3)), text = el.map(e => [...e.childNodes].filter(k => k.nodeType === 3).map(k => k.textContent).join(" "));
            text.forEach((t, nr) => { const m = t.match(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object|\bnull\b|\bInvalid Date\b/); if (m) f.push("Text „" + t.trim().replace(/\s+/g, " ").slice(0, 90) + "“ in <" + el[nr].tagName + " " + el[nr].className + "> bei „" + (el[nr].parentElement ? el[nr].parentElement.textContent : "").replace(/\s+/g, " ").slice(0, 120) + "“"); });
            [...document.querySelectorAll("input")].filter(e => e.offsetParent && /NaN|undefined|Infinity|\[object/.test(e.value)).forEach(e => f.push("Feld „" + e.value + "“ " + (e.id || e.getAttribute("onchange") || "")));
            const zahlen = (o, wo, tiefe) => { if (tiefe > 7 || o === null || o === undefined) return; if (typeof o === "number") { if (!Number.isFinite(o)) f.push("Daten " + wo + " = " + o); } else if (typeof o === "object") Object.keys(o).forEach(k => zahlen(o[k], wo + "." + (Array.isArray(o) ? "n" : k), tiefe + 1)); };
            zahlen(data, "data", 0); zahlen(globalCfg, "globalCfg", 0); zahlen(lagerData, "lagerData", 0); zahlen(historyData, "history", 0); zahlen(lieferungen, "lieferungen", 0); zahlen(fmCfg, "fmCfg", 0);
            const zahl = (v, wo) => { if (typeof v !== "number" || !Number.isFinite(v)) f.push("Daten " + wo + " ist keine Zahl: " + JSON.stringify(v)); }; ALLE_KATEGORIEN.forEach(k => { if (!data[k]) { f.push("Karte fehlt: " + k); return; } if (k !== "restbullen") zahl(data[k].anz, k + ".anz"); (data[k].items || []).forEach(i => zahl(i.kg, k + "." + (i.type || "Futter") + ".kg")); }); ["agf", "mlf", "wasser"].forEach(p => zahl(lagerData[p] && lagerData[p].bestand, "Lager " + p));
            if (window.__xss) f.push("fremder Code aus einem Namen wurde ausgeführt"); const b = document.documentElement.scrollWidth - document.documentElement.clientWidth; if (b > 2) f.push("Seite " + b + " px zu breit (Reiter " + ([...document.querySelectorAll(".panel")].filter(x => x.offsetParent).map(x => x.id).join()) + ") " + [...document.querySelectorAll("body *")].filter(e => { if (!e.offsetParent || !(e.getBoundingClientRect().right > document.documentElement.clientWidth + 2)) return false; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return false; return true; }).slice(-3).map(e => "<" + e.tagName + " " + (e.id || e.className) + " " + Math.round(e.getBoundingClientRect().right) + "> " + (e.textContent || e.value || "").trim().slice(0, 60)).join(" | "));
            const lang = window.__lang; window.__lang = 0; if (lang > 1500) f.push("Hänger: " + Math.round(lang / 100) / 10 + " s"); return f;
          }), new Promise(r => setTimeout(() => r(["App reagiert seit 20 s nicht"]), 20000))]);
          p.forEach(x => neu("Anzeige", x));
        }
      })(), "Schritt", 90000);
      } catch (e) {
        if (await fehlerseite()) continue;
        if (/^Prüfprogramm wartet/.test(e.message)) { const l = await lage(); console.log("   … " + e.message + l.slice(0, 300) + "      davor: " + spur.slice(-12).join("  →  ")); if (/keine Antwort/.test(l)) neu("App antwortet nicht", l); spur.push("(" + e.message + ")"); await page.reload().catch(() => { }); await bereit().catch(async x => neu("Start hängt", x.message.split("\n")[0] + await lage())); continue; }
        if (/navigation|context was destroyed|Target.*closed|detached/i.test(e.message)) { await bereit().catch(async x => { if (!(await fehlerseite())) neu("Start hängt", x.message.split("\n")[0] + await lage()); }); } else if (/is not defined/.test(e.message) && await page.evaluate(() => document.readyState !== "complete").catch(() => true)) { await bereit().catch(async x => neu("Start hängt", x.message + await lage())); } else { neu("Bedienung", e.message); await page.waitForTimeout(200); }
        if (await page.evaluate(() => getComputedStyle(document.getElementById("accessBlock")).display !== "none").catch(() => false)) { neu("Zugang weg", "Sperrseite sichtbar"); break; }
      }
    }
    // Ende: alles gespeichert? Neu laden zeigt dasselbe, ein zweites Gerät auch
    try {
      if (offline) await context.setOffline(false);
      await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await page.waitForTimeout(3000); await bereit(); await page.evaluate(() => cloudSyncFertig()).catch(async () => { await page.waitForTimeout(1500); await bereit(); }); await page.waitForTimeout(4000);
      const stand = p => p.evaluate(() => { const sauber = o => JSON.stringify(o, (k, v) => typeof v === "number" ? Math.round(v * 1e6) / 1e6 : /^(collapsed|restNameGeprueft|restWert|restTag|geaendert)$/.test(k) ? undefined : v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().filter(x => v[x] !== undefined).map(x => [x, v[x]])) : v); const d = { ...data }; delete d.restbullen; return { bereich: BEREICH, futter: sauber(d), einstellungen: sauber(globalCfg), lager: sauber(lagerData), history: sauber(historyData), lieferungen: sauber(lieferungen), schalter: fmAn() }; });
      const a = await stand(page); await page.reload(); await bereit(); await page.waitForTimeout(3000); const b = await stand(page);
      Object.keys(a).forEach(k => { if (a[k] !== b[k]) neu("Nach Neuladen anders", k + abweichung(a[k], b[k])); });
      const Z = await geraet(412); await Z.page.goto(`http://localhost:${PORT}/?emulator=1`); const uid = await zugang.warteAufUid(Z.page); await Z.page.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Zweites"); await Z.page.reload(); await zugang.warteAufApp(Z.page, "emulator", true); await Z.page.waitForFunction(() => cloud.aktiv && cloud.vomServer.futter, null, { timeout: 30000 }); await Z.page.waitForTimeout(2500);
      if (a.bereich === "bullen" && a.schalter !== undefined) { await Promise.all([Z.page.waitForEvent("load", { timeout: 40000 }), Z.page.evaluate(() => { bereichWechseln("bullen"); })]).catch(() => { }); await zugang.warteAufApp(Z.page, "emulator", true); await Z.page.waitForTimeout(3500); }
      const c = await stand(Z.page);
      if (b.bereich !== c.bereich || b.schalter !== c.schalter) { const schalter = p => p.evaluate(async () => { const l = JSON.parse(bereichRoh("fressmenge") || "{}"), z = JSON.parse(bereichRoh("fressmengeZeiten") || "{}"), x = (await db.collection("test").doc(betriebId).collection("daten").doc("fressmenge").get({ source: "server" })).data() || {}; const y = (await fmSync.ref.get({ source: "server" })).data() || {}; return JSON.stringify({ eigen: [fmCfg.an, fmSync.zeiten.an, fmSync.erst, (y.teile || {}).an, (y.zeiten || {}).an, [...fmSync.offen].join()], bereich: BEREICH, hier: l.an, zeitHier: z.an, betrieb: (x.teile || {}).an, zeitBetrieb: (x.zeiten || {}).an, jetzt: Date.now() }); }).catch(e => e.message); console.log("   Schalter Milchvieh – 1. Gerät " + await schalter(page) + "\n   2. Gerät " + await schalter(Z.page) + "\n   " + spur.filter(x => /SPION|fmHauptschalter|bereichWechseln|NETZ|lädt|LADEN/.test(x)).slice(-60).join(" ~~ ")); } Object.keys(b).forEach(k => { if (b[k] !== c[k]) neu("Zweites Gerät anders", k + abweichung(b[k], c[k])); }); await Z.context.close();
    } catch (e) { neu("Abschluss", e.message); }
    schreiben(!funde.size, `Runde ${runde + 1} (${await page.evaluate(() => innerWidth).catch(() => "?")} px, Startzahl ${START}): ${n} Tipper auf ${getippt.size} verschiedene Bedienteile, längster ${langsam} ms, ${funde.size} Funde`);
    [...funde].slice(0, 25).forEach(([k, w]) => console.log("   • " + k + "\n        davor: " + w));
    await context.close();
  }
  await browser.close(); server.close(); console.log(fehler ? `DAUERTEST ROT (${fehler})` : "DAUERTEST GRÜN"); process.exit(fehler ? 1 : 0);
}
function abweichung(a, b) { a = String(a); b = String(b); let i = 0; while (i < a.length && a[i] === b[i]) i++; return ` ab Stelle ${i}: „${a.slice(Math.max(0, i - 40), i + 70)}“ / „${b.slice(Math.max(0, i - 40), i + 70)}“`; }
main().catch(e => { console.error(e); process.exit(1); });
