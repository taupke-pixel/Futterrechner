// Test der 6 Fehlerbehebungen vom 29.11.2026 (Freigabe Fritz: „wenn dadurch keine Fehler bei der Fütterung entstehen“).
// Ohne Browser: die echten Funktionen werden aus index.html herausgelöst und mit Beispielzahlen nachgerechnet.
//   1. Regen-Zuschlag (übernommen) bleibt in der Restmischung erhalten, Stroh bleibt wie ohne Regen, History stimmt
//   2. „abladen bis“ der Restmischung = Endsumme der Tabelle (mit/ohne Rest, mit/ohne Regen)
//   3. „zusammen mischen“: Gruppe 2 bekommt denselben Regen-Zuschlag, keine Schein-Zugaben
//   4. „Volle Grundmischung“ + Waage wie geplant → kein „mehr gefüttert“
//   5. Futter umbenannt → Rest von Gruppe 2 aus der History wird dem neuen Namen zugeordnet
//   6. Restmischung ohne Tierzahl: Tiere = Zielgewicht ÷ Ration je Tier
// Normale Tage (ohne Regen, ohne Umbenennen, mit Tierzahl) müssen genau gleich bleiben.
// Start: node tests/regen-rest.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
function hol(name) {
  const i = src.indexOf("function " + name + "(");
  if (i < 0) return "";   // (noch) nicht vorhanden → Test wird rot, stürzt aber nicht ab
  let j = src.indexOf("{", i), d = 0, k = j;
  for (; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}") { d--; if (d === 0) break; } }
  return src.slice(i, k + 1);
}
const namen = ["num", "futterGleich", "futterEinmal", "futterFaktor", "futterName", "restQuellen", "restZiel", "restMenge", "restSumme", "restMischungZeilen", "restZusammensetzung", "restZielTiere", "restRationSicher", "restRation", "restRationSumme", "restHmTiere", "restTiere", "restRechenTiere", "kopie", "defItems",
  "restAuffuellen", "restWasserNormal", "fmRestPro0", "zusammenPlan", "zusammenPlanFest", "zusammenPlanRechnen", "kuehe2Zusammen", "zusammenSpeichern", "zusammenEintraege", "zusammenEcht2", "futterNameMerken", "fmIso", "fmZuschlagZeile", "fmRegenFaktoren", "fmMitRegen", "fmMitHitze", "fmOhneRegen", "hzSchluessel", "fmWetterRunden", "fmSilageName",
  "fmRestNassWasser", "fmRestWaageFaktor", "fmRestAbladenGesamt", "fmRegenEchteMengen"];
const code = `const RESTMISCHUNG_GRUPPEN = ["kuehe","kuehe2","faersen","trocken","kaelber"]; const REST_ALLE = [...RESTMISCHUNG_GRUPPEN,"bullen"], REST_FELDER = ["rest","rest2","rest3","rest4","rest5","rest6"];
const RESTMISCHUNG_ZIELE = ["bullen","kuehe","kuehe2","faersen","trocken","kaelber"];
function fmWert(n){ return n==="waageToleranz" ? 50 : 0; }
function fmAn(){ return fmCfg.an===true; }
function neuAn(){ return true; }   // „zusammen mischen“ und diese Rechnung gibt es nur mit Fressmenge (25.12.)
function alreadySavedToday(){ return false; }
function save(){} function saveHistoryStorage(){} function saveLagerStorage(){} function buildCalc(){} function buildHistory(){}
function getToday(){ const d=new Date(); return String(d.getDate()).padStart(2,"0")+"."+String(d.getMonth()+1).padStart(2,"0")+"."+d.getFullYear(); }
var restbullenEnde=null; var restRationFrisch=false; var fmStall=null;
` + namen.map(hol).join("\n");
function neu(data, globalCfg, historyData, fmCfg) {
  const ctx = { data, globalCfg, historyData: historyData || [], fmCfg: fmCfg || { an: false }, lagerData: { agf: { bestand: 0 }, mlf: { bestand: 0 }, wasser: { bestand: 0 } },
    Math, Date, String, Array, Map, Object, JSON, isNaN, parseFloat, isFinite, Infinity, console };
  vm.createContext(ctx); vm.runInContext(code, ctx); return ctx;
}
const it = (name, kg) => ({ name, kg }), ty = (type, kg) => ({ type, kg });
const g0 = { agfName: "AGF", mlfName: "MLF", wasserName: "Wasser", agfKg: 1, mlfKg: 1, wasserKg: 1, restQuellen: ["kuehe"], restZiel: "bullen" };
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const heuteIso = iso(new Date());
const tagStr = n => { const x = new Date(); x.setDate(x.getDate() - n); return String(x.getDate()).padStart(2, "0") + "." + String(x.getMonth() + 1).padStart(2, "0") + "." + x.getFullYear(); };

