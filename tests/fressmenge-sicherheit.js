// Sicherheitscheck der Testversion (09.12.2026, S1–S12): Maskierung, Prüfung fremder Daten, Lernfaktor, Zeitstempel.
// Ohne Browser: echte Funktionen aus index.html. Start: node tests/fressmenge-sicherheit.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
function hol(name) {
  const i = src.indexOf("function " + name + "("); if (i < 0) throw new Error("fehlt: " + name);
  let j = src.indexOf("{", i), d = 0, k = j;
  for (; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}") { d--; if (d === 0) break; } }
  return src.slice(i, k + 1);
}
// const NAME=… bis zum Ende der Anweisung (erstes „;“ am Zeilenende nach ausgeglichenen Klammern)
function holConst(name) {
  const i = src.indexOf("const " + name + "="); if (i < 0) throw new Error("fehlt: " + name);
  let d = 0, k = i;
  for (; k < src.length; k++) { const c = src[k]; if ("{[(".includes(c)) d++; else if ("}])".includes(c)) d--; else if (c === ";" && d === 0) break; }
  return src.slice(i, k + 1);
}
const code = `function fmIso(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
var gespeichert=0, meldungen=[], tag={};
function fmSpeichern(){ gespeichert++; } function buildCalc(){} function fmAndersZu(){} function fmTageMerken(){} function fmLernTsAnpassen(){} function fmKarteLernMit(){}
function fmTag(){ return tag; } function alert(t){ meldungen.push(t); }
function fmGruppen(){ return GRUPPEN; } function fmAbladenSoll(){ return 100; }
var document={ getElementById:id=>id==="fm-anders-kg" ? FELD : null };
` + ["FM_TEIL_NAME", "FM_TEIL_ART", "fmIstObjekt", "fmEndlich", "FM_KG_GRENZE"].map(holConst).join("\n") + "\n"
  + ["fmEsc", "fmJs", "fmIdOk", "fmAnzahlOk", "fmTeilOk", "fmCfgPruefen", "fmTeilSetzen", "fmRest", "fmStallPruefen", "fmMlpPruefen",
    "fmStandPruefen", "fmLern", "zahlLesen", "fmAbladenKorrigieren"].map(hol).join("\n");
