# Erklär-Video neu machen (`einfuehrung.mp4`)

Nur ausgedachte Beispieldaten, nur im Emulator, mit Stimme. Bilder und Texte stehen in `aufnehmen.js`, was die Stimme sagt in `sprechtext.js`, der Schnitt in `schneiden.js`.

1. Bilder aufnehmen (Ergebnis in `tests/.tmp/video`, etwa 1½ Minuten):
   `powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node werkzeuge/video/aufnehmen.js"`
2. Sprechen lassen (freie Stimme Thorsten, ohne Internet, etwa 1 Minute):
   `node werkzeuge/video/sprechen.js tests/.tmp/video`
3. Video schneiden (braucht das installierte Chrome, sonst nichts, etwa 5 Minuten):
   `node werkzeuge/video/schneiden.js tests/.tmp/video einfuehrung.mp4`

Jede Szene dauert so lange, wie die Stimme spricht. Nur der gesprochene Text geändert: Schritt 2 und 3 genügen. Jeder Text auf dem Bild braucht einen Eintrag in `sprechtext.js`, sonst bricht Schritt 1 ab.
Windows-Stimme: `STIMME="Microsoft Katja"` vor Schritt 2. Nur einen Teil neu aufnehmen: vorher `TEIL=2` setzen. Nur ein kurzes Probestück schneiden: `KURZ=22`.
Wird ein Teil abgebrochen, liegt ein Foto der Stelle als `FEHLER2.png` im Ordner. Danach die Bilder ansehen, bevor das Video hochgeladen wird.

Das Video liegt absichtlich nicht im Offline-Speicher (`sw.js`), weil es groß ist. Ohne Internet steht dort „Das Video braucht Internet.“

## Stimme „Thorsten“

Liegt nur auf Fritz' PC in `werkzeuge/video/thorsten/` (nicht im Repo, nichts installiert; zum Entfernen den Ordner löschen).
Rechte (nachgelesen 28.12.2026): Aufnahmen (github.com/thorstenMueller/Thorsten-Voice) und Grundstimme (rdh, nl_BE) sind CC0, also frei, auch zum Verkaufen. Die Fassung „high“ nicht nehmen: Sie baut auf der Stimme „lessac“ auf, die eine eigene Lizenz hat.
Falls der Ordner fehlt: `python/` = python-3.12.10-embed-amd64.zip von python.org; `pakete/` = entpackte Pakete piper-tts 1.9.2, onnxruntime 1.32.0, numpy 2.5.5, pathvalidate 3.3.1 von pypi.org (cp312, win_amd64); `stimme/` = de_DE-thorsten-medium.onnx und .onnx.json von huggingface.co/rhasspy/piper-voices.
Das Sprechprogramm Piper (GPL) wird nur zum Erzeugen des Tons benutzt und nicht mit der App ausgeliefert.

Falsch gesprochenes Wort: In `<Ordner>/ton/lautschrift.txt` nachsehen und in `stimme-thorsten.py` bei `LAUTE` ergänzen, dann den Ordner `ton` löschen und Schritt 2 und 3 wiederholen.