let fehler = 0;
function pruefe(name, ok, info) { console.log((ok ? "✔ " : "✘ ") + name + (ok ? "" : "  → " + (info || ""))); if (!ok) fehler++; }
const nah = (a, b, t = 0.01) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= t;

// Tabelle der Restmischung wie buildRestBullen: je Zeile Soll, Summe (lauf), und was gespeichert wird (Soll − Ist > 0)
function tabelle(c) {
  const d = c.data, r = d.restbullen, bull = c.restRation(), auff = c.restAuffuellen();
  const tiere = r.anz || (c.restZielTiere ? c.restZielTiere() : 0);
  let lauf = (c.num(r.rest) || 0) + (c.restQuellen().length > 1 ? (c.num(r.rest2) || 0) : 0);
  const zeilen = [], gespeichert = {};
  c.restMischungZeilen().forEach(({ it, ist }) => {
    if (it.type && !bull.some(b => b.type === it.type && b.kg > 0)) return;
    const b = bull.find(b => (it.type && b.type) ? it.type === b.type : b.name === it.name);
    let soll = b ? b.kg * (c.restZielTiere ? tiere : (r.anz || c.num(r.ziel) / (b.kg || 1))) : 0;
    if (auff && auff.has(b)) soll = auff.get(b);
    lauf += Math.max(0, soll - ist);
    if (soll - ist > 0) gespeichert[c.futterName(it)] = soll - ist;
    zeilen.push({ name: c.futterName(it), ist, soll });
  });
  const restDa = (c.num(r.rest) || 0) + (c.restQuellen().length > 1 ? (c.num(r.rest2) || 0) : 0) > 0;
  return { zeilen, ende: restDa && lauf > 0 ? lauf : null, lauf, gespeichert, soll: n => (zeilen.find(z => z.name === n) || {}).soll };
}
// Regen-Zuschlag „übernehmen“ wie fmWetterUebernehmen (Silage-Zeilen um p % erhöhen, Zuschlag merken)
function regenUebernehmen(data, k, namenProzent, fmCfg) {
  const l = [];
  data[k].items.forEach((it, i) => { const p = namenProzent[it.name]; if (p) { const vorher = it.kg; it.kg = Math.round(vorher * (1 + p / 100) * 100) / 100; l.push({ i, typ: null, name: it.name, vorher, nachher: it.kg, p }); } });
  fmCfg.tagesZuschlag = fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.datum === heuteIso ? fmCfg.tagesZuschlag : { datum: heuteIso, art: "regen", prozent: 10, karten: {} };
  fmCfg.tagesZuschlag.karten[k] = l;
}

