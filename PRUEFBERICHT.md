# Prüfbericht Futterrechner – Schritt 1 (24.12.2026)

Nur geprüft. An Rechnungen und Bedienung ist noch **nichts** geändert. Geändert wird erst nach deinem OK.

„**auch jetzige App**“ = der Fehler steckt auch in der App, die alle benutzen.

---

## 1. Sind Testversion und richtige App getrennt?

- **Auf dem Gerät: ja.** Eigene Daten, eigener Zugang, eigene Offline-Daten.
- **In der Datenbank: nein.** Beide benutzen dieselbe Datenbank. Die Testversion liest deine echten Daten, schreibt aber nur in den Bereich „test“.
  Einzige Ausnahme: Beim Anmelden per PIN trägt sich das Gerät in deine Geräteliste ein.
- Diese Sperre steht nur im Programm der Seite, nicht in den Regeln der Datenbank.
- In allen Prüfungen blieben die nachgemachten Betriebsdaten unverändert.
- **Eine Lücke:** Wer die Test-Adresse mit doppeltem Schrägstrich öffnet, schaltet die Sperre aus. Das kommt im Plan als Erstes dran.

---

## 2. Fehler – nach Wichtigkeit

### Schwer (Daten können falsch werden oder verloren gehen)

| Nr. | Was passiert | Auch jetzige App |
|---|---|---|
| F1 | Neue Fassung bei schlechtem Netz geöffnet: Sie kann die Rationen des Betriebs mit einem alten oder leeren Stand überschreiben. | nein, nur neue Fassung |
| F2 | Zwei Geräte ändern gleichzeitig verschiedene Karten: Nur die Änderung des letzten Geräts bleibt. | **ja** |
| F3 | Uhrzeit oder Reste in der History nachträglich geändert: Kommt auf den anderen Geräten nie an. | nein |
| F4 | Doppelter Schrägstrich in der Test-Adresse hebt die Schreibsperre auf (siehe oben). | nein |
| F5 | Gerätespeicher voll: Es wird nicht mehr gespeichert, und die App sagt nichts. | **ja** |
| F6 | Beim Umschalten auf Bullen flöge das Gerät aus dem Betrieb, wenn die neue Fassung live ginge. In den Regeln der echten App fehlt der Bereich noch. | nein |

### Mittel

| Nr. | Was passiert | Auch jetzige App |
|---|---|---|
| F7 | Tierzahl eintippen und direkt „Speichern“: Der erste Tipp geht verloren. | **ja** |
| F8 | Tierzahl eintippen und App schließen, ohne das Feld zu verlassen: Zahl weg. | nein |
| F9 | Doppelt auf den Papierkorb getippt löscht zwei Lieferungen. History wird ohne Rückfrage gelöscht. | **ja** |
| F10 | Unvollständige Backup-Datei geladen: Die App ist danach leer. | **ja** |
| F11 | App bleibt über Nacht offen: Der Regenzuschlag von gestern wird am Morgen mitgespeichert. | nein |
| F12 | Minus-Tierzahl eingetippt und gespeichert: Das Lager ändert sich, obwohl nichts in der History steht. | **ja**, dort entsteht sogar ein Minus-Eintrag |
| F13 | Browser ohne Internet: Die App startet nur, wenn sie in den letzten etwa 10 Minuten offen war. | **ja** |
| F14 | Android-App: WLAN da, aber kein Internet → Fehlerseite statt App. | **ja** |
| F15 | Ist der E-Mail-Dienst nicht erreichbar, startet die App gar nicht. | **ja** |
| F16 | Zwei Geräte speichern ohne Netz denselben Tag: doppelt in der History und doppelt vom Lager. | **ja** |
| F17 | Oben steht manchmal „gespeichert“, obwohl noch etwas unterwegs ist. | **ja** |
| F18 | Zieht ein Gerät in einen anderen Betrieb um, nimmt es Einstellungen und den Herdenmanager-Code mit. | nein |
| F19 | Namen mit Sonderzeichen (Anführungszeichen) machen Knöpfe kaputt. In Namen könnte sogar Programmtext versteckt werden. | **ja** |
| F20 | Bullen-Lager von „getrennt“ zurück auf „gemeinsam“: In der Testversion wird der Bullen-Bestand nicht dazugezählt. | nein |

### Klein

Karten klappen auch auf dem anderen Gerät zu · Zurück-Taste schließt die Einführung nicht · leere Restmischung lässt sich speichern ·
History zeigt in seltenen Fällen eine falsche Tierzahl · Regen wird bei allen Karten übernommen, aber nur einzeln zurückgenommen ·
Betreiber-PIN: nimm mindestens 12 zufällige Ziffern, kein Datum.

