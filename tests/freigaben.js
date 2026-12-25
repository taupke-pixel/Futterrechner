// Von Fritz freigegebene Korrekturen: rechnet einen Stand der jetzigen App so um, wie ihn die neue Fassung zeigen soll.
// Nur das, was hier steht, darf sich bei ausgeschalteter Fressmenge gegenüber der jetzigen App unterscheiden (benutzt von vergleich, funktionen, uebernahme).
// R9: letzte Woche im Monat endet am Monatsende („29.11 - 35.11“ → „29.11 - 30.11“), R1: Zielgewicht im Eingabefeld auf 2 Stellen („202.95000000000002“ → „202.95“)
function mitFreigaben(o) {
  if (typeof o === "string") {
    if (/^-?\d+\.\d{6,}$/.test(o)) return String(Math.round(parseFloat(o) * 100) / 100);
    // D1 (Freigabe 29.11.2026): schon zu viel im Rest → keine Ladezeit („Ist Soll Zeit“)
    o = o.replace(/(\d+\.\d) (\d+\.\d) \d+ min \d+ s/g, (g, ist, soll) => Number(soll) <= Number(ist) ? `${ist} ${soll} -` : g);
    return o.replace(/(\d\d\.(\d\d) - )(\d\d)(?=\.\2)/g, (g, vorn, m, t) => vorn + String(Math.min(Number(t), m === "02" ? 28 : ["04", "06", "09", "11"].includes(m) ? 30 : 31)).padStart(2, "0"));
  }
  if (Array.isArray(o)) return o.map(mitFreigaben);
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [mitFreigaben(k), mitFreigaben(v)]));
  return o;
}
module.exports = { mitFreigaben };