let fehler = 0;
const pruefe = (n, ok, info) => { console.log((ok ? "✔ " : "✘ ") + n + (ok ? "" : "  → " + info)); if (!ok) fehler++; };
function neu(fmCfg) {
  const ctx = { fmCfg: fmCfg || {}, GRUPPEN: [], FELD: { value: "" }, Math, Date, String, Object, JSON, Number, Array, console: { error() {}, log() {} } };
  vm.createContext(ctx); vm.runInContext(code, ctx); return ctx;
}
const c = neu();
// --- S3: Maskierung für HTML und für JS in onclick ---
const html = t => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
for (const t of ["Mais'", "Mais\\'", 'Grass"ilage', "<script>alert(1)</script>", "a\\b", "Kälber & Co"]) {
  const a = c.fmJs(t);
  pruefe(`fmJs ${JSON.stringify(t)}: keine rohen Zeichen ' " < > im Attribut`, !/['"<>]/.test(a), a);
  // Browser: Attribut entschlüsseln, dann als JS ausführen → genau der Text kommt an
  let an = null; vm.runInNewContext(`f(${html(a)})`, { f: x => { an = x; } });
  pruefe(`fmJs ${JSON.stringify(t)}: kommt als derselbe Text an`, an === t, an);
}
pruefe("fmEsc maskiert ' und \"", c.fmEsc(`a'b"c<d>&`) === "a&#39;b&quot;c&lt;d&gt;&amp;", c.fmEsc(`a'b"c<d>&`));
pruefe("fmEsc: normaler Name bleibt", c.fmEsc("Maissilage 2026") === "Maissilage 2026", c.fmEsc("Maissilage 2026"));
// --- S2/S10: Herdenmanager-Daten ---
pruefe("Kennung ok: stall1, sk:l, iglu:1, b-links, Kälber", ["stall1", "sk:l", "iglu:1", "b-links", "Kälber"].every(c.fmIdOk), "");
pruefe("Kennung abgelehnt: ' \" < \\ ( leer", ["a'b", 'a"b', "<b>", "a\\b", "x');alert(1);('", "", null, 5].every(x => !c.fmIdOk(x)), "");
const st = c.fmStallPruefen({ stand: "2026-12-09T10:00:00Z", eintraege: {
  stall1: { id: "stall1", name: "Stall 1", typ: "stall", anzahl: 30, gruppen: [{ art: "laktierend", anzahl: "28" }] },
  "x');alert(1);('": { id: "x');alert(1);('", name: "böse", typ: "stall", anzahl: 5 },
  stall2: { id: "stall2", name: "Stall 2", typ: "stall", anzahl: "1e999", stall: "a'b" } } });
pruefe("ungültige Herdenmanager-Kennung fällt weg", !("x');alert(1);('" in st.eintraege) && Object.keys(st.eintraege).length === 2, Object.keys(st.eintraege));
pruefe("Tierzahl: gültige bleibt, unendlich → 0", st.eintraege.stall1.anzahl === 30 && st.eintraege.stall2.anzahl === 0, JSON.stringify(st.eintraege));
pruefe("Tierzahl in Gruppen als Zahl", st.eintraege.stall1.gruppen[0].anzahl === 28, JSON.stringify(st.eintraege.stall1.gruppen));
pruefe("ungültiger Stall-Verweis → null", st.eintraege.stall2.stall === null, st.eintraege.stall2.stall);
const r = c.fmRest({ mapValue: { fields: { __proto__x: { stringValue: "ok" }, ["__proto__"]: { mapValue: { fields: { boese: { booleanValue: true } } } }, constructor: { stringValue: "x" } } } });
pruefe("REST: __proto__/constructor übersprungen", ({}).boese === undefined && r.boese === undefined && !Object.prototype.hasOwnProperty.call(r, "constructor") && r.__proto__x === "ok", JSON.stringify(r));
// --- S6: geteilte Teile mit falscher Art ---
{ const d = neu({ gruppen: [{ id: "g1", karte: "kuehe" }], an: true, milchpreis: 45 });
  pruefe("Teil mit falscher Art (gruppen als Text) wird ignoriert", d.fmTeilSetzen("gruppen", JSON.stringify("kaputt")) === false && Array.isArray(d.fmCfg.gruppen) && d.fmCfg.gruppen[0].id === "g1", JSON.stringify(d.fmCfg.gruppen));
  pruefe("Gruppe mit böser Kennung wird ignoriert", d.fmTeilSetzen("gruppen", JSON.stringify([{ id: "g');alert(1);('" }])) === false && d.fmCfg.gruppen[0].id === "g1", JSON.stringify(d.fmCfg.gruppen));
  pruefe("Schalter als Text wird ignoriert", d.fmTeilSetzen("an", '"ja"') === false && d.fmCfg.an === true, d.fmCfg.an);
  pruefe("Wert unter Erweitert: unendlich nicht möglich (JSON) / Text ignoriert", d.fmTeilSetzen("w_restZuschlag", '"5"') === false && d.fmCfg.werte === undefined, JSON.stringify(d.fmCfg.werte));
  pruefe("richtiger Teil wird übernommen", d.fmTeilSetzen("milchpreis", "47.5") === true && d.fmCfg.milchpreis === 47.5, d.fmCfg.milchpreis);
  pruefe("Lernfaktor 0 von einem anderen Gerät wird ignoriert", d.fmTeilSetzen("lern", JSON.stringify({ g1: { faktor: 0 } })) === false && d.fmCfg.lern === undefined, JSON.stringify(d.fmCfg.lern));
  pruefe("Löschen geht weiter", d.fmTeilSetzen("milchpreis", undefined) === true && !("milchpreis" in d.fmCfg), JSON.stringify(d.fmCfg));
  const b = d.fmCfgPruefen({ gruppen: "x", an: true, werte: { a: 1, b: "2" }, unbekannt: [1] });
  pruefe("Backup: falsche Teile fallen weg, Rest bleibt", !("gruppen" in b) && b.an === true && JSON.stringify(b.werte) === '{"a":1}' && Array.isArray(b.unbekannt), JSON.stringify(b)); }
// --- S8: „Ab jetzt so“ mit 0 ---
{ const d = neu({ lern: { g1: { faktor: 2.5, seit: "2026-12-01" } } });
  d.GRUPPEN.push({ id: "g1", art: "ohne", karte: "faersen" });
  d.FELD.value = "0"; d.fmAbladenKorrigieren("g1", "stall1", "immer");
  pruefe("ist = 0 bei „Ab jetzt so“: Faktor bleibt", d.fmCfg.lern.g1.faktor === 2.5 && d.meldungen.length === 1, JSON.stringify(d.fmCfg.lern) + " " + d.meldungen);
  d.FELD.value = "1e400"; d.fmAbladenKorrigieren("g1", "stall1", "immer");
  pruefe("unendliche Eingabe abgelehnt", d.fmCfg.lern.g1.faktor === 2.5 && d.meldungen.length === 2, JSON.stringify(d.fmCfg.lern));
  d.FELD.value = "120"; d.fmAbladenKorrigieren("g1", "stall1", "immer");
  pruefe("gültige Eingabe rechnet wie bisher (2,5 × 120/100 = 3)", Math.abs(d.fmCfg.lern.g1.faktor - 3) < 1e-12, d.fmCfg.lern.g1.faktor);
  d.fmCfg.lern.g1.faktor = 0;
  pruefe("Faktor 0 gilt als „noch nicht geschätzt“", d.fmLern({ id: "g1" }) === null, JSON.stringify(d.fmLern({ id: "g1" })));
  // R18 (27.12.2026): ohne Schätzung gibt es nichts zu korrigieren – die Menge gilt nur für heute, eine Korrektur wird erst mit Schätzung gemerkt
  d.FELD.value = "90"; d.fmAbladenKorrigieren("g1", "stall1", "heute"); pruefe("„Nur heute“ ohne Schätzung: keine Korrektur gemerkt", !(d.fmCfg.korrekturen || []).length, JSON.stringify(d.fmCfg.korrekturen));
  d.fmCfg.lern.g1.faktor = 3; d.FELD.value = "0"; d.fmAbladenKorrigieren("g1", "stall1", "heute");
  pruefe("„Nur heute“ mit 0 geht weiter (Korrektur 0)", d.fmCfg.korrekturen && d.fmCfg.korrekturen[0].verh === 0, JSON.stringify(d.fmCfg.korrekturen)); }
// --- S9: Zeitstempel aus dem Betrieb ---
{ const jetzt = Date.now();
  const s = c.fmStandPruefen({ teile: { a: '"x"', b: '"y"', c: 5 }, zeiten: { a: jetzt, b: jetzt + 3 * 86400000, d: "1", e: -1 }, umfang: "viel" });
  // Uhr geht vor: Zeit bleibt gültig, sonst schicken sich zwei Geräte den Wert endlos hin und her (Gegenprüfung 25.12.2026)
  pruefe("Zeit in der Zukunft bleibt gültig, unsinnig große wird begrenzt", s.zeiten.a === jetzt && s.zeiten.b === jetzt + 3 * 86400000 && c.fmStandPruefen({ teile: {}, zeiten: { a: 1e300 } }).zeiten.a === 8e15, JSON.stringify(s.zeiten));
  pruefe("Zeit als Text / negativ ignoriert", !("d" in s.zeiten) && !("e" in s.zeiten), JSON.stringify(s.zeiten));
  pruefe("Teil nur als Text, umfang nur als Zahl", s.teile.a === '"x"' && !("c" in s.teile) && s.umfang === 0, JSON.stringify(s)); }
// --- S1: pdf.js mit isEvalSupported:false und Prüfsummen ---
pruefe("pdf.js: isEvalSupported:false", /getDocument\(\{ data:bytes, isEvalSupported:false \}\)/.test(src), "");
pruefe("pdf.js und Chart.js mit integrity + crossOrigin", (src.match(/s\.integrity="sha384-[A-Za-z0-9+/=]{64}"; s\.crossOrigin="anonymous"/g) || []).length === 2, "");
console.log(fehler ? `${fehler} Fehler` : "alles grün"); process.exit(fehler ? 1 : 0);