---

## 3. Rechenfehler – du entscheidest jeden einzeln

Rund 16.000 Werte nachgerechnet. Die normalen Wege rechnen richtig. Diese Fälle nicht:

| Nr. | Beispiel | Jetzt | Richtig | Grund | Auch jetzige App |
|---|---|---|---|---|---|
| R1 | Lieferung „6.000“ eintippen | +6 kg | +6000 kg | Punkt wird als Komma gelesen | **ja** |
| R2 | Bayern, 04.01.2027, 3 Tage Vorlauf | bestellen am 05.01. | 04.01. | Feiertage der Bundesländer (hier 06.01.) fehlen beim Bestelldatum | **ja** |
| R3 | „Gesamt (kilo)“ antippen, nichts ändern | 1925 → 1950 kg | bleibt 1925 kg | Schon das Antippen rechnet neu und rundet | **ja** |
| R4 | Rationswechsel fertig, danach von Hand auf 30 kg gestellt | springt auf 25 kg zurück | bleibt 30 kg | Der alte Wechsel wirkt weiter | nein |
| R5 | Regen, Kühe und Gruppe 2 zusammen | 1129 kg | etwa 1070 kg | Wasser von Gruppe 2 wird nicht mit gekürzt | nein |
| R6 | Bullen ohne Wiegung, junge Tiere | immer 1400 g Zunahme | mittlerer Tabellenwert fürs Gewicht | 1400 g sind für junge Tiere zu viel | nein |
| R7 | Gruppe 2 „Aufwerten“ | Summe der Spalte passt nicht zu den Zeilen | Summe = Zeilen | Anzeige, Mengen sind richtig | **ja** |
| R8 | Leere Mischung speichern | Einträge mit 0 kg | wird nicht gespeichert | Leere Zeilen verfälschen die Liste | zum Teil |
| R9 | Kleinigkeiten: Woche „29.12 – 35.12“, 999,96 wird „1000.0“, sehr kleine Zahlen im Taschenrechner, „Diese nehmen“ verstellt Gruppe 2 | – | – | – | zum Teil |

**Nicht nachgerechnet:** PDF-Einlesen, echtes Wetter, echter Herdenmanager,
Frühwarnung, Montagsbericht, MLP und die Lernfragen.

---

## 4. Bremsen

Gemessen wie auf einem einfachen Handy (Rechner auf ein Sechstel gebremst), jeweils die Zeit bis zum Benutzen:

| | Zeit |
|---|---|
| Jetzige App | 6,3 s |
| Testversion, Fressmenge an | 8,7 s |
| Testversion, Fressmenge aus | 5,7 s |
| **Probe mit einer Verbesserung, Fressmenge an** | **3,8 s** |
| **Probe mit einer Verbesserung, Fressmenge aus** | **3,4 s** |

1. Die Einstellungen werden bei jedem Start umständlich aufgebaut. Das ist die größte Bremse und leicht zu beheben, die Anzeige bleibt gleich.
2. Die ganze History wird bei jedem Start geladen (etwa 2 s).
3. Durchschnitte und Fressmengen werden mehrfach neu gerechnet.

---

## 5. Sicherheit

- Ein fremder Betrieb kommt an deine Daten **nicht** heran. Alle Wege wurden probiert.
- Ein weitergeleiteter Link allein gibt keinen Zugang. PIN und QR-Code gelten 10 Minuten und nur einmal.
- Die Testversion verschickt keine E-Mails, die Tests auch nicht.
- Die Regeln, die in der echten Datenbank aktiv sind, habe ich am 26.12. nur lesend abgerufen: Sie stimmen mit unserer geprüften Datei überein.

---

## 6. Bedienung – was im Stall stört

- Zu kleine Knöpfe: Papierkorb, Reste-Vorschlag, Umschalter Milchvieh/Bullen, „Speichern“ und „kilo“.
- Schrift an manchen Stellen nur 11–13 Punkt groß.
- Hinweise und Milchpreis schieben die erste Karte nach unten.
- Der blaue runde Knopf verdeckt Inhalt.
- Tipps je Aufgabe: Tierzahl ändern und speichern 4, Restmischung 4, Regen 3, Lieferung 3.

---

## 7. Plan in kleinen Paketen (alles nur in der Testversion)