// ---------- 1 + 2: Restmischung mit Regen-Zuschlag ----------
const bullenDaten = (rest) => ({
  kuehe: { items: [it("Maissilage", 30), it("Grassilage", 15), ty("mlf", 5)], anz: 50 },
  bullen: { items: [it("Maissilage", 20), it("Stroh", 2), ty("mlf", 0.5)], anz: 100 },
  restbullen: { rest, rest2: 0, ziel: 2250, anz: 100 },
  restRation: { items: [it("Maissilage", 20), it("Stroh", 2), ty("mlf", 0.5)] },   // eigene Ration der Restmischung (seit 02.12.: Kopie der Bullen-Ration)
});
{
  // Normal (ohne Regen) mit 400 kg Rest
  const cN = neu(bullenDaten(400), { ...g0 }, [], { an: true });
  const tN = tabelle(cN);
  pruefe("1 normal: Mais 1890,9 / Stroh 189,1 (wie bisher)", nah(tN.soll("Maissilage"), 1890.9, 0.05) && nah(tN.soll("Stroh"), 189.1, 0.05), JSON.stringify(tN.zeilen));
  // Mit Regen +10 % auf Mais übernommen
  const d = bullenDaten(400), fm = { an: true };
  regenUebernehmen(d, "restRation", { Maissilage: 10 }, fm);
  const cR = neu(d, { ...g0 }, [], fm);
  const tR = tabelle(cR);
  const zuschlag = (tN.soll("Maissilage") - 240) * 0.1;   // 10 % auf das, was dazugeladen wird
  pruefe("1 Regen: Stroh bleibt wie ohne Regen", nah(tR.soll("Stroh"), tN.soll("Stroh"), 0.01), `Stroh ${tR.soll("Stroh")} statt ${tN.soll("Stroh")}`);
  pruefe("1 Regen: Mais bekommt den Zuschlag obendrauf (≈" + (tN.soll("Maissilage") + zuschlag).toFixed(1) + ")", nah(tR.soll("Maissilage"), tN.soll("Maissilage") + zuschlag, 0.05), `Mais ${tR.soll("Maissilage")}`);
  pruefe("1 Regen: Endsumme = normale Endsumme + Zuschlag", nah(tR.ende, tN.ende + zuschlag, 0.05), `${tR.ende} statt ${tN.ende + zuschlag}`);
  // History-Rückrechnung: gespeichert wird Soll − Ist, fmRegenEchteMengen teilt durch 1,1 → muss wieder die normale Menge sein
  const e = { kategorie: "restbullen", futter: Object.entries(tR.gespeichert).map(([name, kg]) => ({ name, kg })) };
  cR.historyData.unshift(e);
  if (cR.fmRegenEchteMengen) cR.fmRegenEchteMengen(null);
  const echtMais = (e.futter.find(f => f.name === "Maissilage") || {}).kg;
  pruefe("1 Regen: History nach Rückrechnung = normale Menge Mais", nah(echtMais, tN.gespeichert.Maissilage, 0.01), `${echtMais} statt ${tN.gespeichert.Maissilage}`);
  // 2: abladen bis = Endsumme der Tabelle
  for (const [name, c, t] of [["normal mit Rest", cN, tN], ["Regen mit Rest", cR, tR]]) {
    c.restbullenEnde = t.ende; vm.runInContext("restbullenEnde=" + JSON.stringify(t.ende), c);
    const ab = c.fmRestAbladenGesamt ? c.fmRestAbladenGesamt() : NaN;
    pruefe(`2 abladen bis (${name}) = Tabelle ${t.ende && t.ende.toFixed(1)}`, nah(ab, t.ende, 0.05), String(ab));
  }
  // ohne Rest
  const cN0 = neu(bullenDaten(0), { ...g0 }, [], { an: true }), tN0 = tabelle(cN0);
  const d0 = bullenDaten(0), fm0 = { an: true }; regenUebernehmen(d0, "restRation", { Maissilage: 10 }, fm0);
  const cR0 = neu(d0, { ...g0 }, [], fm0), tR0 = tabelle(cR0);
  for (const [name, c, t] of [["normal ohne Rest", cN0, tN0], ["Regen ohne Rest", cR0, tR0]]) {
    vm.runInContext("restbullenEnde=null", c);
    const ab = c.fmRestAbladenGesamt ? c.fmRestAbladenGesamt() : NaN;
    pruefe(`2 abladen bis (${name}) = Tabelle ${t.lauf.toFixed(1)}`, nah(ab, t.lauf, 0.05), String(ab));
  }
  pruefe("1 Regen ohne Rest: Mais 2200 (wie bisher)", nah(tR0.soll("Maissilage"), 2200, 0.001), String(tR0.soll("Maissilage")));
}

