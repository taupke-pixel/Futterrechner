# Gefundene Fehler im Ist-Code

Diese Fehler werden **nicht** nebenbei behoben. Fritz gibt jeden einzeln frei.
Jeder freigegebene Fehler wird auf einem eigenen Branch `fix/<nummer>-…` behoben, mit Vergleichstest.

Status: ⏳ offen · ✅ freigegeben und behoben · ❌ bleibt so

| Nr. | Kurz | Status |
|---|---|---|
| F1 | Restmischung speichern: Lagerbestand wird nicht gesichert | ✅ behoben 06.10.2026 |
| F2 | Restmischung kann mehrmals am Tag gespeichert werden | ✅ behoben 06.10.2026 |
| F3 | Restmischung-Eingaben sind nach Neuladen weg | ❌ 06.10. behoben, am 13.10.2026 auf Wunsch von Fritz zurückgenommen – wieder wie im Original |
| F4 | „Backup laden“ überschreibt alles ohne Rückfrage | ✅ behoben 06.10.2026 |
| F5 | `handleApproval()` steht doppelt im Code | ✅ entfernt mit Phase 2 |
| F6 | Freigabe-Link kann vom Anfragenden selbst benutzt werden | ✅ wird in Phase 2 geschlossen (vom Auftrag verlangt) |
| F7 | Zugriffsprüfung nur im Browser | ✅ wird in Phase 1 durch Security Rules ersetzt (vom Auftrag verlangt) |
| F8 | Taschenrechner rechnet mit `eval` | ✅ behoben 06.10.2026 (eigene Rechenlogik, 0.1+0.2 = 0.3) |
| F9 | Durchschnitt zählt nur Tage mit Verbrauch | ❌ bleibt so – Rechenregel, kein Fehler (siehe unten) |
| F10 | Bestelldatum in der Vergangenheit ohne Hinweis | ✅ behoben 06.10.2026 (Hinweis „sofort bestellen“, Rechnung gleich) |

Alle Behebungen: Branch `fix/fehler-behebung`, je Fehler ein Commit, eigener Test `tests/fehler.js`.
Der Vergleichstest wurde nur um die jeweils gewollte Änderung angepasst (F3: Restmischung nach Neuladen, F4: zusätzliche
Rückfrage, F10: zusätzlicher Hinweis). Alle anderen Zahlen sind unverändert.
| F11 | **Echte Datenbank: jeder kann alle Anfragen (Namen, E-Mails) lesen und sich selbst freischalten** | ✅ wird mit dem Livegang (neue Regeln) geschlossen |

---

## F1 – Restmischung speichern: Lagerbestand wird nicht gesichert
**Wo:** `saveRestBullenHistory()`
**Was passiert:** Beim Speichern der Restmischung wird AGF/MLF vom Lagerbestand abgezogen, aber der Bestand wird nicht
gespeichert (`saveLagerStorage()` fehlt). Der Abzug geht beim nächsten Neuladen verloren – außer, man speichert in derselben
Sitzung noch etwas anderes, das das Lager sichert (dann wird er doch mitgesichert).
**Was sich nach dem Beheben ändert:** Der Lagerbestand sinkt nach dem Speichern der Restmischung dauerhaft. Resttage und
„Bestellen bis“ werden dadurch etwas früher angezeigt – so, wie es eigentlich gemeint ist.
**Achtung:** Bisher „verlorene“ Abzüge werden nicht nachträglich abgezogen.

## F2 – Restmischung kann mehrmals am Tag gespeichert werden
**Wo:** `saveRestBullenHistory()`
**Was passiert:** `saveHistory()` hat eine Sperre „Heute bereits gespeichert“. Bei der Restmischung fehlt sie in der Funktion
selbst. Der Knopf wird zwar grau, aber nur, wenn die Seite neu gezeichnet wird – ein schneller Doppel-Tipp kann zwei Einträge
erzeugen. Dann wird doppelt vom Lager abgezogen und die History-Summen sind zu hoch.
**Was sich nach dem Beheben ändert:** Pro Tag höchstens ein Restmischung-Eintrag, wie bei den anderen Gruppen.

## F3 – Restmischung-Eingaben sind nach Neuladen weg
**Wo:** Start der Seite (`data.restbullen` wird immer auf 0 gesetzt)
**Was passiert:** „Restmischung vorhanden“, „Zielgewicht“ und „Bullen (Anzahl)“ werden nach dem Neuladen auf 0 zurückgesetzt.
**Was sich nach dem Beheben ändert:** Die zuletzt eingegebenen Werte stehen nach dem Neuladen wieder da.
**Frage an dich:** Ist das Zurücksetzen vielleicht gewollt (jeden Tag neu eingeben)? Dann bleibt es so.
**Entscheidung 13.10.2026:** Zurückgenommen. Mit gemerkten Werten flossen alte Eingaben (Vortag/anderes Gerät) in die neue
Restmischung ein. Jetzt wieder wie im Original: nach dem Öffnen leer, jedes Gerät rechnet nur mit den aktuellen Eingaben.

## F4 – „Backup laden“ überschreibt alles ohne Rückfrage
**Wo:** `importBackup()`
**Was passiert:** Nach Auswahl der Datei werden sofort alle Daten ersetzt. Ab Phase 1 gilt das für **alle Geräte des Betriebs**,
weil die Daten dann in der Cloud liegen.
**Was sich nach dem Beheben ändert:** Vorher kommt eine Frage „Alle Daten durch das Backup ersetzen? (Ja/Nein)“. Rechnen ändert sich nicht.

## F5 – `handleApproval()` steht doppelt im Code
**Was passiert:** Die Funktion ist zweimal da, die zweite gilt. Kein Unterschied für dich.
**Was sich ändert:** Nichts. Wird in Phase 2 ohnehin durch die neue Freigabe ersetzt.