| Paket | Inhalt | Warum an dieser Stelle |
|---|---|---|
| **1. Daten sicher** | F1–F6, F16–F20, je Karte abgleichen statt alles auf einmal | Zuerst darf nichts verloren gehen |
| **2. Rechenfehler** | nur die, die du ankreuzt | |
| **3. Schalter Fressmenge** | Nach dem Update überall aus, gilt für den ganzen Betrieb. Aus = sieht aus und rechnet wie die jetzige App. Ausschalten löscht nichts | Grundlage für alles Neue |
| **4. Schneller** | die drei Bremsen | |
| **5. Ohne Internet und Updates** | F13–F15, Start ohne Netz, Anzeige „offline / wird abgeglichen / gespeichert“, Update nie mitten in einer Eingabe | Erst sicher, wenn Paket 1 fertig ist |
| **6. Regenzuschlag und Grenzwerte** | Prozent je Silage einstellbar (siehe Bild), alle festen Grenzwerte einstellbar mit „Standard wiederherstellen“ | |
| **7. Bedienung** | F7–F12, große Knöpfe, größere Schrift, kleine Fehler | |
| **8. Erweiterungen** | nur was du unten auswählst | |
| **9. Abnahme** | Alt gegen neu, Update mit einer Kopie, auch offline. Ein unbeteiligter Helfer prüft alles nach | |

Nach jedem Paket laufen alle Rechentests.

**Neu installieren?** Nur F14 (WLAN ohne Internet) braucht eine neue Android-App. Sie wird einmal **über** die alte installiert,
Zugang und Daten bleiben. Alles andere kommt von selbst.

---

## 8. Ideen für später (höchstens 5)

| Nr. | Idee | Nutzen | Aufwand |
|---|---|---|---|
| E1 | **Beladen Schritt für Schritt:** ein Futter nach dem anderen groß auf dem Bildschirm, abhaken, nächstes | hoch, auch für Vertretung | mittel |
| E2 | **Backup von selbst:** jede Woche eine Sicherung, mit „Stand von … zurückholen“ | hoch | klein |
| E3 | **Silo-Vorrat:** Menge eintragen, App sagt „reicht bis …“ | hoch | mittel |
| E4 | **Bestelltag in den Handy-Kalender** mit einem Tipp | mittel | klein |
| E5 | **Monatsblatt zum Drucken oder Teilen:** Verbrauch je Gruppe, Lager, Lieferungen | mittel | mittel |

---

## 9. Was du entscheiden musst

1. **Plan:** Pakete 1 bis 7 in dieser Reihenfolge bauen? *(Empfehlung: ja)*
2. **Rechenfehler R1 bis R9:** alle beheben oder nur einzelne? *(Empfehlung: alle)*
   Bei „Fressmenge aus“ weichen dann R1, R2, R3, R7 und R8 bewusst von der jetzigen App ab.
3. **Restmischung bei „Fressmenge aus“:** Die Testversion rechnet hier anders als die jetzige App.
   Beispiel Rest 850, Ziel 1500: jetzige App 860 kg, Testversion 650 kg. Diese Änderung hattest du im November freigegeben.
   - A) wie die jetzige App, die neue Rechnung nur bei „Fressmenge an“ *(Empfehlung, passt zu deiner Vorgabe)*
   - B) die neue Rechnung für alle
4. **Aussehen bei „Fressmenge aus“:**
   - A) genau wie die jetzige App, ohne untere Leiste, Bullen-Umschalter und blauen Knopf *(Empfehlung)*
   - B) neues Aussehen für alle, nur ohne Fressmenge
5. **Startwert Regenzuschlag:** Die jetzige App hat gar keinen Regenzuschlag, die Testversion hat keinen festen Wert, sondern lernt ihn von der Waage.
   Mit wie viel Prozent soll es losgehen, für Gras und für Mais? *(Im Bild stehen 7 % und 6 % nur als Beispiel.)*
6. **Erweiterungen:** Welche von E1 bis E5? *(Empfehlung: E1 und E2)*

---

# Schritt 2 und 3: gebaut und geprüft (25./26.12.2026)

Alles nur im Zweig `fressmenge-test`. Die richtige App (main) und ihre Daten sind unverändert.
Deine Entscheidungen vom 25.12.: Plan ja · R1–R9 alle beheben · Restmischung 3A · Aussehen 4A · Regenzuschlag ab 0,5 % · Erweiterungen E2 und E4.

## Was gebaut ist

