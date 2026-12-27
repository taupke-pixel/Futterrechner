# Erklär-Video neu machen (`einfuehrung.mp4`)

Nur ausgedachte Beispieldaten, nur im Emulator, mit Stimme. Bilder und Texte stehen in `aufnehmen.js`, was die Stimme sagt in `sprechtext.js`, der Schnitt in `schneiden.js`.

1. Bilder aufnehmen (Ergebnis in `tests/.tmp/video`, etwa 1½ Minuten):
   `powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node werkzeuge/video/aufnehmen.js"`
2. Sprechen lassen (Windows-Stimme Katja, ohne Internet, wenige Sekunden):
   `TEMPO=1.12 node werkzeuge/video/sprechen.js tests/.tmp/video`
3. Video schneiden (braucht das installierte Chrome, sonst nichts, etwa 5 Minuten):
   `node werkzeuge/video/schneiden.js tests/.tmp/video einfuehrung.mp4`

Jede Szene dauert so lange, wie die Stimme spricht. Nur der gesprochene Text geändert: Schritt 2 und 3 genügen. Jeder Text auf dem Bild braucht einen Eintrag in `sprechtext.js`, sonst bricht Schritt 1 ab.
Andere Stimme: `STIMME="Microsoft Stefan"` vor Schritt 2. Nur einen Teil neu aufnehmen: vorher `TEIL=2` setzen. Nur ein kurzes Probestück schneiden: `KURZ=22`.
Wird ein Teil abgebrochen, liegt ein Foto der Stelle als `FEHLER2.png` im Ordner. Danach die Bilder ansehen, bevor das Video hochgeladen wird.

Das Video liegt absichtlich nicht im Offline-Speicher (`sw.js`), weil es groß ist. Ohne Internet steht dort „Das Video braucht Internet.“
