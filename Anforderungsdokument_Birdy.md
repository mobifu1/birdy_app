# Anforderungsdokument: Mobile Vogelzähl-App „Birdy“

**Stand:** 21.12.2026  
**Zielplattform:** Apple iPhone (iOS)  
**Status:** Konzept & Anforderungsspezifikation (v1.0)

---

## 1. Projektvision & Zielsetzung

**„Birdy“** ist eine bewusst einfach gehaltene iPhone-App, mit der unterwegs auf Spaziergängen beobachtete Vögel schnell per Spracheingabe gezählt und dokumentiert werden können. Statt komplizierter Menüs oder automatischer Dauer-Audioüberwachung dient die App als **digitales, sprachgesteuertes Feld-Notizbuch**:

* Jeder Spaziergang wird als eigene Liste mit **Name, Datum, Anfangszeit und Endzeit** gespeichert.
* Einzelne Beobachtungen werden per Knopfdruck eingesprochen (z. B. *„10 Graugänse gesehen“* oder *„einen Kleiber“*) und automatisch mit **Zeitstempel, GPS-Koordinaten und passendem Vogel-Icon** versehen.
* Am Ende bietet die App eine übersichtliche **Auswertung als Liste und auf einer interaktiven Karte**.
* Fertige Spaziergänge lassen sich **exportieren und von anderen Birdy-Nutzern vollständig wieder importieren**.

> **Hinweis (Bewusste Abgrenzung für Version 1.0):** Keine permanente Mikrofon-Überwachung im Hintergrund, kein eigenes System-Aktivierungswort bei gesperrtem Bildschirm, keine automatische KI-Vogelstimmen-Erkennung und kein Zwang zu Benutzerkonten oder kostenpflichtigen Cloud-Servern.

---

## 2. Wiederverwendung bestehender Projektdaten

Aus dem bestehenden Projekt `Birds_AI_Sound_Classifier` können zwei zentrale Bausteine direkt übernommen werden:

| Ressource | Quelle im bestehenden Projekt | Umfang | Nutzung in „Birdy“ |
| :--- | :--- | :--- | :--- |
| **Vogel-Icons** | `static/bird_icons/` | 340 PNG-Dateien (gesamt ca. 8,4 MB), benannt nach deutschem Artnamen (`Kleiber.png`, `Graugans.png`) | Darstellung in der Eintragsliste, in der Arten-Zusammenfassung sowie als runde Foto-Pins auf der Karte. Direkt in der App gebündelt (kein Mitversenden von Bildern beim Export nötig). |
| **Arten-Wörterbuch** | `dictionary.json` | Heimische Vogelarten mit deutschem Artnamen (`translation`), Zeitraum (`aufenthalt`) und Status (`status`) | Basisliste aller erkennbaren Vogelarten für die Spracherkennung; wird für Birdy um Mehrzahlformen (*Graugans → Graugänse*) und Klangähnlichkeiten ergänzt. |

---

## 3. Bedienkonzept & Kern-Ablauf

Der Ablauf im Feld ist auf minimale Interaktion und Einhandbedienung ausgelegt:

1. **Startseite („Meine Spaziergänge“):** Übersicht aller bisherigen Touren; Tipp auf *„+ Neuer Spaziergang“* legt eine neue Tour mit Name, Datum und automatischer Anfangszeit an.
2. **Unterwegs bereitmachen:** iPhone entsperren und Birdy-App öffnen (GPS-Ortung wärmt im Hintergrund sofort auf).
3. **Aufnahme starten:** Großes Mikrofon-Icon antippen.
4. **Einsprechen:** Beobachtung sprechen (z. B. *„10 Graugänse gesehen“* oder *„einen Kleiber“*).
5. **Automatische Speicherung:** Die App zerlegt den Satz in Anzahl + Vogelart + Status, ergänzt Uhrzeit, GPS-Standort und Vogel-Icon und speichert den Eintrag sofort.
6. **Abschluss & Austausch:** Tipp auf *„Spaziergang beenden“* setzt die Endzeit. Danach stehen Listenansicht, Arten-Summen, Karte mit Vogel-Pins sowie Export/Versand bereit.