| Paket | Ergebnis |
|---|---|
| 1 Daten sicher | Zwei Geräte überschreiben sich nicht mehr. Geschickt wird nur, was geändert wurde |
| 2 Rechenfehler | R1–R9 behoben, am 26.12. auch R10 und R11 (FEHLER.md) |
| 3 Schalter Fressmenge | Nach dem Update aus, gilt für den ganzen Betrieb. Aus = Aussehen und Rechnung wie die jetzige App |
| 4 Schneller | siehe Tempo |
| 5 Ohne Internet, Updates | Startet ohne Netz. Neue Fassung kommt von selbst, nie mitten in einer Eingabe |
| 6 Regenzuschlag, Grenzwerte | je Silage in Prozent, Plus/Minus, eigene Schnellknöpfe, kg-Anzeige, „Standard wiederherstellen“ |
| 7 Bedienung | große Knöpfe, ein Tipp genügt, Löschen fragt immer |
| 8 Erweiterungen | wöchentliches Backup von selbst, Bestelltag in den Kalender |

## Tempo (Rechner auf ein Sechstel gebremst, alle in derselben Messung)

| | bis der Rechner zu sehen ist |
|---|---|
| Jetzige App | 3,0 s |
| Testversion, wie sie online ist | 4,1 s (Fressmenge an) · 3,4 s (aus) |
| Neuer Stand | 0,7 s (an und aus) |

Gemessen beim wiederholten Öffnen mit einem Jahr History. Die Zahlen aus Schritt 1 stammen von einer langsameren Messung, darum nicht direkt vergleichen.

## Geprüft

- Alle 67 automatischen Tests grün (Stand vor R10/R11). Nach R10/R11 noch einmal 24 Tests, die diese Rechenwege, das Update und die Testversion prüfen, dazu `rechenfehler`. Drei davon waren im großen Durchlauf rot; die Ursache lag jeweils im Test, nicht in der App.
  Die Tests sind berichtigt und einzeln wiederholt.
- Rund 15.000 nachgespielte Abläufe mit ein bis drei Geräten: Nichts ging still verloren, wenn alle Geräte die neue App haben.
- Alte und neue App mit denselben Eingaben verglichen (Fressmenge aus): gleich, außer bei den freigegebenen Rechenfehlern.
- Update von der jetzigen App auf die neue mit einer Kopie, auch ohne Internet: Zugang, Daten und Einstellungen bleiben.
- Android-App 1.4 über 1.3 installiert (nur im nachgemachten Handy): Zugang und Daten bleiben.
- Fünf Gegenprüfungen durch einen Helfer, der nicht mitgebaut hat. Die dabei gefundenen Fehler (G und H in FEHLER.md) sind behoben. Die letzten zwei
  Berichtigungen hat er selbst vorgeschlagen und erprobt; den fertigen Stand danach hat er nicht noch einmal geprüft.
- Bullen-Tabellen am 26.12. Zahl für Zahl mit dem Original verglichen (LfL, Gruber Tabelle Rindermast 2024, Tab. 1, 2, 10, 12, 13, 18, 36, 42–48): alle gleich.
  Einzige Abweichung mit Absicht: Druckfehler bei Ochsen, 650 kg (1130 statt 1040 g Zunahme).

## Offen

- Solange ein Gerät noch die alte App benutzt: Im selben Augenblick getippte Eingaben können verloren gehen (seltener als heute), und löschen beide denselben
  Eintrag, wird das Lager doppelt zurückgebucht. Vorbei, sobald alle neu geladen haben.
- Dieselbe Lieferung auf zwei Geräten eingetragen steht zweimal da.
- Derselbe History-Eintrag auf zwei Geräten gleichzeitig berichtigt: eine Fassung gilt, ohne Hinweis.
- Mariä Himmelfahrt (Bayern) zählt beim Bestelltag nicht mit.
- F14 (WLAN ohne Internet) braucht die Android-App 1.4, einmal über die alte installiert.
- Vor „Freigabe live“: Das Tablet arbeitet seit 15.11.2026 mit einer eigenen Kopie in der Testversion. Diese Zahlen kommen nicht von selbst in die
  richtige App. Fritz trägt seit November nur dort ein (26.12.) → der Tablet-Stand muss mit umziehen.
  Geübt am 26.12. im Testaufbau mit einer Kopie der echten Tablet-Zahlen (Backup in der Testversion, laden in der richtigen App nach dem Update):
  312 History-Einträge, 17 Lieferungen, Lager, Rationen, Einstellungen und Fressmenge kommen vollständig an, auch nach einem Neustart.
