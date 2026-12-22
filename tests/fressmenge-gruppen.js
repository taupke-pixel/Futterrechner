// Test Paket Fressmengen, Schritt 3: Futtergruppen mit Stallzahlen aus dem Herdenmanager (nur lesen, Kopplungscode).
// Der Herdenmanager wird im Test nachgebildet (Antwort wie die Firestore-REST-Schnittstelle), nie das echte Projekt.
// Start: powershell -ExecutionPolicy Bypass -File tests\emulator.ps1 "node tests/fressmenge-gruppen.js"
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5075;
const CODE = "BETRIEB123.schluessel456";

// Stallzahlen wie vom Herdenmanager (FUTTERRECHNER-SCHNITTSTELLE.md)
function platz(id, name, typ, anzahl, stall, laktierend, extra) {
  const gruppen = [];
  if (laktierend) gruppen.push({ art: "laktierend", geschlecht: "w", rasseCode: null, altersklasse: "1000–", tragend: false, tageBisKalbung: null, anzahl: laktierend });
  if (anzahl - (laktierend || 0) > 0) gruppen.push({ art: "trocken", geschlecht: "w", rasseCode: null, altersklasse: "1000–", tragend: true, tageBisKalbung: "10–19", anzahl: anzahl - (laktierend || 0) });
  return { id, name, stall: stall || null, typ, stand: "2026-11-13T14:00:00Z", anzahl, gruppen, ...(extra || {}) };
}
function stallzahlen(aenderung) {
  const e = {
    s1: platz("s1", "Stall 1", "stall", 37, null, 35),
    s2: platz("s2", "Stall 2", "stall", 47, null, 47),
    stroh: platz("stroh", "Strohstall", "stall", 7, null, 2),
    diele: platz("diele", "Diele", "stall", 10),
    scheune: platz("scheune", "Scheune", "stall", 16),
    "b-links": platz("b-links", "Links", "bucht", 9, "scheune"),
    "b-rechts": platz("b-rechts", "Rechts", "bucht", 7, "scheune"),
    iglus: platz("iglus", "Iglus", "stall", 3),
    "iglu:1": platz("iglu:1", "Iglu 1", "bucht", 1, "iglus"),
    alt: platz("alt", "Alter Stall", "stall", 0, null, 0, { entfernt: true })
  };
  if (aenderung) aenderung(e);
  return { bid: "BETRIEB123", stand: "2026-11-13T14:41:00Z", eintraege: e };
}
// in Firestore-REST-Form umwandeln
function rest(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(rest) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, w]) => [k, rest(w)])) } };
}

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT);
  const browser = await chromium.launch();
  let fehler = 0;
  const pruefe = async (name, fn) => {
    try { await fn(); console.log("✔ " + name); }
    catch (e) { fehler++; console.log("✘ " + name + "\n   " + e.message.split("\n").slice(0, 20).join("\n   ")); }
  };
  // nachgebildeter Herdenmanager
  let hm = { status: 200, daten: stallzahlen() };
  const anfragen = [];
  const neueSeite = async () => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
    await context.route(/firestore\.googleapis\.com\/v1\/projects\/herdenmanager/, route => {
      anfragen.push(route.request().url());
      if (hm.status !== 200) return route.fulfill({ status: hm.status, contentType: "application/json", body: JSON.stringify({ error: { code: hm.status } }) });
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ name: "x", fields: rest(hm.daten).mapValue.fields }) });
    });
    const page = await context.newPage();
    page.meldungen = [];
    page.on("dialog", d => { page.meldungen.push(d.message()); if (d.type() === "confirm" && page.dialogAntwort === false) return d.dismiss(); d.accept(d.type() === "prompt" ? page.antwort || "" : undefined); });
    page.on("pageerror", e => page.meldungen.push("SEITENFEHLER: " + e.message + " @ " + String(e.stack).split(String.fromCharCode(10)).slice(1, 4).join(" < ")));
    await zugang.vorbereiten(context, page, "emulator");
    return page;
  };
  const tab = p => p.evaluate(() => { const t = document.getElementById("fm-tab"); return { sichtbar: t.style.display !== "none", orange: t.classList.contains("tab-orange") }; });
  // Einrichtung als Tabelle (Wunsch Fritz 13.12.): je Stall/Bucht eine Zeile mit Auswahl der Mischung, darunter je Mischung eine Zeile
  const block = (p, k) => p.locator(`#fm-mischungen .fm-gruppe[data-karte="${k}"]`);
  const kopf = async (p, k) => (await block(p, k).innerText()).replace(/\s+/g, " ");
  const waehle = (p, id, wert) => p.locator(`select.fm-zuordnung[data-platz="${id}"]`).selectOption(wert);
  // Zeilentext ohne die Auswahlfelder (Ställe-Tabelle fürs Handy: Tierart/Mischung unter dem Namen, Fritz 21.12.)
  const zeile = async (p, id) => (await p.locator(`tr.fm-zeile[data-platz="${id}"]`).evaluate(tr => { const c = tr.cloneNode(true); c.querySelectorAll("select").forEach(x => x.remove()); document.body.appendChild(c); const t = c.innerText; c.remove(); return t; })).replace(/\s+/g, " ").trim();
  const da = (p, id) => p.locator(`tr.fm-zeile[data-platz="${id}"]`).count();
  const wert = (p, id) => p.locator(`select.fm-zuordnung[data-platz="${id}"]`).inputValue();

  try {
    await pruefe("Normale App (Schalter AUS): kein Lesen aus dem Herdenmanager, kein Reiter", async () => {
      const A = await neueSeite();
      await A.goto(`http://localhost:${PORT}/?emulator=1`);
      await zugang.warteAufApp(A, "emulator");
      await A.evaluate(() => { fmCfg.kopplung = "X.Y"; fmStallzahlenHolen(true); });
      await A.waitForTimeout(500);
      assert.strictEqual(anfragen.length, 0);
      assert.strictEqual((await tab(A)).sichtbar, false);
      await A.context().close();
    });

    const T = await neueSeite();
    await pruefe("Testversion: Reiter „Fressmenge“ zeigt „Herdenmanager – noch nicht verbunden“, ohne Code keine Anfrage", async () => {
      await T.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
      await zugang.warteAufApp(T, "emulator");
      await T.click("#fm-tab");
      await T.evaluate(() => { if (fmEinrichtungZu) { fmEinrichtungZu = false; fmBauen(); } });   // Design Fritz 29.11.: Einrichtung startet eingeklappt
      // Kopplungscode steht unter „Erweitert“ › „Herdenmanager“ (Wunsch Fritz 13.12.)
      assert.strictEqual(await T.locator("#fm-kopplung").isVisible(), false, "Kopplungscode darf nicht offen in der Einrichtung stehen");
      await T.click('#fressmenge >> text=Erweitert'); await T.click('.fm-erw-kopf[data-gruppe="Herdenmanager"]');
      assert((await T.textContent("#fm-hm-stand")).includes("Noch nicht verbunden"));
      assert.strictEqual(anfragen.length, 0);
    });

    await pruefe("Falscher Kopplungscode wird erklärt; richtiger Code holt die Stallzahlen (nur lesen, Projekt herdenmanager-test, Bereich test/)", async () => {
      await T.fill("#fm-kopplung", "nur-ein-teil");
      await T.click("#fressmenge >> text=Verbinden");
      assert(T.meldungen.some(m => m.includes("zwei Teile mit einem Punkt")));
      await T.fill("#fm-kopplung", CODE);
      await T.click("#fressmenge >> text=Verbinden");
      await T.waitForFunction(() => (document.getElementById("fm-hm-stand")||{textContent:""}).textContent.includes("Ställe"), null, { timeout: 8000 }).catch(async e => { throw new Error("Reiter zeigt: " + (await T.evaluate(() => document.getElementById("fressmenge").innerText.slice(0, 600)))); });
      const basis = "/projects/herdenmanager-test/databases/(default)/documents/test/BETRIEB123/schluessel456/";
      assert(anfragen.some(u => u.includes(basis + "stallzahlen?key=")), anfragen.join(" | "));
      assert(anfragen.some(u => u.includes(basis + "mlpStall?key=")), "MLP nicht gelesen: " + anfragen.join(" | "));
      assert((await T.textContent("#fm-hm-stand")).includes("6 Ställe"), await T.textContent("#fm-hm-stand"));
      assert.strictEqual(await T.evaluate(() => JSON.parse(localStorage.getItem("fressmenge")).kopplung), CODE);
    });

    await pruefe("Tabelle Ställe: alle Ställe mit Tierzahl und „– wählen –“, Buchten erst bei „je Bucht einzeln“, Iglus extra, gelöschte Ställe fehlen; Reiter orange", async () => {
      for (const [id, t] of [["s1", "Stall 1 37"], ["s2", "Stall 2 47"], ["stroh", "Strohstall 7"], ["diele", "Diele 10"], ["scheune", "Scheune 16"]]) {
        assert((await zeile(T, id)).startsWith(t), id + ": " + await zeile(T, id)); assert.strictEqual(await wert(T, id), "");
      }
      assert.strictEqual(await da(T, "b-links"), 0); assert.strictEqual(await da(T, "alt"), 0); assert.strictEqual(await da(T, "iglus"), 0);
      const opt = await T.locator('select.fm-zuordnung[data-platz="scheune"] option').allTextContents();
      assert(opt.includes("je Bucht einzeln") && opt.includes("nicht füttern") && opt.includes("Kühe"), opt.join("|"));
      assert(!(await T.locator('select.fm-zuordnung[data-platz="diele"] option').allTextContents()).includes("je Bucht einzeln"), "Diele hat keine Buchten");
      const t = await T.textContent("#fm-staelle");
      assert(t.includes("Iglus · 3 Tiere – eigene Mischung von Hand") && !t.includes("Alter Stall"), t);
      assert((await T.textContent("#fm-nicht-zugeordnet")).includes("5 Ställe haben noch keine Mischung"));
      assert.strictEqual((await tab(T)).orange, true);
    });

    await pruefe("Futtergruppen = je Mischung eine Zeile; Kühe: Stall 1 + Strohstall → 44 Tiere, mit Restauswertung (automatisch)", async () => {
      await waehle(T, "s1", "k:kuehe");
      await waehle(T, "stroh", "k:kuehe");
      const t = await kopf(T, "kuehe");
      assert(t.includes("Kühe · 44 Tiere") && t.includes("Rest-Zuschlag"), t);
      assert.strictEqual(await wert(T, "s1"), "k:kuehe"); assert.strictEqual(await wert(T, "stroh"), "k:kuehe");
      assert.deepStrictEqual(await T.evaluate(() => fmCfg.gruppen.map(g => [g.karte, g.art, g.name])), [["kuehe", "rest", "Kühe"]]);
      assert((await T.textContent("#fm-nicht-zugeordnet")).includes("3 Ställe haben noch keine Mischung"));
      assert.strictEqual(await T.locator("text=+ Neue Futtergruppe").count(), 0, "kein Anlegen von Hand mehr nötig");
    });

    await pruefe("Jeder Stall höchstens einmal; ganzer Stall ersetzt seine Buchten; Färsen = ohne Reste (automatisch)", async () => {
      // Stall umhängen: gehört danach nur noch zur neuen Mischung
      await waehle(T, "s1", "k:faersen");
      assert.deepStrictEqual(await T.evaluate(() => fmCfg.gruppen.map(g => [g.karte, g.staelle.join(",")])), [["kuehe", "stroh"], ["faersen", "s1"]]);
      await waehle(T, "s1", "k:kuehe");
      // je Bucht einzeln: Buchten erscheinen, eine Bucht zu Färsen
      await waehle(T, "scheune", "teilen");
      assert.strictEqual(await da(T, "b-links"), 1); assert.strictEqual(await da(T, "b-rechts"), 1);
      await waehle(T, "b-links", "k:faersen");
      assert.deepStrictEqual(await T.evaluate(() => fmCfg.gruppen.find(g => g.karte === "faersen").staelle), ["b-links"]);
      assert.strictEqual(await wert(T, "scheune"), "teilen");
      assert((await zeile(T, "b-rechts")).startsWith("Rechts 7"));
      // ganzer Stall ersetzt seine Buchten
      await waehle(T, "scheune", "k:faersen");
      assert.deepStrictEqual(await T.evaluate(() => fmCfg.gruppen.find(g => g.karte === "faersen").staelle), ["scheune"]);
      assert.strictEqual(await da(T, "b-links"), 0);
      assert.strictEqual(await T.evaluate(() => fmCfg.gruppen.find(g => g.karte === "faersen").art), "ohne");
      const f = await kopf(T, "faersen");
      assert(f.includes("Färsen · 16 Tiere") && !f.includes("Rest-Zuschlag"), f);
    });

    await pruefe("„– wählen –“ nimmt einen Stall wieder heraus; im Herdenmanager gelöschter Stall steht mit ✕ da", async () => {
      await waehle(T, "stroh", "");
      assert.strictEqual(await wert(T, "stroh"), "");
      assert((await kopf(T, "kuehe")).includes("Kühe · 37 Tiere"));
      await T.evaluate(() => { fmCfg.gruppen.find(g => g.karte === "kuehe").staelle.push("alt"); fmSpeichern(); });
      assert((await zeile(T, "alt")).includes("im Herdenmanager gelöscht"));
      await T.locator('tr.fm-geloescht[data-platz="alt"] button[title=entfernen]').click();
      assert.strictEqual(await da(T, "alt"), 0);
      assert.deepStrictEqual(await T.evaluate(() => fmCfg.gruppen.find(g => g.karte === "kuehe").staelle), ["s1"]);
    });

    await pruefe("Rest „nicht füttern“ / zugeordnet → Reiter nicht mehr orange", async () => {
      for (const id of ["s2", "stroh", "diele"]) await waehle(T, id, "nf");
      assert((await T.textContent("#fm-nicht-zugeordnet")).includes("Alle Tiere sind zugeordnet"));
      assert.deepStrictEqual(await T.evaluate(() => fmCfg.nichtFuettern), ["s2", "stroh", "diele"]);
      // Färsen (ohne Reste) haben ihre Startwert-Frage schon beantwortet – sonst färbt die offene Frage den Reiter
      await T.evaluate(() => { (fmCfg.lern = fmCfg.lern || {})[fmCfg.gruppen.find(g => g.karte === "faersen").id] = { faktor: 2.5, seit: fmIso(new Date()) }; fmSpeichern(); });
      assert.strictEqual((await tab(T)).orange, false, await T.textContent("#fm-nicht-zugeordnet"));
    });

    await pruefe("Neuer Stall im Herdenmanager → erscheint unter „Nicht zugeordnet“, Reiter wieder orange; Kuh umgestallt → Summe ändert sich", async () => {
      // dazu: neue Bucht in der (ganz zugeordneten) Scheune → gehört automatisch mit dazu, keine eigene Zeile
      hm.daten = stallzahlen(e => { e.neu = platz("neu", "Neuer Stall", "stall", 4); e.s1.anzahl = 38; e.s1.gruppen[0].anzahl = 36;
        e["b-neu"] = platz("b-neu", "Neu", "bucht", 2, "scheune"); e.scheune.anzahl = 18; });
      await T.evaluate(() => fmStallzahlenHolen(true));
      await T.waitForFunction(() => document.querySelector('tr.fm-zeile[data-platz="neu"]'));
      assert((await zeile(T, "neu")).startsWith("Neuer Stall 4")); assert.strictEqual(await wert(T, "neu"), "");
      assert((await T.textContent("#fm-nicht-zugeordnet")).includes("1 Stall hat noch keine Mischung"));
      assert.strictEqual(await da(T, "b-neu"), 0);
      assert((await kopf(T, "faersen")).includes("Färsen · 18 Tiere"));
      assert.strictEqual((await tab(T)).orange, true);
      assert((await kopf(T, "kuehe")).includes("Kühe · 38 Tiere"));
      // neuen Stall zuordnen → Reiter wieder ruhig
      await waehle(T, "neu", "nf");
      assert.strictEqual((await tab(T)).orange, false);
      await waehle(T, "neu", "");
    });

    await pruefe("Rechner: Tierzahl aus dem Herdenmanager (+ Rest-Zuschlag), grüne Abladen-Zeilen; antippen → Reihenfolge ändern", async () => {
      await waehle(T, "s2", "k:kuehe");
      await T.evaluate(() => { data.kuehe.anz = 80; fmGruppeFuerKarte("kuehe").hmBasis = 80; data.kuehe.items.forEach((it, i) => it.kg = i === 0 ? 40 : 0); data.kuehe.collapsed = false; showTab("calc"); buildCalc(); });
      const karte = T.locator("#calc .category", { has: T.locator(".cat-header.cat-kuehe") });
      const zeile = await karte.locator(".fm-hm-zeile").textContent();
      // alle Tiere der Ställe zählen (auch Trockensteher): 38 + 47; + 4 % Rest-Zuschlag: 85 × 1,04 = 88,4
      // zuletzt abgestimmt mit 80, jetzt 85 → Chip „Herdenmanager: 5 Kühe mehr“ (10.12.: nur bei geänderter Herdenmanager-Zahl)
      assert.strictEqual(zeile, "Herdenmanager: 5 Kühe mehr", zeile);
      // Testversion (Spiegel): Chip gesperrt, ohne „übernehmen“ (Freigabe Fritz 04.12.) – die Funktion dahinter direkt aufrufen
      assert.strictEqual(await karte.locator(".fm-hm-zeile button", { hasText: "übernehmen" }).count(), 0, "„übernehmen“ im Spiegel sichtbar");
      assert(await karte.locator(".fm-hm-zeile button").isDisabled());
      await T.evaluate(() => { const g = fmGruppeFuerKarte("kuehe"); g.hmBasis = fmTierzahlGruppe(g); fmTierzahlUebernehmen("kuehe", fmTierzahlMitZuschlag(g, fmTierzahlGruppe(g))); });
      assert.strictEqual(await T.evaluate(() => data.kuehe.anz), 88.4);
      assert.strictEqual(await karte.locator(".fm-hm-zeile").count(), 0, "Normalfall: kein Chip");
      const ab = await karte.locator(".fm-abladen").innerText();
      // 88,4 × 40 kg = 3536 kg; Stall 1: 38/85 → 1581 kg, danach bleiben 1955 kg (= Stall 2)
      assert(ab.includes("▼ Stall 1 abladen bis 1955 kg (1581 kg · 45 %)") && ab.includes("1955 kg · 55 %") && ab.includes("→ Rest: Stall 2 1955 kg"), ab);
      await karte.locator(".fm-abladen-zeile").first().click();
      assert((await T.textContent("#fm-anders")).includes("Reihenfolge beim Abladen"));
      assert(await T.locator('#fm-anders .fm-abladen-stall[data-platz="s1"] .fm-hoch').isDisabled());
      await T.click('#fm-anders .fm-abladen-stall[data-platz="s2"] .fm-hoch');
      assert((await T.locator("#fm-anders .fm-abladen-stall").first().textContent()).includes("1. Stall 2"));
      const ab2 = await karte.locator(".fm-abladen").innerText();
      assert(ab2.includes("▼ Stall 2 abladen bis 1581 kg (1955 kg · 55 %)") && ab2.includes("→ Rest: Stall 1 1581 kg"), ab2);
      await T.click("#fm-anders >> text=Schließen");
      assert.strictEqual(await T.locator("#fm-anders").count(), 0);
      assert.strictEqual(await T.locator("#calc .category", { has: T.locator(".cat-header.cat-faersen") }).locator(".fm-hm-zeile").count() <= 1, true);
    });

    await pruefe("Rechner: Rechnung der Karte unverändert (Gesamt wie ohne Ergänzung), bei AUS keine Ergänzung", async () => {
      const mit = await T.evaluate(() => document.getElementById("total-kuehe").dataset.val);
      await T.evaluate(() => { fmCfg.an = false; buildCalc(); });
      assert.strictEqual(await T.evaluate(() => document.getElementById("total-kuehe").dataset.val), mit);
      assert.strictEqual(await T.locator(".fm-hm-zeile, .fm-abladen").count(), 0);
      await T.evaluate(() => { fmCfg.an = true; buildCalc(); showTab("fressmenge"); });
    });

    await pruefe("Herdenmanager nicht erreichbar / Code passt nicht → Meldung, die zuletzt geholten Zahlen bleiben", async () => {
      hm.status = 404;
      await T.evaluate(() => fmStallzahlenHolen(true));
      await T.waitForFunction(() => document.getElementById("fm-hm-stand").textContent.includes("passt nicht"));
      assert((await kopf(T, "kuehe")).includes("85 Tiere"));
      hm.status = 200;
    });

    await pruefe("Nach dem Neuladen ist alles noch da (im Gerät gemerkt)", async () => {
      await T.reload(); await zugang.warteAufApp(T, "emulator", true);
      await T.click("#fm-tab");
      await T.evaluate(() => { if (fmEinrichtungZu) { fmEinrichtungZu = false; fmBauen(); } });   // Design Fritz 29.11.: Einrichtung startet eingeklappt
      await T.waitForFunction(() => document.querySelector('#fm-mischungen .fm-gruppe[data-karte="kuehe"]'));
      assert((await kopf(T, "kuehe")).includes("85 Tiere"));
    });

    await pruefe("Hauptschalter AUS: Reiter weg, kein Lesen mehr; Gruppen bleiben gespeichert", async () => {
      await T.evaluate(() => fmHauptschalter(false));
      const vorher = anfragen.length;
      await T.evaluate(() => fmStallzahlenHolen(true));
      await T.waitForTimeout(500);
      assert.strictEqual(anfragen.length, vorher);
      assert.strictEqual((await tab(T)).sichtbar, false);
      assert.strictEqual(await T.evaluate(() => fmCfg.gruppen.length), 2);
    });

    await pruefe("Futtergruppen ändern nichts an den Daten des Betriebs (Rationen, Einstellungen)", async () => {
      const roh = await T.evaluate(() => JSON.stringify({ data, globalCfg }));
      assert(!roh.includes("BETRIEB123") && !roh.includes("Strohstall"));
    });

    await pruefe("Fall Fritz 18.11.: Scheune Kälber (Links 0, Rechts 7 → Restmischung) und leerer Stall Kälber sind nicht mehr „offen“ und stehen nicht in der Tabelle; aufgeteilter Stall zeigt Tiere ohne Bucht (Wunsch Fritz 13.12.)", async () => {
      const r = await T.evaluate(() => {
        fmCfg.an = true;
        fmStall.eintraege.sk = { id: "sk", name: "Scheune kälber", typ: "stall", stall: null, anzahl: 7, gruppen: [] };
        fmStall.eintraege["sk:l"] = { id: "sk:l", name: "Links", typ: "bucht", stall: "sk", anzahl: 0, gruppen: [] };
        fmStall.eintraege["sk:r"] = { id: "sk:r", name: "Rechts", typ: "bucht", stall: "sk", anzahl: 7, gruppen: [] };
        fmStall.eintraege.kl = { id: "kl", name: "Kälber", typ: "stall", stall: null, anzahl: 0, gruppen: [] };
        fmStall.eintraege.vs = { id: "vs", name: "Voll", typ: "stall", stall: null, anzahl: 5, gruppen: [] };
        fmStall.eintraege["vs:a"] = { id: "vs:a", name: "A", typ: "bucht", stall: "vs", anzahl: 3, gruppen: [] };
        const g = fmGruppeZuKarte("restbullen") || (fmCfg.gruppen.push({ id: "g_rb", karte: "restbullen", staelle: [] }), fmCfg.gruppen[fmCfg.gruppen.length - 1]);
        g.staelle = [...(g.staelle || []), "sk:r", "vs:a"];
        fmEinrichtungZu = false; showTab("fressmenge"); fmBauen();
        const offen = fmOffenePlaetze().map(p => p.id);
        const da = id => !!document.querySelector('tr.fm-zeile[data-platz="' + id + '"]');
        const txt = id => document.querySelector('tr.fm-zeile[data-platz="' + id + '"]').textContent.replace(/\s+/g, " ");
        // „nicht füttern“ angehakt bleibt stehen (Haken wieder wegnehmen)
        fmCfg.nichtFuettern = ["kl"]; fmBauen(); const klNf = da("kl"); fmCfg.nichtFuettern = []; fmBauen();
        const w = id => document.querySelector('select.fm-zuordnung[data-platz="' + id + '"]').value;
        return { offen, sk: w("sk"), skr: da("sk:r") && w("sk:r"), skl: da("sk:l"), kl: da("kl"), vs: txt("vs"), klNf };
      });
      assert(!r.offen.includes("sk") && !r.offen.includes("kl"), JSON.stringify(r.offen));
      assert(r.offen.includes("vs"), "Stall mit 2 Tieren außerhalb der Bucht bleibt offen");
      assert.strictEqual(r.sk, "teilen"); assert(String(r.skr).startsWith("k:"), "Bucht Rechts mit Mischung"); assert.strictEqual(r.skl, false, "leere Bucht ohne Mischung steht da"); assert.strictEqual(r.kl, false, "leerer Stall steht noch da");
      assert(r.vs.includes("(2 ohne Bucht)"), r.vs);
      assert.strictEqual(r.klNf, true, "„nicht füttern“ angehakt muss stehen bleiben");
    });

    await pruefe("Kopplungscode ändern fragt nach; „Abbrechen“ lässt alles, wie es war", async () => {
      await T.evaluate(() => { if (!fmAn()) fmHauptschalter(true); fmEinrichtungZu = false; fmErweitertZu = false; fmErwOffen = "Herdenmanager"; showTab("fressmenge"); fmBauen(); }); await T.waitForTimeout(1500); await T.evaluate(() => { if (!fmAn()) fmHauptschalter(true); showTab("fressmenge"); fmBauen(); });
      const vorher = T.meldungen.length;
      T.dialogAntwort = false;
      try { await T.evaluate(() => { document.getElementById("fm-kopplung").value = "ANDERS.code"; fmKopplungEntwurf = "ANDERS.code"; fmKopplungSetzen(); }); }
      finally { T.dialogAntwort = undefined; }
      assert(T.meldungen.slice(vorher).some(m => m.includes("wirklich ändern")), T.meldungen.slice(vorher).join("|"));
      assert.strictEqual(await T.evaluate(() => fmCfg.kopplung), CODE);
      assert.strictEqual(await T.inputValue("#fm-kopplung"), CODE);
    });

    await pruefe("Eigener Stall (ohne Herdenmanager anlegen): hinzufügen, Mischung wählen, Tierzahl ändern, entfernen; geht nicht an den Herdenmanager", async () => {
      await T.evaluate(() => { if (!fmAn()) fmHauptschalter(true); fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      const tiere = async () => Number((await kopf(T, "kuehe")).match(/(\d+) Tiere/)[1]);
      const k0 = await tiere();
      await T.click("#fm-stall-neu");
      await T.fill("#fm-neu-name", "Weide"); await T.fill("#fm-neu-anz", "12");
      await T.click("#fm-neu-stall >> text=Hinzufügen");
      const id = await T.evaluate(() => fmCfg.eigeneStaelle[0].id);
      assert((await zeile(T, id)).includes("Weide"), await zeile(T, id));
      assert.strictEqual(await wert(T, id), "");
      assert.strictEqual(await T.evaluate(i => fmOffenePlaetze().some(p => p.id === i), id), true, "neuer Stall muss offen sein");
      await waehle(T, id, "k:kuehe");
      assert.strictEqual(await tiere(), k0 + 12);
      await T.fill(`input.fm-eigen-anz[data-platz="${id}"]`, "20"); await T.press(`input.fm-eigen-anz[data-platz="${id}"]`, "Tab");
      await T.waitForFunction(n => /(\d+) Tiere/.test(document.querySelector('#fm-mischungen .fm-gruppe[data-karte="kuehe"]').innerText) && Number(document.querySelector('#fm-mischungen .fm-gruppe[data-karte="kuehe"]').innerText.match(/(\d+) Tiere/)[1]) === n, k0 + 20);
      // gleicher Name wie ein Herdenmanager-Stall → Hinweis
      await T.click("#fm-stall-neu"); await T.fill("#fm-neu-name", "stall 1"); await T.fill("#fm-neu-anz", "3");
      await T.click("#fm-neu-stall >> text=Hinzufügen");
      assert(T.meldungen.some(m => m.includes("gibt es schon")));
      await T.click("#fm-neu-stall >> text=Abbrechen");
      // Herdenmanager neu holen: eigener Stall bleibt, geht nicht an den Herdenmanager
      await T.evaluate(() => fmStallzahlenHolen(true)); await T.waitForTimeout(500);
      assert.strictEqual(await da(T, id), 1);
      const geschickt = await T.evaluate(i => Object.values(fmFressmengeTage()).some(t => i in t), id);
      assert.strictEqual(geschickt, false, "eigener Stall darf nicht an den Herdenmanager");
      await T.click(`tr.fm-zeile[data-platz="${id}"] .fm-eigen-weg`);
      assert.strictEqual(await da(T, id), 0);
      assert.strictEqual(await tiere(), k0);
      assert.strictEqual(await T.evaluate(() => fmCfg.eigeneStaelle.length), 0);
    });

    await pruefe("Ohne Herdenmanager: Ställe von Hand anlegen → Tierzahl im Rechner kommt aus den Ställen", async () => {
      const N = await neueSeite();
      await N.goto(`http://localhost:${PORT}/?emulator=1&testversion=1`);
      await zugang.warteAufApp(N, "emulator");
      await N.evaluate(() => { fmCfg.an = true; fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      assert.strictEqual(await N.evaluate(() => !!fmStall || !!fmCfg.kopplung), false);
      assert.strictEqual(await N.locator("#fm-staelle").count(), 1, "Kasten Ställe fehlt ohne Herdenmanager");
      const t0 = await N.textContent("#fm-staelle");
      assert(!t0.includes("Alle Tiere sind zugeordnet"), t0);
      for (const [n, a] of [["Kuhstall", "60"], ["Jungvieh", "25"]]) {
        await N.click("#fm-stall-neu"); await N.fill("#fm-neu-name", n); await N.fill("#fm-neu-anz", a);
        await N.click("#fm-neu-stall >> text=Hinzufügen");
      }
      const [a, b] = await N.evaluate(() => fmCfg.eigeneStaelle.map(x => x.id));
      await waehle(N, a, "k:kuehe"); await waehle(N, b, "nf");
      // Tierart von Hand: Jungvieh 12–18 Monate in einer Mischung ohne Reste → Menge kann geschätzt werden (Startwert-Frage)
      await N.locator(`select.fm-eigen-art[data-platz="${b}"]`).selectOption("jr2");
      await waehle(N, b, "k:faersen");
      const bed = await N.evaluate(() => [fmGruppeBedarf(fmGruppeFuerKarte("faersen")).tm, 25 * fmStandardWert("jr2", false)]);
      assert(bed[0] > 0 && Math.abs(bed[0] - bed[1]) < 0.01, "Bedarf " + bed);
      assert.strictEqual(await N.evaluate(() => (fmStartwertFrage() || {}).g === fmGruppeFuerKarte("faersen")), true, "Startwert-Frage fehlt");
      assert.strictEqual(await N.evaluate(() => fmQuelleName()), "Ställe");
      await waehle(N, b, "nf");
      assert((await kopf(N, "kuehe")).includes("60 Tiere"), await kopf(N, "kuehe"));
      assert((await N.textContent("#fm-nicht-zugeordnet")).includes("Alle Tiere sind zugeordnet"));
      assert.strictEqual(await N.evaluate(() => fmTierzahlGruppe(fmGruppeFuerKarte("kuehe"))), 60);
      assert.strictEqual(await N.evaluate(() => !!fmTierzahlLage("kuehe")), true, "Rechner bekommt die Tierzahl aus den Ställen nicht");
      await N.reload(); await zugang.warteAufApp(N, "emulator", true);
      await N.evaluate(() => { fmEinrichtungZu = false; showTab("fressmenge"); fmBauen(); });
      assert((await kopf(N, "kuehe")).includes("60 Tiere"), "nach Neuladen: " + await kopf(N, "kuehe"));
      const sf = N.meldungen.filter(m => m.startsWith("SEITENFEHLER")); if (sf.length) throw new Error(sf.slice(0, 3).join(" || "));
      await N.context().close();
    });

    await pruefe("Keine Seitenfehler", async () => {
      const sf = T.meldungen.filter(m => m.startsWith("SEITENFEHLER")); if (sf.length) throw new Error(sf.slice(0, 3).join(" || "));
    });
  } finally {
    await browser.close();
    server.close();
  }
  console.log(fehler ? `\nGRUPPEN-TEST ROT (${fehler} Fehler)` : "\nGRUPPEN-TEST GRÜN");
  process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