---

## 4. Funktionale Anforderungen

### FR-1: Verwaltung von Spaziergängen (Listen)
* **FR-1.1 Übersicht:** Die Startseite zeigt alle gespeicherten Spaziergänge chronologisch sortiert (neueste zuerst) mit Name, Datum, Start-/Endzeit, Anzahl verschiedener Arten und Gesamtzahl gezählter Vögel.
* **FR-1.2 Starten:** Beim Anlegen eines neuen Spaziergangs vergibt der Nutzer einen Namen (mit vorbelegtem Vorschlag, z. B. *„Spaziergang am 21.12.2026“*). **Datum** und **Anfangszeit** werden automatisch erfasst.
* **FR-1.3 Echtzeit-Sicherung:** Jeder neue Eintrag innerhalb eines laufenden Spaziergangs wird sofort lokal persistiert, sodass bei leerem Akku oder Schließen der App keine Daten verloren gehen.
* **FR-1.4 Beenden & Bearbeiten:** Beim Abschließen über *„Spaziergang beenden“* wird automatisch die **Endzeit** gesetzt. Name, Start- und Endzeit lassen sich nachträglich bearbeiten; ganze Spaziergänge können nach Rückfrage gelöscht werden.

### FR-2: Spracheingabe & Satz-Erkennung
* **FR-2.1 Mikrofon-Auslöser:** Im geöffneten Spaziergang befindet sich im unteren Daumenbereich ein großes, gut sichtbares Mikrofon-Icon. Ein Tipp startet die Spracheingabe; sie endet automatisch nach kurzer Sprechpause oder durch erneutes Antippen.
* **FR-2.2 Natürliche Kurzphrasen:** Die App akzeptiert freie Formulierungen (optional mit vorangestelltem *„Birdy“*):
  * *„Birdy, 10 Graugänse gesehen“* → `Anzahl: 10`, `Art: Graugans`, `Beobachtungstyp: gesehen`
  * *„einen Kleiber“* → `Anzahl: 1`, `Art: Kleiber`, `Beobachtungstyp: Standard`
  * *„zwei Rotkehlchen gehört“* → `Anzahl: 2`, `Art: Rotkehlchen`, `Beobachtungstyp: gehört`
* **FR-2.3 Zahlenerkennung:** Unterstützung von Ziffern (`10`, `25`), deutschen Zahlwörtern (*ein, eine, einen, zwei, drei … zwanzig …*) sowie ungefähren Angaben (*„ca. 15“* → `15`). Fehlt eine Zahl (*„Kleiber gesehen“*), gilt automatisch `Anzahl = 1`.
* **FR-2.4 Fehlertolerantes Vogel-Wörterbuch:**
  * Abgleich von Einzahl- und Mehrzahlformen gegen die Artenliste.
  * Phonetische / unscharfe Ähnlichkeitssuche (Fuzzy-Matching), um typische Spracherkennungsfehler abzufangen (z. B. *„Kleider“ / „Klaiber“ → „Kleiber“*, *„graue Gänse“ → „Graugans“*, *„Fitness“ → „Fitis“*).
  * Bei unsicherer Zuordnung zeigt die App die 2–3 ähnlichsten Vogelarten mit Icon zur 1-Tipp-Auswahl an.
  * Der ursprünglich verstandene Rohtext wird intern am Eintrag mitgespeichert.
* **FR-2.5 Schnellkorrektur & Manuelle Eingabe:**
  * Nach jeder Spracheingabe erscheint eine deutliche Bestätigungskarte mit Vogel-Icon, Art, Anzahl und Uhrzeit inkl. Möglichkeit zum sofortigen Löschen (`Rückgängig`), Anpassen der Zahl (`+`/`-`) oder Ändern der Art.
  * Als Rückfalllösung (z. B. bei starkem Wind oder Funkloch) lassen sich Art und Anzahl auch manuell über eine Such-/Auswahlliste eintragen.