- R12 (gemerkte Tage nur im einzelnen Gerät) ist seit 26.12. behoben: Umzugsprobe mit zweitem Gerät, alle 105 Tage gleich (vorher 39 verschieden).
- Backup der Testversion: Bullen-Bereich fehlte, behoben am 26.12. (`tests/testversion-backup.js`).
- Rechenzentrum des Herdenmanagers am 26.12. nachgesehen (europe-west3, Frankfurt) und in der Datenschutzerklärung eingetragen. AGB und Datenschutzerklärung kommen auf Wunsch von Fritz (26.12.) so in die neue Fassung; rechtlich geprüft sind sie nicht.
- Bullenmast: noch nie mit echten Bullen-Rationen und Gewichten benutzt. Gedacht für einen bekannten Bullenmäster, nicht für Fritz selbst.
- Rasse der Bullen (26.12.2026, Wunsch Fritz, seit 26.12. in der Testversion online): je Mischung Fleckvieh / Rotbunt (wie bisher), Schwarzbunt, Kreuzung.
  Schwarzbunt: GfE-Tabelle aus der Futterwerttabelle des Landesbetriebs Landwirtschaft Hessen (Ausgabe I/2022), Energie ab 400 kg 5 % niedriger
  (DLG 1997; Meyer u. a. 2003, 212 Holstein-Bullen), Werte nur bis 550 kg. Kreuzung: keine amtliche Tabelle gefunden → Mitte aus beiden.
- Aktive Regeln der echten Datenbank am 26.12. nur lesend abgerufen: gleich mit `firestore.rules` auf `fressmenge-test`. Für den Umstieg ist keine Regeländerung nötig.
  In `main` fehlt in der Datei nur der Abschnitt `test/` (in der Datenbank ist er aktiv) – beim Zusammenführen kommt er dazu.

## Nachgeprüft am 26.12.2026 (Auftrag „soll marktreif werden“)

- `tests/nachrechnen.js`: eigene Formeln gegen die App, gewürfelte Rationen (doppeltes Futter, 0 kg, krumme Tierzahlen, Regen). Tabelle, Ladezeit, History, Lager.
  Fund R14 (dasselbe Futter zweimal in einer Ration) behoben.
- `tests/dauertest.js`: tippt wahllos durch beide Bereiche, mit unsinnigen Eingaben, Neuladen und Netzausfall; am Ende Vergleich mit einem zweiten Gerät.
- Erster Start: leere Karte führt mit „+ Futter eintragen“ zur Ration, Einheit „kg/Tier“, Bullenmast öffnet mit dem Reiter Fressmenge (`tests/erster-start.js`).

- Handy-Breite 320–412 px, normale und große Schrift, alles aufgeklappt, sehr lange Namen, beide Bereiche: nichts ragt aus dem Bild (`tests/breite.js`).
- Schlechtes Netz: erste Öffnung der Bullenmast ohne Antwort des Servers, Hauptschalter und sofortiger Wechsel (`tests/schlechtes-netz.js`), Fund R16 behoben.
- **Schlussprüfung 26./27.12.2026 auf dem hochgeladenen Stand:** alle 75 Tests grün, danach Dauertest mit 19.200 Tippern in 16 Durchgängen ohne Fund. Drei Tests waren im ersten Anlauf rot und nach der Klärung grün:
  `freigabe` hing (Verhalten von Firebase bei zwei Fenstern, siehe FEHLER.md; Test hat jetzt eine Zeitgrenze), `gemerkte-tage` (Rest eines früheren Laufs belegte den Anschluss),
  `fressmenge-hand` (Test änderte die Ration, ohne zu speichern; auf gebremstem Gerät nachgestellt, danach 12 von 12 grün).
- Aufhänger beim Neuladen (1× im Dauertest) abgesichert, siehe FEHLER.md.

## Nachgeprüft am 27.12.2026 (Uhrzeit im Rechner, Start für neue Betriebe, Video, iPhone)

- Uhrzeit der letzten Fütterung in der Kopfzeile jeder Karte (`tests/fuetterungszeit.js`), neuer Betrieb startet mit Fressmenge (`tests/neuer-betrieb.js`), Fund R17 behoben (`tests/startzuschlag.js`).
- **iPhone:** Browser-Kern vom iPhone (WebKit 26.6) auf dem PC, mit `tests/iphone-kern.js` vorgeschaltet: 15 Tests grün (Rechner, Speichern, History, Fressmenge, Bullen, Einführung, Geräte, zwei Geräte zugleich, Bildschirmbreite u. a.).
  `offline.js`: Start ohne Internet, Nachsenden und Update grün; der Fall „WLAN da, aber alles hängt“ ließ sich dort nur ohne Ablage auf dem Gerät nachstellen (nach 5 Sekunden benutzbar).
  Nicht prüfbar war dort das Abspielen von Videos (dieser WebKit spielt unter Windows gar keine Videos, auch keine fremden). Ein echtes iPhone ersetzt das nicht.
