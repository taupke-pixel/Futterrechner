// Erklär-Video „Futterrechner von Anfang an“, Teil 2: aus den Bildern (aufnehmen.js) die Datei einfuehrung.mp4 machen.
// Kodiert wird mit dem installierten Chrome (H.264, läuft auf Android, iPhone und PC) – kein weiteres Programm nötig. Ohne Ton.
// Aufruf: node werkzeuge/video/schneiden.js <Ordner mit szenen.json> <Ziel.mp4>
const path = require("path"), fs = require("fs"), http = require("http"); const { chromium } = require(path.join(__dirname, "../../tests/node_modules/playwright"));
const [ordner, ziel] = [process.argv[2], process.argv[3]], szenen = JSON.parse(fs.readFileSync(path.join(ordner, "szenen.json"), "utf8")), FPS = 25, B = 720, H = 1280;
const TEMPO = 0.62; szenen.forEach(s => { if (!s.lauf) s.halten = s.halten < .3 ? .09 : Math.max(s.tipp ? .95 : .4, s.halten * TEMPO); });   // straffen: so lang wie nötig zum Lesen, nicht länger
// Jeder Text bleibt mindestens so lange stehen, wie man zum Lesen braucht (das erste Bild dazu wird verlängert)
szenen.forEach((s, i) => { if (i && szenen[i - 1].text === s.text) return; let da = 0; for (let j = i; j < szenen.length && szenen[j].text === s.text; j++) da += szenen[j].lauf ? 1 / FPS : szenen[j].halten; s.halten += Math.max(0, 0.9 + s.text.length / 23 - da); });
// --- MP4 schreiben: Kopf zuerst (startet sofort beim Laden), ein Bildstrom ---
szenen.forEach(s => { if (s.lauf) s.halten = 1 / FPS; }); const dauer = 5.6 + szenen.reduce((s, z) => s + Math.max(1, Math.round(z.halten * FPS)) / FPS, 0), laengeText = "Der ganze Rundgang in " + (Math.round(dauer / 30) / 2 + "").replace(".5", "½").replace(/^0/, "") + " Minuten";
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }, u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const kasten = (art, ...teile) => { const i = Buffer.concat(teile); return Buffer.concat([u32(i.length + 8), Buffer.from(art, "latin1"), i]); }, null0 = n => Buffer.alloc(n);
function mp4(bilder, avcC) {
  const n = bilder.length, matrix = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32)), dauer = n * 1000 / FPS;
  const kopf = start => {
    const stsd = kasten("stsd", u32(0), u32(1), kasten("avc1", null0(6), u16(1), null0(16), u16(B), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), null0(32), u16(24), u16(0xffff), kasten("avcC", avcC)));
    const schluessel = bilder.map((b, i) => b.schluessel ? i + 1 : 0).filter(Boolean);
    const stbl = kasten("stbl", stsd, kasten("stts", u32(0), u32(1), u32(n), u32(1)), kasten("stss", u32(0), u32(schluessel.length), ...schluessel.map(u32)), kasten("stsc", u32(0), u32(1), u32(1), u32(n), u32(1)), kasten("stsz", u32(0), u32(0), u32(n), ...bilder.map(b => u32(b.daten.length))), kasten("stco", u32(0), u32(1), u32(start)));
    const minf = kasten("minf", kasten("vmhd", u32(1), null0(8)), kasten("dinf", kasten("dref", u32(0), u32(1), kasten("url ", u32(1)))), stbl);
    const mdia = kasten("mdia", kasten("mdhd", u32(0), u32(0), u32(0), u32(FPS), u32(n), u16(0x10a5 /* deu */), u16(0)), kasten("hdlr", u32(0), u32(0), Buffer.from("vide"), null0(12), Buffer.from("Video\0")), minf);
    const trak = kasten("trak", kasten("tkhd", u32(3), u32(0), u32(0), u32(1), u32(0), u32(dauer), null0(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(B * 65536), u32(H * 65536)), mdia);
    return Buffer.concat([kasten("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso2avc1mp41")), kasten("moov", kasten("mvhd", u32(0), u32(0), u32(0), u32(1000), u32(dauer), u32(0x10000), u16(0x100), null0(10), matrix, null0(24), u32(2)), trak)]);
  };
  const laenge = kopf(0).length; return Buffer.concat([kopf(laenge + 8), kasten("mdat", ...bilder.map(b => b.daten))]);
}
(async () => {
  const server = http.createServer((q, a) => { const d = q.url === "/icon.png" ? path.join(__dirname, "../../icon-192.png") : /^\/\d+\.png$/.test(q.url) ? path.join(ordner, q.url.slice(1)) : null; if (d) { a.setHeader("Content-Type", "image/png"); a.end(fs.readFileSync(d)); } else { a.setHeader("Content-Type", "text/html"); a.end("<!doctype html><title>Schnitt</title><canvas></canvas>"); } });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ channel: "chrome" }), p = await browser.newPage(); await p.goto("http://localhost:" + server.address().port + "/");
  const bilder = []; let avcC = null; await p.exposeFunction("fertigesBild", (b64, schluessel, kopf) => { if (kopf) avcC = Buffer.from(kopf, "base64"); bilder.push({ daten: Buffer.from(b64, "base64"), schluessel }); });
  const r = await p.evaluate(async ({ szenen, FPS, B, H, laengeText }) => {
    const c = document.querySelector("canvas"); c.width = B; c.height = H; const x = c.getContext("2d"), SX = 40, SY = 222, SB = 640, SH = 1050;
    const laden = u => new Promise((f, e) => { const i = new Image(); i.onload = () => f(i); i.onerror = () => e(new Error(u)); i.src = u; });
    const icon = await laden("/icon.png"); // Bilder erst kurz vorher laden und danach wieder freigeben (es sind viele)
    const holen = i => { const s = szenen[i]; if (s && !s.lade) s.lade = laden("/" + s.datei).then(b => { s.bild = b; }); return s && s.lade; };
    const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    const schlange = []; let fehler = null, kopfDa = false, letzte = -1;
    const enc = new VideoEncoder({ error: e => { fehler = e.message; }, output: (ch, meta) => { if (ch.timestamp <= letzte) fehler = "Bilder nicht in der richtigen Reihenfolge"; letzte = ch.timestamp; const u = new Uint8Array(ch.byteLength); ch.copyTo(u); let k = null; if (!kopfDa && meta && meta.decoderConfig && meta.decoderConfig.description) { k = b64(new Uint8Array(meta.decoderConfig.description)); kopfDa = true; } schlange.push([b64(u), ch.type === "key", k]); } });
    const cfg = { codec: "avc1.4d001f", width: B, height: H, bitrate: 400000, framerate: FPS, latencyMode: "quality", avc: { format: "avc" } }; if (!(await VideoEncoder.isConfigSupported(cfg)).supported) cfg.codec = "avc1.42001f"; enc.configure(cfg);
    const grund = () => { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#2b3b47"); g.addColorStop(1, "#1a252e"); x.fillStyle = g; x.fillRect(0, 0, B, H); };
    const zeilen = (t, breite) => { const l = []; let z = ""; for (const w of t.split(" ")) { const v = z ? z + " " + w : w; if (x.measureText(v).width > breite && z) { l.push(z); z = w; } else z = v; } l.push(z); return l; };
    const ueber = (kap, text, a, zahl) => { x.textAlign = "right"; x.fillStyle = "#8fa1ad"; x.font = "26px Arial"; x.fillText(zahl, B - 40, 72); x.globalAlpha = a; x.textAlign = "left"; x.fillStyle = "#7fd89a"; let g = 44; do x.font = "bold " + g + "px Arial"; while (x.measureText(kap).width > 530 && --g > 28); x.fillText(kap, 40, 74); x.fillStyle = "#fff"; x.font = "31px Arial"; zeilen(text, 640).forEach((z, i) => x.fillText(z, 40, 124 + i * 40)); x.globalAlpha = 1; };
    const schirm = (img, a) => { x.save(); x.globalAlpha = a; x.beginPath(); x.roundRect(SX, SY, SB, SH, 26); x.clip(); x.drawImage(img, SX, SY, SB, SH); x.restore(); };
    const karte = (gross, klein, a) => { grund(); x.globalAlpha = a; x.save(); x.beginPath(); x.roundRect(B / 2 - 110, 380, 220, 220, 48); x.clip(); x.drawImage(icon, B / 2 - 110, 380, 220, 220); x.restore(); x.textAlign = "center"; x.fillStyle = "#fff"; x.font = "bold 62px Arial"; x.fillText(gross, B / 2, 710); x.font = "34px Arial"; x.fillStyle = "#cfd8df"; zeilen(klein, 600).forEach((z, i) => x.fillText(z, B / 2, 775 + i * 46)); x.globalAlpha = 1; };
    let nr = 0; const senden = async () => { const f = new VideoFrame(c, { timestamp: Math.round(nr * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(f, { keyFrame: nr % (FPS * 10) === 0 }); f.close(); nr++; if (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 5)); while (schlange.length) await window.fertigesBild(...schlange.shift()); if (fehler) throw new Error(fehler); };
    const weich = t => Math.max(0, Math.min(1, t));
    for (let i = 0; i < FPS * 2.2; i++) { karte("Futterrechner", laengeText, weich(i / 8)); await senden(); }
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
    for (let i = 0; i < FPS * 3.4; i++) { karte("Los geht’s", "Das Video findest du immer unter Einstellungen › Sonstiges", weich(i / 8)); await senden(); }
    await enc.flush(); while (schlange.length) await window.fertigesBild(...schlange.shift()); const je = {}; szenen.forEach(s => { je[s.kapitel + ": " + s.text] = Math.round(((je[s.kapitel + ": " + s.text] || 0) + s.halten) * 10) / 10; }); return { sekunden: nr / FPS, codec: cfg.codec, je, kapitel: kapitel.length };
  }, { szenen, FPS, B, H, laengeText });
  const film = mp4(bilder, avcC); fs.writeFileSync(ziel, film); console.log(JSON.stringify(r, null, 1)); console.log(ziel + ": " + Math.round(film.length / 1024) + " KB, " + bilder.length + " Bilder"); await browser.close(); server.close(); process.exit(0);
})().catch(e => { console.log("ABBRUCH " + e.stack); process.exit(1); });
