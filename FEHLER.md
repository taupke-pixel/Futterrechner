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
