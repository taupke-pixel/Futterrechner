// Prüft die App im Browser-Kern vom iPhone (WebKit) statt in Chrome – jeder vorhandene Test läuft damit unverändert.
// Einmalig nötig: cd tests; npx playwright install webkit   (rund 60 MB)
// Aufruf (PowerShell): $env:NODE_OPTIONS="--require ./tests/iphone-kern.js"; powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node tests/bedienung.js"; $env:NODE_OPTIONS=""
// Geht dort nicht (liegt am Test-WebKit unter Windows, nicht an der App): Videos abspielen; „WLAN da, aber alles hängt“ in offline.js.
// Ersetzt kein echtes iPhone.
const M=require("module"), alt=M._load; let fertig=null;
const ABBRUCH=/Firestore\/(Listen|Write)\/channel.*access control checks/;   // WebKit meldet beim Neuladen abgebrochene Anfragen als „Fehler“ – keine Fehler der Seite
M._load=function(name,...r){ const x=alt.call(this,name,...r); if(name!=="playwright" && !/node_modules[\/]playwright$/.test(name)) return x; if(fertig) return fertig;
  const geraet=x.devices["iPhone 15"];
  const seite=p=>{ if(p._wk) return p; p._wk=true; const on=p.on.bind(p); p.on=(art,fn)=>on(art, art==="pageerror" ? e=>{ if(!ABBRUCH.test(String(e&&e.message))) fn(e); } : fn); return p; };
  const kontext=c=>{ if(c._wk) return c; c._wk=true; const np=c.newPage.bind(c); c.newPage=async()=>seite(await np()); c.on("page",seite);
    // setOffline gibt es im Test-WebKit nicht richtig (Neuladen aus der Ablage bricht ab) → Datenbank abklemmen + „kein Netz“ melden; der Webserver der Tests geht selbst aus
    const DB=/^https?:\/\/(localhost|127\.0\.0\.1):(2[0-9]{4}|80[89]\d|9099)\//, sperre=r=>r.abort(); let aus=false; const setze=an=>{ Object.defineProperty(navigator,"onLine",{ configurable:true, get:()=>!an }); window.dispatchEvent(new Event(an?"offline":"online")); };
    c.setOffline=async an=>{ if(an===aus) return; aus=an; if(an) await c.route(DB,sperre); else await c.unroute(DB,sperre); await c.addInitScript(a=>{ Object.defineProperty(navigator,"onLine",{ configurable:true, get:()=>!a }); },an); for(const p of c.pages()) await p.evaluate(setze,an).catch(()=>{}); }; return c; };
  const start=async(o={})=>{ const b=await x.webkit.launch({ headless:o.headless!==false }); const nc=b.newContext.bind(b); b.newContext=async(c={})=>kontext(await nc({ userAgent:geraet.userAgent, hasTouch:true, ...c })); b.newPage=async(c={})=>{ const k=await b.newContext(c); return k.newPage(); }; return b; };
  const chromium=new Proxy(x.chromium,{ get:(t,k)=> k==="launch" ? start : k==="launchPersistentContext" ? async(d,c={})=>{ const { args, channel, ...rest }=c; return kontext(await x.webkit.launchPersistentContext(d,{ userAgent:geraet.userAgent, hasTouch:true, ...rest })); } : typeof t[k]==="function" ? t[k].bind(t) : t[k] });
  fertig=new Proxy(x,{ get:(t,k)=> k==="chromium" ? chromium : t[k] }); return fertig; };
