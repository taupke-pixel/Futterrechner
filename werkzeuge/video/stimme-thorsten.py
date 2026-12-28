# Freie Stimme „Thorsten“ (CC0) mit dem Sprechprogramm Piper. Aufruf durch sprechen.js: stimme-thorsten.py <liste.json> <Ordner> <Tempo>
# Liste: [{ "datei":"1.wav", "text":"..." }] -> WAV je Eintrag und lautschrift.txt (so wird jedes Wort gesprochen)
import json, os, re, sys, unicodedata, wave
hier = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(hier, "thorsten", "pakete"))
import onnxruntime
from piper_tts import PiperVoice, SynthesisConfig
onnxruntime.set_seed(7)
# Wörter, die Piper falsch ausspricht: Lautschrift -> richtige Lautschrift. Neues Wort falsch? In lautschrift.txt nachsehen und hier ergänzen.
LAUTE = {"zˈiːlɑːɡə": "ziːlˈɑːʒə", "vˈɛɾtɪpt": "fɛɾtˈɪpt", "dˈatsvɪʃən": "dɑːtsvˈɪʃən", "tsuːnˈeːmən": "tsˈuːnˌeːmən", "tsuːnˈɑːmə": "tsˈuːnˌɑːmə", "hˈandyːs": "hˈɛndiːs",
  "drˈiːn": "drˈɪn", "ɡəhˈœɾt": "ɡəhˈøːɾt", "vˈɛɾtə": "vˈeːɾtə", "vˈɛɡvɜfən": "vˈɛkvˌɛɾfən", "hˈɛɾdənmˌɛnɪdʒɜ": "hˈeːɾdənmˌɛnɪdʒɜ", "mˈœklɪçkˌaɪtən": "mˈøːklɪçkˌaɪtən",
  "fˈiːnstɜ": "fˈɪnstɜ", "hˈɑːpt": "hˈapt", "tˈabləts": "tˈɛbləts", "bˈakuːp": "bˈɛkap", "kˈuːstal": "kˈuːʃtal", "lˈaʊfstal": "lˈaʊfʃtal", "pˈiːn": "pˈɪn",
  "fɛɾvˈaltʊŋspˈiːn": "fɛɾvˈaltʊŋspˌɪn", "skˈanst": "skˈɛnst", "nˈaxleːzən": "nˈɑːxleːzən", "danˈax": "danˈɑːx", "vˈɑːts": "vˈɔts"}
LAUTE = {unicodedata.normalize("NFD", a): unicodedata.normalize("NFD", b) for a, b in LAUTE.items()}   # Piper zerlegt das ç
benutzt = set()
def richtig(satz):
    def wort(m):
        if m.group(0) in LAUTE: benutzt.add(m.group(0))
        return LAUTE.get(m.group(0), m.group(0))
    neu = re.sub(r"[^ ,.:;!?]+", wort, "".join(satz))
    fehlt = [l for l in neu if l not in stimme.config.phoneme_id_map]
    if fehlt: raise SystemExit("Laut unbekannt: %r in %s" % (fehlt, neu))
    return list(neu)
liste, ordner, tempo = sys.argv[1], sys.argv[2], float(sys.argv[3])
stimme = PiperVoice.load(os.path.join(hier, "thorsten", "stimme", "de_DE-thorsten-medium.onnx"))
lesen = stimme.phonemize
stimme.phonemize = lambda text: [richtig(s) for s in lesen(re.sub(r"\bApp\b", "Äpp", text))]
art = SynthesisConfig(length_scale=1 / tempo, sentence_silence=0.32)
with open(liste, encoding="utf-8") as f: eintraege = json.load(f)
with open(os.path.join(ordner, "lautschrift.txt"), "a", encoding="utf-8") as laut:
    for e in eintraege:
        with wave.open(os.path.join(ordner, e["datei"]), "wb") as w: stimme.synthesize_wav(e["text"], w, art)
        laut.write(e["text"] + "\n   " + " | ".join("".join(s) for s in stimme.phonemize(e["text"])) + "\n")
if len(eintraege) > 90 and set(LAUTE) - benutzt: print("In der Ausspracheliste nicht mehr gebraucht:", ascii(sorted(set(LAUTE) - benutzt)))
