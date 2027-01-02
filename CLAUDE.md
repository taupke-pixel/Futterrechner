# CLAUDE.md – Futterrechner „Stall Ultra“

Anweisungen für Claude bei der Arbeit an diesem Repository.
Eigentümer: Fritz (Milchviehhalter, kein Programmierer). Sprache im Umgang mit ihm: **Deutsch, einfach, ohne Fachchinesisch**.

## Projekt in Kürze

- Eine einzige Datei `index.html` (HTML + CSS + JavaScript inline), ausgeliefert über GitHub Pages:
  https://taupke-pixel.github.io/Futterrechner/
- Bibliotheken per `<script>`-Tag: Firebase JS SDK **8.10.0** (app, **auth**, firestore; Namespaced-API), EmailJS (`emailjs-com@3`),
  qrcode-generator 1.4.4 (cdnjs, QR wird im Gerät erzeugt). Weitere Seiten: `agb.html`, `datenschutz.html`, `download.html`.
- **LIVE seit 06.10.2026** (von Fritz freigegeben): `main` = 9310ae2 (Livegang 782e30d aus `fix/fehler-behebung`, seitdem Folgestände), neue
  `firestore.rules` im echten Projekt `futterrechner` aktiv, anonyme Anmeldung dort an. Fritz' Betrieb „Taupke-Westerhaus“
  (ID in tests/privat/notizen.txt) ist `system/betreiber`. Ab jetzt gelten Regel 4/5 wieder streng: Änderungen erst auf Branch + Testprojekt,
  `main`/echte Rules/echte Daten nur mit ausdrücklicher Freigabe. Alte Fassung zum Vergleich: Commit d250375.
- Echtes Firebase-Projekt: `futterrechner` (**nicht anfassen ohne Freigabe**, siehe unten).
- Testprojekt: `futterrechner-test-stall` (Default in `.firebaserc`), Test-Webseite https://futterrechner-test-stall.web.app
  (`firebase deploy --only firestore:rules,hosting --project futterrechner-test-stall`). Anonyme Anmeldung dort muss Fritz einschalten.
- Fortschritt für Fritz: `FORTSCHRITT.md`. Gefundene Fehler: `FEHLER.md` (nur mit Einzelfreigabe beheben).

## Feste Regeln (immer einhalten)

1. **Keine Neuentwicklung, kein Technikwechsel.** Bleibt: eine HTML-Datei, Firebase SDK 8.10.0, Firestore, EmailJS, GitHub Pages.
   Kein Framework, kein Build-Schritt, kein Umstieg auf Firebase SDK v9/v10. Erlaubt ist nur, weitere Module **derselben** SDK-Version
   einzubinden, wenn ein Ziel es zwingend braucht (z. B. `firebase-auth.js` 8.10.0 für anonyme Anmeldung, die Security Rules brauchen).
2. **Bestehende Funktionen und Berechnungen bleiben exakt gleich.** Rechenfunktionen (z. B. `buildCalc`, `buildRestBullen`,
   `saveHistory`, `saveRestBullenHistory`, `calcAverage`, `calcResttage`, `getBestellDatum`, `getWarnClass`, Feiertage) werden nicht
   umgeschrieben, nicht „aufgeräumt“, nicht „verbessert“. Auch offensichtliche Fehler darin werden **nur gemeldet**, nicht still behoben –
   Fritz entscheidet einzeln.
3. **Keine Rollen- oder Benutzerverwaltung.** Ein Gerät gehört zu genau einem Betrieb, alle Geräte eines Betriebs dürfen dasselbe.
   Einzige Ausnahme: Fritz als Betreiber darf Anfragen freigeben (fest hinterlegt, kein Rollensystem).
4. **Nie direkt auf `main` arbeiten.** Jeder Schritt auf eigenem Branch (z. B. `umbau/01-testsystem`). Zusammenführen in `main`
   nur nach ausdrücklicher Freigabe von Fritz.