## F6 – Freigabe-Link kann jeder benutzen
**Was passiert:** Wer die Anfrage-Nummer kennt, kann sich über `…/?approve=<Nummer>` selbst freischalten.
**Behebung:** Phase 2 (vom Auftrag verlangt) – freigeben kann nur noch dein Gerät, abgesichert durch die Security Rules.

## F7 – Zugriffsprüfung nur im Browser
**Behebung:** Phase 1 (vom Auftrag verlangt) – die Security Rules in Firestore prüfen jeden Zugriff.

## F11 – Echte Datenbank ist offen (am 05.10.2026 nur gelesen, nichts geändert)
**Wo:** Firestore-Regeln im echten Projekt `futterrechner` (Stand 28.03.2026):
`anfragen` und `zugriffe` erlauben jedem `create`, `read`, `update`.
**Was passiert:** Jeder, der die Seite kennt, kann (mit etwas Technikwissen) **alle 17 Anfragen mit Vor-/Nachname und E-Mail
lesen** und sich direkt in `zugriffe` selbst freischalten – sogar ohne den Freigabe-Link. Das ist auch ein Datenschutz-Thema (DSGVO).
**Behebung:** Mit dem Livegang werden die neuen Regeln (`firestore.rules`) veröffentlicht – dann ist beides gesperrt.
Bis dahin bleibt es offen, weil Änderungen an der echten Datenbank deine Freigabe brauchen.
**Wenn du nicht bis zum Livegang warten willst:** Ich kann eine Zwischen-Regel vorbereiten, die das Lesen fremder Anfragen
sperrt, die alte App aber weiter funktionieren lässt. Sag Bescheid.

## F8 – Taschenrechner rechnet mit `eval`
**Wo:** `press("=")`
**Was passiert:** Die Eingabe wird als JavaScript ausgeführt. Da man nur über die Knöpfe tippen kann, ist das im Alltag harmlos.
Es gibt aber Eigenheiten: z. B. `08+1` ergibt einen Fehler bzw. wird anders gelesen, `0.1+0.2` zeigt `0.30000000000000004`.
**Was sich nach dem Beheben ändern würde:** Eigene kleine Rechenlogik statt `eval`; Ergebnisse auf sinnvolle Stellen gerundet.
**Empfehlung:** niedrig – nur wenn es dich stört.

## F9 – Durchschnittsverbrauch zählt nur Tage mit Verbrauch (nur Hinweis)
**Wo:** `calcAverage()`
**Was passiert:** Es werden die letzten 14 **Tage mit Eintrag** gemittelt, nicht die letzten 14 Kalendertage. Tage ohne
Speichern zählen nicht als „0 kg“. Wurde an einem Tag z. B. nur die Restmischung gespeichert, zählt dieser Tag mit dem kleinen
Wert voll mit und drückt den Durchschnitt.
**Was sich ändern würde:** Je nach gewünschter Regel andere Resttage / Bestelldaten. Vermutlich ist das heutige Verhalten gewollt –
nur zur Info.
**Entscheidung 06.10.2026:** Bleibt so. Würden Tage ohne Speichern als „0 kg“ zählen, sähe der Verbrauch bei jedem vergessenen
Speichern kleiner aus und das Bestelldatum käme zu spät. Ändern nur auf ausdrücklichen Wunsch.

## F10 – Bestelldatum (nur Hinweis)
**Wo:** `getLeerDatum()` / `getBestellDatum()`
**Was passiert:** Das Leer-Datum wird ab „jetzt“ (mit Uhrzeit) gerechnet und die Resttage abgerundet. Fällt das Bestelldatum
in die Vergangenheit, wird trotzdem das vergangene Datum angezeigt (kein Hinweis „sofort bestellen“).
**Was sich ändern würde:** Optional Anzeige „sofort bestellen“, wenn das Datum vorbei ist. Rechnung bliebe gleich.

---

## Sieben Fehler vom 29.11.2026 (A–D4) – ✅ freigegeben und behoben 29.11.2026 (Zweig `fressmenge-test`, Test `tests/fehler-abcd.js`)

| Nr. | Kurz | Status |
|---|---|---|
| A | „zusammen mischen“ aus- und wieder einschalten überschrieb die eigene Ration von Gruppe 2 | ✅ behoben 29.11.2026 – Vorbelegen nur noch beim allerersten Einschalten (Merkmal `data.kuehe2.zusAbgeglichen`, gilt für alle Geräte); nie, wenn Gruppe 2 schon eines der Futter der Kühe-Grundmischung mit Menge hat (reine Zugabe wie MLF zählt nicht) |
| B | „Backup laden“: Datei ohne Futterdaten (z. B. `{}`) leerte History und Lieferungen, keine JSON-Datei → Seitenfehler | ✅ behoben 29.11.2026 – Meldung „Diese Datei ist kein Futterrechner-Backup.“, nichts wird ersetzt; echte Backups wie bisher |
| C | Speichern bei 0 Tieren legte einen leeren 0-kg-Eintrag an | ✅ behoben 29.11.2026 – Hinweis „Nichts zu speichern …“, kein Eintrag |
| D1 | Restmischung: Zeile mit zu viel im Rest zeigte trotzdem eine Ladezeit | ✅ behoben 29.11.2026 – dort steht „-“ |
| D2 | Restmischung „vorhanden“ nahm negative Werte an | ✅ behoben 29.11.2026 – wird 0, mit Hinweis |
| D3 | „Anders abgeladen?“: Werte über der ganzen Grundmischung wurden still gekürzt | ✅ behoben 29.11.2026 – Hinweis, Wert wird nicht übernommen (bis Waage-Toleranz über der Grundmischung wird angenommen); negativ → eigener Hinweis |
| D4 | Regen-/Hitze-Vorschlag erschien bei 0 Tieren („+0 kg … übernehmen“) | ✅ behoben 29.11.2026 – kein Vorschlag bei 0 Tieren |

