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
Betreiber-PIN hat keine Sperre nach falschen Versuchen (nimm mindestens 12 zufällige Ziffern, kein Datum).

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

**Nicht nachgerechnet:** Bullen-Tabellen gegen das LfL-Original, PDF-Einlesen, echtes Wetter, echter Herdenmanager,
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
- **Offen:** Welche Regeln in der echten Datenbank gerade wirklich aktiv sind, kann nur in der Firebase-Webseite nachgesehen werden. Das zeige ich dir vor „Freigabe live“ Schritt für Schritt.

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