5. **Nichts live hochladen** (kein `git push` nach `main`, kein Veröffentlichen auf GitHub Pages) **und nichts an der echten
   Firebase-Datenbank `futterrechner` ändern** (Daten, Regeln, Einstellungen) ohne ausdrückliche Freigabe von Fritz.
   Zum Testen: **eigenes Firebase-Testprojekt** und/oder den lokalen Firebase-Emulator.
6. **Schritte in der Firebase-Webseite** (console.firebase.google.com) erklärt Claude **einfach und Schritt für Schritt**:
   welcher Knopf, welches Menü, was eintragen, woran man sieht, dass es geklappt hat.
7. Kleine Schritte: jeder Schritt einzeln testbar, mit kurzer Testanleitung für Fritz („So prüfst du es“).
8. Vor jedem Schritt, der Daten anfasst: an das **Backup** erinnern (Knopf „Backup erstellen“ im Tab History).

## Ziele (in dieser Reihenfolge)

1. **Mehrere Betriebe** – jeder Betrieb mit eigenem, strikt getrenntem Datenbereich, abgesichert über Firestore Security Rules.
   Vorhandene Daten in die neue Struktur übernehmen.
2. **Zugangsanfrage** neuer Betriebsleiter per E-Mail (EmailJS), Freigabe durch Fritz. Bei der Anfrage AGB und
   Datenschutzerklärung per Pflicht-Häkchen bestätigen; speichern, **wer wann welche Fassung** bestätigt hat.
3. **Mehrere Geräte pro Betrieb** – Geräte per PIN und per QR-Code hinzufügen und wieder entfernen. QR-Code nur ca. 10 Minuten
   gültig. QR öffnet die Download-Seite, falls die App fehlt, sonst direkt die Einladung. Ein weitergeleiteter Download-Link allein
   gibt **keinen** Zugriff auf Daten.
4. **Später:** Android-App als Hülle um die Web-Version (lädt die Seite von GitHub Pages, Updates kommen automatisch), damit der
   Gerätezugang beim Löschen des Browserverlaufs erhalten bleibt.

Der Plan dazu steht in `UMBAUPLAN.md`. Entscheidungen von Fritz (05.10.2026): `firebase-auth.js` 8.10.0 erlaubt; selbständig
arbeiten, Branches pushen erlaubt, nach Phasen nicht anhalten (Handy-Tests in FORTSCHRITT.md); alles **kostenlos**, kein Play Store –
App als APK-Link (`download.html`).

## Technische Leitplanken

- Rechen- und Anzeigecode bleibt unverändert; geändert wird nur die **Speicherschicht** (`save()`, `saveGlobal()`,
  `saveHistoryStorage()`, `saveLagerStorage()`, `saveLieferungen()` und das Laden beim Start) sowie der Zugangsteil.
- Datenmodell im Betrieb: `betriebe/{betriebId}/...`. Zugriff nur für Geräte, die in `betriebe/{betriebId}/geraete/{uid}` stehen.
- Geräte-Identität = anonyme Firebase-Anmeldung (uid). Die alte `deviceID` aus `localStorage` ist **kein** Sicherheitsmerkmal.
- Reine Bedienzustände eines Geräts (`hiddenWarnings`, `historyCollapsed`, Taschenrechner-Verlauf `calcHist`) bleiben lokal.
- Firestore-Offline-Speicher aktivieren, damit der Rechner im Stall ohne Netz weiter läuft.
- Security Rules liegen als Datei `firestore.rules` im Repo und werden mit dem Emulator getestet, bevor sie irgendwo aktiv werden.
- Neuer Code steht in eigenen Abschnitten von index.html: ZUGANG, GERÄTE, CLOUD-SPEICHER. Die Speicherfunktionen rufen nur
  zusätzlich `cloudSpeichern(art)` auf. `showTab` wird nur umhüllt (Bereich `#betrieb` unter den Einstellungen).