Zusätzlich auf Wunsch von Fritz (29.11.2026): der kleine 🗑 in der Lieferliste fragt „Lieferung wirklich löschen?“.

**D1b (auch behoben, Freigabe Fritz 29.11.):** Bei Gruppe 2 „Rest der Kuh-Mischung aufwerten“ (`kuehe2AufwertenHtml`) zeigte eine
Zeile mit zu viel im Rest ebenfalls eine Ladezeit – gleicher Fehler wie D1. ✅ behoben 29.11.2026: wird nichts geladen (Differenz ≤ 0), steht dort „-“ (Test `tests/fehler-abcd.js`).

**Hitze-Abzug wie Regen (Freigabe Fritz 29.11. „Hitze auch machen“), nachgestellt in `tests/hitze-rest.js`:** Die Lücke bestand –
in der Restmischung hob das Auffüllen aufs Zielgewicht den Hitze-Abzug wieder auf, „abladen bis“ ohne Rest zeigte das volle
Zielgewicht, und bei „zusammen mischen“ kam der Abzug bei Gruppe 2 nicht an. Jetzt wie beim Regen: Ziel mit normaler Ration,
Abzug nur auf das Dazugeladene; Gruppe 2 bekommt denselben Abzug; History = wirklich gefütterte (kleinere) Menge; „rückgängig“
stellt alles wieder her. Tage ohne Hitze rechnen gleich.

---

## Große Prüfung vom 24./25.12.2026 – Freigabe Fritz 25.12. („2 ja“ = alle), behoben auf `fressmenge-test`, **noch nicht live**

Beschreibung der Fehler: `PRUEFBERICHT.md` (F1–F20 Abschnitt 2, R1–R9 Abschnitt 3).

| Nr. | Kurz | Behoben in | Test |
|---|---|---|---|
| R1–R9 | Rechenfehler („6.000“, Feiertage im Bestelldatum, „Gesamt (kilo)“ antippen, alter Rationswechsel, Regen bei zusammen gemischt, Bullen ohne Wiegung, Summe beim Aufwerten, leere Mischung, Kleinigkeiten) | 03445b2 | `rechenfehler.js` |
| F1–F6, F16–F20 | Daten sicher: abgleichen je Feld, berichtigte History kommt an, voller Speicher wird gemeldet, ehrliche Anzeige, Betriebswechsel, Sonderzeichen in Namen, Bullen-Lager | 9df8ec2 | `daten-sicher.js` |
| F13–F15 | Start ohne Internet, E-Mail-Dienst nicht erreichbar | 95b14a1 | `offline.js` |
| F7–F12 | ein Tipp genügt, Eingabe beim Schließen, Löschen fragt, unvollständiges Backup, Regen von gestern, Minus-Tierzahl | 1705cab | `bedienung.js` |

**Beim Bauen zusätzlich gefunden und behoben:**
- **N1 – Eingabe direkt vor dem Schließen/Neuladen ging verloren** (auch jetzige App): Ein Rest von Sekundenbruchteilen, in dem die
  Änderung weder beim Server noch im Offline-Speicher war. Jetzt merkt sich das Gerät jede Änderung, bis sie sicher angekommen ist,
  und schickt sie beim nächsten Öffnen nach (1705cab, `daten-sicher.js`).
- **N2 – Teil-Backup vom Bereich Bullen hätte beim Laden alle Lieferungen gelöscht** (nur Testversion, nur bei gemeinsamem Lager): 1705cab.
- **N3 – Alte und neue Fassung gleichzeitig:** Die jetzige App schickt Rationen und Einstellungen immer im Ganzen. War ein altes Gerät offline,
  drehte es damit neuere Werte der anderen Geräte still zurück. Die neue Fassung erkennt das und bietet „Neuere Werte zurückholen“ an
  (3d03397, nach der Gegenprüfung verbessert, `alt-und-neu.js`). Vorbei, sobald alle Geräte die neue Fassung haben.
- **N4 – Ganz neuer Betrieb:** Das zweite Gerät konnte die ersten Eingaben des ersten mit leeren Rationen überschreiben (`daten-sicher.js`).
- **N5 – Restmischung klappte nach jedem Neuladen auf** (nur Testversion, Folge von Paket 1): behoben (`fm-rechner-zuklappen.js`).

**Von der unabhängigen Gegenprüfung gefunden und behoben** (Test `gleichzeitig.js`, wenn nichts anderes dabeisteht):
- **G1** Uhr eines Geräts geht mehr als 1 Tag vor → Einstellungen sprangen endlos hin und her und hätten den kostenlosen Tagesvorrat verbraucht.
- **G2** Altes Gerät dreht Werte zurück: auch bei mehrmaligem Ändern, geleerten Listen und einem dritten Gerät dazwischen erkannt; eine
  bewusste Eingabe am alten Gerät wird höchstens einmal überschrieben, dann wird gefragt (`alt-und-neu.js`).
- **G3** (auch jetzige App) Zwei Geräte löschen denselben Eintrag/dieselbe Lieferung → Futter wurde doppelt zurückgebucht.
- **G4** (auch jetzige App) App zweimal im selben Browser offen → ein Lagerabzug ging verloren.
- **G5** (auch jetzige App) Zwei Geräte ändern verschiedene Futter derselben Karte → eine Änderung verschwand still.
- **G6** „Speicher voll“ verschwand sofort wieder. **G7** (auch jetzige App) Beschädigtes Backup legte den Betrieb lahm, jetzt abgelehnt.
- **G8** Backup von einem Regentag ohne Fressmenge-Einstellungen: die nassen Mengen blieben für immer. **G9** Text aus Backups/anderen
  Geräten konnte als Seitencode laufen (Rechner-Verlauf, Warnstufen). **G10** Selbst-Update lud mitten in „Stall hinzufügen“.
