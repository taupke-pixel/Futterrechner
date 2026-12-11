// Test Wunsch Fritz 11.12.: „gefressen je Kuh und Tag“ geht an den Herdenmanager zurück (dort unter Zahlen → Milchleistung je Stall).
// Der Herdenmanager wird nachgebildet (Firestore-REST), nie das echte Projekt. Prüft: Werte je Stall/Bucht der Futtergruppe, Ausreißer/
// ausgelassene Tage zählen nicht, mehrere Fütterungen am Tag = Mittel, nur 31 Tage, Adresse/Format, höchstens alle 15 Minuten, Rechner unverändert.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-hm-zurueck.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5076;

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 5).join("\n   ")); }
  };
  const gesendet = [];
  const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  await context.route(/firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, route => {
    const r = route.request();
    if (r.method() === "PATCH") gesendet.push({ url: r.url(), body: JSON.parse(r.postData() || "{}") });
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ name: "x", fields: {} }) });
  });
  const T = await context.newPage();
  T.meldungen = [];
  T.on("pageerror", e => T.meldungen.push("SEITENFEHLER: " + e.message));
  await zugang.vorbereiten(context, T, "emulator");

  try {
    await T.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
    await zugang.warteAufApp(T, "emulator");
    // Gruppen, Stallzahlen und Tagesreihen nachbilden (nur für den Test – die echten Rechenfunktionen bleiben unberührt)
    await T.evaluate(() => {
      const heute = fmIso(new Date()), gestern = fmTagPlus(heute, -1), alt = fmTagPlus(heute, -40);
      fmStall = { eintraege: { s1: { id: "s1", anzahl: 34 }, b1: { id: "b1", anzahl: 10, stall: "s2" }, b2: { id: "b2", anzahl: 30, stall: "s2" }, weg: { id: "weg", anzahl: 0, entfernt: true } } };
      window.fmGruppen = () => [
        { id: "g1", art: "rest", karte: "kuehe", staelle: ["s1"] },
        { id: "g2", art: "normal", karte: "kuehe2", staelle: ["b1", "b2", "weg"] },
        { id: "g3", art: "normal", karte: "faersen", staelle: [] }];
      window.fmReihe = () => [
        { datum: heute, jeTier: 40.04, jeTierTm: 20.02 },
        { datum: gestern, jeTier: 99, jeTierTm: 50, ausreisser: true },
        { datum: fmTagPlus(heute, -2), jeTier: 30, jeTierTm: 14, ausgelassen: true },
        { datum: fmTagPlus(heute, -3), jeTier: null, jeTierTm: null },
        { datum: alt, jeTier: 35, jeTierTm: 16 }];
      window.fmOhneReihe = () => [
        { datum: heute, jeTier24: 10, jeTierTm: 4 },
        { datum: heute, jeTier24: 12, jeTierTm: null },
        { datum: gestern, jeTier24: 11, jeTierTm: null }];
    });

    await pruefe("Werte je Stall/Bucht der Futtergruppe: Ausreißer, ausgelassene, leere und alte Tage zählen nicht; mehrere Fütterungen am Tag = Mittel", async () => {
      const r = await T.evaluate(() => { const h = fmIso(new Date()); return { t: fmFressmengeTage(), h, g: fmTagPlus(h, -1) }; });
      assert.deepStrictEqual(Object.keys(r.t).sort(), [r.g, r.h].sort(), JSON.stringify(r.t));
      assert.deepStrictEqual(r.t[r.h].s1, [40, 20, 34]);
      assert.deepStrictEqual(r.t[r.h].b1, [11, 4, 10]);
      assert.deepStrictEqual(r.t[r.h].b2, [11, 4, 30]);
      assert(!r.t[r.h].weg, "entfernter Platz");
      assert(!r.t[r.g].s1, "Ausreißer zählt nicht");
      assert.deepStrictEqual(r.t[r.g].b1, [11, null, 10]);
    });

    await pruefe("Senden: PATCH an herdenmanager-test test/{bid}/{schlüssel}/fressmenge mit stand + tage (Firestore-REST), höchstens alle 15 Minuten", async () => {
      await T.evaluate(() => { fmFressmengeZuletzt = 0; return fmFressmengeSenden("HOF1", "geheim99"); });
      assert.strictEqual(gesendet.length, 1);
      const g = gesendet[0];
      assert(g.url.includes("/projects/herdenmanager-test/databases/(default)/documents/test/HOF1/geheim99/fressmenge?key="), g.url);
      assert.deepStrictEqual(Object.keys(g.body.fields).sort(), ["stand", "tage"]);
      const h = await T.evaluate(() => fmIso(new Date()));
      const s1 = g.body.fields.tage.mapValue.fields[h].mapValue.fields.s1.arrayValue.values;
      assert.deepStrictEqual(s1, [{ doubleValue: 40 }, { doubleValue: 20 }, { integerValue: "34" }]);
      const gestern = await T.evaluate(() => fmTagPlus(fmIso(new Date()), -1));
      assert.deepStrictEqual(g.body.fields.tage.mapValue.fields[gestern].mapValue.fields.b1.arrayValue.values[1], { nullValue: null });
      await T.evaluate(() => fmFressmengeSenden("HOF1", "geheim99"));
      assert.strictEqual(gesendet.length, 1, "zweites Mal innerhalb von 15 Minuten");
      await T.evaluate(() => { localStorage.setItem("tabletAnsehen", "1"); fmFressmengeZuletzt = 0; return fmFressmengeSenden("HOF1", "geheim99"); });
      assert.strictEqual(gesendet.length, 1, "„Tablet ansehen“ sendet nichts");
      await T.evaluate(() => localStorage.removeItem("tabletAnsehen"));
    });

    await pruefe("Kein Fehler im Futterrechner, wenn der Herdenmanager nicht erreichbar ist", async () => {
      await context.unroute(/firestore\.googleapis\.com\/v1\/projects\/herdenmanager/);
      await context.route(/firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, route => route.abort());
      await T.evaluate(() => { fmFressmengeZuletzt = 0; return fmFressmengeSenden("HOF1", "geheim99"); });
      const sf = T.meldungen.filter(m => m.startsWith("SEITENFEHLER")); if (sf.length) throw new Error(sf.slice(0, 3).join(" || "));
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nHM-ZURÜCK-TEST ROT (${fehler} Fehler)` : "\nHM-ZURÜCK-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
