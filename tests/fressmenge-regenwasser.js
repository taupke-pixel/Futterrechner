// Regen-Zuschlag „übernehmen“ kürzt das Wasser der Ration um das Mehr an Silage (Wunsch Fritz 09.12.2026).
// Ohne Browser: echte Funktionen aus index.html. Start: node tests/fressmenge-regenwasser.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
function hol(name) {
  const i = src.indexOf("function " + name + "("); if (i < 0) throw new Error("fehlt: " + name);
  let j = src.indexOf("{", i), d = 0, k = j;
  for (; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}") { d--; if (d === 0) break; } }
  return src.slice(i, k + 1);
}
const code = `function fmIso(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function fmAn(){ return true; } function kuehe2Zusammen(){ return false; } function fmSpeichern(){} function save(){} function buildCalc(){}
function saveHistoryStorage(){} function buildHistory(){} function fmCfgMerken(){}
var istTestversion=true, betriebId=null, fmSync={};
function futterName(it){ return it.type==="wasser" ? "Wasser" : it.type ? it.type : it.name; }
function fmWetterVorschlag(){ return VORSCHLAG; }
` + ["fmZuschlagZeile", "fmWetterUebernehmen", "fmWetterZurueck", "fmRegenEchteMengen"].map(hol).join("\n");
let fehler = 0;
const pruefe = (n, ok, info) => { console.log((ok ? "✔ " : "✘ ") + n + (ok ? "" : "  → " + info)); if (!ok) fehler++; };
function neu(wasser, art) {
  const data = { kuehe: { anz: 10, items: [{ name: "Mais", kg: 28 }, { name: "Schnitt 5", kg: 8 }, { type: "agf", kg: 4 }, { type: "wasser", kg: wasser }] } };
  const pr = { Mais: 5, "Schnitt 5": 10 };
  const VORSCHLAG = art === "hitze" ? { art: "hitze", prozent: -5, passt: it => it.kg > 0 }
    : { art: "regen", prozent: 7, prozentFuer: it => pr[it.name] || 0, passt: it => !!pr[it.name] };
  const ctx = { data, fmCfg: {}, historyData: [], VORSCHLAG, Math, Date, String, Object, JSON, console };
  vm.createContext(ctx); vm.runInContext(code, ctx); return ctx;
}
{ // Mehr = 28*5% + 8*10% = 1,4 + 0,8 = 2,2 kg je Tier → Wasser 3 → 0,8
  const c = neu(3); c.fmWetterUebernehmen("kuehe");
  const w = c.data.kuehe.items[3];
  pruefe("Wasser um Regenwasser gekürzt (3 → 0,8)", Math.abs(w.kg - 0.8) < 1e-9, w.kg);
  pruefe("Silage erhöht", c.data.kuehe.items[0].kg === 29.4 && c.data.kuehe.items[1].kg === 8.8, JSON.stringify(c.data.kuehe.items));
  pruefe("AGF unverändert", c.data.kuehe.items[2].kg === 4, c.data.kuehe.items[2].kg);
  // History: Silage zurück auf trocken, Wasser bleibt wie zugegeben
  const v = { kategorie: "x" }; c.historyData.push({ kategorie: "kuehe", futter: [{ name: "Mais", kg: 294 }, { name: "Schnitt 5", kg: 88 }, { name: "Wasser", kg: 8 }] }, v);
  c.fmRegenEchteMengen(v);
  const f = c.historyData[0].futter;
  pruefe("History: Silage trocken, Wasser wie zugegeben", Math.abs(f[0].kg - 280) < 1e-6 && Math.abs(f[1].kg - 80) < 1e-6 && f[2].kg === 8, JSON.stringify(f));
  c.fmWetterZurueck("kuehe");
  pruefe("rückgängig: Wasser wieder 3, Silage normal", w.kg === 3 && c.data.kuehe.items[0].kg === 28 && c.data.kuehe.items[1].kg === 8, JSON.stringify(c.data.kuehe.items));
}
{ const c = neu(1); c.fmWetterUebernehmen("kuehe");
  pruefe("mehr Regenwasser als Wasser → 0, nicht negativ", c.data.kuehe.items[3].kg === 0, c.data.kuehe.items[3].kg);
  const v = {}; c.historyData.push({ kategorie: "kuehe", futter: [{ name: "Wasser", kg: 0 }] }, v); c.fmRegenEchteMengen(v);
  pruefe("History: Wasser 0 bleibt 0", c.historyData[0].futter[0].kg === 0, c.historyData[0].futter[0].kg); }
{ const c = neu(0); c.fmWetterUebernehmen("kuehe");
  pruefe("ohne Wasser in der Ration: nichts gemerkt", c.fmCfg.tagesZuschlag.karten.kuehe.every(x => !x.w), JSON.stringify(c.fmCfg.tagesZuschlag)); }
{ const c = neu(3, "hitze"); c.fmWetterUebernehmen("kuehe");
  const x = c.fmCfg.tagesZuschlag.karten.kuehe.find(x => x.typ === "wasser");
  pruefe("Hitze: Wasser wie bisher prozentual, kein Regen-Abzug", x && !x.w && Math.abs(x.nachher - 2.85) < 1e-9, JSON.stringify(x)); }
{ // Nasser Rest: nur Regenwasser über dem Wasser der Ration zählt (Fritz 09.12.)
  const code2 = `function fmIso(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function fmTagPlus(t,n){ const d=new Date(t+"T12:00:00"); d.setDate(d.getDate()+n); return fmIso(d); }
function fmDraussen(it){ return !it.type; } function fmSilageName(it){ return it.name; }
function fmRegenProzentAm(tag,name){ return PR[name]||0; }
` + hol("fmRestNassFaktor");
  const rechne = (wasser, PR) => { const data = { kuehe: { items: [{ name: "Mais", kg: 28 }, { name: "Schnitt 5", kg: 8 }, { type: "agf", kg: 4 }, { type: "wasser", kg: wasser }] } };
    const ctx = { data, PR, Math, Date, String }; vm.createContext(ctx); vm.runInContext(code2, ctx); return ctx.fmRestNassFaktor("kuehe"); };
  pruefe("Regenwasser kleiner als Wasser der Ration → Rest nicht nasser", rechne(3, { Mais: 5, "Schnitt 5": 10 }) === 1, rechne(3, { Mais: 5, "Schnitt 5": 10 }));
  const f = rechne(3, { Mais: 20, "Schnitt 5": 10 });   // 5,6+0,8 = 6,4 kg Regen − 3 kg Wasser = 3,4 kg auf 43 kg
  pruefe("mehr Regenwasser als Wasser → nur der Überschuss", Math.abs(f - (1 + 3.4 / 43)) < 1e-9, f);
  pruefe("ohne Wasser in der Ration wie bisher", Math.abs(rechne(0, { Mais: 5 }) - (1 + 1.4 / 40)) < 1e-9, rechne(0, { Mais: 5 }));
}
console.log(fehler ? `${fehler} Fehler` : "alles grün"); process.exit(fehler ? 1 : 0);