- **G11** (beim Testen gefunden) Mit eingeschalteter Fressmenge hätte sich die App im laufenden Betrieb nie selbst aktualisiert.

**Zweite Gegenprüfung (auf 545d32b) gefunden und behoben** (Test `gleichzeitig.js`):
- **H1** Eigene neue Eingabe sprang auf die vorherige zurück, wenn das andere Gerät im selben Augenblick eine andere Zeile änderte.
- **H2** Zwei Fenster desselben Geräts löschen denselben Eintrag → Futter wurde doppelt zurückgebucht.
- **H3** Umsortiert auf dem einen, geändert (0 kg, umbenannt) auf dem anderen Gerät → ein Futter verschwand oder stand doppelt.
- **H4** Backup am selben Regentag geladen, Fressmenge-Einstellungen „Nein“ → die Karte glaubte weiter, der Regen sei eingerechnet, und
  „Speichern“ schrieb zu wenig (952 statt 1000 kg) in die History.
- **H5** Backup mit einer Lieferung ohne Menge ließ die History abstürzen, jetzt wird es abgelehnt.
- **H6** Es gilt jetzt immer, was zuletzt **eingetippt** wurde, nicht was zuletzt ankommt (Gerät war ohne Netz, App sofort geschlossen).
- **H7** Ändern zwei Geräte denselben Wert, ohne voneinander zu wissen, gilt der spätere. Wer den früheren eingetippt hat, bekommt im
  Rechner einen Hinweis mit beiden Werten und den Knöpfen „Meine Eingabe nehmen“ / „So lassen“.

**Dritte Gegenprüfung (auf 6e001bd):** Der Helfer fand zwei schwere Folgefehler der zweiten Runde (Futter in eine andere Zeile umgezogen →
wieder gelöscht; neues Futter in leerer Zeile verschwand). Ursache war, dass Eingaben je Zeilennummer gemerkt wurden. Umgebaut: gemerkt wird je
**Futtername**, die Reihenfolge extra. Damit auch behoben:
- **H8** Umsortiert und eingetippt auf dem einen, ohne Netz getippt auf dem anderen → Menge und Reihenfolge bleiben.
- **H9** Regenzuschlag von gestern fällt von selbst weg → überschreibt keine Eingabe eines anderen Geräts mehr.
- **H10** (auch jetzige App) Zahl eingetippt und gleich zurückgestellt, während vom anderen Gerät etwas ankam → das Gerät blieb auf altem Stand.
- **H11** Vom Berater-PDF hinzugefügte Futterzeile ging verloren, wenn ein anderes Gerät danach seinen alten Stand schickte.

**Sichtbarer Unterschied bei „Fressmenge aus“:** In der leeren Restmischung steht „-“ statt „0 min 0 s“ (Folge von D1, Freigabe 29.11.).

**Bekannt, nicht behoben:** Zwei Geräte tragen dieselbe Lieferung ein → sie steht zweimal da (sichtbar, einen Eintrag löschen).
Restmischung mit so kleinem Zielgewicht, dass 0 Tiere herauskommen: jedes Futter bekommt das volle Zielgewicht (auch jetzige App) – **Rechenfehler,
Fritz entscheidet**. Der Kasten „Reste nass“ erscheint erst über 0,5 % Zuschlag (beim Startwert also nicht).
Gruppenliste und Regenzuschlag der Fressmenge gelten je als ein Stück: Ändern zwei Geräte gleichzeitig daran, gilt der letzte Stand.
**Vierte Gegenprüfung (auf 818415b):** Alle bisherigen Punkte behoben, aber drei neue Fehler gefunden (nur auf diesem Rechner, nie online). Behoben:
- **H12** Futter mit Sonderzeichen aus dem Berater-PDF (z. B. `'GVO-frei'`) oder ein unpassender Vermerk → Zeilen vermehrten sich endlos. Namen werden
  jetzt überall gereinigt, unpassende Vermerke übergangen, dazu eine Notbremse (höchstens 30 Berichtigungen je Minute).
- **H13** Zwischennamen beim Tippen („Mais“ auf dem Weg zu „Mais 2. Schnitt“) galten nach 0,4 s als Eingabe. Im Namensfeld wird jetzt erst nach 3 s Pause
  oder beim Verlassen des Felds geschickt.
- **H14** Dasselbe Futter auf zwei Geräten verschieden umbenannt → stand doppelt da (3250 statt 2250 kg), ohne Hinweis. Jedes Futter trägt jetzt seine
  Herkunft; es gilt die spätere Eingabe, das andere Gerät bekommt den Hinweis.
- **H15** Kam die Änderung des anderen Geräts genau beim Schließen der App an, fehlte beim nächsten Öffnen der Hinweis.

**Letzte Gegenprüfung (auf e08f5f7):** Endlosschleife, Zwischennamen und doppeltes Futter bestätigt behoben. Zwei Folgefehler gefunden und behoben:
- **H16** Zwei gleich benannte Zeilen direkt nacheinander umbenannt → eine verschwand.
- **H17** „Meine Eingabe nehmen“ nahm in einem seltenen Fall ein eigenes Futter mit heraus.
Bleibt so (selten, immer mit Hinweis): Ein Futter wird durch ein ganz anderes überschrieben, während ein anderes Gerät ohne Netz die alte Menge ändert →
eins der beiden fällt heraus, „Meine Eingabe nehmen“ holt es zurück.