// ---------- 3: zusammen mischen + Regen ----------
const zusDaten = (voll, g2gras) => ({
  kuehe: { items: [it("Grassilage", 20), it("Maissilage", 20), ty("mlf", 5)], anz: 50 },
  kuehe2: { items: [it("Grassilage", g2gras), it("Maissilage", 20), ty("mlf", 5)], anz: 40, zusVoll: voll || null },
});
const g2Menge = p => Object.fromEntries(p.zeilen2.map(z => [z.it.name || z.it.type, +(z.ist + Math.max(0, z.diff)).toFixed(3)]));
for (const [voll, g2gras] of [[false, 20], [true, 18]]) {
  const cN = neu(zusDaten(voll, g2gras), { ...g0, kuehe2Modus: "zusammen" }, [], { an: true });
  const pN = cN.zusammenPlan(), mN = g2Menge(pN);
  const d = zusDaten(voll, g2gras), fm = { an: true };
  regenUebernehmen(d, "kuehe", { Grassilage: 10 }, fm);
  const cR = neu(d, { ...g0, kuehe2Modus: "zusammen" }, [], fm);
  const pR = cR.zusammenPlan(), mR = g2Menge(pR);
  const art = voll ? "voll" : "normal";
  pruefe(`3 (${art}) Anteil Grundmischung bleibt (f ${pN.f.toFixed(3)})`, nah(pR.f, pN.f, 1e-9), `f ${pR.f}`);
  pruefe(`3 (${art}) Gruppe 2 Gras +10 %`, nah(mR.Grassilage, mN.Grassilage * 1.1, 0.01), `${mR.Grassilage} statt ${mN.Grassilage * 1.1}`);
  pruefe(`3 (${art}) Gruppe 2 Mais/MLF unverändert, keine Schein-Zugabe`, nah(mR.Maissilage, mN.Maissilage) && nah(mR.mlf, mN.mlf) && pR.zugabe.length === pN.zugabe.length, JSON.stringify([mN, mR, pR.zugabe.map(z => [z.it.name || z.it.type, z.kg])]));
  // History beider Gruppen nach Rückrechnung = wie ohne Regen
  cR.zusammenSpeichern(); cN.zusammenSpeichern();
  cR.fmRegenEchteMengen(null);
  const vgl = (c, kat) => Object.fromEntries(c.historyData.find(e => e.kategorie === kat).futter.map(f => [f.name, +f.kg.toFixed(3)]));
  for (const kat of ["kuehe", "kuehe2"]) pruefe(`3 (${art}) History ${kat} nach Rückrechnung = ohne Regen`, JSON.stringify(vgl(cR, kat)) === JSON.stringify(vgl(cN, kat)), JSON.stringify([vgl(cN, kat), vgl(cR, kat)]));
  // Getrennt speichern (Fritz 30.11.): erst Stall 1, dann Gruppe 2 – je mit Rückrechnung wie die Hülle um zusammenSpeichern
  {
    const dS = zusDaten(voll, g2gras), fmS = { an: true };
    regenUebernehmen(dS, "kuehe", { Grassilage: 10 }, fmS);
    const cS = neu(dS, { ...g0, kuehe2Modus: "zusammen" }, [], fmS);
    vm.runInContext(`alreadySavedToday = cat => historyData.some(e => e.datum === getToday() && e.kategorie === cat);`, cS);
    for (const nr of [1, 2]) { const v = cS.historyData[0]; cS.zusammenSpeichern(nr); cS.fmRegenEchteMengen(v); }
    for (const kat of ["kuehe", "kuehe2"]) pruefe(`3 (${art}) getrennt gespeichert: History ${kat} = gemeinsam gespeichert`, JSON.stringify(vgl(cS, kat)) === JSON.stringify(vgl(cR, kat)), JSON.stringify([vgl(cR, kat), vgl(cS, kat)]));
  }
}
// Normaler Tag ohne Regen, aber fmCfg mit Zuschlag von gestern → nichts ändert sich
{
  const d = zusDaten(false, 20), fm = { an: true, tagesZuschlag: { datum: "2000-01-01", art: "regen", karten: { kuehe: [{ i: 0, name: "Grassilage", vorher: 20, nachher: 22 }] } } };
  const p = neu(d, { ...g0, kuehe2Modus: "zusammen" }, [], fm).zusammenPlan();
  pruefe("3 Zuschlag von gestern wirkt nicht", nah(g2Menge(p).Grassilage, 800, 1e-9), JSON.stringify(g2Menge(p)));
}