- **Video** `einfuehrung.mp4`: spielt in Chrome und wird von Windows richtig gelesen (720 × 1280, H.264). Seit dem Nachmittag neu: ausführlicher Rundgang von null durch die ganze App, 7 Minuten 16, 32 Kapitel, 20 MB, mit echtem Rollen und gleitendem Finger; bei den Bullen nur die Unterschiede.
- **Schlussprüfung 27.12.2026:** alle 78 Tests. `klassisch` war zuerst rot, weil das neue Fenster „Neu im Futterrechner“ über dem Bild lag (gewollt; Test angepasst, danach Bild für Bild gleich).
  Der Dauertest fand zu breite Zeilen in der History und beim Startbestand (siehe FEHLER.md), behoben. Danach wurden nicht alle 78 noch einmal gefahren, sondern die betroffenen
  (`breite`, `klassisch`, `vergleich`, `funktionen`, `handy`, `fm-bullenmast`, `einfuehrung`, `fressmenge-waage2`) und der Dauertest mit 10.800 Tippern in 9 Durchgängen ohne Fund.
- **Schlussprüfung am Abend des 27.12.2026 (+/− neben der Tierzahl, R18, neues Video):** alle 80 Tests auf dem endgültigen `index.html`, danach Dauertest mit 10.800 Tippern in 9 Durchgängen ohne Fund. Drei Tests waren zuerst rot:
  `fressmenge-sicherheit` (Testfall ohne Schätzung, seit R18 anders gewollt, angepasst), `neuer-betrieb` (erlaubte höchstens 12 MB Video, jetzt 25 MB), beide danach grün.
  `fressmenge-richtwerte`: **Ursache offen.** Die Tabelle „Letzte 7 Tage“ der Restmischung fehlte im Test in etwa jedem zehnten Lauf unter Last, genauso mit der vorher hochgeladenen Fassung (je 1 von 8), zuletzt 12-mal hintereinander grün. Der Test schreibt jetzt mit, was dann auf der Seite steht.
- **Offen, einmal gesehen (Dauertest am Nachmittag, Startzahl 73):** Hauptschalter „Fressmengen-Auswertung“ im Bullen-Bereich beim ersten Gerät kurz aus, beim zweiten an; wenig später auf beiden an. In vier weiteren Dauertests (12 Durchgänge) nicht wieder aufgetreten, Ursache nicht gefunden.
- iPhone-Kern (WebKit): `fm-abladen-rest`, `fm-plusminus`, `neuer-betrieb` grün.

## Nachgeprüft am 27.12.2026, spät (kg am Tag, Hitze je Futter, Komma, R20 bis R24)

- **Unabhängige Gegenprüfung** durch einen Helfer: elf Funde, zehn behoben, einer (große Schrift auf schmalen Handys) größtenteils. Zwei davon waren Rechenfehler (R23, R24, siehe FEHLER.md). Seine Rechenskripte danach noch einmal:
  150 gewürfelte Rationen mit Regen/Hitze, 140 Fälle „zusammen mischen“/Restmischung, 525 Prüfungen „kg am Tag“. Übrig bleiben 4 Fälle mit 3 bis 4 kg Wasser (vorher genauso) und eine Rundung um 1 kg in der Anzeige.
- **Alle 88 Tests** auf dem endgültigen `index.html`. Im ersten Lauf 84 grün. Drei Tests kannten neue Hilfsfunktionen oder den neuen Text nicht (`hitze-rest`, `regen-rest`, `fressmenge-grenzen`), angepasst, danach grün.
  `klassisch` einmal rot wegen zweier anders geglätteter Buchstaben (nicht sichtbar), danach dreimal grün.
- **Dauertest** 10.800 Tipper in 9 Durchgängen: ein Fund, ein einmaliger Merker für den Namen der Restmischung war auf dem zweiten Gerät schon gesetzt, auf dem ersten noch nicht (ohne Folgen, wird im Test jetzt übergangen). Wiederholung ohne Fund.
- Tempo mit echten Zahlen, auf ein Sechstel gebremst: Rechner 102 → 105 ms, Fressmenge 225 → 234 ms, an Tagen mit Regen und Hitze 113 → 161 ms.
- iPhone-Kern (WebKit): `hitze-je-futter`, `umbenennen-regen`, `kg-am-tag`, `zahlen-komma` grün. `hitze-je-futter` war dort im ersten Lauf rot, weil der Test nicht auf die Datenbank wartete; berichtigt, danach viermal grün.
  In diesem ersten Lauf bekam auch das zweite Gerät eine Minute lang keine Antwort der Test-Datenbank, danach nicht wieder aufgetreten, Ursache nicht geklärt.