**Rechenfehler R10 und R11 (freigegeben und behoben 26.12.2026, nur in der Testversion):**
- **R10** ✅ (nur Fressmenge) Vorschlag zwischen 0 und 1 Uhr nachts (Sommer bis 2 Uhr) übernommen, Mischung von gestern ohne Uhrzeit: Die Änderung zählt als
  „gestern gemacht“. Beispiel Rest 7 %, Zuschlag 4 % → 1 % übernommen: App schlägt noch einmal −1 % vor; richtig wäre „schon gesenkt auf 1 %“.
  Ursache: `fmZuschlagBei` nimmt das Datum in Weltzeit. Jetzt gilt der hiesige Tag.
- **R11** ✅ (auch jetzige App) Restmischung mit sehr kleinem Zielgewicht, sodass 0 Tiere herauskommen. Beispiel 12 Mais + 7 Gras + 1 Stroh je Tier, Ziel 8 kg:
  vorher 8 kg je Futter, zusammen 24 kg; jetzt 4,8 / 2,8 / 0,4, zusammen 8 kg. Betraf in der Testversion nur „Fressmenge aus“.

**R12 (gefunden bei der Umzugsprobe, freigegeben und behoben 26.12.2026, nur in der Testversion):** ✅ (nur Fressmenge, Milchvieh und Bullen)
Die gemerkten Tage (`fmTage`: echte Tierzahl, Rest, „anders abgeladen“) und „seit wann gilt die Ration“ (`rationStand`) lagen nur im einzelnen Gerät. Ein Gerät, das an
einem Tag nicht offen war oder neu dazukam, nahm die im Rechner eingestellte Tierzahl. Beispiel 22.12. Stall 1: Tablet 33 Kühe → 48,2 kg je Kuh, zweites Gerät 41 → 38,8 kg.
Jetzt gleicht der Betrieb sie ab: `test/{betriebId}/fmTage/{JJJJ-MM}` und `…/ration`, Bullen unter `…/bereiche/bullen/fmTage` (keine Regeländerung). Die Formeln sind unverändert.
Mit den echten Tablet-Zahlen: vorher 39 von 105 Tagen verschieden, jetzt 0. Nicht abgeglichen wird das Wetter (jedes Gerät holt 92 Tage selbst). Test: `tests/gemerkte-tage.js`.
Das Backup in der Testversion enthielt den Bullen-Bereich nicht; war Bullen offen, standen oben sogar die Milchvieh-Zahlen der normalen App. ✅ behoben 26.12. (`bmBereichLokal`), Test: `tests/testversion-backup.js`.

**R13 (gefunden, freigegeben und behoben 26.12.2026):** ✅ nur Anzeige, nur Testversion
Regen-Kasten der Karte „Kühe Stall 1 + Kühe Stall 2“ (zusammen mischen): Das Mehr an Futter zählt für beide Ställe, die Wasser-Kürzung nur für Stall 1. Jetzt kommt die Zahl aus der Wagen-Rechnung selbst (`fmWagenZusammen`). Test: `tests/regenzuschlag.js`.
Beispiel mit echten Zahlen, 3,7 mm: vorher „+125 kg … Wasser −46 kg“, jetzt „Wasser −125 kg“. Gerechnet und an der Waage angezeigt wurde immer richtig: Wasser 183 → 59 kg, Gesamtmengen gleich; History ebenfalls richtig.

