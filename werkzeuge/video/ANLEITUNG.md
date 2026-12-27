# Erklär-Video neu machen (`einfuehrung.mp4`)

Nur ausgedachte Beispieldaten, nur im Emulator, ohne Ton. Bilder und Texte stehen in `aufnehmen.js`, der Schnitt in `schneiden.js`.

1. Bilder aufnehmen (Ergebnis in `tests/.tmp/video`):
   `powershell -ExecutionPolicy Bypass -NoProfile -File tests/emulator.ps1 "node werkzeuge/video/aufnehmen.js"`
2. Video schneiden (braucht das installierte Chrome, sonst nichts):
   `node werkzeuge/video/schneiden.js tests/.tmp/video einfuehrung.mp4`

Das Video liegt absichtlich nicht im Offline-Speicher (`sw.js`), weil es groß ist. Ohne Internet steht dort „Das Video braucht Internet.“
