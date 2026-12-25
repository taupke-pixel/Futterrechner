// Test Paket 5 (Fritz 25.12.2026): Start ohne Internet, Anzeige, Update von selbst und nie mitten in einer Eingabe.
// Eigener kleiner Webserver, der ausfallen, hängen oder eine neue Fassung ausliefern kann (ohne Browser-Zwischenspeicher: „no-store“,
// d. h. was ohne Server noch geht, kommt wirklich aus der Ablage von sw.js).
// Start: powershell -File tests\emulator.ps1 "node tests/offline.js"
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { execSync } = require("child_process");
const { chromium } = require("playwright");
const zugang = require("./zugang");

const PORT = 5079;
const PORTS = { fs: "8080", auth: "9099" };
const WURZEL = path.join(__dirname, "..");
const DATENBANK = new RegExp(`:(${PORTS.fs}|${PORTS.auth})/`);
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const NEU = fs.readFileSync(path.join(WURZEL, "index.html"), "utf8");
const JETZIGE_APP = execSync("git show 9310ae2:index.html", { cwd: WURZEL, maxBuffer: 64 << 20 }).toString().split("80" + "80").join(PORTS.fs).split("90" + "99").join(PORTS.auth);

const server = { seite: NEU, stand: new Date(Date.now() - 86400000), zustand: "an", sw: null, seiten: 0 };
const web = http.createServer((q, a) => {
  if (server.zustand === "haengt") return;                     // nimmt an, antwortet nie (WLAN ohne Internet)
  if (server.zustand === "aus") { q.socket.destroy(); return; }
  let p = new URL(q.url, "http://x").pathname.replace(/^\/(app|test)\//, "/"); if (p === "/") p = "/index.html";
  const kopf = { "Content-Type": TYP[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" };
  if (p === "/index.html") { if (q.method === "GET") server.seiten++; a.writeHead(200, { ...kopf, "Last-Modified": server.stand.toUTCString() }); return a.end(q.method === "HEAD" ? undefined : server.seite); }
  if (p === "/sw.js" && server.sw) { a.writeHead(200, kopf); return a.end(server.sw); }
  fs.readFile(path.join(WURZEL, p), (e, i) => { a.writeHead(e ? 404 : 200, kopf); a.end(e ? "" : i); });
});

async function main() {
  await new Promise(f => web.listen(PORT, f));
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    const t = Date.now();
    try { server.zustand = "an"; await fn(); console.log(`✔ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 8).join("\n   ")); }
  };
  const geraet = async (ordner = "app", vorher) => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 } });
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 404, body: "{}" }));
    const page = await context.newPage(), meldungen = [];
    page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
    page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
    await zugang.vorbereiten(context, page, "emulator");
    if (vorher) await vorher(context);
    await page.goto(`http://localhost:${PORT}/${ordner}/?emulator=1&sw=1`);
    return { context, page, meldungen };
  };
  const bis = (p, fn, arg, ms = 45000) => p.waitForFunction(fn, arg, { timeout: ms });
  const bereit = p => bis(p, () => typeof cloud !== "undefined" && cloud.aktiv && !document.documentElement.classList.contains("laedt") && document.querySelector("#calc .category"));
  const wirdStatus = (p, muster) => bis(p, m => new RegExp(m).test(document.getElementById("sync-status").textContent), muster, 15000).catch(async () => { throw new Error("Anzeige: „" + await status(p) + "“ statt " + muster); });
  const status = p => p.evaluate(() => document.getElementById("sync-status").textContent);
  const warteAuf = async (p, fn, ms = 60000) => { const t = Date.now(); while (!await p.evaluate(fn)) { if (Date.now() - t > ms) throw new Error("Zeit abgelaufen: " + String(fn).slice(0, 120)); await p.waitForTimeout(200); } };
  const abgelegt = p => warteAuf(p, async () => { const n = (await caches.keys()).filter(x => x.includes("|" + location.pathname + "|")); if (!n.length || !navigator.serviceWorker.controller) return false; return (await (await caches.open(n[0])).keys()).length >= 14; });
  const netzWeg = async g => { server.zustand = "aus"; await g.context.setOffline(true); };
  const netzDa = async g => { server.zustand = "an"; await g.context.setOffline(false); };

  try {
    const A = await geraet();
    await zugang.warteAufApp(A.page, "emulator"); await bereit(A.page);
    const betrieb = await A.page.evaluate(() => betriebId);
    await A.page.evaluate(() => { const i = data.kuehe.items; i[0].name = "Mais"; i[0].kg = 20; i.find(x => x.type === "agf").kg = 2; data.kuehe.anz = 100; data.kuehe.collapsed = false; save(); buildCalc(); });
    await A.page.evaluate(() => cloudSyncFertig());

    await pruefe("Nach dem ersten Öffnen liegen Seite und alle Bibliotheken auf dem Gerät, Einladungs-Links nicht", async () => {
      await abgelegt(A.page);
      const l = await A.page.evaluate(async () => { const n = await caches.keys(); return { n, u: (await (await caches.open(n[0])).keys()).map(x => x.url) }; });
      assert.deepStrictEqual(l.n, ["futterrechner|/app/|1"]);
      for (const x of ["firebase-app.js", "firebase-auth.js", "firebase-firestore.js", "qrcode.min.js", "chart.umd.min.js", "pdf.min.js", "pdf.worker.min.js", "agb.html", "datenschutz.html", "/app/"]) assert(l.u.some(u => u.endsWith(x)), x + " fehlt");
      assert(!l.u.some(u => u.includes("?")), l.u.join(" "));
      assert.strictEqual(await status(A.page), "☁️ gespeichert");
    });

    await pruefe("Ohne Internet öffnen: App startet mit den Daten, rechnet, speichert; Anzeige „offline · Stand …“ und „Eingaben warten“", async () => {
      await netzWeg(A);
      await A.page.reload(); await bereit(A.page);
      await wirdStatus(A.page, "^📴 offline · Stand [0-9:]{5} Uhr$");
      await A.page.evaluate(() => { data.kuehe.anz = 90; save(); buildCalc(); saveHistory("kuehe"); showTab("history"); showTab("calc2"); showTab("settings"); showTab("calc"); });
      await A.page.waitForTimeout(800);
      await wirdStatus(A.page, "^📴 offline · Stand [0-9:]{5} Uhr · Eingaben warten$");
      await A.page.reload(); await bereit(A.page); await A.page.waitForTimeout(500);
      assert.deepStrictEqual(await A.page.evaluate(() => [data.kuehe.anz, historyData.length, historyData[0].tiere]), [90, 1, 90]);
      await wirdStatus(A.page, "Eingaben warten$");
    });

    let B;
    await pruefe("Wieder Internet: „wird abgeglichen“ → „gespeichert“, zweites Gerät bekommt alles genau einmal", async () => {
      await netzDa(A);
      await bis(A.page, () => document.getElementById("sync-status").textContent === "☁️ gespeichert", null, 60000);
      B = await geraet();
      const uid = await zugang.warteAufUid(B.page);
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Gerät B");
      await B.page.reload(); await bereit(B.page); await abgelegt(B.page);
      assert.deepStrictEqual(await B.page.evaluate(() => [data.kuehe.anz, historyData.length, lagerData.agf.bestand]), await A.page.evaluate(() => [90, 1, lagerData.agf.bestand]));
    });

    await pruefe("WLAN da, aber kein Internet (alles hängt): Zahlen sofort sichtbar, nach höchstens 12 s benutzbar", async () => {
      server.zustand = "haengt"; const halten = () => { }; await A.context.route(DATENBANK, halten);
      const t = Date.now();
      await A.page.reload({ waitUntil: "commit" });
      await bis(A.page, () => document.querySelector("#calc .category") && document.getElementById("calc").innerText.includes("Mais"), null, 9000);
      const zahlen = Date.now() - t; await bereit(A.page); const benutzbar = Date.now() - t;
      console.log(`   Zahlen da nach ${(zahlen / 1000).toFixed(1)} s, benutzbar nach ${(benutzbar / 1000).toFixed(1)} s`);
      await wirdStatus(A.page, "^📴 offline · Stand");
      server.zustand = "an"; await A.context.unroute(DATENBANK, halten);
      assert(benutzbar < 12000, benutzbar + " ms");
      await A.page.reload(); await bereit(A.page);
      await bis(A.page, () => document.getElementById("sync-status").textContent === "☁️ gespeichert", null, 30000);
    });

    await pruefe("Während des Ladens kann nichts eingetippt werden, das danach verloren ginge", async () => {
      const halten = r => setTimeout(() => r.continue().catch(() => { }), 2500); await A.context.route(DATENBANK, halten);
      await A.page.reload({ waitUntil: "commit" });
      await bis(A.page, () => document.documentElement.classList.contains("laedt") && document.querySelector("#calc .category input"));
      assert.strictEqual(await A.page.evaluate(() => getComputedStyle(document.getElementById("calc")).pointerEvents), "none");
      await A.context.unroute(DATENBANK, halten); await bereit(A.page);
      assert.strictEqual(await A.page.evaluate(() => getComputedStyle(document.getElementById("calc")).pointerEvents), "auto");
    });

    await pruefe("E-Mail-Dienst und QR-Bibliothek nicht erreichbar: die App startet trotzdem", async () => {
      const g = await geraet("app", c => c.route(/emailjs|qrcode/, r => r.abort()));
      const uid = await zugang.warteAufUid(g.page);
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Gerät C");
      await g.page.reload(); await bereit(g.page);
      assert.deepStrictEqual(g.meldungen, []); await g.context.close();
    });

    await pruefe("Neue Fassung: beim Öffnen mit Internet sofort da, danach auch ohne Internet", async () => {
      server.seite = NEU.replace("<title>Futterrechner</title>", "<title>Futterrechner 2</title>"); server.stand = new Date(Date.now() - 3600000);
      await A.page.reload(); await bereit(A.page); assert.strictEqual(await A.page.title(), "Futterrechner 2");
      await A.page.waitForTimeout(1500); await netzWeg(A); await A.page.reload(); await bereit(A.page);
      assert.strictEqual(await A.page.title(), "Futterrechner 2"); await netzDa(A);
      await A.page.reload(); await bereit(A.page); await bis(A.page, () => document.getElementById("sync-status").textContent === "☁️ gespeichert");
    });

    await pruefe("Neue Fassung bei offener App: nie mitten in einer Eingabe, danach von selbst; Reiter und halb eingetragene Lieferung bleiben", async () => {
      server.seite = NEU.replace("<title>Futterrechner</title>", "<title>Futterrechner 3</title>"); server.stand = new Date(Date.now() - 60000);
      await A.page.evaluate(() => { showTab("history"); UPDATE_RUHE = 1000; });
      await A.page.fill("#liefer-menge", "1250"); await A.page.focus("#liefer-menge");
      assert.strictEqual(await A.page.evaluate(async () => { await fassungPruefen(); return fassungNeu; }), true);
      await A.page.waitForTimeout(33000);
      assert.strictEqual(await A.page.title(), "Futterrechner 2", "mitten in der Eingabe neu geladen");
      await A.page.evaluate(() => document.activeElement.blur());
      await bis(A.page, () => document.title === "Futterrechner 3", null, 45000); await bereit(A.page);
      await bis(A.page, () => document.getElementById("liefer-menge").value === "1250" && !document.getElementById("history").classList.contains("hidden"), null, 5000);
    });

    await pruefe("Halbe oder fremde Antwort (Abbruch, Anmeldeseite) wird nicht abgelegt", async () => {
      const gut = server.seite; server.seite = "<html><body>Bitte im WLAN anmelden</body></html>";
      await A.page.goto(`http://localhost:${PORT}/app/?emulator=1&sw=1`); await A.page.waitForTimeout(800);
      server.seite = gut; await netzWeg(A); await A.page.goto(`http://localhost:${PORT}/app/?emulator=1&sw=1`); await bereit(A.page);
      assert.strictEqual(await A.page.title(), "Futterrechner 3"); await netzDa(A);
    });

    await pruefe("Zwei Fassungen unter derselben Internet-Adresse stören sich nicht; Notfall-Abschaltung räumt nur die eigene Ablage weg", async () => {
      const T = await A.context.newPage(); T.on("dialog", d => d.accept());
      await T.goto(`http://localhost:${PORT}/test/?emulator=1&sw=1`); await bereit(T); await abgelegt(T);
      assert.deepStrictEqual((await T.evaluate(() => caches.keys())).sort(), ["futterrechner|/app/|1", "futterrechner|/test/|1"]);
      server.sw = fs.readFileSync(path.join(WURZEL, "werkzeuge", "sw-abschalten.js"), "utf8");
      await T.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
      await warteAuf(T, async () => (await caches.keys()).join() === "futterrechner|/app/|1", 20000);
      server.sw = null; await T.close();
    });

    await pruefe("Zurück nach 10 Tagen ohne Internet: „Stand“ zeigt den Tag", async () => {
      await A.page.goto(`http://localhost:${PORT}/app/?emulator=1&sw=1`); await bereit(A.page); await bis(A.page, () => document.getElementById("sync-status").textContent === "☁️ gespeichert"); await abgelegt(A.page);
      await netzWeg(A); await A.page.reload(); await bereit(A.page);
      const t = await A.page.evaluate(() => { localStorage.setItem("standVon", String(new Date(2026, 11, 15, 7, 5).getTime())); zeigeSyncStatus(); return document.getElementById("sync-status").textContent; });
      assert.strictEqual(t, "📴 offline · Stand 15.12. 07:05 Uhr"); await netzDa(A);
    });

    // ---- Update von der jetzigen richtigen App (main), auch mit offline gemachten Eingaben ----
    await pruefe("Update von der jetzigen App: ohne Neuinstallation, Zugang/Einstellungen/Daten und offline Eingetragenes bleiben, danach ohne Internet benutzbar", async () => {
      server.seite = JETZIGE_APP; server.stand = new Date(Date.now() - 86400000);
      const g = await geraet(); await zugang.warteAufApp(g.page, "emulator"); await bis(g.page, () => cloud.aktiv);
      await g.page.evaluate(() => { data.kuehe.anz = 64; data.kuehe.items[0].name = "Gras"; data.kuehe.items[0].kg = 31; globalCfg.agfName = "Mein AGF"; lagerData.agf.orange = 9; save(); saveGlobal(); saveLagerStorage(); saveHistory("kuehe"); });
      await g.page.evaluate(() => cloudSyncFertig()); await bis(g.page, () => !cloud.schreibtGerade && !Object.keys(cloud.offen).length); await g.page.waitForTimeout(600);   // die jetzige App verliert sonst eine Eingabe, die genau in den laufenden Abgleich fällt (Paket 1 behebt das)
      await g.context.setOffline(true);
      await g.page.evaluate(() => { data.faersen.anz = 33; data.faersen.items[0].kg = 5; save(); saveHistory("faersen"); }); await g.page.waitForTimeout(1000);
      const lesen = () => g.page.evaluate(() => JSON.stringify([betriebId, geraeteUid, data.kuehe.anz, data.kuehe.items[0], data.faersen.anz, globalCfg.agfName, lagerData.agf.orange, lagerData.agf.bestand, historyData.length]));
      const vorher = await lesen(); assert(vorher.includes('"kg":31},33,"Mein AGF",9,') && vorher.endsWith(",2]"), "alte App: " + vorher); await g.page.goto("about:blank");
      server.seite = NEU; server.stand = new Date(); await g.context.setOffline(false);
      await g.page.goto(`http://localhost:${PORT}/app/?emulator=1&sw=1`); await bereit(g.page);
      await bis(g.page, () => document.getElementById("sync-status").textContent === "☁️ gespeichert", null, 60000);
      { const n = await lesen(); assert(n === vorher, "vorher " + vorher + " · nachher " + n); }
      assert.strictEqual(await g.page.evaluate(() => fmAn()), false, "Fressmenge muss nach dem Update aus sein");
      await abgelegt(g.page); await netzWeg(g); await g.page.reload(); await bereit(g.page);
      assert.strictEqual(await lesen(), vorher);
      await netzDa(g); await g.context.close();
    });

    await pruefe("Keine Seitenfehler", async () => { const f = [...A.meldungen, ...B.meldungen].filter(m => m.startsWith("SEITENFEHLER")); assert.deepStrictEqual(f, []); });
  } finally { await browser.close(); web.closeAllConnections(); web.close(); }
  console.log(fehler ? `\nOFFLINE-TEST ROT (${fehler} Fehler)` : "\nOFFLINE-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