**R14 (gefunden, freigegeben und behoben 26.12.2026):** ✅ Dasselbe Futter steht **zweimal** in einer Ration (z. B. Mais 20 kg und Mais 8 kg).
Beispiel „zusammen mischen“, 34 + 58 Kühe: vorher 3040 kg, jetzt 2576 kg (92 × 28); mit 10 % Regenzuschlag vorher 3798 kg, jetzt 2834 kg. Auch in „Rest + Zugabe“ und in der Restmischung wurde
das doppelte Futter falsch verglichen (dort auch in der bisherigen App). Jetzt zählen gleiche Namen überall als ein Futter (`futterEinmal`). Ohne doppeltes Futter ändert sich nichts.
Dazu: History am Regentag (Faktor je Futter aus der Summe) und Regen-Kasten beim Zusammenmischen (`fmWagenZusammen`: kg aus der Wagen-Rechnung). Test: `tests/nachrechnen.js` (unabhängiger Nachrechner, gewürfelte Rationen).
**R15 (gefunden von der Gegenprüfung, behoben 26.12.2026, Fritz bekommt Beispiel und Zahlen gemeldet):** Regen beim Zusammenmischen, wenn Gruppe 2 weniger Wasser je Kuh bekommt als Stall 1.
Beispiel Stall 1 Gras 20 / Mais 20 / Wasser 5, Stall 2 Gras 20 / Mais 20 / Wasser 2, Regenzuschlag 0,5 %: Stall 2 bekam 4,8 kg Wasser je Kuh statt 2,0 an einem trockenen Tag; jetzt 1,9. Ursache: Der Anteil
Grundmischung sprang von 0,4 auf 1,0, weil Wasser bei Regen nicht mehr mitzählte. Jetzt nie mehr Grundmischung als an einem trockenen Tag. Fritz' eigene Ration (Wasser 2 / 2) ändert sich nicht.
**Folgefunde zu R14 (Gegenprüfung, behoben):** Umstellen auf „zusammen mischen“ mit doppeltem Futter ließ eine Zeile weg (2336 statt 3496 kg); „rückgängig“ bzw. nächster Tag nach dem Umsortieren ließ
den Zuschlag stehen (Mais 8,8 statt 8); zwei Wasser-Zeilen wurden doppelt gekürzt; zwei gleiche Zeilen mit gleicher Menge nach dem Speichern von Stall 1.
**Dauertest 26.12.** (`tests/dauertest.js`, tippt wahllos durch die ganze App): Lager ohne drittes Futter wird sofort ergänzt (vorher erst beim nächsten Zeichnen), „Lager getrennt“ ohne Internet ist gesperrt wie das Umschalten.
Altes Backup geladen (von vor dem dritten Futter): im Lager stand „undefined“ statt „Wasser“, in der Testversion bis zum nächsten Öffnen. ✅ Fehlende Namen werden beim Laden ergänzt (`tests/testversion-backup.js`).
Zweites Gerät öffnet Bullenmast zum ersten Mal, Fressmenge ist dort ausgeschaltet: „Restmischung Bullen“ wurde für alle in „Restmischung“ umbenannt. ✅ Das Gerät wartet jetzt auf die Einstellungen des Betriebs.
**Leerzeichen am Ende eines Futternamens** (hängen Handy-Tastaturen an): „Mais “ und „Mais“ galten als zwei verschiedene Futter. ✅ Zählen als eins (`futterGleich`), das Leerzeichen fällt beim Verlassen des Felds weg.
**R16 (gefunden vom Dauertest, behoben 26.12.2026):** ✅ Bullenmast wird zum ersten Mal geöffnet, die Datenbank antwortet nicht (schlechtes Netz), und man ändert gleich etwas: Im Betrieb kam nur
dieser Teil an. Danach fehlte auf allen Geräten die Tierzahl, im Rechner stand „NaN“, und die Karten hießen „Kühe“ statt „Endmast“. Jetzt ergänzt jedes Gerät fehlende Teile einer Karte (`karteGanz`) und schickt sie
bei der nächsten Änderung mit. Test: `tests/schlechtes-netz.js` (auf dem Stand davor rot).
Hauptschalter bei schlechtem Netz eingeschaltet und sofort zu Bullen gewechselt: Die anderen Geräte erfuhren nichts davon und kamen nicht in den Bereich. ✅ Wird aus dem Bullen-Bereich nachgereicht. Gleicher Test.
Fressmenge eingeschaltet, bevor der Server geantwortet hat: Der Name „Restmischung Bullen“ blieb bis zum nächsten Öffnen stehen. ✅ Gleicher Test.
Handy-Breite: Mit großer Schrift ragte ein Diagramm heraus, solange es noch lud (ohne Internet blieb es so); sehr lange Wörter in Geräte-, Futter- und Kartennamen schoben Knöpfe („Entfernen“, „Ausblenden“) aus dem Bild. ✅ Test
`tests/breite.js` (320–412 px, normale/große Schrift, alles aufgeklappt, beide Bereiche). Zahlen in den Diagrammen lagen auf dem Handy übereinander ✅ (was keinen Platz hat, fällt weg).
Aufhänger (Dauertest, 1× in rund 65.000 Tippern): Seite lädt neu („Zu Bullen“) und im selben Moment geht ein Meldungsfenster auf („Link teilen“) → Seite reagierte nicht mehr. Mit der Test-Fernsteuerung auch auf einer
leeren Seite in Chrome und Edge nachgestellt, also Verhalten des Browsers; ob es am echten Handy vorkommt, ist offen. ✅ Während des Neuladens geht kein Meldungsfenster mehr auf. Test `tests/schlechtes-netz.js`.
Zwei Fenster im selben Browser (Fund 27.12.2026, Verhalten von Firebase 8.10, einmal gesehen): Schreibt das zweite Fenster gleich nach dem Öffnen etwas, das abgelehnt wird, erfährt es die Ablehnung manchmal nie. Die Daten
stimmen trotzdem. „Freigeben“ und „Ablehnen“ warten höchstens 20 Sekunden, bleiben also nicht hängen. Nur der Test `tests/freigabe.js` wartete ohne Ende ✅ (hat jetzt eine Zeitgrenze).
Restmischung speichern verglich Futternamen noch streng (Leerzeichen am Ende): Tabelle und History hätten verschiedene Mengen gehabt. ✅ überall `futterGleich`.
**R17 (gefunden beim Aufnehmen des Videos, behoben 27.12.2026, Fritz bekommt Beispiel und Zahlen gemeldet):** Wert „Rest-Zuschlag beim Mischen (Start)“ unter Erweitert geändert, während schon gefüttert wird.
Beispiel 60 Kühe, +4 %, 50 kg je Kuh = 3120 kg. Start-Wert auf 8 % gestellt, dann den gelben Knopf „▼ 2,7 % weniger“ angetippt: vorher 3160 kg (also mehr), jetzt 3040 kg. Ursache: Mischungen ohne eigenen Zuschlag übernahmen
still den neuen Start-Wert, die Karte rechnete aber weiter mit dem alten. Jetzt gilt der Start-Wert nur für neue Mischungen (`fmStartZuschlagFest`). Fritz' eigene Mischungen haben alle einen eigenen Zuschlag, dort ändert sich nichts.
Test: `tests/startzuschlag.js`.
**R18 (gefunden beim Aufnehmen des Videos, behoben 27.12.2026, nur Anzeige, Fritz bekommt Beispiel gemeldet):** ✅ Zwei Ställe an einer Mischung, grüne Zeile antippen, „anders abgeladen“: Dort stand „Gerechnet: 0 kg“ statt z. B. 2068 kg, und „Übernehmen“ wurde
abgelehnt. Betroffen: Mischungen mit Resten (Kühe) und Gruppen, für die noch keine Menge geschätzt ist. Jetzt gilt das Gesamtgewicht der Karte, wie in den grünen Zeilen. Gruppen mit Schätzung lernen genau wie vorher. Test: `tests/fm-abladen-rest.js`.
**R19 (gefunden 27.12.2026 beim Einbau der Ortsfrage, behoben, Fritz bekommt es gemeldet):** ✅ „Standard wiederherstellen“ unter Erweitert löschte auch den Wetter-Standort. Dort stand weiter „Jetzt: Straubing“, das Wetter (und damit der
Regen- und Hitze-Vorschlag) kam aber wieder aus der Voreinstellung (Gegend von Fritz). Der Ort bleibt jetzt erhalten, alle Rechenwerte gehen wie bisher auf den Standard. Test: `tests/ort-fragen.js`.
**Ort fürs Wetter (Freigabe Fritz 27.12.2026):** ✅ Neue Betriebe werden unter Fressmenge › „Einrichten“ nach dem Ort gefragt, bis er eingetragen ist. Fertig eingerichtete Betriebe nicht. Der Bullen-Bereich übernimmt den Ort vom
Milchvieh, solange dort keiner steht. Bis zum Eintragen gilt weiter die Voreinstellung. Gleicher Test.
**Feld „Was die App gelernt hat“ aufgelöst (Freigabe Fritz 27.12.2026):** ✅ Welches Futter gemeint ist („Schnitt 5“ = „Gras 05-25/Dairy“), wählt man jetzt bei den Futtermitteln aus, und zwar für jedes Futter der Rationen ohne eigene Werte
(vorher nur für Futter von draußen). Futter für den Regenzuschlag ist auch sichtbar, wenn die App vorschlägt; Hitze steht unter Erweitert › Wetter. Gelernt wird weiter wie bisher.
Eine Stelle rechnet anders: Ein beim Regenzuschlag ausgeschaltetes Futter bekommt jetzt auch dann keinen Zuschlag, wenn die App selbst vorschlägt (vorher galt „aus“ dort nicht). Bei Fritz ist kein Futter ausgeschaltet. Test: `tests/gelernt-aufgeloest.js`.

