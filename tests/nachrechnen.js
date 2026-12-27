// Unabhängiges Nachrechnen (Auftrag Fritz 26.12.2026): würfelt viele Rationen (auch doppeltes Futter, 0 kg, Kommazahlen, krumme Tierzahlen,
// Regen) und rechnet alles mit eigenen, einfachen Formeln nach. Verglichen werden: Tabellen im Rechner, History-Einträge und Lagerabzug.
// Geprüft: Einzelkarten, „zusammen mischen“ (genau/voll), „Rest + Zugabe“, Restmischung (Fressmenge an und aus), Regenzuschlag, Speichern.
// Start: powershell -ExecutionPolicy Bypass -NoProfile -File tests\emulator.ps1 "node tests/nachrechnen.js"   [Anzahl] [Startzahl]
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");
const { starteServer } = require("./server");
const zugang = require("./zugang");

const PORT = 5149, ANZAHL = Number(process.argv[2]) || 400, START = Number(process.argv[3]) || 20261226;

// Läuft im Browser. Benutzt von der App nur: Daten setzen, zeichnen (buildCalc), die Speichern-Knöpfe und „übernehmen“.
function imBrowser() {
  const w = window;
  w.save = () => { }; w.saveGlobal = () => { }; w.saveHistoryStorage = () => { }; w.saveLagerStorage = () => { }; w.fmSpeichern = () => { }; w.buildSettings = () => { }; w.buildHistory = () => { };
  w.fmWetterHolen = async () => { }; w.fmTageMerken = () => { }; w.meldungenNR = []; w.alert = t => { w.meldungenNR.push(String(t)); }; w.confirm = () => true;
  let s = 1; const zufall = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const aus = l => l[Math.floor(zufall() * l.length)], r2 = x => Math.round(x * 100) / 100;
  const NAMEN = ["Gras", "Mais", "Stroh", "Heu", "Schrot", "Rüben"], KG = [0, 0.015, 0.2, 0.5, 1, 1.25, 2.35, 4, 5.25, 7.5, 14, 28], TIERE = [1, 7, 12, 33.6, 58, 92.4, 140];
  const TYPEN = ["agf", "mlf", "wasser"], nameVon = i => i.type ? globalCfg[i.type + "Name"] : i.name;
  const ration = () => {
    const l = [], n = 1 + Math.floor(zufall() * 6);
    for (let i = 0; i < n; i++) l.push({ name: aus(NAMEN), kg: aus(KG) });   // Namen dürfen doppelt vorkommen
    TYPEN.forEach(t => { if (zufall() < 0.6) l.splice(Math.floor(zufall() * (l.length + 1)), 0, { type: t, kg: aus(KG.slice(0, 9)) }); });
    return l;
  };
  const einzeln = () => { const l = ration(), da = new Set(); return l.filter(i => { const n = nameVon(i); if (da.has(n)) return false; da.add(n); return true; }); };
  const summen = (l, f = i => i.kg) => { const m = {}; l.forEach(i => { if (i.kg > 0) m[nameVon(i)] = (m[nameVon(i)] || 0) + f(i); }); return m; };
  const gesamt = m => Object.values(m).reduce((a, b) => a + b, 0);
  const karte = k => { const h = document.querySelector(`#calc .cat-header.cat-${k}`); return h ? h.closest(".category") : null; };
  const zahl = t => parseFloat(String(t).replace(",", "."));
  const tabelle = t => [...t.querySelectorAll("tr")].map(z => [...z.querySelectorAll("td")].map(d => d.childNodes[0] ? d.childNodes[0].textContent.trim() : "")).filter(z => z.length > 2);
  const nah = (a, b, tol, was) => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${was}: App ${a}, nachgerechnet ${b}`); };
  const gleicheMengen = (a, b, tol, was) => { [...new Set([...Object.keys(a), ...Object.keys(b)])].forEach(n => nah(a[n] || 0, b[n] || 0, tol, `${was}, ${n}`)); };
  const zeitOk = (text, kg, n, was) => { const t = TYPEN.find(x => globalCfg[x + "Name"] === n); if (!t) { if (text !== "-") throw new Error(`${was}: Zeit bei ${n}: ${text}`); return; } const m = text.match(/(\d+) min (\d+) s/); if (!m) throw new Error(`${was}: Zeit fehlt bei ${n}: „${text}“`); nah(+m[1] * 60 + +m[2], kg / globalCfg[t + "Kg"], 0.51, `${was}, Ladezeit ${n}`); if (+m[2] > 59) throw new Error("Zeit " + text); };
  // Speichern: neuer Eintrag in der History und was vom Lager abging
  const speichern = f => {
    const vor = TYPEN.map(t => lagerData[t].bestand), alt = new Set(historyData.map(e => e.id)); w.meldungenNR.length = 0; f();
    return { e: historyData.filter(e => !alt.has(e.id)), weg: Object.fromEntries(TYPEN.map((t, i) => [t, vor[i] - lagerData[t].bestand])) };
  };
  const eintragMengen = e => { const m = {}; (e.futter || []).forEach(f => { m[f.name] = (m[f.name] || 0) + f.kg; }); return m; };
  const eintragOk = (erg, soll, was, tol = 0.01) => {
    const ges = gesamt(soll);
    if (!(ges > 0.05)) return;
    if (erg.e.length !== 1) throw new Error(`${was}: ${erg.e.length} History-Einträge (${w.meldungenNR.join(" / ")})`);
    gleicheMengen(eintragMengen(erg.e[0]), soll, tol, was + ", History"); nah(erg.e[0].gesamt, ges, tol * 5, was + ", History gesamt");
    TYPEN.forEach(t => nah(erg.weg[t], soll[globalCfg[t + "Name"]] || 0, tol, `${was}, Lager ${t}`));
    ["agf", "mlf", "wasser"].forEach(t => nah(erg.e[0][t] || 0, soll[globalCfg[t + "Name"]] || 0, tol, `${was}, History-Feld ${t}`));
  };
  const leeren = () => {
    historyData = []; fmCfg.tagesZuschlag = undefined; delete fmCfg.tagesZuschlag; fmCfg.gruppen = []; TYPEN.forEach(t => { lagerData[t].bestand = 50000; });
    ALLE_KATEGORIEN.forEach(k => { data[k].collapsed = false; if (data[k].items) { data[k].items = [{ name: "Heu", kg: 1 }]; data[k].anz = 1; } }); ["zusRest", "zusRestTag", "zusAnpassen", "zus2Echt", "zus2EchtTag", "zusPlan", "zusVoll", "zusNamen"].forEach(k => delete data.kuehe2[k]);
    Object.assign(data.restbullen, { rest: 0, rest2: 0, ziel: 0, anz: 0 }); globalCfg.kuehe2Modus = "normal"; globalCfg.restQuellen = ["kuehe"]; globalCfg.restZiel = "bullen"; globalCfg.kategorienAus = [];
    const h = fmIso(new Date()); fmTag(h).wetter = { tmax: 9, rh: 85, regen: 0 }; fmTag(fmTagPlus(h, -1)).wetter = { tmax: 9, rh: 85, regen: 0 };
  };

  // --- 1. Einzelkarten ---
  const einzelkarte = () => {
    const k = aus(["kuehe", "kuehe2", "faersen", "bullen", "trocken", "kaelber"]), l = ration(), n = aus(TIERE);
    data[k].items = l.map(i => ({ ...i })); data[k].anz = n; buildCalc();
    if (!l.some(i => i.kg > 0) && !karte(k).querySelector("table")) return { k, n, l };   // leere Ration: nur der Knopf „+ Futter eintragen“
    const z = tabelle(karte(k).querySelector("table")), da = data[k].items.filter(i => i.kg > 0); let lauf = 0;
    if (z.length !== da.length) throw new Error(`Zeilen ${z.length} statt ${da.length}`);
    da.forEach((i, j) => { const kg = i.kg * n; lauf += kg; if (z[j][0] !== nameVon(i)) throw new Error(`Name ${z[j][0]} statt ${nameVon(i)}`); nah(zahl(z[j][1]), kg, 0.051, "Tabelle " + z[j][0]); nah(zahl(z[j][2]), lauf, 0.051, "Summe " + z[j][0]); const zeit = karte(k).querySelectorAll("table tr")[j + 1].children[3].textContent.trim(); zeitOk(zeit, kg, z[j][0], k); });
    nah(zahl(document.getElementById("total-" + k).dataset.val), lauf, 0.051, "Gesamt");
    eintragOk(speichern(() => saveHistory(k)), summen(da, i => i.kg * n), k);
    return { k, n, l };
  };

  // --- 2. zusammen mischen ---
  const zusammenSoll = (r1, r2x, n1, n2, voll, r2w, hoechstens) => {   // r1/r2x: kg je Tier je Futter; r2w = Wasser Gruppe 2 darf beim Anteil nicht begrenzen
    const g1 = Object.keys(r1), fehlt = g1.filter(f => !(r2x[f] > 0) && !(r2w && f === globalCfg.wasserName));
    let f = g1.length ? Math.min(...g1.filter(x => !(r2w && x === globalCfg.wasserName)).map(x => (r2x[x] || 0) / r1[x])) : 0; if (!isFinite(f)) f = 0;
    if (r2w && hoechstens < f) f = hoechstens;   // R15: bei Regen nie mehr Grundmischung als an einem trockenen Tag
    if (voll && f > 0 && f < 1 && !fehlt.length) f = 1;
    const wagen = {}, dazu = {}, e1 = {}, e2 = {};
    g1.forEach(x => { wagen[x] = r1[x] * n1 + r1[x] * f * n2; e1[x] = r1[x] * n1; });
    [...new Set([...g1, ...Object.keys(r2x)])].forEach(x => { const ist = (r1[x] || 0) * f * n2, soll = (r2x[x] || 0) * n2; if (soll - ist > 1e-6) dazu[x] = soll - ist; e2[x] = Math.max(ist, soll); });
    return { f, wagen, dazu, e1, e2 };
  };
  const zusammenLesen = () => {
    const c = karte("kuehe"), t = c.querySelectorAll("table"), eins = {}, zwei = {}; let bis = 0;
    tabelle(t[0]).forEach(z => { eins[z[0]] = (eins[z[0]] || 0) + zahl(z[1]); bis = zahl(z[2]); });
    if (t[1]) [...t[1].querySelectorAll("tr")].forEach(z => { const d = [...z.children].map(x => x.childNodes[0] ? x.childNodes[0].textContent.trim() : ""); if (d[2] === "schon zu viel" || z.classList.contains("zusammen-mehr")) return; zwei[d[0]] = (zwei[d[0]] || 0) + zahl(d[1]); });
    return { eins, zwei, bis, abladen: c.querySelector(".zusammen-abladen").textContent, rest: c.querySelector(".zusammen-rest").textContent };
  };
  const zusammen = regen => {
    const a = ration(), b = zufall() < 0.7 ? [...a.map(i => ({ ...i, kg: zufall() < 0.5 ? i.kg : aus(KG) })), ...(zufall() < 0.5 ? [{ name: "Schrot", kg: aus(KG) }] : [])] : ration(), n1 = aus(TIERE), n2 = aus(TIERE), voll = zufall() < 0.3;
    globalCfg.kuehe2Modus = "zusammen"; if (regen) [a, b].forEach(l => l.forEach(i => { if (!i.type && regen[i.name] !== undefined && i.kg < 1) i.kg = 0; })); data.kuehe.items = a.map(i => ({ ...i })); data.kuehe2.items = b.map(i => ({ ...i })); data.kuehe.anz = n1; data.kuehe2.anz = n2; if (voll) data.kuehe2.zusVoll = true;
    // Silage in Gramm gibt es nicht; der Zuschlag wird je Tier auf 0,01 kg gerundet (darum oben unter 1 kg = 0)
    const lage = { a, b, n1, n2, voll }; if (!a.some(i => i.kg > 0)) return lage;
    let r1 = summen(a), r2x = summen(b), nass = false; const tol = regen ? 0.02 * (n1 + n2) + 0.4 : 0.35;   // Tabellen sind auf 0,1 gerundet; Regen rundet je Tier auf 0,01 kg
    const trocken1 = r1, trocken2 = r2x;
    if (regen) {
      lage.p = regen; fmCfg.regenZuschlag = { f: Object.fromEntries(Object.entries(regen).map(([n, p]) => [n, { p }])) }; fmCfg.draussen = Object.keys(regen).join(", ");
      fmTag(fmIso(new Date())).wetter.regen = 6; buildCalc(); const v = fmWetterVorschlag(); if (!v || !fmWetterKarteHatVorschlag("kuehe", v)) return lage;
      const kasten = document.querySelector("#calc .cat-header.cat-kuehe").closest(".category").querySelector(".fm-wetter-vorschlag"), wasserVorher = (() => { const x = zusammenLesen(); return (x.eins[globalCfg.wasserName] || 0) + (x.zwei[globalCfg.wasserName] || 0); })(), silage = () => { const x = zusammenLesen(); return Object.keys(regen).reduce((s, n) => s + (x.eins[n] || 0) + (x.zwei[n] || 0), 0); }, futterVorher = silage();
      const kText = kasten ? kasten.querySelector(".rz-klein").textContent : "", kPlus = kasten ? zahl(kasten.querySelector("b").textContent.replace("+", "").replace(".", "")) : 0;
      fmWetterZuletzt2 = 0; fmWetterUebernehmen("kuehe"); nass = true;
      const nasse = (r, begrenzt) => { const o = {}; let mehr = 0; Object.keys(r).forEach(n => { const p = regen[n] || 0; o[n] = r[n] * (1 + p / 100); mehr += o[n] - r[n]; }); const W = globalCfg.wasserName; if (o[W] > 0) o[W] = Math.max(0, o[W] - mehr); return o; };
      r1 = nasse(r1); if (r1[globalCfg.wasserName] === 0) delete r1[globalCfg.wasserName];
      // Gruppe 2 bekommt den Zuschlag auf die Futter, die auch in der Grundmischung stehen
      const nur = {}; Object.keys(r2x).forEach(n => { nur[n] = trocken1[n] > 0 ? (regen[n] || 0) : 0; }); { const o = {}; let mehr = 0; Object.keys(r2x).forEach(n => { o[n] = r2x[n] * (1 + nur[n] / 100); mehr += o[n] - r2x[n]; }); const W = globalCfg.wasserName; lage.mehr2 = mehr; if (o[W] > 0 && mehr > 0) { o[W] = Math.max(0, o[W] - mehr); lage.wasserFrei = true; } r2x = o; }
      const jetzt = zusammenLesen(), wNach = (jetzt.eins[globalCfg.wasserName] || 0) + (jetzt.zwei[globalCfg.wasserName] || 0), m = kText.match(new RegExp(globalCfg.wasserName + " −([0-9.,]+) kg"));
      const wegW = wasserVorher - wNach; if (wegW > 1 || m) nah(m ? zahl(m[1]) : 0, wegW, 1.1, "Regen-Kasten Wasser"); if (kasten) nah(kPlus, silage() - futterVorher, 1.5, "Regen-Kasten Futter");
    } else buildCalc();
    const x = zusammenLesen(), S = zusammenSoll(r1, r2x, n1, n2, voll, lage.wasserFrei, trocken1[globalCfg.wasserName] > 0 ? trocken2[globalCfg.wasserName] / trocken1[globalCfg.wasserName] : Infinity); lage.f = S.f;
    if (nass) { const w = globalCfg.wasserName, sollW = (S.wagen[w] || 0) + (S.dazu[w] || 0); nah((x.eins[w] || 0) + (x.zwei[w] || 0), sollW, tol + 0.5 + Object.keys(regen).reduce((s, n) => s + (trocken1[n] > 0 ? 0.0051 / Math.min(...a.filter(i => i.name === n && i.kg > 0).map(i => i.kg)) * (trocken2[n] || 0) * n2 : 0), 0), "Regen: Wasser im Wagen"); /* die Rundung bei Stall 1 überträgt sich auf Gruppe 2 */ const tr = zusammenSoll(trocken1, trocken2, n1, n2, voll); if ((x.eins[w] || 0) + (x.zwei[w] || 0) > (tr.wagen[w] || 0) + (tr.dazu[w] || 0) + 0.5) throw new Error("Regen: mehr Wasser als an einem trockenen Tag"); }
    if (!nass) { gleicheMengen(x.eins, S.wagen, tol, "Grundmischung"); gleicheMengen(x.zwei, S.dazu, tol, "Dazumischen"); nah(x.bis, gesamt(S.wagen), 0.6, "Summe Grundmischung"); }
    const m1 = x.abladen.match(/abladen bis (-?\d+) kg \((\d+) kg/); if (!nass) { nah(+m1[1], gesamt(S.wagen) - gesamt(S.e1), 1.1, "abladen bis"); nah(+m1[2], gesamt(S.e1), 1.1, "Menge Stall 1"); }
    // Was in den Wagen kommt, kommt auch in den Ställen an (und nichts doppelt)
    const e1 = speichern(() => zusammenSpeichern(1)), e2 = speichern(() => zusammenSpeichern(2));
    if (nass) { gleicheMengen(eintragMengen(e1.e[0] || {}), { ...S.e1, ...Object.fromEntries(Object.keys(trocken1).filter(n => n !== globalCfg.wasserName).map(n => [n, trocken1[n] * n1])) }, tol, "Regen: History Stall 1"); const e2m = eintragMengen(e2.e[0] || {}); Object.keys(trocken2).filter(n => n !== globalCfg.wasserName && S.f <= 1.0001 && !voll).forEach(n => { if ((S.e2[n] || 0) - (r2x[n] || 0) * n2 < 0.01) nah(e2m[n] || 0, trocken2[n] * n2, tol + trocken2[n] * n2 * 0.03, "Regen: History Stall 2, " + n); }); return lage; }
    eintragOk(e1, S.e1, "Stall 1", 0.01); eintragOk(e2, S.e2, "Stall 2", 0.01);
    return lage;
  };

  // --- 3. Gruppe 2: Rest der Kühe-Mischung + Zugabe ---
  const aufwerten = () => {
    const a = ration(), b = zufall() < 0.6 ? [...a.map(i => ({ ...i })), { name: "Schrot", kg: aus(KG) }] : ration(), n = aus(TIERE), rest = aus([0, 120, 900.5, 2500]);
    globalCfg.kuehe2Modus = "aufwerten"; data.kuehe.items = a.map(i => ({ ...i })); data.kuehe2.items = b.map(i => ({ ...i })); data.kuehe2.anz = n; data.kuehe2.rest = rest; buildCalc();
    const r1 = summen(a), r2x = summen(b), g = gesamt(r1), dazu = {}, lage = { a, b, n, rest }; let lauf = rest;
    const z = tabelle(karte("kuehe2").querySelector("table")), ist = {}, soll = {}; z.forEach(x => { ist[x[0]] = (ist[x[0]] || 0) + zahl(x[1]); soll[x[0]] = (soll[x[0]] || 0) + zahl(x[2]); });
    [...new Set([...Object.keys(r1), ...Object.keys(r2x)])].forEach(f => { const i = g > 0 ? (r1[f] || 0) / g * rest : 0, s = (r2x[f] || 0) * n; nah(ist[f] || 0, i, 0.051, "Ist " + f); nah(soll[f] || 0, s, 0.051, "Soll " + f); if (s - i > 0) lauf += s - i; if (s - i >= 0.05) dazu[f] = s - i; });
    if (z.length) nah(zahl(z[z.length - 1][4]), lauf, 0.06, "Endsumme");
    eintragOk(speichern(() => kuehe2Speichern()), dazu, "Rest + Zugabe", 0.05); data.kuehe2.rest = 0;
    return lage;
  };

  // --- 4. Restmischung ---
  const restmischung = neu => {
    const q = zufall() < 0.5 ? ["kuehe"] : ["kuehe", "trocken"], a = ration(), c = ration(), b = ration(), mitZiel = zufall() < 0.7, W = globalCfg.wasserName;
    globalCfg.restQuellen = q; data.kuehe.items = a.map(i => ({ ...i })); data.trocken.items = c.map(i => ({ ...i })); data.bullen.items = b.map(i => ({ ...i })); data.restRation = { items: b.map(i => ({ ...i })) };
    const rb = summen(b), pro = gesamt(rb), R = data.restbullen; R.rest = aus([0, 85, 400, 1250.5]); R.rest2 = q.length > 1 ? aus([0, 60, 300]) : 0;
    if (mitZiel) { R.ziel = aus([8, 300, 850, 2400]); R.anz = pro > 0 ? Math.round(R.ziel / pro) : 0; } else { R.anz = aus(TIERE); R.ziel = neu ? 0 : R.anz * pro; }
    if (pro > 0 && Math.abs(R.ziel / pro % 1 - 0.5) < 1e-6) return;   // genau auf der Rundungsgrenze (x,5 Tiere): beide Richtungen richtig
    const lage = { q, a, c, b, rest: R.rest, rest2: R.rest2, ziel: R.ziel, anz: R.anz }; if (!(pro > 0)) return lage;
    if (!summen(a) || !(gesamt(summen(a)) > 0) || (q.length > 1 && !(gesamt(summen(c)) > 0))) return lage;
    buildCalc();
    const ist = {}; [[a, R.rest], [c, R.rest2]].slice(0, q.length).forEach(([l, kg]) => { const m = summen(l), g = gesamt(m); Object.keys(m).forEach(f => { ist[f] = (ist[f] || 0) + m[f] / g * kg; }); });
    const typName = TYPEN.map(t => globalCfg[t + "Name"]), n = R.anz > 0 ? R.anz : R.ziel / pro, soll = {}; Object.keys(rb).forEach(f => { soll[f] = rb[f] * n; });
    const restSumme = R.rest + R.rest2;
    if (neu && R.ziel > 0) {   // Grundfutter (ab 1 kg je Tier) alle im selben Verhältnis bis zum Zielgewicht; Wasser aus dem Rest kommt obendrauf
      const grund = Object.keys(rb).filter(f => !typName.includes(f) && rb[f] >= 1), fest = Object.keys(rb).filter(f => !grund.includes(f)).reduce((x, f) => x + Math.max(0, soll[f] - (ist[f] || 0)), 0), ziel = R.ziel + (rb[W] > 0 ? 0 : (ist[W] || 0));
      if (grund.length) { const ende = k => restSumme + fest + grund.reduce((x, f) => x + Math.max(0, k * soll[f] - (ist[f] || 0)), 0); let k = 1; if (Math.abs(ende(1) - ziel) >= 0.05) { if (ende(0) >= ziel) k = 0; else { let u = 0, o = 64; for (let i = 0; i < 80; i++) { const m = (u + o) / 2; if (ende(m) < ziel) u = m; else o = m; } k = o; } } if (k > 0 && k < 63) nah(ende(k), ziel, 0.06, "eigene Rechnung"); grund.forEach(f => { soll[f] *= k; }); lage.k = k; }
    }
    const z = tabelle(karte("restbullen").querySelector("table")), dI = {}, dS = {}, dazu = {}; let lauf = restSumme; z.forEach(x => { dI[x[0]] = (dI[x[0]] || 0) + zahl(x[1]); dS[x[0]] = (dS[x[0]] || 0) + zahl(x[2]); });
    const namen = neu ? [...new Set([...Object.keys(ist), ...Object.keys(rb)])] : Object.keys(ist).filter(f => !typName.includes(f) || rb[f] > 0);   // Fressmenge aus: wie die bisherige App nur die Futter aus dem Rest
    namen.forEach(f => { if (dI[f] === undefined) throw new Error("Zeile fehlt: " + f); nah(dI[f], ist[f] || 0, 0.051, "Ist " + f); nah(dS[f], soll[f] || 0, 0.06, "Soll " + f); const d = (soll[f] || 0) - (ist[f] || 0); if (neu) { if (!typName.includes(f) || rb[f] > 0) lauf += Math.max(0, d); } else lauf += d; if (d > 0) dazu[f] = d; });
    if (z.length !== namen.length) throw new Error(`Zeilen ${z.length} statt ${namen.length}`);
    if (z.length) nah(zahl(z[z.length - 1][4]), lauf, 0.11, "Endsumme");
    eintragOk(speichern(() => saveRestBullenHistory()), dazu, "Restmischung", 0.05);
    return lage;
  };

  // --- 5. Regen in einer Einzelkarte ---
  const regenEinzeln = p => {
    const k = aus(["kuehe", "faersen", "bullen", "trocken", "kaelber"]), l = ration(), n = aus(TIERE), lage = { k, l, n, p };
    data[k].items = l.map(i => ({ ...i })); data[k].anz = n; ALLE_KATEGORIEN.forEach(x => { if (x !== k && data[x] && data[x].items) data[x].items = [{ name: "Heu", kg: 1 }]; }); data.restRation = { items: [{ name: "Heu", kg: 1 }] };
    fmCfg.regenZuschlag = { f: Object.fromEntries(Object.entries(p).map(([f, x]) => [f, { p: x }])) }; fmCfg.draussen = Object.keys(p).join(", "); fmTag(fmIso(new Date())).wetter.regen = 6; buildCalc();
    const soll = l.map(i => ({ ...i })); let mehr = 0; soll.forEach(i => { if (!i.type && i.kg > 0 && p[i.name] !== undefined) { const neu = r2(i.kg * (1 + p[i.name] / 100)); mehr += neu - i.kg; i.kg = neu; } });
    const kasten = karte(k).querySelector(".fm-wetter-vorschlag"); if (!(mehr > 0.000001)) { if (kasten) throw new Error("Regen-Kasten ohne Mehrmenge: " + kasten.textContent); return lage; }
    if (!kasten) throw new Error("Regen-Kasten fehlt (mehr " + mehr + ")");
    let wWeg = 0; soll.forEach(i => { if (i.type === "wasser" && i.kg > 0) { const neu = Math.max(0, r2(i.kg - mehr)); wWeg += i.kg - neu; i.kg = neu; } });
    nah(kasten.querySelector("b") ? zahl(kasten.querySelector("b").textContent.replace("+", "")) : 0, mehr * n, 0.51, "Regen-Kasten Futter"); const m = kasten.querySelector(".rz-klein").textContent.match(new RegExp(globalCfg.wasserName + " −([0-9.,]+) kg")); nah(m ? zahl(m[1]) : 0, wWeg * n, 0.51 + 0.011 * n, "Regen-Kasten Wasser");   // gerundet wird je Tier auf 0,01 kg
    fmWetterZuletzt2 = 0; fmWetterUebernehmen(k); const z = tabelle(karte(k).querySelector("table")), da = soll.filter(i => i.kg > 0); if (z.length !== da.length) throw new Error("Regen: Zeilen"); let lauf = 0;
    da.forEach((i, j) => { lauf += i.kg * n; nah(zahl(z[j][1]), i.kg * n, 0.051, "Regen: Tabelle " + z[j][0]); nah(zahl(z[j][2]), lauf, 0.051, "Regen: Summe " + z[j][0]); });
    const h = summen(l.filter(i => i.type !== "wasser"), i => i.kg * n), wS = soll.filter(i => i.type === "wasser").reduce((x, i) => x + i.kg * n, 0); if (wS > 0) h[globalCfg.wasserName] = wS;
    eintragOk(speichern(() => saveHistory(k)), h, "Regen", 0.02 * n + 0.01);
    const um = zufall() < 0.6; if (um) { const it = data[k].items; for (let j = it.length - 1; j > 0; j--) { const z = Math.floor(zufall() * (j + 1)); [it[j], it[z]] = [it[z], it[j]]; } }
    fmWetterZuletzt2 = 0; fmWetterZurueck(k); if (!um) l.forEach((i, j) => nah(data[k].items[j].kg, i.kg, 1e-9, "rückgängig " + nameVon(i)));
    const mengen = z => z.filter(i => i.kg > 0).map(i => nameVon(i) + " " + i.kg).sort().join("|"); if (mengen(l) !== mengen(data[k].items)) throw new Error("rückgängig nach Umsortieren: " + mengen(data[k].items) + " statt " + mengen(l));
    return lage;
  };

  // --- 6. Regen in der Restmischung: dazugeladen wird je Silage der Zuschlag auf das, was sonst dazukäme; alles andere bleibt ---
  // (Silage unter 1 kg je Tier zählt ins Zielgewicht; die Zusammensetzung des Rests kommt aus der heutigen Kuh-Ration – beides hier außen vor)
  const restRegen = p => {
    const a = einzeln().filter(i => i.type || p[i.name] === undefined), b = einzeln().map(i => i.type === "wasser" || (p[i.name] !== undefined && i.kg < 1) ? { ...i, kg: 0 } : i), R = data.restbullen, rb = summen(b), pro = gesamt(rb), typName = TYPEN.map(t => globalCfg[t + "Name"]);
    data.kuehe.items = a.map(i => ({ ...i })); data.bullen.items = b.map(i => ({ ...i })); data.restRation = { items: b.map(i => ({ ...i })) }; R.rest = aus([0, 85, 400]); R.ziel = aus([850, 2400]); R.anz = pro > 0 ? Math.round(R.ziel / pro) : 0;
    if (!(pro > 0) || !(gesamt(summen(a)) > 0)) return;
    const lesen = () => { const m = {}; tabelle(karte("restbullen").querySelector("table")).forEach(z => { if (!typName.includes(z[0]) || rb[z[0]] > 0) m[z[0]] = Math.max(0, zahl(z[2]) - zahl(z[1])); }); return m; };
    buildCalc(); const trocken = lesen(); fmCfg.regenZuschlag = { f: Object.fromEntries(Object.entries(p).map(([f, x]) => [f, { p: x }])) }; fmCfg.draussen = Object.keys(p).join(", "); fmTag(fmIso(new Date())).wetter.regen = 6; buildCalc();
    const v = fmWetterVorschlag(); if (!v || !fmWetterKarteHatVorschlag("restbullen", v)) return; fmWetterZuletzt2 = 0; fmWetterUebernehmen("restRation"); const nass = lesen();
    Object.keys(trocken).forEach(f => { const q = p[f] !== undefined && rb[f] >= 1 ? r2(rb[f] * (1 + p[f] / 100)) / rb[f] : null; if (q !== null) nah(nass[f], trocken[f] * q, 0.25, "Restmischung bei Regen, " + f); else if (p[f] === undefined) nah(nass[f], trocken[f], 0.25, "Restmischung bei Regen, " + f); });
    const erg = speichern(() => saveRestBullenHistory()); if (gesamt(trocken) > 1) { const m = eintragMengen(erg.e[0] || {}); Object.keys(trocken).forEach(f => { if (rb[f] >= 1 || p[f] === undefined) nah(m[f] || 0, trocken[f], 0.25, "Restmischung bei Regen, History " + f); }); }
  };

  w.nachrechnen = (art, anzahl, start) => {
    const fehler = []; let ok = 0;
    for (let i = 0; i < anzahl; i++) {
      s = (start + i * 7919) % 2147483648; zufall(); zufall(); leeren(); const p = { Gras: aus([0.5, 5, 12]), Mais: aus([0.5, 4, 20]) };
      const lageVor = () => JSON.stringify({ kuehe: [data.kuehe.anz, data.kuehe.items.filter(x => x.kg > 0)], kuehe2: [data.kuehe2.anz, data.kuehe2.items.filter(x => x.kg > 0)], voll: data.kuehe2.zusVoll, trocken: data.trocken.items.filter(x => x.kg > 0), rest: data.restbullen, ration: (data.restRation || {}).items, bullen: data.bullen.items.filter(x => x.kg > 0), p });
      try { ({ einzelkarte, zusammen: () => zusammen(null), zusammenRegen: () => zusammen(p), aufwerten, restNeu: () => restmischung(true), restAlt: () => restmischung(false), regenEinzeln: () => regenEinzeln(p), restRegen: () => restRegen(p) })[art](); ok++; }
      catch (e) { fehler.push({ nr: i, meldung: e.message, lage: lageVor() }); }
    }
    return { ok, fehler: fehler.length, beispiele: fehler.slice(0, 4) };
  };
}

async function main() {
  const server = await starteServer(path.join(__dirname, ".."), PORT), browser = await chromium.launch();
  let fehler = 0; const seitenfehler = [];
  const seite = async an => {
    const context = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 420, height: 900 } });
    await context.route(/api\.open-meteo\.com/, r => r.fulfill({ status: 503, body: "" }));
    const page = await context.newPage(); page.on("dialog", d => d.accept()); page.on("pageerror", e => seitenfehler.push(e.message));
    await zugang.vorbereiten(context, page, "emulator"); await page.goto(`http://localhost:${PORT}/?emulator=1`); await zugang.warteAufApp(page, "emulator"); await page.waitForFunction(() => cloud.aktiv);
    if (an) { await page.evaluate(() => { fmHauptschalter(true); einfOffen = null; einfMerken("milch"); einfBauen(); }); await page.waitForTimeout(1500); }
    await page.evaluate(() => cloudSyncFertig()); await page.evaluate(imBrowser); return page;
  };
  const lauf = async (page, art, name) => {
    const r = await page.evaluate(([a, n, s]) => nachrechnen(a, n, s), [art, ANZAHL, START]);
    if (r.fehler) { fehler++; console.log(`✘ ${name}: ${r.fehler} von ${ANZAHL} anders`); r.beispiele.forEach(b => console.log(`   Nr. ${b.nr}: ${b.meldung}\n      ${b.lage.slice(0, 900)}`)); } else console.log(`✔ ${name}: ${r.ok} gewürfelte Fälle, alles gleich`);
  };
  try {
    const an = await seite(true), aus = await seite(false);
    // Festes Beispiel R14: Mais steht zweimal in der Ration (20 + 8 kg), 34 + 58 Kühe → 2576 kg, mit 10 % Regen 2834 kg (vorher 3040 / 3798)
    // Festes Beispiel: „Mais “ (Leerzeichen von der Handy-Tastatur) bei Stall 1, „Mais“ bei Gruppe 2 → dasselbe Futter, nichts fehlt; beim Verlassen des Felds fällt es weg
    const leer = await an.evaluate(() => { nachrechnen("einzelkarte", 0, 1); globalCfg.kuehe2Modus = "zusammen"; data.kuehe.items = [{ name: "Mais ", kg: 20 }]; data.kuehe2.items = [{ name: "Mais", kg: 20 }]; data.kuehe.anz = 34; data.kuehe2.anz = 58; historyData = []; const p = zusammenPlanRechnen(); return [p.f, p.fehlt.length, p.zugabe.length, Math.round(p.G)].join(); });
    if (leer === "1,0,0,1840") console.log("✔ „Mais “ und „Mais“ sind dasselbe Futter"); else { fehler++; console.log("✘ Leerzeichen im Namen: " + leer); }
    const r14 = await an.evaluate(() => { nachrechnen("einzelkarte", 0, 1); globalCfg.kuehe2Modus = "zusammen"; ["kuehe", "kuehe2"].forEach(k => { data[k].items = [{ name: "Mais", kg: 20 }, { name: "Mais", kg: 8 }]; data[k].collapsed = false; }); data.kuehe.anz = 34; data.kuehe2.anz = 58; historyData = [];
      const summe = () => { buildCalc(); const p = zusammenPlanRechnen(); return Math.round([...p.grund, ...p.zugabe].reduce((s, x) => s + x.kg, 0)); }, ohne = summe(); fmCfg.regenZuschlag = { f: { Mais: { p: 10 } } }; fmCfg.draussen = "Mais"; fmTag(fmIso(new Date())).wetter = { tmax: 9, rh: 85, regen: 6 }; buildCalc(); fmWetterZuletzt2 = 0; fmWetterUebernehmen("kuehe"); return [ohne, summe()]; });
    // Festes Beispiel: Umstellen auf „zusammen“ mit Mais zweimal (20 + 8) → Gruppe 2 bekommt beide Zeilen, Wagen 92 × 38 = 3496 kg (vorher 2336)
    const um = await an.evaluate(() => { nachrechnen("einzelkarte", 0, 1); fmCfg.tagesZuschlag = undefined; delete fmCfg.tagesZuschlag; globalCfg.kuehe2Modus = "zusammen"; data.kuehe.items = [{ name: "Gras", kg: 10 }, { name: "Mais", kg: 20 }, { name: "Mais", kg: 8 }]; data.kuehe2.items = [1, 2, 3, 4].map(n => ({ name: "Futter " + n, kg: 0 })); data.kuehe.anz = 34; data.kuehe2.anz = 58; historyData = []; zusammenAbgleich(); const p = zusammenPlanRechnen(); return Math.round([...p.grund, ...p.zugabe].reduce((s, x) => s + x.kg, 0)) + " " + data.kuehe2.items.filter(i => i.kg > 0).map(i => i.name + i.kg).join(); });
    if (um === "3496 Gras10,Mais20,Mais8") console.log("✔ Umstellen auf „zusammen“ mit doppeltem Futter: Gruppe 2 vollständig, 3496 kg"); else { fehler++; console.log("✘ Umstellen auf „zusammen“: " + um); }
    if (r14.join() === "2576,2834") console.log("✔ R14: Mais zweimal in der Ration → 2576 kg, mit 10 % Regen 2834 kg"); else { fehler++; console.log("✘ R14: " + r14.join(" / ") + " statt 2576 / 2834"); }
    await lauf(an, "einzelkarte", "Einzelkarten (Fressmenge an): Tabelle, Ladezeit, History, Lager");
    await lauf(aus, "einzelkarte", "Einzelkarten (Fressmenge aus): Tabelle, Ladezeit, History, Lager");
    await lauf(an, "zusammen", "Zwei Gruppen zusammen mischen: Grundmischung, Zugabe, Abladen, History, Lager");
    await lauf(an, "aufwerten", "Gruppe 2: Rest + Zugabe (Fressmenge an)");
    await lauf(aus, "aufwerten", "Gruppe 2: Rest + Zugabe (Fressmenge aus)");
    await lauf(an, "restNeu", "Restmischung (Fressmenge an): Ist, Soll, Zielgewicht, History, Lager");
    await lauf(aus, "restAlt", "Restmischung (Fressmenge aus): Ist, Soll, History, Lager");
    await lauf(an, "regenEinzeln", "Regenzuschlag Einzelkarten: Kasten, Mengen, Wasser, History, rückgängig");
    await lauf(an, "restRegen", "Regenzuschlag in der Restmischung: dazugeladene Mengen, History");
    await lauf(an, "zusammenRegen", "Regenzuschlag beim Zusammenmischen: Kasten, Wasser, History");
    if (seitenfehler.length) { fehler++; console.log("✘ Seitenfehler: " + seitenfehler.slice(0, 5).join(" | ")); } else console.log("✔ Keine Seitenfehler");
  } catch (e) { fehler++; console.log("✘ Abbruch: " + e.stack); }
  await browser.close(); server.close();
  console.log(fehler ? `NACHRECHNEN ROT (${fehler})` : "NACHRECHNEN GRÜN"); process.exit(fehler ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
