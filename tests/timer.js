// Test Timer (Countdown + Stoppuhr) im Fenster des runden Knopfs „⏱ Timer | 🔢 Rechner“ (seit 14.12.2026, vorher Karte auf dem Rechner),
// im Browser (ohne App-Wecker). Uhr wird im Test vorgespult.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/timer.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");
const szenarien = require("./szenarien");

const PORT = 5069;
const S1 = szenarien[0];

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 4).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await page.clock.install({ time: new Date(S1.heute) });
  await zugang.neueRechnung(context);   // runder Knopf mit Timer/Rechner gehört zum neuen Aussehen (4a, 25.12.)
  await zugang.vorbereiten(context, page, "emulator");
  await page.goto(`http://localhost:${PORT}/?emulator=1`);
  await page.clock.runFor(1000);
  await zugang.warteAufApp(page, "emulator");
  await page.setInputFiles("#backupFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(S1.backup)) });
  await page.waitForFunction(() => historyData.length > 10);
// Anzeige nach dem nächsten Takt (der Timer frischt sie alle 0,25 s auf)
  const anzeige = async () => { await page.clock.runFor(260); return page.textContent("#timer-anzeige"); };
  // Uhr anhalten: ab jetzt läuft die Zeit nur, wenn der Test sie vorspult
  const uhrAnhalten = async () => { for (const ms of [50, 300, 1500, 5000]) { try { return await page.clock.pauseAt(await page.evaluate(ms => Date.now() + ms, ms)); } catch (e) { if (ms === 5000 || !/to the past/.test(e.message)) throw e; } } };   // langsamer Rechner: mehr Vorlauf
  const knopf = t => page.locator("#timer-box button", { hasText: t });
  const fensterAuf = async () => { if (!(await page.evaluate(() => tsFensterOffen()))) await page.click("#ts-knopf"); };
  const fensterSichtbar = () => page.locator("#ts-fenster").isVisible();
  const seite = () => page.evaluate(() => ({ gemerkt: localStorage.getItem("tsSeite"), timer: !!document.querySelector("#ts-timer #timer-box") && getComputedStyle(document.getElementById("ts-timer")).display !== "none",
    rechner: getComputedStyle(document.getElementById("calc2")).display !== "none", aktiv: document.querySelector(".ts-umschalt button.aktiv").dataset.seite }));
  const knopfZeigt = () => page.evaluate(() => { const k = document.getElementById("ts-knopf"); return k.classList.contains("ts-alarm") ? "alarm" : k.classList.contains("ts-laeuft") ? "laeuft" : "aus"; });
  // wasserName/wasserKg ausgenommen: nach dem Laden eines alten Backups ergänzt die App sie kurz danach (FEHLER.md F13)
  const stand = () => page.evaluate(() => { const s = o => Array.isArray(o) ? o.map(s) : (o && typeof o === "object") ? Object.fromEntries(Object.keys(o).sort().map(k => [k, s(o[k])])) : o; return JSON.stringify(s({ data: { ...data, restbullen: null }, lagerData, historyData, lieferungen, globalCfg: { ...globalCfg, wasserName: undefined, wasserKg: undefined, kuehe2Name: undefined, kuehe2Modus: undefined } })); });

  try {
    let vorher;
    await pruefe("Timer-Karte nicht mehr auf dem Rechner; runder Knopf öffnet beim ersten Mal das Fenster auf der Seite Timer, Standard Countdown 08:00, im Browser kein Update-Hinweis", async () => {
      await page.evaluate(() => cloudSyncFertig());
      vorher = await stand();
      await uhrAnhalten();
      await page.evaluate(() => showTab("calc"));
      assert.strictEqual(await page.locator("#calc #timer-kasten").count(), 0, "Timer-Karte noch auf dem Rechner");
      assert.strictEqual(await page.locator("#calc .cat-timer").count(), 0);
      assert.strictEqual(await page.locator("#calc2 #timer-kasten").count(), 0);
      assert.strictEqual(await page.locator("#app-update").count(), 0);
      assert.strictEqual(await page.evaluate(() => localStorage.getItem("tsSeite")), null, "Testaufbau: noch nie gewählt");
      assert(!(await fensterSichtbar()));
      assert(await page.locator("#ts-knopf .ts-symbol").isVisible(), "Symbol im Knopf");
      assert.strictEqual(await knopfZeigt(), "aus");
      await page.click("#ts-knopf");
      assert(await fensterSichtbar());
      const sw = await seite();
      assert.deepStrictEqual(sw, { gemerkt: null, timer: true, rechner: false, aktiv: "timer" }, JSON.stringify(sw));
      assert(await page.locator("#ts-fenster #timer-box").isVisible());
      assert.strictEqual(await anzeige(), "08:00");
      // Fenster für den Timer niedriger als 75 % (nur so hoch wie nötig)
      const h = await page.evaluate(() => document.getElementById("ts-fenster").getBoundingClientRect().height / innerHeight);
      assert(h < 0.75, "Fensterhöhe " + h);
    });

    await pruefe("Umschalten: 🔢 Rechner zeigt den Taschenrechner (rechnet), ⏱ Timer wieder den Timer; Wahl wird gemerkt", async () => {
      await page.click(".ts-umschalt button[data-seite='rechner']");
      assert.deepStrictEqual(await seite(), { gemerkt: "rechner", timer: false, rechner: true, aktiv: "rechner" });
      for (const t of ["C", "7", "*", "6", "="]) await page.click(`#ts-fenster #calc2 button[onclick="press('${t}')"]`);
      assert.strictEqual((await page.textContent("#disp")).trim(), "42");
      assert(!(await page.locator("#timer-box").isVisible()));
      await page.click("#ts-fenster .ts-zu");
      assert(!(await fensterSichtbar()));
      await page.click("#ts-knopf");
      assert.deepStrictEqual(await seite(), { gemerkt: "rechner", timer: false, rechner: true, aktiv: "rechner" }, "zuletzt gewählte Seite");
      await page.click(".ts-umschalt button[data-seite='timer']");
      assert.deepStrictEqual(await seite(), { gemerkt: "timer", timer: true, rechner: false, aktiv: "timer" });
      assert(await page.locator("#timer-box").isVisible());
      // showTab('calc2') (alter Weg) öffnet das Fenster auf der Seite Rechner
      await page.click("#ts-fenster .ts-zu");
      await page.evaluate(() => showTab("calc2"));
      assert.strictEqual((await seite()).aktiv, "rechner");
      assert(await page.locator("#ts-fenster #calc2 .calc-box").isVisible());
      await page.click("#ts-fenster .ts-zu");
      await page.evaluate(() => showTab("calc"));
      await page.click("#ts-knopf"); await page.click(".ts-umschalt button[data-seite='timer']");
      assert(await page.locator("#timer-box").isVisible());
    });

    await pruefe("Zeit einstellen: 2 Min 30 Sek, +1 Min → 03:30", async () => {
      await page.fill("#timer-min", "2"); await page.dispatchEvent("#timer-min", "change");
      await page.fill("#timer-sek", "30"); await page.dispatchEvent("#timer-sek", "change");
      assert.strictEqual(await anzeige(), "02:30");
      await knopf("+1 Min").click();
      assert.strictEqual(await anzeige(), "03:30");
    });

    await pruefe("− Minuten (Paket 16b): −1 / −5 / −10 Min, nie unter 0, danach + wieder normal", async () => {
      await knopf("−1 Min").click();
      assert.strictEqual(await anzeige(), "02:30");
      await knopf("+10 Min").click();
      assert.strictEqual(await anzeige(), "12:30");
      await knopf("−10 Min").click();
      assert.strictEqual(await anzeige(), "02:30");
      await knopf("−5 Min").click();
      assert.strictEqual(await anzeige(), "00:00");
      assert.strictEqual(await page.evaluate(() => timer.dauer), 0);
      await knopf("−1 Min").click();
      assert.strictEqual(await anzeige(), "00:00");
      await knopf("Start").click();   // bei 0 startet nichts
      assert.strictEqual(await page.evaluate(() => timer.laeuft), false);
      // zurück auf 03:30 für die weiteren Schritte
      await knopf("+1 Min").click(); await knopf("+1 Min").click(); await knopf("+1 Min").click();
      await page.fill("#timer-sek", "30"); await page.dispatchEvent("#timer-sek", "change");
      assert.strictEqual(await anzeige(), "03:30");
    });

    await pruefe("Start → läuft rückwärts; Pause hält an; Weiter läuft weiter", async () => {
      await knopf("Start").click();
      await page.clock.runFor(10000);
      assert.strictEqual(await anzeige(), "03:20");
      assert.strictEqual(await knopfZeigt(), "laeuft", "Knopf zeigt „läuft“");
      await knopf("Pause").click();
      await page.clock.runFor(30000);
      assert.strictEqual(await anzeige(), "03:20");
      assert.strictEqual(await knopfZeigt(), "aus", "Pause: kein Punkt");
      await knopf("Weiter").click();
      await page.clock.runFor(5000);
      assert.strictEqual(await anzeige(), "03:15");
    });

    await pruefe("Zeit um → roter Alarm „Zeit ist um!“, Anzeige 00:00; „Alarm aus“ setzt auf die eingestellte Zeit zurück", async () => {
      await page.clock.runFor(200000);
      assert(await page.locator(".timer-alarm").isVisible());
      assert.strictEqual(await anzeige(), "00:00");
      // bisheriger Knopf im Timer-Feld (liegt evtl. unter dem neuen Feld in der Mitte) – direkt auslösen
      await page.locator(".timer-alarm button").dispatchEvent("click");
      assert.strictEqual(await page.locator("#timer-alarm-mitte").count(), 0, "Feld in der Mitte weg");
      assert.strictEqual(await page.locator(".timer-alarm").count(), 0);
      assert.strictEqual(await anzeige(), "03:30");
    });

    await pruefe("Alarm-Knopf mitten im Bildschirm: auch ganz oben gescrollt sichtbar, gleicher Aus-Knopf, verschwindet bei Alarm aus (auch auf anderem Weg); Handybild", async () => {
      const mitte = page.locator("#timer-alarm-mitte");
      const imBild = async () => page.evaluate(() => { const b = document.querySelector("#timer-alarm-mitte button"); if (!b) return null; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { drin: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, oben: document.elementFromPoint(x, y) === b, mitteY: Math.abs(y - innerHeight / 2) < innerHeight * 0.25 }; });
      assert.strictEqual(await mitte.count(), 0, "ohne Alarm kein Feld");
      await page.setViewportSize({ width: 375, height: 812 });
      await knopf("Start").click();
      // Fenster schließen: Timer läuft weiter, Knopf zeigt es, Alarm kommt trotzdem (Knopf in der Mitte)
      await page.click("#ts-fenster .ts-zu");
      assert(!(await fensterSichtbar()));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.clock.runFor(100000);
      assert.strictEqual(await page.evaluate(() => timer.laeuft), true, "läuft bei geschlossenem Fenster weiter");
      assert.strictEqual(await knopfZeigt(), "laeuft");
      assert(await page.locator("#ts-knopf").isVisible());
      await page.clock.runFor(120000);
      assert.strictEqual(await page.evaluate(() => window.scrollY), 0, "ganz oben");
      assert(!(await fensterSichtbar()), "Testaufbau: Fenster zu");
      assert.strictEqual(await page.evaluate(() => timer.alarm), true, "Alarm bei geschlossenem Fenster");
      assert.strictEqual(await knopfZeigt(), "alarm");
      assert(!(await page.locator(".timer-alarm").isVisible()), "Testaufbau: Alarm im Timer-Feld ist nicht zu sehen");
      const lage = await imBild();
      assert(lage && lage.drin && lage.oben && lage.mitteY, "Knopf nicht mitten im Bildschirm: " + JSON.stringify(lage));
      assert((await mitte.textContent()).includes("Alarm aus"));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "breiter als der Bildschirm");
      require("fs").mkdirSync(path.join(__dirname, ".tmp", "design"), { recursive: true });
      await page.screenshot({ path: path.join(__dirname, ".tmp", "design", "alarm-mitte.png") });
      await page.locator("#timer-alarm-mitte button").click();
      assert.strictEqual(await page.evaluate(() => timer.alarm), false, "Alarm aus");
      assert.strictEqual(await mitte.count(), 0, "Feld weg");
      assert.strictEqual(await page.locator(".timer-alarm").count(), 0);
      assert.strictEqual(await anzeige(), "03:30");
      assert.strictEqual(await knopfZeigt(), "aus");
      // auch auf einem anderen Reiter (Fressmenge) kommt der Alarm in der Mitte
      await page.evaluate(() => { timer.dauer = 3; timer.rest = 3; timerStart(); showTab("history"); });
      await page.clock.runFor(4000);
      assert.strictEqual(await mitte.count(), 1, "Alarm-Feld auf anderem Reiter");
      assert(await page.locator("#timer-alarm-mitte button").isVisible());
      await page.locator("#timer-alarm-mitte button").click();
      await page.evaluate(() => { timer.dauer = 210; timer.rest = 210; timerMerken(); timerNeuZeichnen(); showTab("calc"); });
      await fensterAuf();
      assert.strictEqual(await anzeige(), "03:30");
      // anderer Weg: Zurücksetzen bzw. Alarm-Zustand von außen beendet → Feld verschwindet ebenfalls
      await knopf("Start").click(); await page.clock.runFor(220000);
      assert.strictEqual(await mitte.count(), 1);
      await page.evaluate(() => timerZurueck());
      assert.strictEqual(await mitte.count(), 0, "nach Zurücksetzen weg");
      await knopf("Start").click(); await page.clock.runFor(220000);
      assert.strictEqual(await mitte.count(), 1);
      await page.evaluate(() => { timer.alarm = false; });   // z. B. von anderer Stelle beendet
      await page.clock.runFor(300);
      assert.strictEqual(await mitte.count(), 0, "Feld folgt timer.alarm");
      await page.evaluate(() => timerAlarmAus());
      await page.setViewportSize({ width: 1280, height: 720 });
    });

    await pruefe("Zurücksetzen während es läuft", async () => {
      await knopf("Start").click();
      await page.clock.runFor(7000);
      await knopf("Zurücksetzen").click();
      assert.strictEqual(await anzeige(), "03:30");
      await page.clock.runFor(300000);
      assert.strictEqual(await page.locator(".timer-alarm").count(), 0, "Alarm nach Zurücksetzen");
    });

    await pruefe("Stoppuhr: zählt vorwärts, Pause, Zurücksetzen; kein Alarm", async () => {
      await knopf("Stoppuhr").click();
      assert.strictEqual(await anzeige(), "00:00");
      await knopf("Start").click();
      await page.clock.runFor(65000);
      assert.strictEqual(await anzeige(), "01:05");
      await knopf("Pause").click();
      await page.clock.runFor(10000);
      assert.strictEqual(await anzeige(), "01:05");
      await knopf("Zurücksetzen").click();
      assert.strictEqual(await anzeige(), "00:00");
      assert.strictEqual(await page.locator(".timer-alarm").count(), 0);
    });

    await pruefe("Wechsel Countdown/Stoppuhr während es läuft → Hinweis, kein Wechsel", async () => {
      await knopf("Start").click();
      await knopf("Countdown").click();
      assert(meldungen.some(m => m.includes("zuerst den laufenden Timer anhalten")));
      assert.strictEqual(await page.evaluate(() => timer.modus), "stoppuhr");
      await knopf("Zurücksetzen").click();
      await knopf("Countdown").click();
    });

    await pruefe("Läuft weiter, während man andere Gruppen aufklappt/eingibt (Rechner wird neu gezeichnet)", async () => {
      await knopf("Start").click();
      await page.clock.runFor(4000);
      await page.evaluate(() => { data.kuehe.collapsed = !data.kuehe.collapsed; buildCalc(); data.kuehe.collapsed = !data.kuehe.collapsed; buildCalc(); });
      await page.clock.runFor(1000);
      assert.strictEqual(await anzeige(), "03:25");
    });

    await pruefe("Nach dem Neuladen läuft er richtig weiter (Uhrzeit-basiert)", async () => {
      await page.clock.resume();
      await page.reload();
      await zugang.warteAufApp(page, "emulator", true);
      await uhrAnhalten();
      await page.evaluate(() => showTab("calc"));
      assert.strictEqual(await page.evaluate(() => timer.laeuft), true);
      assert.strictEqual(await page.locator("#calc #timer-kasten").count(), 0);
      assert.strictEqual(await knopfZeigt(), "laeuft", "Knopf zeigt nach dem Neuladen „läuft“");
      // vor dem Neuladen: 03:25 übrig; Neuladen dauert ein paar echte Sekunden
      const t = await anzeige();
      assert(/^03:(0d|1d|2[0-5])$/.test(t), "Anzeige " + t);
      await page.click("#ts-knopf");
      assert.strictEqual((await seite()).aktiv, "timer", "gemerkte Seite Timer nach dem Neuladen");
      await knopf("Zurücksetzen").click();
      // Wahl „Rechner“ bleibt nach dem Neuladen
      await page.click(".ts-umschalt button[data-seite='rechner']");
      await page.clock.resume();
      await page.reload();
      await zugang.warteAufApp(page, "emulator", true);
      await uhrAnhalten();
      await page.evaluate(() => showTab("calc"));
      await page.click("#ts-knopf");
      assert.deepStrictEqual(await seite(), { gemerkt: "rechner", timer: false, rechner: true, aktiv: "rechner" }, "gemerkte Seite Rechner nach dem Neuladen");
      await page.click(".ts-umschalt button[data-seite='timer']");
    });

    await pruefe("Fenster schließen (✕, Zurück-Taste) und wieder öffnen: Timer-Seite wie zuvor", async () => {
      await page.click("#ts-fenster .ts-zu");
      assert(!(await page.locator("#timer-box").isVisible()));
      await page.click("#ts-knopf");
      assert(await page.locator("#timer-box").isVisible());
      assert.strictEqual(await page.evaluate(() => zurueckTaste()), true);
      assert(!(await fensterSichtbar()));
      await page.click("#ts-knopf");
      assert(await page.locator("#timer-box").isVisible());
    });

    await pruefe("Pille (Fritz 17.12.): läuft mit der Restzeit leer, neben dem Knopf nur solange der Timer läuft, Antippen öffnet den Timer", async () => {
      await page.evaluate(() => { tsFensterZu(); timer.modus = "countdown"; timer.dauer = 400; timer.rest = 100; timer.alarm = false;
        timer.laeuft = true; timer.ende = Date.now() + 100000; timerMerken(); timerNeuZeichnen(); });
      await page.waitForTimeout(400);
      assert(await page.locator("#ts-pille").isVisible(), "Pille neben dem Knopf fehlt");
      const r = await page.evaluate(() => { const p = document.getElementById("ts-pille"), f = p.querySelector(".timer-pille-fuell");
        return { anteil: f.getBoundingClientRect().width / p.getBoundingClientRect().width, zeit: p.textContent.trim(), knapp: f.classList.contains("knapp") }; });
      assert(Math.abs(r.anteil - 0.25) < 0.03 && /^01:(39|40)$/.test(r.zeit) && !r.knapp, JSON.stringify(r));
      await page.click("#ts-pille");
      assert(await fensterSichtbar() && await page.evaluate(() => tsSeite()) === "timer", "Pille öffnet nicht den Timer");
      const w = await page.evaluate(() => { const f = document.getElementById("timer-pille-fuell"); return f.getBoundingClientRect().width / f.parentElement.getBoundingClientRect().width; });
      assert(Math.abs(w - 0.25) < 0.03, "Pille im Fenster: " + w);
      await page.evaluate(() => { timer.ende = Date.now() + 30000; timerTakt(); });
      assert(await page.evaluate(() => document.getElementById("timer-pille-fuell").classList.contains("ende")), "unter 10 % nicht rot");
      await page.evaluate(() => { timerZurueck(); tsFensterZu(); });
      assert(!(await page.locator("#ts-pille").isVisible()), "Pille bleibt nach Zurücksetzen");
    });

    await pruefe("Ton (Fritz 21.12.: Tablet rauscht/knackt): Tonausgang ruht, solange der Timer läuft; an nur beim Piepen, danach wieder ruhend", async () => {
      const r = await page.evaluate(async () => {
        const alt = timerTon, z = [];
        const fake = { state: "suspended", currentTime: 0, destination: {},
          resume() { this.state = "running"; return Promise.resolve(); }, suspend() { this.state = "suspended"; return Promise.resolve(); },
          createOscillator() { return { frequency: {}, connect() {}, start() {}, stop() {} }; }, createGain() { return { gain: {}, connect() {} }; } };
        timerTon = fake; const warte = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };   // Uhr ist im Test angehalten (page.clock) → nur Mikroaufgaben abwarten
        timerTonVorbereiten(); await warte(); z.push(fake.state);           // Start gedrückt
        fake.state = "running"; timerTonVorbereiten(); await warte(); z.push(fake.state);   // läuft schon → ruhen
        timerAlarmAn(); await warte(); z.push(fake.state);                  // Alarm → Ton an
        timerAlarmAus(); await warte(); z.push(fake.state);                 // aus → ruhen
        timerTon = alt; return z;
      });
      assert.deepStrictEqual(r, ["suspended", "suspended", "running", "suspended"]);
    });

    await pruefe("Timer ändert keine Daten (Rationen, Lager, History, Lieferungen, Einstellungen)", async () => {
      const jetzt = await stand();
      if (jetzt !== vorher) { const v = JSON.parse(vorher), n = JSON.parse(jetzt); const unt = [];
        const vgl = (a, b, p) => { if (JSON.stringify(a) === JSON.stringify(b)) return; if (a && b && typeof a === "object" && typeof b === "object") { new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => vgl(a[k], b[k], p + "." + k)); } else unt.push(p + ": " + JSON.stringify(a) + " → " + JSON.stringify(b)); };
        vgl(v, n, ""); throw new Error("Daten geändert: " + unt.slice(0, 5).join(" | ")); }
    });

    await pruefe("Update-Hinweis nur in alter App (Kennzeichen FutterrechnerApp/1.2), nicht in 1.3", async () => {
      assert.strictEqual(await page.evaluate(() => appVersionAlt()), false);
      const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 15) FutterrechnerApp/1.2" });
      const p = await ctx.newPage();
      await p.goto(`http://localhost:${PORT}/?emulator=1`);
      assert.strictEqual(await p.evaluate(() => appVersionAlt()), true);
      await ctx.close();
      const ctx2 = await browser.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 15) FutterrechnerApp/1.3" });
      const p2 = await ctx2.newPage();
      await p2.goto(`http://localhost:${PORT}/?emulator=1`);
      assert.strictEqual(await p2.evaluate(() => appVersionAlt()), false);
      await ctx2.close();
    });

    await pruefe("Keine Seitenfehler", async () => {
      assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []);
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nTIMER-TEST ROT (${fehler} Fehler)` : "\nTIMER-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
