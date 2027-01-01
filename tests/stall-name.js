// Test „Ställe frei benennen“ (Wunsch Fritz 01.01.2027): eigene Ställe, Ställe und Buchten aus dem Herdenmanager. Der Name ist nur Anzeige: Zuordnung, Tierzahl,
// Mengen und Milchkontrolle hängen weiter an der Kennung. Dazu: Milch je Stall auch für andere Mischungen mit Resten, in denen Milchkühe stehen.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/stall-name.js"
const path = require("path"), assert = require("assert"), fs = require("fs"), { chromium } = require("playwright"), { starteServer } = require("./server"), zugang = require("./zugang");
const PORT = 5235;
async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch(); let fehler = 0, antwort = null; const meldungen = [], fragen = [];
  const pruefe = async (name, fn) => { try { await fn(); console.log("✔ " + name); } catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 14).join("\n   ")); } };
  const seite = async () => { const c = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 360, height: 800 } }); await c.route(/api\.open-meteo\.com|herdenmanager/, r => r.fulfill({ status: 404, body: "{}" }));
    const p = await c.newPage(); p.on("dialog", d => { if (d.type() === "prompt") { fragen.push([d.message(), d.defaultValue()]); return antwort === null ? d.dismiss() : d.accept(antwort); } meldungen.push(d.message()); d.accept(); }); p.on("pageerror", e => meldungen.push("SEITENFEHLER: " + e.message)); await zugang.vorbereiten(c, p, "emulator"); return p; };
  const URL = `http://localhost:${PORT}/?emulator=1`, p = await seite();
  const ruhig = q => q.evaluate(() => { fmWetterHolen = async () => { }; fmStallzahlenHolen = async () => { }; });
  const staelle = q => q.evaluate(() => { const st = (id, name, anzahl, stall) => ({ id, name, typ: stall ? "bucht" : "stall", stall: stall || null, anzahl, gruppen: [{ art: "laktierend", geschlecht: "w", rasseCode: "1", altersklasse: "1500–1529", tragend: false, tageBisKalbung: null, anzahl }] });
    fmStall = { geholt: new Date().toISOString(), eintraege: { s1: st("s1", "Stall 1", 40), s2: st("s2", "Stall 2", 20), b1: st("b1", "Bucht 1", 12, "s2"), b2: st("b2", "Bucht 2", 8, "s2") } }; });
  const namen = () => p.evaluate(() => { showTab("fressmenge"); fmEinrichtungZu = false; fmBauen(); return Object.fromEntries([...document.querySelectorAll("#fm-staelle tr.fm-zeile")].map(tr => [tr.dataset.platz, tr.querySelector(".fm-stall-name").textContent])); });
  const nenne = async (id, a) => { antwort = a; const n = meldungen.length; await namen(); await p.locator(`#fm-staelle tr[data-platz="${id}"] .fm-stall-name`).click(); return meldungen.slice(n); };
  // Alles, was sich durch einen Namen NICHT ändern darf
  const rechnung = () => p.evaluate(() => JSON.stringify([data.kuehe, data.faersen, fmCfg.gruppen.map(g => [g.id, g.staelle]), fmGruppen().map(g => [g.id, fmGruppeKg(g), fmTierzahlGruppe(g), (fmAbladenZeilen(g) || []).map(x => [x.p.id, x.menge]), (fmMlpGruppe(g) || {}).milchJeKuh || null])]));
  try {
    await p.goto(URL); await zugang.warteAufApp(p, "emulator"); await p.waitForFunction(() => cloud.aktiv); await ruhig(p); await p.evaluate(() => fmHauptschalter(true)); await staelle(p);
    await p.evaluate(() => { const g = (name, kg) => ({ name, kg }); fmCfg.kopplung = "X.Y"; fmCfg.gruppen = [{ id: "g1", name: "Kühe", karte: "kuehe", art: "rest", staelle: ["s1", "b1", "b2", "eigen_a"], auswerten: true, zuschlag: 0, hmBasis: 90 }];
      fmCfg.eigeneStaelle = [{ id: "eigen_a", name: "Altbau", anzahl: 30, klasse: "laktierend" }]; data.kuehe.items = [g("Maissilage", 30), g("Grassilage", 20)]; data.kuehe.anz = 90; fmMlp = { mlpDatum: "2026-12-10", staelle: { s1: { milchSumme: 1280, anzahl: 40, fettKgSumme: 51, eiweissKgSumme: 43 } } }; fmCfg.milchpreisMlp = "2026-12-10"; save(); fmSpeichern(); buildCalc(); });
    const r0 = await rechnung();

    await pruefe("Eigener Stall: „Altbau“ → „Kuhstall neu“ (Name steht schon im Feld, Leerzeichen weg); leer, gleich oder Abbrechen ändert nichts", async () => {
      assert.deepStrictEqual(await nenne("eigen_a", "  Kuhstall   neu "), []); assert.deepStrictEqual(fragen.pop(), ["Name des Stalls", "Altbau"]); assert.strictEqual((await namen()).eigen_a, "Kuhstall neu");
      for (const a of ["", "Kuhstall neu", null]) { await nenne("eigen_a", a); assert.strictEqual((await namen()).eigen_a, "Kuhstall neu"); } assert.strictEqual(await p.evaluate(() => JSON.stringify(fmCfg.stallNamen || null)), "null"); });
    await pruefe("Stall und Bucht aus dem Herdenmanager: eigener Name, steht überall (Tabelle, Abladen im Rechner); Herdenmanager-Daten bleiben", async () => {
      await nenne("s1", "Boxenlaufstall"); await nenne("b1", "Strohbucht"); const n = await namen(); assert.strictEqual(n.s1, "Boxenlaufstall"); assert.strictEqual(n.b1, "Strohbucht"); assert.strictEqual(n.b2, "Bucht 2");
      const ab = await p.evaluate(() => { showTab("calc"); buildCalc(); return document.getElementById("calc").textContent; }); assert(ab.includes("Boxenlaufstall") && ab.includes("Stall 2 › Strohbucht") && ab.includes("Kuhstall neu") && !/Stall 1\b|Altbau/.test(ab), ab.slice(0, 900));
      assert.strictEqual(await p.evaluate(() => fmStall.eintraege.s1.name + fmStall.eintraege.b1.name), "Stall 1Bucht 1"); });
    await pruefe("Mengen, Tierzahl, Zuordnung und Milchkontrolle sind durch die Namen gleich geblieben", async () => assert.strictEqual(await rechnung(), r0));
    await pruefe("Neue Stallzahlen aus dem Herdenmanager: eigener Name bleibt", async () => { await staelle(p); assert.strictEqual((await namen()).s1, "Boxenlaufstall"); });
    await pruefe("Name doppelt: Meldung, nichts geändert; gleiche Bucht-Namen in verschiedenen Ställen stören nicht", async () => {
      assert(/„kuhstall neu“ gibt es schon/.test((await nenne("s1", "kuhstall neu"))[0])); assert.strictEqual((await namen()).s1, "Boxenlaufstall"); assert(/Eine Bucht „Bucht 2“/.test((await nenne("b1", "Bucht 2"))[0])); assert.deepStrictEqual(await nenne("b1", "Boxenlaufstall"), []); });
    await pruefe("Sonderzeichen machen nichts kaputt, lange Namen werden auf 60 Zeichen gekürzt und ragen nicht aus dem Handy", async () => {
      await nenne("s1", `<img src=x onerror="window.__boese=1">'Stall`); assert(!/[<>"']/.test((await namen()).s1)); assert.strictEqual(await p.evaluate(() => window.__boese || 0), 0);
      await nenne("s1", "Jungviehaufzuchtstallanbau".repeat(4)); const n = await namen(); assert.strictEqual(n.s1.length, 60); await p.waitForTimeout(150);
      const q = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth, Math.round(document.querySelector("#fm-staelle table").getBoundingClientRect().right), Math.round(document.getElementById("fm-staelle").getBoundingClientRect().right)]); assert(q[0] <= q[1] && q[2] <= q[3], JSON.stringify(q)); });
    await pruefe("Leer = wieder der Name aus dem Herdenmanager; der alte Name selbst wird nicht gespeichert", async () => {
      await nenne("s1", ""); assert(/leer = wieder „Stall 1“ aus dem Herdenmanager/.test(fragen.pop()[0])); assert.strictEqual((await namen()).s1, "Stall 1"); assert.strictEqual(await p.evaluate(() => "s1" in fmCfg.stallNamen), false); await nenne("s1", "Stall 1"); assert.strictEqual(await p.evaluate(() => "s1" in fmCfg.stallNamen), false); await nenne("s1", "Boxenlaufstall"); });
    await pruefe("Prüfung beim Empfangen: nur Texte von 1 bis 60 Zeichen", async () => assert.deepStrictEqual(await p.evaluate(() => [{ s1: "Neu" }, {}, { s1: "" }, { s1: 5 }, { s1: "x".repeat(61) }, [], null].map(x => fmTeilOk("stallNamen", x))), [true, true, false, false, false, false, false]));
    await pruefe("Zweites Gerät und Neuladen: Namen da", async () => {
      const betrieb = await p.evaluate(async () => { fmSendenJetzt(); await cloudSyncFertig(); await db.waitForPendingWrites(); return betriebId; }), B = await seite(); await B.goto(URL);
      const uid = await B.evaluate(async () => { while (!geraeteUid) await new Promise(r => setTimeout(r, 50)); return geraeteUid; }); await B.waitForFunction(() => document.getElementById("accessBlock").style.display === "flex", null, { timeout: 30000 });
      await zugang.geraetEintragenOeffentlich(betrieb, uid, "Gerät B"); await B.reload(); await zugang.warteAufApp(B, "emulator", true); await ruhig(B); await B.waitForFunction(() => fmCfg.stallNamen && fmCfg.stallNamen.s1, null, { timeout: 30000 }); await staelle(B);
      assert.deepStrictEqual(await B.evaluate(() => ["s1", "b1", "eigen_a"].map(x => fmPlatz(x).name)), ["Boxenlaufstall", "Boxenlaufstall", "Kuhstall neu"]); await B.close();
      await p.reload(); await zugang.warteAufApp(p, "emulator", true); await ruhig(p); await p.waitForFunction(() => cloud.aktiv); await staelle(p); assert.strictEqual((await namen()).s1, "Boxenlaufstall"); });
    await pruefe("Bild der Ställe-Tabelle", async () => { await nenne("b1", "Strohbucht"); await p.setViewportSize({ width: 393, height: 1700 }); await namen(); await p.waitForTimeout(150); fs.mkdirSync(__dirname + "/.tmp/bilder", { recursive: true }); await p.locator("#fm-staelle").screenshot({ path: __dirname + "/.tmp/bilder/stall-namen.png" });
      // Eigener Stall: Name steht neben dem ✕, nicht darunter – auch dunkel und auf dem schmalen Handy
      await p.setViewportSize({ width: 360, height: 1700 }); await p.evaluate(() => document.documentElement.classList.add("dunkel")); await namen(); await p.waitForTimeout(150); await p.locator("#fm-staelle").screenshot({ path: __dirname + "/.tmp/bilder/stall-namen-dunkel.png" });
      const [x, n] = await p.evaluate(() => { const z = document.querySelector('#fm-staelle tr[data-platz="eigen_a"]'), m = e => { const b = z.querySelector(e).getBoundingClientRect(); return b.top + b.height / 2; }; return [m(".fm-eigen-weg"), m(".fm-stall-name")]; }); assert(Math.abs(x - n) < 6, x + " / " + n); await p.evaluate(() => document.documentElement.classList.remove("dunkel")); });
    await pruefe("Milch je Stall auch für eine andere Mischung mit Resten, wenn dort Milchkühe stehen; ohne Milchkühe oder ohne Reste nicht", async () => {
      const felder = () => p.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); return [...new Set([...document.querySelectorAll(".fm-milch-stall")].map(x => x.dataset.platz))].sort(); });
      await p.evaluate(() => { fmMlp = null; fmGruppen(); fmCfg.gruppen.find(g => g.karte === "kuehe").staelle = ["s1"]; fmCfg.gruppen = fmCfg.gruppen.filter(g => g.karte !== "faersen").concat([{ id: "gf", name: "Färsen", karte: "faersen", art: "ohne", staelle: ["eigen_a"], auswerten: true }]); globalCfg.restQuellen = ["kuehe"]; }); assert.deepStrictEqual(await felder(), ["s1"]);
      await p.evaluate(() => { globalCfg.restQuellen = ["kuehe", "faersen"]; }); assert.deepStrictEqual(await felder(), ["eigen_a", "s1"]);
      await p.evaluate(() => { fmCfg.eigeneStaelle[0].klasse = "faerse"; }); assert.deepStrictEqual(await felder(), ["s1"]); });
    await pruefe("R25: neues Gerät ohne Netz – vor dem ersten Abgleich Eingetragenes geht in den Betrieb, wenn dort nichts steht; sonst gewinnt der Betrieb; leere Gruppen gehen nicht mit", async () => {
      // Lage nachstellen: Gerät kennt den Betrieb noch nicht (wie frisch hinzugefügt), der Stand vom Server kommt erst nach der Eingabe
      const r = await p.evaluate(async () => { const merk = { stand: fmSync.stand, cfg: kopie(fmCfg) }, lauf = (teile, tun) => { Object.keys(fmCfg).forEach(k => delete fmCfg[k]); Object.assign(fmCfg, { an: true, werte: {} });
          Object.assign(fmSync, { erst: true, hatteLokal: false, zeiten: {}, letzte: fmTeile(fmCfg), stand: null }); fmSync.offen.clear(); tun(); fmSpeichern(); const ref = fmSync.ref; let weg = null; fmSync.ref = { set: d => { weg = d; return Promise.resolve(); } };
          fmSync.stand = { teile: { ...teile }, zeiten: Object.fromEntries(Object.keys(teile).map(k => [k, 5])), umfang: 0 }; fmAbgleichen(); fmSendenJetzt(); fmSync.ref = ref; return { teile: weg ? Object.keys(weg.teile).filter(x => x !== "restNullBereinigt").sort() : [], staelle: (fmCfg.eigeneStaelle || []).map(x => x.name), preis: fmCfg.milchpreis, erst: fmSync.erst }; };
        const st = n => [{ id: "eigen_" + n, name: n, anzahl: 5, klasse: "laktierend" }], ein = () => { fmGruppen(); fmCfg.eigeneStaelle = st("Neu"); fmCfg.milchpreis = 45; };
        const a = lauf({}, ein), b = lauf({ eigeneStaelle: JSON.stringify(st("Betrieb")), milchpreis: "50" }, ein), c = lauf({}, () => { ein(); fmGruppen()[0].staelle = ["eigen_Neu"]; }), d = lauf({ milchpreis: "50" }, () => {});
        Object.keys(fmCfg).forEach(k => delete fmCfg[k]); Object.assign(fmCfg, merk.cfg); return { a, b, c, d }; });
      assert.deepStrictEqual(r.a, { teile: ["eigeneStaelle", "milchpreis"], staelle: ["Neu"], preis: 45, erst: false }); assert.deepStrictEqual(r.b, { teile: [], staelle: ["Betrieb"], preis: 50, erst: false }); assert.deepStrictEqual(r.c.teile, ["eigeneStaelle", "gruppen", "milchpreis"]); assert.deepStrictEqual(r.d, { teile: [], staelle: [], preis: 50, erst: false }); });
    await pruefe("keine Seitenfehler", async () => assert.deepStrictEqual(meldungen.filter(m => m.startsWith("SEITENFEHLER")), []));
  } catch (e) { fehler++; console.log("✘ Abbruch " + e.stack); }
  await browser.close(); server.close(); console.log(fehler ? `\nSTALL-NAME-TEST ROT (${fehler} Fehler)` : "\nSTALL-NAME-TEST GRÜN"); process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