### FR-3: Zeitstempel & GPS-Ortung
* **FR-3.1 Zeitstempel:** Jeder Eintrag erhält automatisch die exakte Uhrzeit der Erfassung.
* **FR-3.2 GPS-Erfassung:** Jeder Eintrag speichert Breitengrad (`lat`), Längengrad (`lon`) und die GPS-Genauigkeit in Metern.
* **FR-3.3 GPS-Vorwärmung:** Bereits beim Öffnen der App wird die Ortung aktiviert, damit im Moment des Einsprechens sofort ein präziser Satelliten-Standort vorliegt. Trifft wenige Sekunden nach dem Sprechen ein deutlich genauerer GPS-Wert ein, aktualisiert die App die Koordinate des gerade erstellten Eintrags automatisch.
* **FR-3.4 Fehlertoleranz ohne GPS:** Ist kein GPS-Signal verfügbar, wird der Eintrag trotzdem mit Zeitstempel gespeichert (ohne Karten-Pin).

### FR-4: Übersicht, Auswertung & Kartendarstellung
* **FR-4.1 Chronologische Eintragsliste:** Alle Beobachtungen eines Spaziergangs mit Vogel-Icon, Artname, Anzahl, Typ (*gesehen/gehört*) und Uhrzeit. Einzelne Einträge können bearbeitet oder gelöscht werden.
* **FR-4.2 Arten-Zusammenfassung:** Umschaltbare Summenansicht, gruppiert nach Vogelart (z. B. *Graugans: 18 Individuen in 2 Einträgen*), inklusive Kopfstatistik: **Gesamtzahl verschiedener Arten** und **Gesamtzahl gezählter Vögel**.
* **FR-4.3 Kartenansicht:**
  * Darstellung aller Einträge eines Spaziergangs auf einer zoombaren Karte, automatisch zentriert auf das Spaziergangsgebiet.
  * Jeder Fundort wird als Pin mit dem **jeweiligen Vogel-Icon** und einem Zahlen-Badge (Anzahl) dargestellt.
  * Antippen eines Pins öffnet ein Infofenster mit Vogel-Icon, Artname, Anzahl, Status und Uhrzeit.

### FR-5: Export, Versand & Import zwischen Nutzern
* **FR-5.1 App-kompatibler Spaziergangs-Export:** Jeder Spaziergang kann über das iOS-Teilen-Menü (WhatsApp, E-Mail, AirDrop, iMessage, Dateien) exportiert werden.
* **FR-5.2 Import durch andere Birdy-Nutzer:**
  * Ein anderer Nutzer kann den empfangenen Spaziergang in seine Birdy-App importieren.
  * Nach dem Import steht der Spaziergang mit Original-Name, Datum, Anfangs-/Endzeit, allen Einträgen, Vogel-Icons und Karten-Pins vollständig zur Verfügung (optional mit Kennzeichnung *„Importiert“*).
  * Über eine eindeutige Spaziergangs-ID (`UUID`) erkennt die App Duplikate und verhindert versehentliches doppeltes Importieren.
* **FR-5.3 Lesbarer Versand (für Empfänger ohne App):** Zusätzliche Option, den Spaziergang als lesbare Text-Zusammenfassung oder CSV-Tabelle (für Excel) zu teilen.
* **FR-5.4 Gesamt-Backup:** Möglichkeit, alle gespeicherten Spaziergänge auf einmal als Backup-Datei zu sichern und wiederherzustellen.

---

## 5. Datenmodell & Austauschformat

Da alle Vogel-Icons lokal in der App vorhanden sind, ist eine Export-Datei extrem schlank (typischerweise **2 bis 8 KB** pro Spaziergang) und kommt ohne Bilddaten im Anhang aus.

