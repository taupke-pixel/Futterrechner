# Sicherheitscheck Testversion (Paket Fressmengen) – 09.12.2026

Geprüft: Zweig `fressmenge-test` gegen `main` (index.html, firestore.rules, datenschutz.html, Repo).
Nur gelesen, nichts geändert. Regeltest `tests/regeln.test.js`: 42/42 grün.

## In Ordnung
- Betriebe sind sauber getrennt; entfernte Geräte verlieren sofort den Zugriff.
- Testversion schreibt nur unter `test/{betrieb}/…`, echte Daten nur lesend (Schreibsperre 366–390).
- Kein `eval`, keine gefährlichen Adress-Parameter (nur `?testversion=1` auf localhost).
- Alle Internet-Abfragen über https, keine geheimen Schlüssel im Code (Firebase-Web-Schlüssel sind öffentlich gedacht).
- Keine Passwörter/privaten Dateien im Repo; `tests/privat`, `tests/.tmp`, Android-Schlüssel sind ausgeschlossen.
- Datenschutzerklärung (Fassung 2026-12-05) nennt Open-Meteo, Herdenmanager, cdnjs, pdf.js, Chart.js.

## Vor der Übernahme ins Original beheben
| Nr | Wichtig | Was | Stelle |
|----|---------|-----|--------|
| S1 | hoch | pdf.js 3.11.174 hat bekannte Lücke (CVE-2024-4367): manipulierte PDF kann Code ausführen. Auf ≥ 4.2.67 oder `isEvalSupported:false`, dazu `integrity` für pdf.js/Chart.js | 7022–7032, 6504 |
| S2 | mittel | Kennungen aus dem Herdenmanager (`p.id`, `anzahl`) ungeprüft in HTML/`onclick` | 6081, 6113–6131, 8520 |
| S3 | mittel | `fmEsc` schützt `'` und `\` nicht; Futtername mit `\'` bricht `onclick` auf | 6072, 7460 |
| S4 | niedrig-mittel | Kennungen aus geteilten Einstellungen (`g.id`, `x.id`, `f.schluessel`) ungeprüft in `onclick` | 6746, 6764, 7701, 7964, 8012, 8414 |
| S5 | niedrig | Futter-/Gruppennamen teils ohne Maskierung (schon in `main` so) | 5331, 5423–5461, 8142 |
| S6 | mittel | Ein falscher geteilter Wert (falscher Typ) lässt den Rechner auf allen Geräten abstürzen; Zusätze in `buildCalc` ohne `try/catch` | 8250, 5694 |
| S7 | mittel-niedrig | Einstellungs-Dokument wächst (`antworten` nie gekürzt) → irgendwann 1-MiB-Grenze, Speichern scheitert still | 5662, 5767 |
| S8 | niedrig-mittel | Zahlenprüfung: `Infinity`/riesige Werte gehen durch; „Ab jetzt so“ mit 0 setzt Lernfaktor dauerhaft 0 | 7935–7941, 8335, 8382 |
| S9 | niedrig | Zeitstempel der Abgleichung nicht geprüft (Zukunftswerte) | Sync |
| S10 | niedrig | `__proto__` in Herdenmanager-Antwort | ~5937 |
| S11 | niedrig | Kopie-Teile 700 000 Zeichen können mit Umlauten > 1 MiB werden | 9109 |
| S12 | mittel | Backup-Einspielen ersetzt jetzt auch die Fressmengen-Einstellungen aller Geräte ohne Rückfrage | 8708 |

## Umbau für das Original
1. Speicherort `test/{b}/daten/fressmenge` → `betriebe/{b}/daten/fressmenge` (5775) + einmalige Übernahme.
2. Neue Regel (nur ergänzend, bestehende bleiben):
```
match /betriebe/{betriebId}/daten/fressmenge {
  allow create, update: if istGeraet(betriebId)
    && request.resource.data.keys().hasOnly(['teile', 'zeiten', 'umfang', 'geaendert', 'von'])
    && request.resource.data.teile is map  && request.resource.data.teile.size()  <= 200
    && request.resource.data.zeiten is map && request.resource.data.zeiten.size() <= 200
    && (!('umfang' in request.resource.data) || request.resource.data.umfang is number)
    && request.resource.data.geaendert == request.time
    && request.resource.data.von == request.auth.uid;
  allow delete: if false;
}
```
3. Herdenmanager-Ziel `herdenmanager-test` → echtes Projekt (5928).
4. Testteile entfernen: Testversion-Start/Banner (8–44), Schreibsperre (366–390), Tablet-Ansicht/eigene Kopie (393–520+),
   Fehlerprotokoll/Kopie-Hochladen (9091–9142, lädt ganzen lokalen Speicher hoch), `an:istTestversion` (5595),
   `FM_GERAET_TEILE` (5615), alle `fmNurAnsehen()`-Zweige. Regel `test/…` danach entfernen oder einschränken.

## Datenschutz – offen
- 3.7 sagt „Reste, Tierzahlen, Wetter nur auf dem Gerät“ – `tagesZuschlag`/`restNass` werden aber im Betrieb geteilt → Text anpassen.
- Platzhalter „[bitte prüfen]“ (Rechenzentrum Herdenmanager, Open-Meteo) ausfüllen.
- Löschung der Testkopie nach Testphase von Hand nötig.
- **Frage:** Open-Meteo kostenlos nur für nicht-gewerbliche Nutzung → klären, Bezahlplan oder anderer Dienst (z. B. DWD/Bright Sky).
- Herdenmanager ohne Anmeldung lesbar – Schutz hängt am Kopplungscode und den Regeln im Herdenmanager-Projekt (nicht geprüft).
- Rechtliche Prüfung steht weiter aus; AGB prüfen, ob neue Dienste erwähnt werden müssen.
- Echte Betriebs-ID steht in CLAUDE.md (öffentliches Repo) – geringes Risiko.