- History/Lieferungen je **Monat ein Dokument** (Lesekosten im kostenlosen Tarif!). Lager-Bestand per `increment`.
- Betreiber = Geräte des Betriebs in `system/betreiber` (kein Rollensystem). Einrichten: `werkzeuge/betreiber-einrichten.js`.
- Verwaltungs-PIN (Wunsch Fritz 05.10.2026): Geräte hinzufügen/andere entfernen nur nach PIN-Eingabe, von jedem Gerät aus.
  Kein Rollensystem – wer die PIN kennt, darf es. Details UMBAUPLAN.md Phase 3b. Branch `umbau/05-verwaltungs-pin`.
- 06.10.2026: Fritz hat F1–F4, F8, F10 freigegeben (behoben auf `fix/fehler-behebung`, Test `tests/fehler.js`), F9 bleibt.
  Vergleichstest-Erwartung wurde dafür bewusst festgeschrieben (`vergleich.js --festschreiben`) – sonst nie.
  Ausnahme: auf `fressmenge-test` dreimal mit Freigabe von Fritz festgeschrieben (3057249, a3e39c3, 85d14a3).
  AGB (`agb.html`, AGB-2026-10-06) und Datenschutzerklärung (`datenschutz.html`, Datenschutz-2026-10-06) ausgefüllt
  (Anbieter: Fritz Taupke-Westerhaus, Bersenbrücker Straße 11, 49434 Neuenkirchen-Vörden, taupkewesterhausfritz@gmail.com),
  rechtliche Prüfung steht aus. Neue Dienstleister/Datenarten → Datenschutzerklärung + Fassung anpassen.
- **Umbau 25.12.2026 (Zweig `fressmenge-test`, Auftrag vom 24.12., noch nicht live):** Entscheidungen von Fritz: R1–R9 alle beheben;
  Restmischung (3a) und Aussehen (4a) bei ausgeschalteter Fressmenge genau wie main; Regenzuschlag Start 0,5 %; Erweiterungen E2 und E4.
  - Schalter: `fmAn()` (Bereich Fressmenge, gilt für den ganzen Betrieb, Standard aus), `neuAn()` = Bullenmast oder Fressmenge an.
    Aus = „klassisch“ (sieht aus und rechnet wie main). Neues Aussehen/neue Rechnung nur hinter `neuAn()`; Fehlerbehebungen, Tempo, offline immer.
  - Abschnitte in index.html: OHNE INTERNET (mit `sw.js`, neue Fassung nie mitten in einer Eingabe), NACHSENDEN (`nochOffen`: Eingabe kurz vor dem
    Schließen), GLEICHZEITIGE ÄNDERUNGEN (`neueWerte` im Gerät, `gesetzt` im Dokument = bewusst eingetragene Werte je Feld bzw. je Futtername, mit Herkunft beim Umbenennen), BACKUP VON SELBST (IndexedDB
    `futterrechner-sicherungen`), KALENDER, GEMERKTE TAGE FÜR ALLE GERÄTE (`fmTageSync`, R12: Tierzahl/Rest je Tag und Rationsdatum im Betrieb unter `test/{id}/fmTage`). Rationen/Einstellungen werden **je Feld** geschickt (`cloudAenderungen`), nie wieder im Ganzen.
  - History: geänderte Einträge tragen `geaendert` **im Eintrag** (sonst findet die alte Fassung sie beim Löschen nicht).
  - Neue Geräte-Schlüssel in localStorage immer auch in TABLET_EIGENE, BETRIEB_EINTRAEGE und KOPIE_NICHT_HOCH eintragen (Test systemlauf).
  - Alle Dateien, die die App lädt, müssen in `sw.js` stehen. Einzige Ausnahme: `einfuehrung.mp4` (Erklär-Video, groß; ohne Internet steht dort „Das Video braucht Internet.“).
