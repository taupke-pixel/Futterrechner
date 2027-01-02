// Hitze-Abzug (übernommen) wirkt wie der Regen-Zuschlag (Freigabe Fritz 29.11. „Hitze auch machen“):
//   1. Restmischung: Abzug nur auf das, was dazugeladen wird; „abladen bis“ = Tabellen-Endsumme (mit/ohne Rest)
//   2. zusammen mischen: der Abzug kommt bei Gruppe 2 an; History = wirklich gefütterte Menge; rückgängig = wie normal
// Tage ohne Hitze bleiben gleich (siehe regen-rest.js und vergleich.js). Ohne Browser.
// Start: node tests/hitze-rest.js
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
// Hitze-Abzug „übernehmen“ wie fmWetterUebernehmen (alle Futter mit kg > 0 um p % kleiner, auf 0,01 gerundet)
function hitzeUebernehmen(data, k, p, fmCfg) {
  const l = [];
  data[k].items.forEach((it, i) => { if (it.kg > 0) { const vorher = it.kg; it.kg = Math.round(vorher * (1 + p / 100) * 100) / 100; l.push({ i, typ: it.type || null, name: it.type ? null : it.name, vorher, nachher: it.kg, p }); } });
  fmCfg.tagesZuschlag = fmCfg.tagesZuschlag && fmCfg.tagesZuschlag.datum === heuteIso ? fmCfg.tagesZuschlag : { datum: heuteIso, art: "hitze", prozent: p, karten: {} };
  fmCfg.tagesZuschlag.karten[k] = l;
}
// zurücknehmen wie fmWetterZurueck
function zurueck(data, k, fmCfg) { const l = fmCfg.tagesZuschlag.karten[k]; l.forEach(x => { data[k].items[x.i].kg = x.vorher; }); delete fmCfg.tagesZuschlag.karten[k]; }

// ---------- 1: Restmischung mit Hitze-Abzug ----------
const bullenDaten = (rest) => ({
  kuehe: { items: [it("Maissilage", 30), it("Grassilage", 15), ty("mlf", 5)], anz: 50 },
  bullen: { items: [it("Maissilage", 20), it("Stroh", 2), ty("mlf", 0.5)], anz: 100 },
  restbullen: { rest, rest2: 0, ziel: 2250, anz: 100 },
  restRation: { items: [it("Maissilage", 20), it("Stroh", 2), ty("mlf", 0.5)] },   // eigene Ration der Restmischung (seit 02.12.: Kopie der Bullen-Ration)
});
{
  const cN = neu(bullenDaten(400), { ...g0 }, [], { an: true }), tN = tabelle(cN);
  const d = bullenDaten(400), fm = { an: true };
  hitzeUebernehmen(d, "restRation", -10, fm);
  const cH = neu(d, { ...g0 }, [], fm), tH = tabelle(cH);
  // erwartet wie beim Regen: aufs Zielgewicht mit der normalen Ration, der Abzug nur auf das, was dazugeladen wird
  const z = tN.zeilen.map(x => x.name);
  for (const n of ["Maissilage", "Stroh"]) {
    const ist = tN.zeilen.find(x => x.name === n).ist, soll = ist + (tN.soll(n) - ist) * 0.9;
    pruefe(`1 Hitze mit Rest: ${n} = Rest + 90 % vom Dazugeladenen (${soll.toFixed(1)})`, nah(tH.soll(n), soll, 0.05), `${tH.soll(n)} (normal ${tN.soll(n)})`);
  }
  pruefe("1 Hitze mit Rest: MLF −10 % (Kraft wie in der Ration)", nah(tH.soll("MLF"), 0.45 * 100, 1e-9), String(tH.soll("MLF")));
  pruefe("1 Hitze mit Rest: Endsumme kleiner als normal", tH.ende < tN.ende - 1, `${tH.ende} / ${tN.ende}`);
  // abladen bis = Endsumme der Tabelle
  vm.runInContext("restbullenEnde=" + JSON.stringify(tH.ende), cH);
  pruefe(`1 Hitze mit Rest: abladen bis = Tabelle ${tH.ende.toFixed(1)}`, nah(cH.fmRestAbladenGesamt(), tH.ende, 0.05), String(cH.fmRestAbladenGesamt()));
  // ohne Rest: Ration −10 %, abladen bis = Tabellen-Summe
  const d0 = bullenDaten(0), fm0 = { an: true }; hitzeUebernehmen(d0, "restRation", -10, fm0);
  const c0 = neu(d0, { ...g0 }, [], fm0), t0 = tabelle(c0);
  pruefe("1 Hitze ohne Rest: Mais 1800 (−10 %)", nah(t0.soll("Maissilage"), 1800, 1e-6), String(t0.soll("Maissilage")));
  vm.runInContext("restbullenEnde=null", c0);
  pruefe(`1 Hitze ohne Rest: abladen bis = Tabelle ${t0.lauf.toFixed(1)}`, nah(c0.fmRestAbladenGesamt(), t0.lauf, 0.05), String(c0.fmRestAbladenGesamt()));
  // rückgängig → genau wie normal
  zurueck(d, "restRation", fm);
  const tZ = tabelle(neu(d, { ...g0 }, [], fm));
  pruefe("1 Hitze rückgängig: Tabelle wie normal", JSON.stringify(tZ.zeilen) === JSON.stringify(tN.zeilen) && tZ.ende === tN.ende, JSON.stringify([tZ.zeilen, tN.zeilen]));
}