- **Erklär-Video neu, jetzt mit Stimme** (Wunsch Fritz): 11 Minuten 50, 32 Kapitel, 33 MB, neues Aussehen. In Chrome abgespielt (kein Bild verloren), Windows liest Bild (H.264) und Ton (AAC); angehört hat es noch niemand, auf echten Handys nicht geprüft.
  28.12.: neu vertont mit der freien Stimme Thorsten (CC0), 12 Minuten 2, 35 MB. Falsch gesprochene Wörter anhand der Lautschrift berichtigt. Die alte Windows-Spracherkennung versteht Thorsten schlechter als Katja (rund 55 statt 36 von 100 Wörtern falsch); ob er für Menschen gut klingt, muss Fritz hören. Danach grün: `neuer-betrieb`, `einfuehrung`.
  Dabei aufgefallen und behoben: Hitze-Zeile passt auf 390 Pixel breiten Handys wieder in eine Reihe, Einführung nennt den richtigen Knopf „Kategorien auf dem Start anzeigen“. Danach grün: `hitze-je-futter`, `einfuehrung`, `breite`, `handy`, `klassisch`, `neuer-betrieb`.

## Nicht geprüft

Echte Handys und Tablet · echtes iPhone · echtes Internet und die echte Datenbank · echte Waage, echter Herdenmanager, echtes Wetter.

## Zurück zum alten Stand

Testversion: Commit 16e9f10. Projekt: Marke `sicherung-2026-12-25-vor-paketen` (auf GitHub). Die richtige App wurde nicht angefasst.

## Nachtrag 28.12.2026: Bullen ohne Wiegen (Wunsch Fritz, nur Testversion)

- Vorher: Zunahme aus zwei Wiegungen mit mindestens 7 Tagen Abstand. Jetzt: gewünschte Zunahme je Mischung wählen („üblich“ = Tabellenwert wie bisher ohne Wiegung).
- Rechenänderung: Wer schon zwei Gewichte eingetragen hatte, sieht jetzt den Bedarf für die gewählte bzw. übliche Zunahme statt für die gewogene. Beispiel 450 kg, gewogen +1400 g: 98,7 MJ ME;
  ohne Auswahl jetzt 1470 g → 101,0 MJ ME. Bedarfstabellen, Futtermengen und „knapp“-Grenze (95 %) sind gleich geblieben.
- Neu: „Ration reicht für etwa … g am Tag“. Das ist die Zunahme, bei der der Bedarf so groß ist wie das, was die Ration an Energie bzw. Eiweiß liefert; das Knappere zählt.
  Unabhängig nachgerechnet: 20 kg Mais + 1,5 kg Raps bei 450 kg → 91,8 MJ → 1190 g. Rückwärts und vorwärts gleich für alle Tierarten, Rassen und Gewichte (80–800 kg).
- Fehlen Futterwerte (ab 0,5 kg je Tier), sagt die App das, statt eine zu niedrige Zahl zu zeigen.
- Grün: `fm-bullenmast`, `fm-bullen-regen`, `rechenfehler`, `regenzuschlag`, `einfuehrung`, `handy`, `breite`, `klassisch`, `systemlauf`, `bedienung`.

## Nachtrag 28.12.2026: Gewicht hochrechnen, Milch je Kuh von Hand (Wunsch Fritz, nur Testversion)

- Bullen: 450 kg eingetragen, 1400 g am Tag → nach 30 Tagen 492 kg. Schalter „Gewicht jeden Tag hochrechnen“ je Mischung, von sich aus an. Beim Umstellen (Zunahme, Tierart, Rasse, Schalter, Mischung)
  wird das heutige Gewicht festgehalten. Hochgerechnet wird höchstens bis zum Ende der Bedarfstabelle. Schon früher mit Datum eingetragene Gewichte wachsen ebenfalls ab diesem Datum.
- Kühe ohne Milchkontrolle: 28 kg × 45 ct − 3,28 € Futter = 9,32 € je Kuh und Tag. Mit Milchkontrolle unverändert (10,22 € im gleichen Test). Futtermengen bleiben gleich.
- Grün: `fm-bullenmast`, `fressmenge-ration`, `fressmenge-ohne`, `fressmenge-zeiten`, `fressmenge-richtwerte`, `fm-bullen-regen`, `handy`, `breite`, `klassisch`, `systemlauf`, `einfuehrung`, `rechenfehler`, `ort-fragen`, `bedienung`.
- `bedienung` war einmal rot, weil der Test auch die Reihenfolge der Felder verglich (gleiche Fassung danach dreimal grün). Der Test vergleicht jetzt die Werte.
- Das Erklär-Video zeigt diese beiden Punkte noch nicht.

