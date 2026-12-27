// Erklär-Video „Futterrechner von Anfang an“, Teil 3: aus den Bildern (aufnehmen.js) und der Stimme (sprechen.js) die Datei einfuehrung.mp4 machen.
// Kodiert wird mit dem installierten Chrome (H.264 und AAC, läuft auf Android, iPhone und PC) – kein weiteres Programm nötig.
// Aufruf: node werkzeuge/video/schneiden.js <Ordner mit szenen.json und ton.json> <Ziel.mp4>
const path = require("path"), fs = require("fs"), http = require("http"); const { chromium } = require(path.join(__dirname, "../../tests/node_modules/playwright"));
const [ordner, ziel] = [process.argv[2], process.argv[3]], szenen = JSON.parse(fs.readFileSync(path.join(ordner, "szenen.json"), "utf8")), FPS = 25, B = 720, H = 1280;
if (process.env.KURZ) szenen.splice(+process.env.KURZ);   // nur die ersten Bilder, zum Ausprobieren
const { sprich, ANFANG, ENDE } = require("./sprechtext.js"), ton = JSON.parse(fs.readFileSync(path.join(ordner, "ton.json"), "utf8")), PAUSE = .5, KAPITELPAUSE = .5, VORLAUF = .25;
const laut = t => { if (!ton[t]) throw new Error("nicht gesprochen (sprechen.js laufen lassen): " + t); return { ...ton[t], dauer: ton[t].bis - ton[t].von }; };
// Jeder Text dauert so lange, wie die Stimme spricht: Die Bilder dazu werden gleichmäßig gestreckt oder gekürzt; Rollen und Eintippen behalten ihr Tempo
const stuecke = []; szenen.forEach((s, i) => { if (!i || szenen[i - 1].text !== s.text || szenen[i - 1].kapitel !== s.kapitel) stuecke.push([]); stuecke[stuecke.length - 1].push(s); });
stuecke.forEach((l, i) => { const a = laut(sprich(l[0].text)), schluss = !stuecke[i + 1] || stuecke[i + 1][0].kapitel !== l[0].kapitel; const soll = VORLAUF + a.dauer + PAUSE + (schluss ? KAPITELPAUSE : 0);
  const fest = s => s.lauf || s.halten < .3, kurz = s => s.lauf ? 1 / FPS : s.halten < .3 ? .1 : s.tipp ? 1.2 : .5, frei = l.filter(s => !fest(s)), gewicht = frei.reduce((x, s) => x + s.halten, 0), min = l.reduce((x, s) => x + kurz(s), 0), mehr = Math.max(0, soll - min);
  if (!frei.length) throw new Error("nur Rollen: " + l[0].text); l.forEach(s => { s.neuHalten = kurz(s) + (fest(s) ? 0 : mehr * s.halten / gewicht); }); });