// ---------- 4: volle Grundmischung + Waage wie geplant ----------
{
  const d = zusDaten(true, 18), c = neu(d, { ...g0, kuehe2Modus: "zusammen" }, [], { an: true });
  const p0 = c.zusammenPlan(); d.kuehe2.zusRest = p0.geplant; d.kuehe2.zusRestTag = tagStr(0);
  c.zusammenSpeichern();
  const e2 = c.historyData.find(e => e.kategorie === "kuehe2");
  pruefe("4 voll + Waage = Plan: kein e2.mehr", e2.mehr === undefined, "e2.mehr=" + e2.mehr);
  // wirklich mehr verladen (Stall 1 weniger abgeladen → 200 kg mehr Rest) → mehr bleibt
  const d2 = zusDaten(true, 18), c2 = neu(d2, { ...g0, kuehe2Modus: "zusammen" }, [], { an: true });
  const q0 = c2.zusammenPlan(); d2.kuehe2.zusRest = q0.geplant + 200; d2.kuehe2.zusRestTag = tagStr(0);
  c2.zusammenSpeichern();
  const f2 = c2.historyData.find(e => e.kategorie === "kuehe2");
  pruefe("4 voll + 200 kg mehr Rest: e2.mehr ≈ 200", nah(f2.mehr, 200, 0.5), "e2.mehr=" + f2.mehr);
  // nicht voll, 200 kg mehr → wie bisher
  const d3 = zusDaten(false, 20), c3 = neu(d3, { ...g0, kuehe2Modus: "zusammen" }, [], { an: true });
  const r0 = c3.zusammenPlan(); d3.kuehe2.zusRest = r0.geplant + 200; d3.kuehe2.zusRestTag = tagStr(0);
  c3.zusammenSpeichern();
  pruefe("4 normal + 200 kg mehr Rest: e2.mehr = 200 (wie bisher)", nah(c3.historyData.find(e => e.kategorie === "kuehe2").mehr, 200, 1e-6));
}