**Prozent neben der Tierzahl: „+“ und „−“ zum Auswählen (Wunsch Fritz 27.12.2026):** ✅ Vorher musste das Minus getippt werden (fehlt auf vielen Handy-Tastaturen), und bei Mischungen mit Resten war Minus gesperrt (0 bis 50).
Jetzt −50 bis 50. Beispiel 60 Kühe, 50 kg je Kuh, −5 % = 57 Tiere = 2850 kg. Zwei Stellen rechnen nur dann anders, wenn der Zuschlag schon im Minus steht: Bei zu viel Rest wird nicht wieder „mehr“ vorgeschlagen (sonst −3 % → 0 %),
und eine mit kilo eingetippte Gesamtmenge lässt das Minus stehen (sonst auf 0 %). Ohne Minus ist alles wie vorher. Test: `tests/fm-plusminus.js`.
**Zu breite Zeilen (Dauertest 27.12.2026, nur Anzeige):** ✅ In der aufgeklappten History schob ein langer Futtername („Milchleistungsfutter“) auf schmalen Handys und bei großer Schrift die kg aus dem Bild, ebenso beim
„Startbestand“ (Bullenmast, Lager getrennt), beim Rationsvergleich und beim Rationswechsel. Lange Namen brechen jetzt um. `tests/breite.js` klappt dafür die ganze History auf (auf dem Stand davor rot).
Kein Fehler der App: „Start hängt“ in den ersten Läufen kam vom Prüfprogramm (Neuladen ohne Netz, im Test gibt es dafür keine Ablage auf dem Gerät); „ohne Internet starten“ prüft `tests/offline.js`.

