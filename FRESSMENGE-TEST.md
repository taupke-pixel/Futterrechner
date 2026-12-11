# Paket Fressmengen – Stand der Testversion

Test-Adresse: https://taupke-pixel.github.io/futterrechner-test/  (Zweig `fressmenge-test`)
Die normale App (https://taupke-pixel.github.io/Futterrechner/) ist **unverändert**.

## So arbeitet die Testversion
- **Spiegel:** zeigt live deine echten Futterrechner-Daten, kann daran aber **nichts ändern** (Sperre im Code, Test `tests/testversion.js`).
  Eingetragen wird weiter in der normalen App.
- Eigene Geräte-Anmeldung, eigener Gerätespeicher – stört die normale App nicht.
- **Tablet ansehen** (seit 04.12.): im Spiegel unter Fressmenge „Stand vom Tablet ansehen“ – das Gerät zeigt genau den Stand, den das Tablet
  (eigene Kopie) nach `test/{betriebId}/kopie` hochlädt, aktualisiert sich (höchstens etwa einmal je Minute), nichts änderbar, lädt nichts hoch,
  gleicht keine Fressmenge-Einstellungen ab. „Zurück zum Spiegel“ in der gelben Leiste (Test `tests/testversion-tablet.js`). Keine Regeländerung nötig.
- Regel-Ergänzung für den Bereich `test/` ist seit **19.11.2026 live** im echten Projekt (Fritz' OK).
- Seit 03.12. werden die Fressmengen-Einstellungen (`fmCfg`: Einrichtung, Erweitert, Futterwerte, Futtergruppen, Gelerntes, Antworten)
  **betriebsweit abgeglichen**: `test/{betriebId}/daten/fressmengeTestversion` (Testversion) bzw. `test/{betriebId}/daten/fressmenge`
  (normale App, getrennt). Je Teil gewinnt der neuere Stand (Test `tests/fm-einstellungen-sync.js`).
  Nur im Gerät bleibt `rationStand`. `tagesZuschlag` und `restNass` werden seit 04.12. in der normalen App betriebsweit abgeglichen (Zurücksetzen erst nach Serverstand); in der Testversion bleiben sie im Gerät.

## Aktueller Stand (05.12.2026)
- Gefressen je Kuh und Tag an den Herdenmanager zurück (11.12., Wunsch Fritz): nach dem Holen der Stallzahlen schreibt die App höchstens alle
  15 Minuten `fmFressmengeSenden` → Herdenmanager-Projekt `test/{bid}/{schlüssel}/fressmenge` { stand, tage: { Datum: { Platz: [kg FM, kg TM|null, Tiere] } } }
  (letzte 31 Tage, je Stall/Bucht der Futtergruppe; Gruppen mit Resten aus `fmReihe`, ohne Reste aus `fmOhneReihe`; Ausreißer/ausgelassene Tage nicht).
  Nur Anzeige im Herdenmanager (Zahlen → Milchleistung je Stall), keine Rechnung im Futterrechner geändert, „Tablet ansehen“ sendet nichts.
  Schreiben erlaubt die Regel im Herdenmanager-Testprojekt (nur mit Kopplungscode). Test `tests/fressmenge-hm-zurueck.js`.
- Futtermittel von Hand eintragen wie im Berater-PDF (TS, NEL, XP, nXP …); Futtermittel umbenennen.
- Bei mehreren Einträgen zu einem Futter gilt der **neueste**; TS-Änderung fragt vor dem Umrechnen.
- Kasten „Ohne Nährwerte“ zeigt Futter ohne Werte; bei genau einem ähnlichen Futter wird nachgefragt.
- Obergrenzen für Fressmenge und Rest-Zuschlag; kleine Änderungen starten die Wartezeit nicht neu.
- Restmischung mit eigener Ration (`data.restRation`, seit 02.12.), Karte heißt bei eingeschalteter Fressmenge „Restmischung“.
- Rest-Vorschlag (seit 04.12.): beruht auf dem **neuesten Tag mit eingetragenem Rest** (auf 24 Std. umgerechnet), nicht auf einem Mittelwert; älter als 3 Tage → kein Vorschlag. „Vergessen“ zählt nicht mehr, sobald der Rest nachgetragen ist (Test `tests/fressmenge-vortag.js`).
- Karte „Restmischung“ (seit 04.12., mit Fressmenge) wie die anderen Karten: oben „Tiere“ (Zahl aus dem Herdenmanager), darunter die Rest-Felder,
  unten „Gesamt … kg“ mit kilo + Speichern (Gesamt mit kilo antippen = Zielgewicht; das Feld „Ziel“ oben entfällt). Keine Zeile „Aus den Ställen“ mehr;
  nur wenn mehr/weniger empfohlen wird (Futterzeiten), wie bei den Kühen „Herdenmanager: 30 Tiere + 9 % [übernehmen]“.
- Gruppe 2 bei „zusammen“ (seit 04.12.) wie Stall 1: grüne Abladen-Zeilen antippen → „Kühe Gruppe 2: anders geladen? Waage eintragen“ →
  wirklich geladenes Gewicht. Gilt heute bis zum Speichern von Gruppe 2 (`data.kuehe2.zus2Echt`, geht mit den Futterdaten an alle Geräte);
  der Eintrag bekommt diese Menge (Futter/Lager im selben Verhältnis), mehr als geplant zählt wie bei Stall 1 als „mehr“. Je Stall
  „anders abgeladen“ (Strohstall) geht auch nach dem Speichern von Stall 1. Im Spiegel nicht änderbar (Test `tests/fressmenge-waage2.js`).
  Das kurzzeitige „± zu viel / zu wenig geladen“ je Zutat ist wieder entfernt (alte `ladeKorr`-Daten werden weggeräumt).
- Zeile „Reste weggeworfen? [Tag nicht werten]“ an der Restmischung entfernt (04.12.): kein Rest = leergefressen (Fritz).
- Karte „Kühe + Gruppe 2“: die kleinen grünen Hinweistexte („Waage zeigte …“, „… gespeichert um …“, „gleich lange …“) sind weg (04.12.), die Rechnung bleibt.
  Leisten und Abladen-Zeilen zeigen die wirklich geladene Menge: gespeichert → Menge aus der History, sonst eingetragene Waage, sonst geplant
  (nur Anzeige; an Regen-Tagen mit übernommenem Zuschlag bleibt die Rechner-Menge). Einzelkarten: „Gesamt“ nach dem Speichern = gespeicherte Menge.
- Chip an der Tierzahl seit 05.12. (alle Karten mit Herdenmanager, Einzel- und zusammen-Karten, auch Gruppen ohne Reste und Restmischung):
  im Normalfall **nichts** (im Feld steht schon Herdenmanager × (1 + Zuschlag)). Vorschlag → nur die Änderung „▲ 2 % mehr – übernehmen“ /
  „▼ 3 % weniger – übernehmen“; neue Herdenmanager-Zahl → „Herdenmanager: 38 Kühe – übernehmen“; beides → „▲ Herdenmanager: 38 Kühe, 2 % mehr – übernehmen“.
  Zeile „Aus den Ställen … kg“, Plaketten „+2 seit gestern“/„+x kg heute“ und der Futterzeiten-Kasten „💡 Futter reichte …“ im Rechner entfallen.
  Spiegel: Chip sichtbar, gesperrt. Bilder `node tests/bild-chip.js nachher` (auch `-hm` mit neuer Herdenmanager-Zahl).
- Rest-Vorschlag rechnet seit 05.12. „immer 4 % über“: neuer Zuschlag = jetziger + (Mitte Zielbereich 3–5 % = 4 − Rest vom Vortag), 1 Nachkommastelle,
  nicht unter 0 %, nicht über „Rest-Zuschlag höchstens“ (dann „erst Ration prüfen“). Beispiele: 4 % / Rest 2 % → 6 %; 1 % / 2,1 % → 2,9 %. Im Zielbereich kein Vorschlag.
  Der feste Schritt „Vorlage erhöhen/senken um“ ist aus „Erweitert“ entfernt (alter gespeicherter Wert wird ignoriert), ohne Erklärzeile.
- Rest-Vorschlag im Rechner nicht mehr doppelt (05.12.): statt Chip + gelbem Kasten nur EIN hervorgehobener Chip
  „▲ Herdenmanager: 37 + 4 % Zuschlag – übernehmen“ (neuer Zuschlag, ▲ mehr / ▼ weniger); antippen = Zuschlag + Tierzahl wie früher.
  Ohne Vorschlag Chip wie bisher mit dem aktuellen Zuschlag. „% Rest“ heißt jetzt „% Zuschlag“ (auch Restmischung „+ 9 % Zuschlag“).
  „– erst Ration prüfen“ steht rot direkt am Chip. Spiegel/Tablet ansehen: Chip sichtbar, gesperrt. Begründung („Rest vom …“) nur im Reiter
  „Fressmenge“ (Test `tests/fressmenge-chip.js`, Bilder `node tests/bild-chip.js`).
- Karte „Restmischung“ merkt sich das Zuklappen; „Für Berater“ unter Erweitert heißt jetzt „Feineinstellungen Rechnung“.
- Datenschutzerklärung (nur Testversion, 05.12.): `datenschutz.html` Fassung **Datenschutz-2026-12-09** – neu 3.7 Fressmengen-Auswertung,
  3.8 Herdenmanager (nur lesen: Stallzahlen + MLP-Summen je Stall), 3.9 Wetter/Standort, 3.10 Berater-PDF (nur im Gerät gelesen), 3.11 Testversion
  (Testkopie, Fehlerprotokoll), 4.4 Open-Meteo, 4.5 Chart.js/pdf.js (cdnjs), Speicherdauer (Protokoll/Korrekturen 365 Tage). `DATENSCHUTZ_FASSUNG`
  in index.html ebenfalls auf 2026-12-05 (gilt nur für neue Zugangsanfragen; bestehende Geräte müssen nicht neu zustimmen).
  Offen: Platzhalter „[bitte prüfen]“ (Open-Meteo Anbieter/Server, Rechenzentrum Herdenmanager-Projekt, Löschung Testkopie), rechtliche Prüfung.
  Live gilt weiter Datenschutz-2026-10-06 (main, CLAUDE.md).
- Karte „Restmischung“ (08.12., Fehler Fritz): „Gesamt“ mit kilo nur antippen und wieder verlassen ändert nichts mehr (vorher stieg die Menge
  jedes Mal um das Wasser aus dem Rest der Kühe, weil die angezeigte Waagen-Menge als neues Zielgewicht genommen wurde). Die eingegebene Zahl
  ist jetzt genau das, was „Gesamt“ danach zeigt (Zielgewicht = Eingabe − was aus dem Rest obendrauf kommt). Feld „Tiere“ passt zur Menge:
  mit Zielgewicht Ziel ÷ Ration je Tier (eine Nachkommastelle), die Herdenmanager-Zahl steht dann klein daneben („(Herdenmanager: 46)“);
  ohne Zielgewicht weiter die Herdenmanager-Zahl. Tiere eingeben → Zielgewicht = Tiere × Ration (Test `tests/fressmenge-restkilo.js`).
- Standard-Fressmengen (08.12., Freigabe Fritz, Richtwerte nach LfL/DLG): Bulle 12–18 Mon. 9,0 (vorher 7,0), ab 18 Mon. 10,0 (7,5), Jungrind
  12–18 Mon. 8,0 (7,0), 18–24 Mon. 9,5 (9,0), Kalb 120–179 Tage 3,5 (4,0); kleine Kälber weniger: 30–59 Tage 0,4 (0,6), 60–89 Tage 0,8 (1,3),
  neue Klasse 90–119 Tage 2,0. Die Gesamtmenge je Gruppe springt nicht: der Lernfaktor wird einmal umgerechnet (Merker `std` am Lernfaktor,
  geht mit an die anderen Geräte; eigene Werte aus „Erweitert“ bleiben und zählen mit; Spiegel speichert nichts). Nur die Verteilung auf die Ställe ändert sich.
- Menge je Stall von Hand (08.12.): Fressmenge → ⚙ Einrichtung → Futtergruppe (ohne Reste) aufklappen → je Stall/Bucht Feld „kg am Tag“
  (leer = Schätzung der App, steht grau im Feld). Gemerkt je Tier (`fmCfg.stallHand`, betriebsweit abgeglichen): geht mit der Tierzahl mit,
  „mehr/weniger“ wirkt prozentual auch darauf; die anderen Ställe behalten ihre Schätzung, die Gruppensumme ändert sich entsprechend.
  Lädt die Karte mehr/weniger als die Schätzung, bekommen diese Ställe trotzdem genau ihre Menge. Spiegel: Feld gesperrt.
  Bild `node tests/bild-einst-stall-kg.js` (Test `tests/fressmenge-richtwerte.js`).
- Leerer Name in den gemerkten Umbenennungen (`data.kuehe2.zusNamen`, entstand, wenn das Namensfeld beim Tippen kurz leer war) wird nicht
  mehr gemerkt und beim Laden/Speichern entfernt – sonst lehnt Firestore in der normalen App das Speichern der Rationen ab.
- Auswertung der Restmischung („gefüttert“, je Tier, Diagramm): zählt neu geladen + mitverfütterte Kuh-Reste (seit 02.12.); gespeichert
  (History, Lager) bleibt nur das Zugeladene.
- Chip bei Kuhgruppen mit Resten (10.12., Wunsch Fritz): nur noch der Rest-Vorschlag „▼ 2,8 % weniger – übernehmen“; Feld ≠ Herdenmanager × Zuschlag
  allein zeigt nichts mehr. Herdenmanager-Teil nur, wenn sich die Herdenmanager-Zahl seit dem letzten Abstimmen geändert hat
  („Herdenmanager: 2 Kühe mehr – übernehmen“ = neue Zahl × (1 + Zuschlag); beides: „▼ Herdenmanager: 1 Kuh mehr, 2,8 % weniger – übernehmen“).
  Gemerkt als `hmBasis` in der Futtergruppe (`fmCfg.gruppen`, geht an alle Geräte). Tiere von Hand eingetragen → gilt als neuer
  Zuschlag (Tiere ÷ Herdenmanager − 1, 0 … 50 %; z. B. 55 Kühe, 62,9 → 14,4 %), die Auswertung wartet dann auf den nächsten Rest
  (Test `tests/fressmenge-chip-rest.js`). Gruppen ohne Reste unverändert. (Eingabe von Hand seit „Echte Tierzahl + %“ geändert, siehe nächster Punkt.)
- Echte Tierzahl + „± %“ (10.12., Wunsch Fritz, alle Karten mit Futtergruppe und Herdenmanager-Zahl, auch neue Gruppen): im Feld „Tiere“ steht die
  echte Tierzahl (z. B. 37), daneben klein grau „+8 %“ / „+14,4 %“ / „−15 %“. Gerechnet wird unverändert mit der Tierzahl inkl. % (data[k].anz,
  Restmischung Zielgewicht) – Mengen, History und Vergleichstest gleich. Kühe mit Resten: % = Rest-Zuschlag; ohne Reste: % aus der Tierzahl
  (gemerkt als `prozent` in der Futtergruppe); Restmischung: Zielgewicht ÷ (echte Zahl × Ration je Tier ohne Wetter-Zuschlag).
  Tierzahl eintippen = neue echte Zahl (`hmBasis`), % bleibt. „%“ antippen = % ändern (Reste: Zuschlag 0 … 50; ohne Reste: Lernfaktor im selben
  Verhältnis). kilo-Gesamt/Zielgewicht → % folgt. Ohne Reste: Chip „Herdenmanager: 2 Tiere mehr – übernehmen“ statt „· 312 kg“; „Ab jetzt so“,
  Lernfrage, Futterzeiten und die Startwert-Frage ziehen die Karte gleich mit. Spiegel: nur anzeigen. Ohne Gruppe/Fressmenge aus: wie bisher
  (Test `tests/fressmenge-tierzahl-prozent.js`).
- Alle prüfenden Tests auf einmal: `cd tests; npm run alle` (`tests/alle.js`).
- Sicherheitscheck S1–S12 behoben (09.12., Liste und Status in `SICHERHEITSCHECK.md`, Test `tests/fressmenge-sicherheit.js`): pdf.js mit
  `isEvalSupported:false`, Prüfsummen für pdf.js/Chart.js, Maskierung (`fmEsc`/`fmJs`), Prüfung von Herdenmanager-Daten und geteilten
  Einstellungen (falsche Art → bleibt der Gerätestand), Zahlen-/Zeitprüfung, Rückfrage beim Backup. Rechnungen unverändert.

## Fertig (in der Testversion)
| Punkt | Was |
|---|---|
| 16b | Timer: Knöpfe −1/−5/−10 Min |
| 1 | Hauptschalter „Fressmengen-Auswertung“ in den Einstellungen; bei AN eigener Reiter „Fressmenge“; Unterschalter |
| 2 | „Erweitert“: alle Grenzwerte mit Standard, Prüfung der Eingaben, „Standard wiederherstellen“ |
| 3 | Futtergruppen: Stallzahlen aus dem Herdenmanager (nur lesen, Kopplungscode), Ställe/Buchten zuordnen, „Nicht zugeordnet“, „nicht füttern“, Reiter orange bei offenem Stall |
| 9/10 (Teil) | Rechner: Tierzahl aus dem Herdenmanager an der Karte (antippen = übernehmen, Plakette „+2 seit letzter Mischung“), grüne Zeilen „▼ Stall abladen bis … kg“ |
| 11 (Teil) | Reste aus den bestehenden Feldern der Restmischung werden mit Tag gemerkt (solange die Testversion offen ist) |
| 12 (Teil) | Wetter von Open-Meteo (Höchsttemperatur, Luftfeuchte, Regen; 92 Tage + Vorhersage), Hitzetag nach THI |
| 13 | Restquote, Ampel/Empfehlung (seit 05.12. Zuschlag + (4 − Rest Vortag), vorher ±3 %) (seit 04.12. nach dem Vortag statt gleitendem Mittel), Leergefressen, Ausreißer, Regen/Hitze zählen in der Lernphase nicht, Hitze angesagt → nicht erhöhen |
| 16 | Reiter „Fressmenge“: je Kuhgruppe Zeile mit Haken/Empfehlung; antippen → Verlauf (Diagramm Reste/Temperatur/Regen, Gefressen je Tier, Liste, 7/30/90 Tage) |
| 15 (Teil) | Fragen (einmal, Fenster von unten): „Heute etwas anders?“ bei Ausreißer; „Normale Bullenration heute – Kühe leergefressen?“; nach 2 Tagen „Keine Reste eingetragen – leergefressen oder vergessen?“. Frühwarnung bei Fressmengen-Einbruch (mit „erledigt“). Reiter färbt sich bei offener Frage/Meldung |
| 4/5 | Berater-PDF (GS agri) einlesen: zwei Leseverfahren, Gegenprobe Summen/Kennziffern, „Mischung …“-Zeile gegen Grundration geprüft, komplette Ration für Stall 2 (Rest + Zugabe), Vorschau mit änderbaren Namen/Art, Komponenten mit TS/Nährstoffen/Preis; Test mit Fritz’ echtem PDF (privat, nicht im Repo) |
| 6 | Hinweise zur Ration (nur Auffälligkeiten: TS, RNB, Ca, P, Na, Energie/nXP für die MLP-Leistung); eigene Variante + Vergleich (Milch aus Energie, Futter je Kuh/je kg Milch, Milchgeld − Futter); „Diese nehmen“ nur normale App |
| 7 | Rationswechsel über __ Tage auf Basis TM (Tag x von y, Dauer ändern, pausieren, abschließen, abbrechen); normale App schreibt die Tagesration einmal je Tag, Testversion zeigt nur an |
| 13 (Ergänzung) | Auswertung in kg TM, Milch aus Energie mit Fett/Eiweiß aus der MLP (Herdenmanager), drei Zahlen (Milch möglich/MLP, Milchgeld − Futter, Reste Vormonat €), Milchpreis-Frage bei neuer MLP |
| 15 (Ergänzung) | MLP-Check nur bei Auffälligkeit (frische Kühe Eiweiß < 3,1 % / FEQ > 1,5 als „x von y“, Harnstoff, Energie knapp) und „Ration neu rechnen“ nach Wartezeit (Fressmenge weicht vom Ansatz ab / Energie ausgeschöpft); Grenzen in „Erweitert“ |
| 9/10/14 | Gruppen ohne Reste: Standard-Fressmengen je Tierklasse (Art, Alter, tragend/Tage bis Kalbung; Holstein/Fleckvieh; Tabelle in „Erweitert“ änderbar), Startwert-Frage „Wie viel kg lädst du hier heute ungefähr ab?“, Menge im Rechner übernehmen (Restmischung: Zielgewicht), Abladen nach Bedarf, „Anders abgeladen?“ mit [Nur heute]/[Ab jetzt so], Lernfrage bei wiederholten Korrekturen, „Wie gerechnet?“, „Menge neu festlegen“, Stand des Lernens |
| 12 (Ergänzung) | Lernen Regen/Hitze: Phase A „lernt noch (x von 15 …)“ → Phase B „gelernt“ (eindeutiger Unterschied); an Regen-/Hitzetagen Zeile „Regen 7,5 mm · Silagen +x % [heute aus]“ / „Hitze · Mischung −x % (max. Erweitert)“ – Testversion nur Anzeige; Wochenend-Effekt (auffällige Montage zählen nicht, Meldung); Ausreißer nur unter normalen Tagen |
| 0 | Beispieldaten (30 Tage) ein-/ausblenden, „Testdaten zurücksetzen“ |

## Noch offen
- Getrennte Lernfaktoren je Tierart innerhalb einer Gruppe (Punkt 14, braucht viele Tage mit wechselnder Zusammensetzung).
- Regen-/Hitze-Korrektur wird in der normalen App ohne Hinweis in die Rechner-Mengen eingerechnet – erst nach Fritz’ OK zur Übernahme (ändert angezeigte Mengen im Rechner).
- „Übernehmen“ der Empfehlung ist in der Testversion gesperrt (Spiegel) – geht erst in der normalen App.

## Für Fritz zu tun
1. Tablet: Testversion neu laden → Reiter „Fressmenge“ → „⚙ Einrichtung“ → Kopplungscode eintragen → „Verbinden“.
2. Futtergruppen anlegen und Ställe zuordnen; Rest als „nicht füttern“ abhaken.
3. ~~Regel-Ergänzung `test/`~~ erledigt – seit 19.11.2026 live (Fritz' OK).
4. ~~Berater-PDF schicken~~ erledigt (14.11.) – in der Testversion „📄 Neue Ration hochladen“ ausprobieren.