// ---------- 5: Umbenennen, Rest Gruppe 2 aus der History ----------
{
  const mk = () => ({
    kuehe: { items: [it("Grassilage", 20), it("Maissilage", 20)], anz: 50 },
    kuehe2: { items: [it("Grassilage", 20), it("Maissilage", 20), ty("mlf", 5)], anz: 40 },
    bullen: { items: [it("Grassilage", 10), it("Maissilage", 10)], anz: 100 }, restbullen: { rest: 0, rest2: 450, ziel: 2000, anz: 100 },
  });
  const hist = () => [{ kategorie: "kuehe2", datum: tagStr(0), futter: [{ name: "Grassilage", kg: 800 }, { name: "Maissilage", kg: 800 }, { name: "MLF", kg: 200 }], mlf: 200 }];
  const gc = { ...g0, kuehe2Modus: "zusammen", restQuellen: ["kuehe", "kuehe2"] };
  const zeilen = c => c.restMischungZeilen().map(z => [z.it.name || z.it.type, +z.ist.toFixed(1)]);
  const normal = zeilen(neu(mk(), gc, hist()));
  // in allen drei Rationen umbenannt (Buchstabe für Buchstabe wie beim Tippen)
  const d = mk(), c = neu(d, gc, hist());
  for (const cat of ["kuehe", "kuehe2", "bullen"]) {
    const i = d[cat].items.findIndex(x => x.name === "Grassilage");
    for (const neuName of ["Grassilage ", "Grassilage n", "Grassilage ne", "Grassilage neu"]) { if (c.futterNameMerken) c.futterNameMerken(cat, i, neuName); d[cat].items[i].name = neuName; }
  }
  const um = zeilen(c);
  pruefe("5 umbenannt: keine Zeile mit altem Namen, Rest zählt beim neuen", JSON.stringify(um) === JSON.stringify(normal.map(([n, v]) => [n === "Grassilage" ? "Grassilage neu" : n, v])), JSON.stringify([normal, um]));
  // nur in Bullen umbenannt (Kühe/Gruppe 2 heißen weiter „Grassilage“) → keine Zuordnung zum neuen Namen
  const d2 = mk(), c2 = neu(d2, gc, hist());
  const j = d2.bullen.items.findIndex(x => x.name === "Grassilage"); if (c2.futterNameMerken) c2.futterNameMerken("bullen", j, "Heu"); d2.bullen.items[j].name = "Heu";
  pruefe("5 anderes Futter nur bei Bullen: Rest-Gras bleibt Gras", JSON.stringify(zeilen(c2).slice(0, 3)) === JSON.stringify(normal.slice(0, 3)), JSON.stringify(zeilen(c2)));
  // ohne Umbenennen-Merker (z. B. alte Daten): wie bisher eigene Zeile
  const d3 = mk(); ["kuehe", "kuehe2", "bullen"].forEach(cat => d3[cat].items[0].name = "Heu");
  const z3 = zeilen(neu(d3, gc, hist()));
  pruefe("5 Futter ersetzt ohne Umbenennen-Merker: altes Futter bleibt eigene Zeile", z3.some(([n]) => n === "Grassilage"), JSON.stringify(z3));
}

// ---------- 6: Tierzahl 0, Zielgewicht > 0 ----------
{
  const d = { kuehe: { items: [it("Maissilage", 30), ty("mlf", 5)], anz: 50 }, bullen: { items: [it("Maissilage", 20), it("Stroh", 2), ty("mlf", 0.5)] }, restbullen: { rest: 5, ziel: 10, anz: 0 } };
  const c = neu(d, { ...g0 });
  const t = tabelle(c);
  const tiere = 10 / 22.5;
  pruefe("6 anz 0, Ziel 10: MLF Soll = 0,5 × 10/22,5", nah(t.soll("MLF"), 0.5 * tiere, 0.001), JSON.stringify(t.zeilen));
  pruefe("6 anz 0, Ziel 10: Endsumme = Zielgewicht", nah(t.lauf, 10, 0.01), String(t.lauf));
  // ohne Rest
  const d2 = { kuehe: d.kuehe, bullen: d.bullen, restbullen: { rest: 0, ziel: 10, anz: 0 } };
  const t2 = tabelle(neu(d2, { ...g0 }));
  pruefe("6 anz 0, Ziel 10, ohne Rest: Summe = 10", nah(t2.lauf, 10, 1e-9), JSON.stringify(t2.zeilen));
}

console.log(fehler ? `REGEN-REST ROT (${fehler})` : "REGEN-REST GRÜN");
process.exit(fehler ? 1 : 0);
