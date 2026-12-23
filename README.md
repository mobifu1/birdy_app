# 🐦 Birdy – Mobile Vogelzähl-App (iPhone PWA)

Sprachgesteuertes Feld-Notizbuch für das Apple iPhone zum schnellen Zählen, Kartieren und Teilen von Vogelbeobachtungen auf Spaziergängen – **100 % lokale Datenhaltung auf dem Gerät, 0 € laufende Kosten, inkl. aller 340 Vogel-Icons**.

---

## 1. Auf dem iPhone installieren (kostenlos über HTTPS)

Damit Safari auf dem iPhone Zugriff auf **Mikrofon**, **GPS** und den **Offline-Speicher (Service Worker)** freigibt, wird der Projektordner einmalig über eine kostenlose `https://`-Adresse bereitgestellt. Alle gezählten Spaziergänge bleiben ausschließlich lokal auf deinem iPhone (`IndexedDB`).

### Schnellster Weg A: Netlify Drop / Cloudflare Pages (ohne Git, ca. 1 Minute)
1. Öffne [app.netlify.com/drop](https://app.netlify.com/drop) (oder Cloudflare Pages → *Direct Upload*).
2. Ziehe diesen gesamten Ordner `Birdy_App` per Drag & Drop in das Browserfenster.
3. Du erhältst sofort eine feste `https://...`-Adresse.

### Alternativer Weg B: GitHub Pages
1. Lade den Inhalt von `Birdy_App` in ein GitHub-Repository hoch (die Datei `.nojekyll` liegt bereits bereit).
2. Aktiviere unter **Settings → Pages** die Veröffentlichung vom `main`-Branch.

### Installation auf dem iPhone
1. Öffne deine `https://...`-Adresse im **Safari-Browser** auf dem iPhone.
2. Tippe unten in der Mitte auf das **Teilen-Symbol** (Quadrat mit Pfeil nach oben).
3. Wähle **„Zum Home-Bildschirm“** → **„Hinzufügen“**.
4. Beim ersten Start speichert Birdy automatisch die App und alle **340 Vogel-Icons** offline auf deinem iPhone.

---

## 2. Lokal unter Windows testen

Doppelklicke auf `start_local_server.bat` (oder starte `python tools/serve.py`).  
Die App öffnet sich sofort unter `http://localhost:8080`.

Über **„Importieren“** auf der Startseite kannst du zum Ausprobieren direkt die Beispiel-Tour `examples/beispiel_spaziergang.birdy.json` einlesen und Liste, Arten-Summen sowie die Karte mit Vogel-Pins testen.

---

## 3. Projektstruktur

* `index.html` – App-Shell mit iPhone-Homescreen-Konfiguration
* `manifest.webmanifest` – PWA-Manifest (Standalone-Vollbild, Hochformat)
* `sw.js` – Offline-Service-Worker (App-Shell, Batch-Caching aller 340 Icons & Kartenkacheln)
* `css/styles.css` – Kontrastreiches Outdoor-Design für Einhandbedienung (Tag- & Nachtmodus)
* `bird_icons/` – 340 lokale Vogel-Icons (PNG)
* `data/birds_catalog.js` & `data/birds_catalog.json` – 328 Vogelarten inkl. Mehrzahlformen, Synonymen & Kölner Phonetik
* `js/db.js` – Echtzeit-Speicherung in `IndexedDB` (mit `localStorage`-Spiegelung)
* `js/gps.js` – GPS-Vorwärmung beim App-Start & automatische Koordinaten-Nachschärfung
* `js/speech-parser.js` – Deutscher Kurzphrasen-, Zahlwort- & Phonetik-Parser + Web Speech API
* `js/map-view.js` – Interaktive Touch-Karte mit runden Vogel-Foto-Pins, Anzahl-Badges & Pin-Auffächerung
* `js/export-import.js` – `.birdy.json`-Export/Import, 1-Klick-WhatsApp-Link (`#import=...`), eBird-Record-CSV-Export (inkl. Doppel-Export-Schutz), Textbericht, Excel-CSV & Gesamt-Backup
* `tools/build_bird_catalog.py` – Generator zum Aktualisieren des Artenkatalogs bei Änderungen an `dictionary.json` oder `bird_icons/`