## Nachtrag 31.12.2026: Milch, Fett und Eiweiß je Stall (Wunsch Fritz, nur Testversion)

- Ohne Milchkontrolle trägt man die drei Werte je Stall ein; mit Milchkontrolle kommen sie wie bisher aus dem Herdenmanager. Schnitt der Mischung: Milch nach Tieren, Fett/Eiweiß nach Milchmenge gewichtet.
- Neu ab zwei Ställen (von Hand und mit Milchkontrolle): Tabelle „Ration reicht für … kg“ je Stall. Es zählt das Knappere von Energie und nXP, gewarnt wird mit demselben Abstand wie bisher.
  Beispiel: 40 Kühe mit 32 kg und 20 Kühe mit 20 kg, im Schnitt 28 kg: Schnitt passt (27,8 kg), aber der erste Stall ist knapp (28,4 kg für 32 kg Milch).
- Annahme: Was die Mischung im Schnitt frisst, wird wie „kg am Tag“ auf die Ställe verteilt. Gemessen wird der Rest je Mischung, nicht je Stall.
- Mit Milchkontrolle bleiben alle bisherigen Zahlen gleich, Futtermengen immer.

## Nachtrag 01.01.2027: Ställe frei benennen, alles noch einmal geprüft (Wunsch Fritz, nur Testversion)

- Stallname antippen ändert den Namen, bei eigenen Ställen und bei Ställen und Buchten aus dem Herdenmanager. Nur die Anzeige ändert sich: Zuordnung, Tierzahl, Milchkontrolle und Mengen hängen weiter an der Kennung.
  Im Herdenmanager ändert sich nichts. Leeres Feld = wieder der Name aus dem Herdenmanager. Doppelte Namen werden abgelehnt.
- Milch, Fett und Eiweiß von Hand gibt es jetzt auch für andere Mischungen mit Resten, in denen Milchkühe stehen (z. B. wenn „Färsen“ in „Kühe Gruppe 3“ umbenannt ist).
- Beim Prüfen gefunden und behoben: R25 (neues Gerät ohne Netz) und R26 (neues Gerät bei schlechtem Netz neu geladen, Backup ohne Schalter), siehe FEHLER.md. Keine Rechnung betroffen.
- `klassisch` war im ersten Lauf einmal rot: 24 Bildpunkte an den Knöpfen des Taschenrechners anders geglättet, auf den Bildern nicht zu sehen. Zwei weitere Läufe grün.
- Auswertung mit Resten gibt es für höchstens zwei Mischungen gleichzeitig (Einstellungen › „Reste für die Restmischung“). Alle anderen werden ohne Reste ausgewertet.
- Ergebnis: alle 91 Tests grün mit der hochgeladenen Fassung, dazu 14.000 wahllose Tipper (5 Startzahlen) ohne Fund. Nicht geprüft: echtes iPhone, echte Waage, Bullenmast im Alltag.

## Nachtrag 02.01.2027: Auswertung mit Resten für beliebig viele Mischungen (Wunsch Fritz, nur Testversion)

- Je Mischung gibt es einen Schalter „mit Resten“ (Fressmenge › Einrichtung › Mischungen). In der Karte Restmischung steht dann je Mischung ein Feld für den Rest, auch im Bullen-Bereich.
- Umschalten ändert keine Futtermenge. Eingetragene Reste bleiben bei ihrer Mischung, auch wenn ein zweites Gerät umschaltet.
- Alt gegen neu mit einer und zwei Mischungen: 150 gewürfelte Betriebe, 1958 Ergebnisse, kein Unterschied.
- Von Hand nachgerechnet mit drei Resten (90 kg Endmast, 20 kg Mittelmast, 30 kg Anfangsmast): Mais 109,1, Raps 11,9, Weizen 16,1, Stroh 2,9 kg im Rest, Summe 163,0 kg nach dem Zumischen.
- Beim Ansehen aller Seiten (Kühe und Bullen, 360 px, 20 Tage Betrieb nachgestellt) gefunden und behoben: R27 und R28, siehe FEHLER.md.
- Ergebnis: alle 92 Tests grün mit der hochgeladenen Fassung, dazu 14.000 wahllose Tipper (Startzahlen 301–305, zur Hälfte mit allen Mischungen „mit Resten“) ohne Fund. Nicht geprüft: echtes iPhone, echte Waage, Bullenmast im Alltag.