- **27.12.2026 (Wunsch Fritz, nur Testversion):** Uhrzeit der letzten Fütterung in der Kopfzeile der Karte, bis die nächste Mischung gespeichert ist (`ruZeitText`, nur bei Fressmenge an).
  Ganz neue Betriebe starten mit eingeschalteter Fressmenge (`neuerBetriebStarten`; in Tests aus über `window.neuerBetriebTestAus`), bestehende bleiben wie sie sind.
  Fenster „Neu im Futterrechner“ einmal je Gerät, auch bei ausgeschalteter Fressmenge (`EINF_NEU`: bei einem neuen großen Update dort die Kennung ändern und das Video neu machen, siehe `werkzeuge/video/ANLEITUNG.md`).
  Mariä Himmelfahrt zählt beim Bestelltag weiter nicht mit (Entscheidung Fritz).
  Ort fürs Wetter: vierter Schritt im Kasten „Einrichten“ (`fmErsteSchritte`); `fmCfg.ortFragen` hält den Kasten offen, bis der Ort da ist (nur Betriebe, die beim Einschalten noch nichts eingerichtet haben); Bullen übernehmen ihn (`bmOrtUebernehmen`).
  Feld „Was die App gelernt hat“ gibt es nicht mehr: Futter-Zuordnung bei den Futtermitteln (`fmTsZuordnungHtml`), Regen und Hitze unter Einstellungen › „Regen und Hitze“ („aus“ gilt auch, wenn die App vorschlägt: `rzGelernt`).
  Hitze je Futter (`fmCfg.hitzeZuschlag`, Funktionen `hz…`): Stufen „ab °C, weniger/mehr %“, von sich aus aus, zählt die höchste Temperatur von morgen; zusammen mit Regen Art „beides“. Kasten-kg = wirkliche Änderung im Wagen (`fmWagenRest`, `fmWagenZusammen`).
  „kg am Tag“ bei jedem Stall aus der Karte (R20: `fmKartenKg`, `fmStallTeile`), Handmengen bleiben genau. Anzeige mit Komma nur bei Fressmenge/Bullen (`kommaZeigen`; in Tests aus über `window.zahlenPunktTest`).
  Fritz will keine kleinen Erklär- oder Zähltexte („2 geändert“, „bei 142 Tieren“). Vor dem Melden jede Seite als Käufer ansehen (360/393 px, dunkel).
  Speichern: Stände, die vor einer eigenen, noch unbestätigten Änderung entstanden, warten (`cloud.schickt`/`cloud.spaeter`, R21); gelöschte Einstellungen mit Vermerk (R22).
  Prozent neben der Tierzahl: antippen → „+“/„−“ wählen (`fmProzentBearbeiten`). Kühe mit Resten dürfen jetzt von Hand auch ins Minus (−50 … 50); Vorschläge gehen von sich aus weiter nie unter 0 %.
  Das Video `einfuehrung.mp4` ist ein Rundgang von null durch die ganze App (für Leute, die sie noch nicht kennen); bei den Bullen nur die Unterschiede zu den Kühen. Wunsch Fritz: alles erklärt, ohne offene Fragen, aber nicht endlos. Seit 27.12. abends mit Stimme (`werkzeuge/video/sprechtext.js`; seit 28.12. freie Stimme Thorsten, CC0, Ordner `werkzeuge/video/thorsten/` nur auf Fritz' PC, siehe ANLEITUNG).
- **28.12.2026 (Wunsch Fritz, nur Testversion):** Bullen werden **nicht gewogen**. Je Mischung wählt man die gewünschte Zunahme am Tag (`g.bmZunahme`, fehlt = üblich nach Tabelle),
  das Gewicht beim Stall ist nur geschätzt („etwa kg“). Der Kasten „Bullen je Mischung“ stellt Bedarf und Ration gegenüber und zeigt, für wie viel Zunahme die Ration reicht
  (`bmAbgleich`, `bmZunahmeAus` = LfL-Tabellen rückwärts). `kgVerlauf` wird nur noch gemerkt, nichts rechnet damit. An den Mengen ändert der Kasten nichts.
  Das geschätzte Gewicht wächst ab dem Eintragen jeden Tag um die gewählte Zunahme (`bmKgHeute`, Schalter je Mischung `g.bmWaechst`, fehlt = an; Änderungen gelten ab heute: `bmKgFesthalten`).
  Seit 31.12.: Milch, Fett und Eiweiß **je Stall** (`fmCfg.milchStall`, `fmMilchStaelle`, Eingabe unter Einrichtung nur ohne MLP; eine MLP geht immer vor). Ab zwei Ställen zeigt die Tabelle in der Auswertung
  je Stall, für wie viel Milch die Ration reicht (`fmMilchTabelleHtml`, gefressene TM verteilt wie „kg am Tag“). `g.milchTag` (ein Wert je Mischung) wird nur noch gelesen.
  Seit 01.01.2027: Ställe und Buchten frei benennen (Name antippen, `fmStallUmbenennen`; eigene Ställe `e.name`, Herdenmanager-Ställe `fmCfg.stallNamen` über `fmMitName`, nur Anzeige). R25: Eingaben vor dem
  allerersten Abgleich gehen mit (`fmSync.frueh`), vorhandene Betriebsdaten gewinnen. Reste auswerten: seit 02.01.2027 bei **beliebig vielen** Mischungen, auch keiner (siehe unten).
  Seit 02.01.2027 (Wunsch Fritz): Schalter „mit Resten“ je Mischung (Fressmenge › Einrichtung › Mischungen, `restQuelleSetzen`), auch Färsen, Trockensteher, Kälber, Bullen. Reste stehen in `data.restbullen` in `REST_FELDER` (rest … rest6),
  `restVon` sagt, zu welchen Mischungen sie gehören (`restZuordnen` zieht die kg beim Umschalten mit). Immer `restMenge(i)`/`restSumme()` benutzen, nie `rest`/`rest2` direkt. `g.resteSeit` = ab wann nach fehlenden Resten gefragt wird.
  Mit einer oder zwei Mischungen rechnet alles genau wie vorher; klassisch (Fressmenge aus) bleibt bei höchstens zwei ohne Bullen. Bullen-Bereich: von sich aus keine Mischung mit Resten.
  Mischungen ohne Milchkühe zeigen in der Auswertung „Futter je Tier“ statt Milch. Test `viele-reste.js`.
  R26: Was vor der ersten Antwort des Servers wirklich eingetragen wurde, steht in `fressmengeFrueh` (`fmFruehMerken`, `fmFruehStempeln`) – Voreinstellungen eines neuen Geräts sind nie Daten des Betriebs. Test `erster-abgleich.js`.
- Handy-Ansicht: zweiter `<style>`-Block in index.html (nur Aussehen). Test `tests/handy.js` (nichts breiter als Bildschirm).
- Teilen: Einladungs-Link + WhatsApp/Kopieren unter dem QR-Code, „App weitergeben“; in der App über `FutterrechnerApp.teilen`.
  App-Version bei Änderungen am Android-Teil erhöhen (`android/app/build.gradle`, zuletzt 4 / 1.3).
- Android: `android/` (WebView, Varianten live/probe). Signatur-Schlüssel `android/futterrechner.jks` + `keystore.properties`
  sind **nicht im Repo** (gitignored) – nie löschen. Werkzeuge: JDK Temurin 21, Android SDK in `%LOCALAPPDATA%\Android\Sdk`.
- Kostenloser Firebase-Tarif: keine APK-Dateien auf Firebase Hosting (Test-APK kommt aus dem GitHub-Branch).

## Testen

- Alles läuft im Emulator über `tests\emulator.ps1` (beendet Reste, startet auth+firestore, Projekt `demo-futterrechner`):
  `cd tests; npm test` oder einzeln `powershell -File tests\emulator.ps1 "node tests/vergleich.js"`.
  - `npm test` = schnelle Grundtests. **Alle** prüfenden Tests nacheinander: `cd tests; npm run alle` (`tests/alle.js`; nimmt
    `fressmenge-*`/`fm-*` automatisch mit, je Test eigener Emulator-Lauf mit Sperre `tests/.tmp/emulator-lock`, am Ende Übersicht
    grün/rot; `node tests/alle.js <Suchwort>` nur passende). Bildschirmfotos (`bild-*`, `bilder`) und Android sind nicht dabei.
  - `vergleich.js` – Vergleichstest gegen Original `d250375` (Erwartung in `tests/erwartet/`, neu: `node vergleich.js --basis`).
    Muss **identisch** sein, inkl. zweitem Gerät.
  - `uebernahme.js` – alte Fassung → neue unter derselben Adresse, Datenübernahme 1:1, zweites altes Handy warnt.
  - `funktionen.js` – 22 Handgriffe (Lieferung löschen, Warnstufen, Sortieren, kilo, Umbenennen, Bundesland …) gleichzeitig
    in alter und neuer Fassung, Anzeige muss gleich sein. `handy.js` (Bildschirmbreite), `fehler.js` (F1–F10).
  - Neu 25.12.: `klassisch.js` (Fressmenge aus = main), `rechenfehler.js` (R1–R9), `daten-sicher.js`, `gleichzeitig.js` (Gegenprüfung: zwei Geräte zugleich, Lager, Uhr, Backup), `alt-und-neu.js` (main und neue Fassung
    gleichzeitig), `offline.js`, `regenzuschlag.js`, `bedienung.js`, `sicherung.js`. Tests der neuen Rechnung ohne eingeschaltete Fressmenge
    rufen vor `page.goto` `zugang.neueRechnung(context)` auf.
  - Neu 26.12.: `nachrechnen.js` (unabhängige Formeln gegen gewürfelte Rationen), `dauertest.js` (tippt wahllos durch die App; `node tests/dauertest.js Tipper Startzahl Runden`),
    `erster-start.js`, `testversion-backup.js`, `fm-bullen-regen.js`, `schlechtes-netz.js`, `breite.js` (nichts ragt aus dem Handy-Schirm).
  - Neu 27.12.: `fuetterungszeit.js`, `neuer-betrieb.js`, `startzuschlag.js` (R17), `fm-plusminus.js` (+/− neben der Tierzahl), `fm-abladen-rest.js` (R18, Fenster „Anders abgeladen?“), `ort-fragen.js` (Ort fürs Wetter, R19), `gelernt-aufgeloest.js`, `hitze-je-futter.js`, `kg-am-tag.js` (R20), `zahlen-komma.js`, `spaeter-stand.js` (R21), `lager-zusammen.js` (R22), `umbenennen-regen.js` (R23, R24: `restWasserNormal`, `fmRestPro0`). iPhone: `tests/iphone-kern.js` vorschalten (Aufruf steht oben in der Datei), dann läuft jeder Test im Browser-Kern vom iPhone.
  - Achtung Ports: 5060 ist in Chrome gesperrt (ERR_UNSAFE_PORT).
  - `regeln.test.js` (Rules), `sync.js` (2 Geräte, offline, entfernen), `freigabe.js` (Phase 2), `geraete.js` (Phase 3),
    `bilder.js` (Screenshots nach `tests/.tmp/bilder`).
  - App: `powershell -File tests\android.ps1` (startet Android-Emulator, testet `app-probe-debug.apk` per Fernsteuerung).
    Debug-APK vorher bauen (`android\gradlew.bat assembleProbeDebug`). Die Test-URL-Hintertür gibt es nur in Debug-Versionen.
  - Einzelne Tests können > 5 Minuten dauern – Zeitlimits großzügig wählen.
- PowerShell 5.1: vor `git`/`node`/`firebase` den PATH neu laden (siehe `tests\emulator.ps1`).

## Bekannte Auffälligkeiten im Ist-Code (nur melden, nicht eigenmächtig ändern) – Details und Status in FEHLER.md

- (erledigt ab Branch 02) `handleApproval()` doppelt, Freigabe-Link für jeden nutzbar, `checkAccess` nur im Browser.
- Echte Firestore-Regeln: `anfragen`/`zugriffe` für jeden les- und schreibbar (F11) – wird mit dem Livegang geschlossen.
- `saveRestBullenHistory()` zieht AGF/MLF vom Lager ab, ruft aber `saveLagerStorage()` nicht auf; es fehlt auch die
  „heute schon gespeichert“-Sperre, die `saveHistory()` hat.
- `data.restbullen` wird beim Start immer zurückgesetzt (nicht aus `localStorage` geladen).
- `importBackup()` ersetzt Daten ohne Rückfrage.
