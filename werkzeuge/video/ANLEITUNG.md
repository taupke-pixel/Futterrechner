# Erklär-Video neu machen (`einfuehrung.mp4`)

Nur ausgedachte Beispieldaten, nur im Emulator, ohne Ton. Bilder und Texte stehen in `aufnehmen.js`, der Schnitt in `schneiden.js`.

1. Bilder aufnehmen (Ergebnis in `tests/.tmp/video`):
   `powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node werkzeuge/video/aufnehmen.js"`
2. Video schneiden (braucht das installierte Chrome, sonst nichts):
   `node werkzeuge/video/schneiden.js tests/.tmp/video einfuehrung.mp4`
   Dauert etwa 3 Minuten; am Ende stehen Länge, Kapitel und wie lange jeder Text zu sehen ist.

Die vier Teile werden gleichzeitig aufgenommen (zusammen etwa 1½ Minuten). Nur einen Teil neu: vorher `TEIL=2` setzen, die anderen bleiben.
Wird ein Teil abgebrochen, liegt ein Foto der Stelle als `FEHLER2.png` im Ordner. Tempo und Lesezeit stehen oben in `schneiden.js` (`TEMPO`).

Das Video liegt absichtlich nicht im Offline-Speicher (`sw.js`), weil es groß ist. Ohne Internet steht dort „Das Video braucht Internet.“