```json
{
  "format": "birdy-walk",
  "version": 1,
  "walk": {
    "id": "a7c9e120-54b2-4e8a-9c11-08f3d2a1b400",
    "name": "Morgenrunde am Stausee",
    "date": "2026-12-21",
    "start_time": "2026-12-21T08:30:12+01:00",
    "end_time": "2026-12-21T10:05:44+01:00",
    "entries": [
      {
        "id": "e1",
        "timestamp": "2026-12-21T08:40:31+01:00",
        "species_de": "Graugans",
        "icon": "Graugans.png",
        "count": 10,
        "observation_type": "gesehen",
        "lat": 51.51424,
        "lon": 7.46842,
        "accuracy_m": 6.5,
        "raw_transcript": "Birdy 10 Graugänse gesehen"
      },
      {
        "id": "e2",
        "timestamp": "2026-12-21T08:44:10+01:00",
        "species_de": "Kleiber",
        "icon": "Kleiber.png",
        "count": 1,
        "observation_type": "unbestimmt",
        "lat": 51.51589,
        "lon": 7.47015,
        "accuracy_m": 4.8,
        "raw_transcript": "Birdy einen Kleiber"
      }
    ]
  }
}
```

---

## 6. Nicht-funktionale Anforderungen (Qualität & Bedienung)

1. **Outdoor-Tauglichkeit:** Kontrastreiche Oberfläche (gut ablesbar bei Tageslicht/Sonne), große Touch-Flächen (für kalte Hände), konsequente Einhandbedienung im Hochformat.
2. **Privatsphäre & Null-Server-Kosten:** Sämtliche Daten liegen lokal auf dem iPhone des Nutzers. Für Betrieb und Austausch wird kein eigener Backend-Server mit Datenbank benötigt.
3. **Schnelle Startzeit:** Vom Antippen des App-Icons bis zur Aufnahmebereitschaft sollten weniger als 1–2 Sekunden vergehen.

---

## 7. Technische Umsetzungsoptionen (Architektur-Entscheidung)

Für die Umsetzung auf dem iPhone stehen zwei Wege zur Wahl, die alle oben genannten Anforderungen erfüllen:

| Kriterium | Option A: Installierbare Web-App (PWA) | Option B: Native iPhone-App (Swift / SwiftUI) |
| :--- | :--- | :--- |
| **Entwicklung auf Windows** | **Direkt möglich** (kein Mac erforderlich) | Erfordert einen Mac mit Xcode (oder Cloud-Build) |
| **Laufende Apple-Kosten** | **0 €** (Installation über Safari *„Zum Home-Bildschirm“*) | **99 €/Jahr** (Apple Developer Account für dauerhafte Nutzung / TestFlight) |
| **Spracherkennung im Feld** | Web Speech API (sehr gut bei Mobilfunkempfang; im kompletten Funkloch nur manuelle Auswahl) | Apple `SFSpeechRecognizer` mit eigenem Vogel-Vokabular (**100 % offline im Flugmodus**) |
| **Austausch (Export/Import)** | Datei-Export/Import (`.birdy.json`) **plus** 1-Klick-Import per komprimiertem WhatsApp-/Mail-Link (`#import=...`) | Eigener Dateityp (`.birdy`): Antippen des Anhangs in WhatsApp/Mail öffnet direkt Birdy |
| **Offline-Icons & Speicherung** | Alle 340 Icons per Service Worker lokal gecacht; Listen in `IndexedDB` | Fest im App-Bundle; Listen in `SwiftData` / `SQLite` (inkl. iPhone-Backup) |

> **Empfehlung:** Eine Umsetzung als **Option A (PWA)** eignet sich ideal, um die gesamte Logik (340 Icons, deutsches Vogel-Sprachwörterbuch, GPS, Karte und Export/Import) sofort von Windows aus auf echten iPhones im Feld zu testen. Das JSON-Datenformat bleibt zu 100 % kompatibel, falls später zusätzlich eine native iOS-App gewünscht ist.