**R20 (Fund Fritz 27.12.2026, behoben, wird mit Beispielen gemeldet):** ✅ „kg am Tag“ stand nur bei Ställen ohne Reste und kam aus einer eigenen Schätzung, die nicht zur Karte passte. Beispiel Trockensteher: gemischt 614 kg, im Reiter
Fressmenge standen 789 kg. Jetzt steht bei jedem Stall ein Wert, und alle zusammen ergeben die Karte. Eine Eingabe ändert die Karte mit; ein von Hand festgelegter Stall behält genau seine kg (Wunsch 08.12.). Auch der Vorschlag „9 % mehr –
übernehmen“ ohne Reste geht jetzt von der Karte aus: Karte 676 kg → 737 kg (vorher 612 kg, also weniger als vorher). Tests: `tests/kg-am-tag.js`, `tests/fressmenge-richtwerte.js`, `tests/fressmenge-waage2.js`.
**Regen und Hitze je Futter (Wunsch Fritz 27.12.2026):** ✅ Einstellungen › „Regen und Hitze“ mit zwei Reitern. Hitze: je Futter „ab … °C weniger/mehr … %“, bis vier Temperaturen, es zählt die höchste Temperatur von morgen. Von sich aus aus; auch der
gelernte Hitze-Vorschlag kommt erst mit „Von der App vorschlagen lassen“ (vorher immer an). Regen und Hitze gelten jetzt zusammen (vorher bei Regen nur Regen). Der Kasten zeigt, was der Wagen wirklich mehr oder weniger bekommt, auch bei der
Restmischung mit Rest im Wagen (vorher stand dort der Wert für die ganze Ration). Von Hand festgelegte Ställe gehen bei Regen/Hitze mit. Umbenanntes Futter behält seine Prozente. Test: `tests/hitze-je-futter.js`.
**Zahlen mit Komma, überflüssige Texte weg (Wunsch Fritz 27.12.2026, nur Anzeige):** ✅ „21,%“ kam von zu schmalen Feldern. Rechner und History zeigen mit eingeschalteter Fressmenge Komma statt Punkt. Test: `tests/zahlen-komma.js`.
**R21 (gefunden 27.12.2026 im großen Testlauf, behoben, wird gemeldet):** ✅ Zwei Änderungen kurz hintereinander: Kam die Antwort der Datenbank auf die erste an, als die zweite schon unterwegs war, galt kurz wieder der ältere Stand. Meist trug
die App die Eingabe gleich wieder ein. In einem ganz neuen Bereich (Bullen, erste Ration sofort eingetragen) blieb das Wasser aber auf 0, in etwa jedem zehnten Versuch unter Last. Jetzt wartet die App, bis die eigene Änderung bestätigt ist.
Vorher 4 von 35 Läufen falsch, jetzt 0 von 54. Test: `tests/spaeter-stand.js`.
**R22 (gefunden 27.12.2026 im großen Testlauf, behoben, wird gemeldet):** ✅ Bullen-Lager getrennt und kurz danach wieder gemeinsam: Die App trug die gelöschte Einstellung selbst wieder ein, das Lager sprang auf „getrennt“ zurück. Später
umgestellt, wäre der falsche Hinweis „Ein Gerät mit der alten App hat neuere Werte überschrieben“ gekommen. Vorher fast jeder Versuch falsch, jetzt 25 von 25 richtig. Test: `tests/lager-zusammen.js`.
**R23 (Fund der unabhängigen Gegenprüfung 27.12.2026, behoben, wird gemeldet):** ✅ Futter umbenannt, während heute eine Regen-/Hitze-Anpassung galt: Die App fand das Futter am nächsten Tag nicht wieder, die gekürzte Menge blieb für immer
stehen. Beispiel: Mais 20 kg, Hitze −10 % → 18 kg, umbenannt → vorher ab dem nächsten Tag weiter 18 kg, jetzt wieder 20 kg. Test: `tests/umbenennen-regen.js`.
**R24 (Fund der unabhängigen Gegenprüfung 27.12.2026, behoben, wird gemeldet):** ✅ Restmischung mit Wasser in der Ration, Regen: Der Regen kürzt das Wasser, die App füllte das fehlende Gewicht aber mit allen Futtern wieder auf. Beispiel 50 Tiere, Mais 14 /
Stroh 2 / AGF 1 / Wasser 4 kg, Mais +10 %: Mais 823,5 → 770, Stroh 106,9 → 100, AGF 54 → 50, Wasser 140,4 → 130 kg; Tabelle 1124,9 neben „Gesamt 1050“ → beide 1050. Ohne Wasser in der Ration (Betrieb Fritz) ändert sich nichts.
**R25 (01.01.2027, behoben, nur Testversion, keine Rechnung betroffen):** ✅ Neues Gerät (oder zum ersten Mal im Bullen-Bereich) ohne Netz: Was bis zum allerersten Abgleich unter Fressmenge eingetragen wurde, blieb nur auf diesem Gerät. Jetzt geht es in den Betrieb, wenn dort noch nichts dazu steht; vorhandene Daten werden nie überschrieben. Test `stall-name.js`.
**R26 (Fund des Dauertests 01.01.2027, behoben, nur Testversion, keine Rechnung betroffen):** ✅ Gerät öffnet einen Bereich zum ersten Mal und wird neu geladen, bevor der Server geantwortet hat (schlechtes Netz): Seine Voreinstellungen galten danach als
Daten des Betriebs. Folge im Test: Schalter „Fressmengen-Auswertung“ bei den Bullen auf zwei Geräten verschieden oder wieder an, angelegter Stall „Maststall“ durch den Stand des zweiten Geräts ersetzt. Dazu: Backup, in dem die Schalter fehlen
(sie stehen nur im Betrieb, wenn sie jemand geändert hat), schaltete Fressmenge, Regen und Hitze aus. Jetzt merkt sich das Gerät, was wirklich eingetragen wurde (`fressmengeFrueh`); fehlende Schalter stehen wie am Anfang. Test `erster-abgleich.js`.
Das war auch der offene Punkt vom 27.12. („Hauptschalter im Bullen-Bereich einmal kurz verschieden auf zwei Geräten“).
**Kleineres aus der Gegenprüfung (behoben):** ✅ Tierzahl und Zielgewicht der Restmischung an Regen-/Hitzetagen, Kasten bei „zusammen mischen“ nach dem Übernehmen, Leeren eines von Hand festgelegten Stalls, große Schrift auf schmalen Handys.
**Bleibt so, nur gemeldet:** „Zusammen mischen“ bei Regen, wenn Gruppe 2 wegen nasser Silage weniger Wasser bräuchte, als in der Grundmischung schon ist: 3 bis 4 kg Wasser zu viel auf 2,6 bis 5,8 t. War vorher genauso, der Kasten nennt den echten Wert.
Ändern zwei Geräte denselben Wert in schneller Folge, stand in der Datenbank einmal in 14 Runden noch der alte Wert, obwohl beide Geräte den richtigen zeigten. Ursache offen.

**Alte und neue App gleichzeitig:** Tippt ein altes Gerät im selben Augenblick (oder ohne Netz) in derselben Karte, kann seine Eingabe verloren
gehen – seltener als heute mit zwei alten Geräten, vorbei, sobald alle neu geladen haben. Löschen alt und neu denselben Eintrag, bucht das Lager doppelt zurück.
Derselbe **History-Eintrag** wird auf zwei Geräten gleichzeitig berichtigt → es gilt eine Fassung, ohne Hinweis. Geht die Uhr eines Geräts
falsch vor, kann seine Eingabe eine spätere von einem Gerät ohne Netz schlagen (mit Hinweis dort).

**R27 (02.01.2027, behoben, nur Testversion, keine Rechnung betroffen):** ✅ Bullen-Bereich: „Endmast“ galt von sich aus als Mischung mit Resten, obwohl die Karte Restmischung dort ausgeblendet ist. Die Auswertung blieb deshalb für immer bei „sammelt noch Werte (noch kein Rest eingetragen)“. Jetzt ist dort von sich aus keine Mischung „mit Resten“; einschalten mit dem Schalter je Mischung. Test `viele-reste.js`.

**R28 (02.01.2027, behoben, nur Anzeige, nur Testversion):** ✅ Einrichtung › Ställe auf schmalen Handys im Bullen-Bereich: Der Stallname stand Buchstabe für Buchstabe untereinander. Jetzt steht er in einer eigenen Zeile. Außerdem zeigten Färsen, Trockensteher und Kälber in der Auswertung „Milch möglich“; jetzt stehen dort die Futterkosten je Tier.