let zeit = 0; const spuren = [], vorne = VORLAUF + laut(ANFANG).dauer + .7, hinten = VORLAUF + laut(ENDE).dauer + 1.4; spuren.push({ ...laut(ANFANG), start: VORLAUF }); zeit = Math.round(vorne * FPS) / FPS;
stuecke.forEach(l => { spuren.push({ ...laut(sprich(l[0].text)), start: zeit + VORLAUF }); l.forEach(s => { s.halten = s.lauf ? 1 / FPS : s.neuHalten; delete s.neuHalten; zeit += Math.max(1, Math.round(s.halten * FPS)) / FPS; }); }); spuren.push({ ...laut(ENDE), start: zeit + VORLAUF });
const dauer = zeit + Math.round(hinten * FPS) / FPS, laengeText = "Der ganze Rundgang in " + Math.round(dauer / 60) + " Minuten, mit Ton";
// --- MP4 schreiben: Kopf zuerst (startet sofort beim Laden), Bild und Ton je Sekunde abwechselnd ---
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }, u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const kasten = (art, ...teile) => { const i = Buffer.concat(teile); return Buffer.concat([u32(i.length + 8), Buffer.from(art, "latin1"), i]); }, null0 = n => Buffer.alloc(n);
function mp4(bilder, avcC, toene, asc, TAKT) {
  const matrix = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32)), lang = bilder.length / FPS, inh = [], vStuecke = [], aStuecke = []; let vi = 0, ai = 0;
  for (let s = 0; vi < bilder.length || ai < toene.length; s++) { const v = bilder.slice(vi, vi + FPS); vi += v.length; const bisTon = vi >= bilder.length ? toene.length : Math.min(toene.length, Math.ceil((s + 1) * TAKT / 1024)), a = toene.slice(ai, bisTon); ai = Math.max(ai, bisTon); if (v.length) { vStuecke.push([inh.length, v.length]); inh.push(Buffer.concat(v.map(b => b.daten))); } if (a.length) { aStuecke.push([inh.length, a.length]); inh.push(Buffer.concat(a)); } }
  const kopf = start => {
    const orte = []; let o = start; inh.forEach(b => { orte.push(o); o += b.length; });
    const stsc = l => { const e = []; l.forEach(([, n], i) => { if (!i || l[i - 1][1] !== n) e.push(u32(i + 1), u32(n), u32(1)); }); return kasten("stsc", u32(0), u32(e.length / 3), ...e); }, stco = l => kasten("stco", u32(0), u32(l.length), ...l.map(([i]) => u32(orte[i])));
    const spur = (nr, art, name, takt, menge, kopfkasten, stsdInhalt, stts, groessen, extra, l, b, h, laut) => kasten("trak", kasten("tkhd", u32(3), u32(0), u32(0), u32(nr), u32(0), u32(Math.round(menge / takt * 1000)), null0(8), u16(0), u16(0), u16(laut ? 0x100 : 0), u16(0), matrix, u32(b * 65536), u32(h * 65536)),
      kasten("mdia", kasten("mdhd", u32(0), u32(0), u32(0), u32(takt), u32(menge), u16(0x10a5 /* deu */), u16(0)), kasten("hdlr", u32(0), u32(0), Buffer.from(art), null0(12), Buffer.from(name + "\0")),
        kasten("minf", kopfkasten, kasten("dinf", kasten("dref", u32(0), u32(1), kasten("url ", u32(1)))), kasten("stbl", kasten("stsd", u32(0), u32(1), stsdInhalt), kasten("stts", u32(0), u32(1), u32(groessen.length), u32(stts)), ...extra, stsc(l), kasten("stsz", u32(0), u32(0), u32(groessen.length), ...groessen.map(u32)), stco(l)))));
    const schluessel = bilder.map((b, i) => b.schluessel ? i + 1 : 0).filter(Boolean);
    const film = spur(1, "vide", "Video", FPS, bilder.length, kasten("vmhd", u32(1), null0(8)), kasten("avc1", null0(6), u16(1), null0(16), u16(B), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), null0(32), u16(24), u16(0xffff), kasten("avcC", avcC)), 1, bilder.map(b => b.daten.length), [kasten("stss", u32(0), u32(schluessel.length), ...schluessel.map(u32))], vStuecke, B, H, false);
    const laenge = b => Buffer.from([0x80, 0x80, 0x80, b]), dekoder = Buffer.concat([Buffer.from([4]), laenge(13 + 5 + asc.length), Buffer.from([0x40, 0x15, 0, 0, 0]), u32(96000), u32(96000), Buffer.from([5]), laenge(asc.length), asc]), es = Buffer.concat([u16(1), Buffer.from([0]), dekoder, Buffer.from([6]), laenge(1), Buffer.from([2])]);
    const stimme = spur(2, "soun", "Ton", TAKT, toene.length * 1024, kasten("smhd", u32(0), u32(0)), kasten("mp4a", null0(6), u16(1), null0(8), u16(1), u16(16), u32(0), u32(TAKT * 65536), kasten("esds", u32(0), Buffer.from([3]), laenge(es.length), es)), 1024, toene.map(b => b.length), [], aStuecke, 0, 0, true);
    return Buffer.concat([kasten("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso2avc1mp41")), kasten("moov", kasten("mvhd", u32(0), u32(0), u32(0), u32(1000), u32(Math.round(Math.max(lang, toene.length * 1024 / TAKT) * 1000)), u32(0x10000), u16(0x100), null0(10), matrix, null0(24), u32(3)), film, stimme)]);
  };
  const n = kopf(0).length; return Buffer.concat([kopf(n + 8), kasten("mdat", ...inh)]);
}
(async () => {
  const server = http.createServer((q, a) => { const d = q.url === "/icon.png" ? path.join(__dirname, "../../icon-192.png") : /^\/(\d+\.png|ton\/\w+\.wav)$/.test(q.url) ? path.join(ordner, q.url.slice(1)) : null; if (d) { a.setHeader("Content-Type", /wav$/.test(d) ? "audio/wav" : "image/png"); a.end(fs.readFileSync(d)); } else { a.setHeader("Content-Type", "text/html"); a.end("<!doctype html><title>Schnitt</title><canvas></canvas>"); } });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ channel: "chrome" }), p = await browser.newPage(); await p.goto("http://localhost:" + server.address().port + "/");
  const bilder = []; let avcC = null; await p.exposeFunction("fertigesBild", (b64, schluessel, kopf) => { if (kopf) avcC = Buffer.from(kopf, "base64"); bilder.push({ daten: Buffer.from(b64, "base64"), schluessel }); });
  const TAKT = 48000, toene = []; let asc = null; await p.exposeFunction("fertigerTon", (l, kopf) => { if (kopf) asc = Buffer.from(kopf, "base64"); l.forEach(x => toene.push(Buffer.from(x, "base64"))); });
  // Ton: alle Sätze an ihre Stelle legen, gleich laut machen, als AAC kodieren
  await p.evaluate(async ({ spuren, dauer, TAKT }) => {
    const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    const ctx = new OfflineAudioContext(1, Math.ceil(dauer * TAKT), TAKT), hell = ctx.createBiquadFilter(), press = ctx.createDynamicsCompressor(); hell.type = "highshelf"; hell.frequency.value = 3200; hell.gain.value = 2.5; press.threshold.value = -20; press.ratio.value = 2.5; press.attack.value = .005; press.release.value = .15; hell.connect(press); press.connect(ctx.destination);
    for (const s of spuren) { const b = await ctx.decodeAudioData(await (await fetch("/ton/" + s.datei)).arrayBuffer()), q = ctx.createBufferSource(), g = ctx.createGain(); q.buffer = b; q.connect(g); g.connect(hell); const e = s.start + s.dauer; g.gain.setValueAtTime(0, s.start); g.gain.linearRampToValueAtTime(1, s.start + .02); g.gain.setValueAtTime(1, e - .04); g.gain.linearRampToValueAtTime(0, e); q.start(s.start, s.von, s.dauer); }
    const w = (await ctx.startRendering()).getChannelData(0); let hoch = 0; for (const x of w) hoch = Math.max(hoch, Math.abs(x)); const f = .84 / hoch; for (let i = 0; i < w.length; i++) w[i] *= f;
    const aus = []; let kopf = null, fehler = null; const enc = new AudioEncoder({ error: e => { fehler = e.message; }, output: (c, m) => { const u = new Uint8Array(c.byteLength); c.copyTo(u); aus.push(b64(u)); if (!kopf && m && m.decoderConfig && m.decoderConfig.description) kopf = b64(new Uint8Array(m.decoderConfig.description.buffer || m.decoderConfig.description)); } });
    enc.configure({ codec: "mp4a.40.2", sampleRate: TAKT, numberOfChannels: 1, bitrate: 96000 });
    for (let i = 0; i < w.length; i += TAKT) { const x = w.slice(i, i + TAKT), d = new AudioData({ format: "f32", sampleRate: TAKT, numberOfFrames: x.length, numberOfChannels: 1, timestamp: Math.round(i * 1e6 / TAKT), data: x }); enc.encode(d); d.close(); }
    await enc.flush(); if (fehler) throw new Error(fehler); for (let i = 0; i < aus.length; i += 500) await window.fertigerTon(aus.slice(i, i + 500), i ? null : kopf);
  }, { spuren, dauer, TAKT }); if (!asc) asc = Buffer.from([0x11, 0x88]);   // AAC-LC, 48000, ein Kanal
  const r = await p.evaluate(async ({ szenen, FPS, B, H, laengeText, vorne, hinten }) => {
    const c = document.querySelector("canvas"); c.width = B; c.height = H; const x = c.getContext("2d"), SX = 40, SY = 222, SB = 640, SH = 1050;
    const laden = u => new Promise((f, e) => { const i = new Image(); i.onload = () => f(i); i.onerror = () => e(new Error(u)); i.src = u; });
    const icon = await laden("/icon.png"); // Bilder erst kurz vorher laden und danach wieder freigeben (es sind viele)
    const holen = i => { const s = szenen[i]; if (s && !s.lade) s.lade = laden("/" + s.datei).then(b => { s.bild = b; }); return s && s.lade; };
    const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    const schlange = []; let fehler = null, kopfDa = false, letzte = -1;
    const enc = new VideoEncoder({ error: e => { fehler = e.message; }, output: (ch, meta) => { if (ch.timestamp <= letzte) fehler = "Bilder nicht in der richtigen Reihenfolge"; letzte = ch.timestamp; const u = new Uint8Array(ch.byteLength); ch.copyTo(u); let k = null; if (!kopfDa && meta && meta.decoderConfig && meta.decoderConfig.description) { k = b64(new Uint8Array(meta.decoderConfig.description)); kopfDa = true; } schlange.push([b64(u), ch.type === "key", k]); } });
    const cfg = { codec: "avc1.4d001f", width: B, height: H, bitrate: 300000, framerate: FPS, latencyMode: "quality", avc: { format: "avc" } }; if (!(await VideoEncoder.isConfigSupported(cfg)).supported) cfg.codec = "avc1.42001f"; enc.configure(cfg);
    const grund = () => { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#2b3b47"); g.addColorStop(1, "#1a252e"); x.fillStyle = g; x.fillRect(0, 0, B, H); };
    const zeilen = (t, breite) => { const l = []; let z = ""; for (const w of t.split(" ")) { const v = z ? z + " " + w : w; if (x.measureText(v).width > breite && z) { l.push(z); z = w; } else z = v; } l.push(z); return l; };
    const ueber = (kap, text, a, zahl) => { x.textAlign = "right"; x.fillStyle = "#8fa1ad"; x.font = "26px Arial"; x.fillText(zahl, B - 40, 72); x.globalAlpha = a; x.textAlign = "left"; x.fillStyle = "#7fd89a"; let g = 44; do x.font = "bold " + g + "px Arial"; while (x.measureText(kap).width > 530 && --g > 28); x.fillText(kap, 40, 74); x.fillStyle = "#fff"; x.font = "31px Arial"; zeilen(text, 640).forEach((z, i) => x.fillText(z, 40, 124 + i * 40)); x.globalAlpha = 1; };
    const schirm = (img, a) => { x.save(); x.globalAlpha = a; x.beginPath(); x.roundRect(SX, SY, SB, SH, 26); x.clip(); x.drawImage(img, SX, SY, SB, SH); x.restore(); };
    const karte = (gross, klein, a) => { grund(); x.globalAlpha = a; x.save(); x.beginPath(); x.roundRect(B / 2 - 110, 380, 220, 220, 48); x.clip(); x.drawImage(icon, B / 2 - 110, 380, 220, 220); x.restore(); x.textAlign = "center"; x.fillStyle = "#fff"; x.font = "bold 62px Arial"; x.fillText(gross, B / 2, 710); x.font = "34px Arial"; x.fillStyle = "#cfd8df"; zeilen(klein, 600).forEach((z, i) => x.fillText(z, B / 2, 775 + i * 46)); x.globalAlpha = 1; };
    let nr = 0; const senden = async () => { const f = new VideoFrame(c, { timestamp: Math.round(nr * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(f, { keyFrame: nr % (FPS * 10) === 0 }); f.close(); nr++; if (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 5)); while (schlange.length) await window.fertigesBild(...schlange.shift()); if (fehler) throw new Error(fehler); };
    const weich = t => Math.max(0, Math.min(1, t));
    for (let i = 0; i < Math.round(FPS * vorne); i++) { karte("Futterrechner", laengeText, weich(i / 8)); await senden(); }
    const kapitel = [...new Set(szenen.map(s => s.kapitel))]; const gesamt = szenen.reduce((s, z) => s + z.halten, 0); let vorbei = 0, davor = null;
    // Finger: gleitet von der letzten Stelle zur nächsten, drückt, und blendet aus, wenn länger nichts getippt wird
    const Z = SB / 390, sanft = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, ANLAUF = Math.round(FPS * .75), DRUCK = Math.round(FPS * .42); let finger = null, ruhe = 99;
    for (let si = 0; si < szenen.length; si++) {
      const s = szenen[si]; for (let k = 0; k < 12; k++) holen(si + k); await s.lade; const n = Math.max(1, Math.round(s.halten * FPS)), neu = !davor || davor.kapitel !== s.kapitel || davor.text !== s.text, start = finger || { x: 195, y: 560 }, r = s.rahmen, blende = s.lauf || n < 8 ? 1 : neu ? 12 : 9;
      for (let i = 0; i < n; i++) {
        grund(); const a = sanft(weich((i + 1) / blende)); x.save(); x.beginPath(); x.roundRect(SX, SY, SB, SH, 26); x.clip(); if (davor && a < 1) x.drawImage(davor.bild, SX, SY, SB, SH); x.globalAlpha = davor ? a : 1; x.drawImage(s.bild, SX, SY, SB, SH); x.globalAlpha = 1;
        if (r) { const [rx, ry, rb, rh] = r.map(v => v * Z), puls = 4 + 2 * Math.sin(i / 9), rl = Math.max(SX + 4, SX + rx - 8 - puls), rr = Math.min(SX + SB - 4, SX + rx + rb + 8 + puls); x.globalAlpha = weich((i - 10) / 12); x.strokeStyle = "#ffc400"; x.lineWidth = 6; x.beginPath(); x.roundRect(rl, SY + ry - 6 - puls, rr - rl, rh + 12 + 2 * puls, 16); x.stroke(); x.globalAlpha = 1; }
        if (s.tipp) { const los = Math.max(0, n - DRUCK - ANLAUF), g = sanft(weich((i - los) / Math.min(ANLAUF, Math.max(1, n - DRUCK)))); finger = { x: start.x + (s.tipp.x - start.x) * g, y: start.y + (s.tipp.y - start.y) * g }; if (i >= los) ruhe = 0; } else ruhe++;
        const sicht = finger ? s.tipp ? (ruhe === 0 ? weich((i - Math.max(0, n - DRUCK - ANLAUF) + 1) / 8) : 0) : weich(1 - ruhe / 14) : 0;
        if (sicht > 0) { const px = SX + finger.x * Z, py = SY + finger.y * Z, t = s.tipp ? (i - (n - DRUCK)) / DRUCK : -1, druck = t > .1 && t < .7; x.globalAlpha = .85 * sicht; x.fillStyle = "rgba(255,196,0,.55)"; x.strokeStyle = "#ff9d00"; x.lineWidth = 5; x.beginPath(); x.arc(px, py, druck ? 26 : 34, 0, 7); x.fill(); x.stroke(); if (t > .3) { x.globalAlpha = weich(1 - (t - .3) / .7) * .8; x.beginPath(); x.arc(px, py, 34 + (t - .3) * 60, 0, 7); x.stroke(); } x.globalAlpha = 1; }
        x.restore(); ueber(s.kapitel, s.text, neu ? weich((i + 1) / 9) : 1, (kapitel.indexOf(s.kapitel) + 1) + " / " + kapitel.length);
        vorbei += 1 / FPS; x.fillStyle = "rgba(255,255,255,.18)"; x.fillRect(0, H - 6, B, 6); x.fillStyle = "#7fd89a"; x.fillRect(0, H - 6, B * weich(vorbei / gesamt), 6); await senden();
      }
      if (davor) davor.bild = null; davor = s;
    }
    for (let i = 0; i < Math.round(FPS * hinten); i++) { karte("Los geht’s", "Das Video findest du immer unter Einstellungen › Sonstiges", weich(i / 8)); await senden(); }
    await enc.flush(); while (schlange.length) await window.fertigesBild(...schlange.shift()); const je = {}; szenen.forEach(s => { je[s.kapitel + ": " + s.text] = Math.round(((je[s.kapitel + ": " + s.text] || 0) + s.halten) * 10) / 10; }); return { sekunden: nr / FPS, codec: cfg.codec, je, kapitel: kapitel.length };
  }, { szenen, FPS, B, H, laengeText, vorne, hinten });
  const film = mp4(bilder, avcC, toene, asc, TAKT); fs.writeFileSync(ziel, film); console.log(JSON.stringify(r, null, 1)); console.log(ziel + ": " + Math.round(film.length / 1024) + " KB, " + bilder.length + " Bilder, Ton " + Math.round(toene.length * 1024 / TAKT) + " s"); await browser.close(); server.close(); process.exit(0);
})().catch(e => { console.log("ABBRUCH " + e.stack); process.exit(1); });