// ---------- 2: zusammen mischen + Hitze ----------
const zusDaten = (voll, g2gras) => ({
  kuehe: { items: [it("Grassilage", 20), it("Maissilage", 20), ty("mlf", 5)], anz: 50 },
  kuehe2: { items: [it("Grassilage", g2gras), it("Maissilage", 20), ty("mlf", 5), ty("agf", 2)], anz: 40, zusVoll: voll || null },
});
const g2Menge = p => Object.fromEntries(p.zeilen2.map(z => [z.it.name || z.it.type, +(z.ist + Math.max(0, z.diff)).toFixed(3)]));
for (const [voll, g2gras] of [[false, 20], [true, 18], [false, 25]]) {
  const art = (voll ? "voll" : "normal") + " Gras " + g2gras;
  const cN = neu(zusDaten(voll, g2gras), { ...g0, kuehe2Modus: "zusammen" }, [], { an: true });
  const pN = cN.zusammenPlan(), mN = g2Menge(pN);
  const d = zusDaten(voll, g2gras), fm = { an: true };
  hitzeUebernehmen(d, "kuehe", -10, fm);
  const cH = neu(d, { ...g0, kuehe2Modus: "zusammen" }, [], fm);
  const pH = cH.zusammenPlan(), mH = g2Menge(pH);
  pruefe(`2 (${art}) Anteil Grundmischung bleibt (f ${pN.f.toFixed(3)})`, nah(pH.f, pN.f, 1e-9), `f ${pH.f}`);
  const ok = Object.keys(mN).every(n => nah(mH[n], mN[n] * 0.9, 0.01));
  pruefe(`2 (${art}) Gruppe 2 bekommt überall −10 %`, ok, JSON.stringify([mN, mH]));
  pruefe(`2 (${art}) keine Schein-Zugaben`, pH.zugabe.length === pN.zugabe.length, JSON.stringify(pH.zugabe.map(z => [z.it.name || z.it.type, z.kg])));
  // History: gespeichert wird, was wirklich gefüttert wurde (−10 %); Rückrechnung gibt es nur beim Regen (Wasser)
  cH.zusammenSpeichern(); cN.zusammenSpeichern(); cH.fmRegenEchteMengen(null);
  const ges = (c, kat) => c.historyData.find(e => e.kategorie === kat).gesamt;
  for (const kat of ["kuehe", "kuehe2"]) pruefe(`2 (${art}) History ${kat} = 90 % von normal`, nah(ges(cH, kat), ges(cN, kat) * 0.9, 0.5), `${ges(cH, kat)} / ${ges(cN, kat)}`);
  // rückgängig → wie normal
  zurueck(d, "kuehe", fm);
  const mZ = g2Menge(neu(d, { ...g0, kuehe2Modus: "zusammen" }, [], fm).zusammenPlan());
  pruefe(`2 (${art}) rückgängig: Gruppe 2 wie normal`, JSON.stringify(mZ) === JSON.stringify(mN), JSON.stringify([mZ, mN]));
}
// Hitze von gestern wirkt heute nicht
{
  const fm = { an: true, tagesZuschlag: { datum: "2000-01-01", art: "hitze", karten: { kuehe: [{ i: 0, name: "Grassilage", vorher: 20, nachher: 18 }] } } };
  const p = neu(zusDaten(false, 20), { ...g0, kuehe2Modus: "zusammen" }, [], fm).zusammenPlan();
  pruefe("2 Hitze von gestern wirkt nicht", nah(g2Menge(p).Grassilage, 800, 1e-9), JSON.stringify(g2Menge(p)));
}
console.log(fehler ? `\nHITZE-REST-TEST ROT (${fehler} Fehler)` : "\nHITZE-REST-TEST GRÜN");
process.exit(fehler ? 1 : 0);
