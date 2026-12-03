// Test Freigabe Fritz 03.12.2026 (abends):
// (a) Futterwerte: es gilt der Eintrag mit dem neuesten „ab“ (nicht der zuletzt gespeicherte). Fehlerfall: Mais 3× ab 05.11.,
//     dahinter 1× ab 08.10. (älteres Trockensteher-PDF) → es wurde mit dem 08.10.-Mais gerechnet.
// (b) Futtermittel-Dialog: TS geändert → einmal fragen, ob NEL/XP/nXP umgerechnet werden; bestätigte Werte werden gespeichert.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-neuester.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5101;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 6).join("\n   ")); }
  };
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true });
  await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ daily: { time: [], temperature_2m_max: [], relative_humidity_2m_mean: [], precipitation_sum: [] } }) }));
  const page = await context.newPage();
  const meldungen = [];
  page.on("dialog", d => { meldungen.push(d.message()); d.accept(); });
  page.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, page, "emulator");
  const nah = (a, b, tol, was) => assert(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
  const MAIS_NOV = { ab: "2026-11-05", ts: 34.83, nel: 2.4, rp: 25, nxp: 45, rnb: -3, ca: 0.6, p: 0.8, preis: 48, quelle: "nov.pdf" };
  const MAIS_OKT = { ab: "2026-10-08", ts: 30, nel: 2.0, rp: 20, nxp: 40, rnb: -2, ca: 0.5, p: 0.7, preis: 40, quelle: "trocken-okt.pdf" };

  try {
    await page.goto(`http://localhost:${PORT}/?emulator=1`);
    await zugang.warteAufApp(page, "emulator");
    await page.evaluate(({ nov, okt }) => {
      fmCfg.an = true; fmZu.futtermittel = false;
      fmCfg.komponenten = {
        Mais: [{ ...nov, ts: 34.5 }, { ...nov, ts: 34.7 }, { ...nov }, { ...okt }],
        agf: [{ ab: "2026-11-05", ts: 89, nel: 6.9, rp: 287, nxp: 202, rnb: 14, ca: 21, p: 8, preis: 370, quelle: "nov.pdf" }]
      };
      const k = data.kuehe.items; k.forEach(i => i.kg = 0); k[0].name = "Mais"; k[0].kg = 30;
      k.find(i => i.type === "agf").kg = 3;
      fmSpeichern(); showTab("fressmenge"); fmBauen();
    }, { nov: MAIS_NOV, okt: MAIS_OKT });

    await pruefe("(a) fmNeuester: größtes ab gilt, bei gleichem ab der zuletzt gespeicherte, fehlendes ab = ganz alt", async () => {
      const r = await page.evaluate(() => [
        fmNeuester([{ ab: "2026-11-05", n: 1 }, { ab: "2026-11-05", n: 2 }, { ab: "2026-10-08", n: 3 }]).n,
        fmNeuester([{ n: 1 }, { ab: "2026-01-01", n: 2 }, { n: 3 }]).n,
        fmNeuester([{ n: 1 }, { n: 2 }]).n,
        fmNeuester([]), fmNeuester(null)
      ]);
      assert.deepStrictEqual(r, [2, 2, 2, null, null]);
    });

    await pruefe("(a) 05.11.-Mais vor 08.10.-Eintrag: Rechnung, Lernfaktor-Weg (alt), TS, Preis, Tabelle nutzen 05.11. (TS 34,83)", async () => {
      const r = await page.evaluate(() => ({
        tm: fmRationVon("kuehe").total.tm, tmAlt: fmRationVon("kuehe", true).total.tm,
        k: fmKomponente({ typ: "futter", name: "Mais" }).ts, kAlt: fmKomponente({ typ: "futter", name: "Mais" }, true).ts,
        ts: fmTsFutter("Mais"), tsOkt: fmTsFutter("Mais", "2026-10-20"), tsVorher: fmTsFutter("Mais", "2026-09-01"), tsNov: fmTsFutter("Mais", "2026-11-06"),
        preis: fmLetzterPreis("Mais").preis, kosten: fmKosten(fmRationVon("kuehe").komplett).euro,
        tabelle: document.querySelector("#fm-rationen .fm-futtermittel").innerText
      }));
      nah(r.tm, 30 * 0.3483 + 3 * 0.89, 1e-9, "kg TM der Ration"); nah(r.tmAlt, 30 * 0.3483 + 3 * 0.89, 1e-9, "kg TM (alt=true)");
      assert.deepStrictEqual([r.k, r.kAlt, r.ts, r.tsOkt, r.tsVorher, r.tsNov, r.preis], [34.83, 34.83, 34.83, 30, 30, 34.83, 48]);
      nah(r.kosten, 30 * 48 / 1000 + 3 * 370 / 1000, 1e-9, "Kosten");
      assert(r.tabelle.includes("Mais\t48,00\t34,8"), r.tabelle);
    });

    await pruefe("(a) Futtermittel-Dialog belegt mit dem 05.11.-Eintrag vor", async () => {
      const fragen = await page.evaluate(() => {
        const f = [], p0 = window.prompt; window.prompt = (t, v) => { f.push(t + "=" + v); return v; };
        try { fmFutterAendern("Mais"); } finally { window.prompt = p0; }
        return f;
      });
      assert(fragen[1].endsWith("=48") && fragen[2].endsWith("=34,8") && fragen[3].endsWith("=2,4"), fragen.join(" | "));
      assert.strictEqual(await page.evaluate(() => fmCfg.komponenten.Mais.length), 4, "unverändert bestätigt → kein neuer Eintrag");
    });

    let heute;
    await pruefe("(a) „Futter von Hand“ heute → gilt (neuestes ab)", async () => {
      heute = await page.evaluate(() => fmIso(new Date()));
      await page.click("#fm-hand-knopf");
      for (const [k, v] of Object.entries({ name: "Mais", fm: "30", tm: "10,5", nel: "72", rp: "750", nxp: "1350", rnb: "-90", ca: "18", p: "24", preis: "50" })) await page.fill("#fm-hand-" + k, v);
      await page.click("#fm-hand-speichern");
      const r = await page.evaluate(() => ({ n: fmCfg.komponenten.Mais.length, k: fmKomponente({ typ: "futter", name: "Mais" }), tm: fmRationVon("kuehe").total.tm }));
      assert.strictEqual(r.n, 5); assert.strictEqual(r.k.quelle, "von Hand"); assert.strictEqual(r.k.ab, heute); nah(r.k.ts, 35, 1e-9, "TS von Hand");
      nah(r.tm, 30 * 0.35 + 3 * 0.89, 1e-9, "kg TM der Ration");
    });

    await pruefe("(a) Okt-PDF erneut übernommen → angehängt, „von Hand“ bleibt gültig, Meldung „PDF-Werte sind älter“", async () => {
      meldungen.length = 0;
      await page.evaluate(() => {
        const zeile = (name, fm, tm, typ) => ({ name, werte: { fm, tm, nel: fm * 2, rp: fm * 20, nxp: fm * 40, rnb: -fm, ca: fm * 0.5, p: fm * 0.7, preis: 40 }, unsicher: [], ziel: { typ, name } });
        fmImport = { datei: "trocken-okt.pdf", bestaetigt: true, seiten: [{ datum: "2026-10-08", fehler: [], hinweise: [], zeilen: [zeile("Mais", 16, 4.8, "futter"), zeile("Stroh neu", 2, 1.8, "futter")] }] };
        fmImportUebernehmen();
      });
      const r = await page.evaluate(() => ({ n: fmCfg.komponenten.Mais.length, letzter: fmCfg.komponenten.Mais[4 + 1].ab, k: fmKomponente({ typ: "futter", name: "Mais" }), stroh: fmCfg.komponenten["Stroh neu"].length }));
      assert.strictEqual(r.n, 6, "Eintrag nicht angehängt"); assert.strictEqual(r.letzter, "2026-10-08");
      assert.strictEqual(r.k.quelle, "von Hand"); assert.strictEqual(r.k.ab, heute);
      const m = meldungen.find(x => x.includes("übernommen")) || "";
      const kurz = heute.slice(8, 10) + "." + heute.slice(5, 7) + ".";
      assert(m.includes(`Mais: PDF-Werte sind älter als die jetzigen (${kurz}) – die jetzigen bleiben.`), m);
      assert(!m.includes("Stroh"), "neues Futter darf nicht gemeldet werden: " + m);
    });

    await pruefe("(a) mehrere ältere Futter → eine Meldung mit allen", async () => {
      meldungen.length = 0;
      await page.evaluate(() => {
        const zeile = (name, typ) => ({ name, werte: { fm: 3, tm: 2.7, nel: 20, rp: 800, nxp: 600, rnb: 40, ca: 60, p: 24, preis: 360 }, unsicher: [], ziel: { typ, name } });
        fmImport = { datei: "alt.pdf", bestaetigt: true, seiten: [{ datum: "2026-09-01", fehler: [], hinweise: [], zeilen: [zeile("Mais", "futter"), zeile("AGF", "agf")] }] };
        fmImportUebernehmen();
      });
      const m = meldungen.find(x => x.includes("übernommen")) || "";
      const agf = await page.evaluate(() => globalCfg.agfName);
      assert(m.includes("Mais (") && m.includes(agf + " (05.11.)") && m.includes(": PDF-Werte sind älter als die jetzigen – die jetzigen bleiben."), m);
      assert.strictEqual(await page.evaluate(() => fmKomponente({ typ: "agf" }).ab), "2026-11-05");
    });

    // ---------- (b) TS geändert → einmal fragen ----------
    const dialog = (antworten, ok) => page.evaluate(({ antworten, ok }) => {
      const fragen = [], confirms = [], p0 = window.prompt, c0 = window.confirm, a0 = window.alert;
      window.prompt = (t, v) => { fragen.push(t + "=" + v); if (!antworten.length) return v; const a = antworten.shift(); return a === "§" ? v : a; };
      window.confirm = t => { confirms.push(t); fragen.push("CONFIRM"); return ok; };
      window.alert = () => {};
      try { fmFutterAendern("Gras"); } finally { window.prompt = p0; window.confirm = c0; window.alert = a0; }
      const l = fmCfg.komponenten.Gras;
      return { fragen, confirms, n: l.length, x: JSON.parse(JSON.stringify(fmNeuester(l))) };
    }, { antworten, ok });
    const GRAS = { ab: "2026-11-05", ts: 36.7, nel: 2.33, rp: 60, nxp: 50, rnb: 2, ca: 1.5, p: 1.1, preis: 40, quelle: "nov.pdf" };
    const grasNeu = () => page.evaluate(g => { fmCfg.komponenten.Gras = [{ ...g }]; fmSpeichern(); }, GRAS);

    await pruefe("(b) Prüffall: TS 36,7 → 34,8, „Werte so lassen“, NEL 2,33 bestätigen → gespeichert NEL 2,33", async () => {
      await grasNeu();
      const r = await dialog(["§", "§", "34,8"], false);
      assert.strictEqual(r.confirms.length, 1);
      assert(r.confirms[0].startsWith("TS geändert. NEL, XP und nXP mit der neuen TS umrechnen?") && r.confirms[0].includes("Abbrechen = Werte so lassen, wie ich sie jetzt eingebe."), r.confirms[0]);
      assert.deepStrictEqual(r.fragen.map(f => f === "CONFIRM" ? f : f.split(":").pop().split("=")[0].trim() + "=" + f.split("=").pop()),
        ["Name=Gras", "Preis in € je t=40", "Trockensubstanz in %=36,7", "CONFIRM", "Energie in MJ NEL je kg Frischmasse=2,33", "Rohprotein (XP) in g je kg Frischmasse=60", "nXP in g je kg Frischmasse=50"]);
      assert.strictEqual(r.n, 2);
      assert.deepStrictEqual([r.x.ts, r.x.nel, r.x.rp, r.x.nxp, r.x.rnb, r.x.ca, r.x.p, r.x.preis, r.x.quelle], [34.8, 2.33, 60, 50, 2, 1.5, 1.1, 40, "von Hand"]);
    });

    await pruefe("(b) OK = umrechnen: Felder mit umgerechneten Werten vorbelegt, bestätigt → umgerechnet; RNB/Ca/P umgerechnet", async () => {
      await grasNeu();
      const r = await dialog(["§", "§", "34,8"], true);
      const f = 34.8 / 36.7;
      assert(r.fragen[4].endsWith("=2,21") && r.fragen[5].endsWith("=56,9") && r.fragen[6].endsWith("=47,4"), r.fragen.join(" | "));
      nah(r.x.nel, 2.33 * f, 1e-12, "NEL"); nah(r.x.rp, 60 * f, 1e-12, "XP"); nah(r.x.nxp, 50 * f, 1e-12, "nXP");
      nah(r.x.rnb, 2 * f, 1e-12, "RNB"); nah(r.x.ca, 1.5 * f, 1e-12, "Ca"); nah(r.x.p, 1.1 * f, 1e-12, "P"); assert.strictEqual(r.x.ts, 34.8);
    });

    await pruefe("(b) OK = umrechnen, aber eigener NEL eingetippt → eigener NEL, XP/nXP umgerechnet", async () => {
      await grasNeu();
      const r = await dialog(["§", "§", "34,8", "2,4"], true);
      const f = 34.8 / 36.7;
      assert.strictEqual(r.x.nel, 2.4); nah(r.x.rp, 60 * f, 1e-12, "XP"); nah(r.x.nxp, 50 * f, 1e-12, "nXP");
    });

    await pruefe("(b) „Werte so lassen“ und eigenen XP eingetippt → XP gespeichert, Rest unverändert", async () => {
      await grasNeu();
      const r = await dialog(["§", "§", "34,8", "§", "58"], false);
      assert.deepStrictEqual([r.x.nel, r.x.rp, r.x.nxp, r.x.rnb, r.x.ca, r.x.p], [2.33, 58, 50, 2, 1.5, 1.1]);
    });

    await pruefe("(b) TS unverändert → keine Rückfrage, Verhalten wie bisher", async () => {
      await grasNeu();
      let r = await dialog(["§", "45"], true);
      assert.strictEqual(r.confirms.length, 0);
      assert.deepStrictEqual([r.n, r.x.preis, r.x.ts, r.x.nel, r.x.rp, r.x.nxp, r.x.ca], [2, 45, 36.7, 2.33, 60, 50, 1.5]);
      r = await dialog([], true);
      assert.strictEqual(r.confirms.length, 0); assert.strictEqual(r.n, 2, "alles bestätigt → kein neuer Eintrag");
    });

    await pruefe("(b) Abbrechen bei der NEL-Frage nach der Rückfrage → nichts gespeichert", async () => {
      await grasNeu();
      const r = await dialog(["§", "§", "34,8", null], false);
      assert.strictEqual(r.confirms.length, 1); assert.strictEqual(r.n, 1);
    });

    assert(!meldungen.some(m => m.startsWith("SEITENFEHLER")), meldungen.filter(m => m.startsWith("SEITENFEHLER")).join(" | "));
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.message); }
  await browser.close(); server.close();
  console.log(fehler ? `FRESSMENGE-NEUESTER ROT (${fehler})` : "FRESSMENGE-NEUESTER GRÜN");
  process.exit(fehler ? 1 : 0);
}
main();
