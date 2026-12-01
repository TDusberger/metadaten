# Bericht: Metadaten entfernen (metadaten.dusberger.com)

Stand: 01.12.2026 · `npm run build` grün · `npm test` grün (Exit-Code 0, **222 bestanden, 0 fehlgeschlagen**, ca. 45 s)

Es wurde **nichts deployt und nichts committet** (nur `git init`). pdf-zu-bild und dusberger-com
wurden nur gelesen. Übernommen (kopiert) sind die Schriften samt OFL-Texten und die Favicons aus
dusberger-com.

## Lehren aus den Vorbildern, angewandt

- **CSP nur `'self'`, ohne Ausnahmen.** Keine Inline-Skripte oder -Stile, keine `style`-Attribute,
  keine `data:`-URLs (`assetsInlineLimit: 0`). Das prüft `scripts/check-build.mjs` bei jedem Build.
  Gegenüber pdf-zu-bild ist die CSP **strenger**: `connect-src 'none'`, `worker-src 'none'`,
  `manifest-src 'none'`. Die Seite kann damit technisch nichts senden, auch nicht an den eigenen
  Server.
- **Header-Tests über `@vercel/routing-utils`** und ein Testserver, der `vercel.json` wie Vercel
  anwendet. `/` hat eine eigene Cache-Regel (Lehre aus pdf-zu-bild: Das Muster mit optionaler Gruppe
  erfasst `/` nicht). Es gibt keinen `Content-Type` in `vercel.json`.
- **Prüfung über drei Wege:** Ereignis `securitypolicyviolation`, Konsolenmeldungen und Skriptfehler.
- **Kontrast hell und dunkel** wie in dusberger-com gemessen, alle sichtbaren Texte und Symbole.
- **Fußzeilen-Links absolut** auf `https://www.dusberger.com/impressum/` und `/datenschutz/`. Sie
  öffnen in einem neuen Tab, damit geladene Dateien nicht verloren gehen.

## Was gebaut wurde

- **Ein Fenster, drei Zustände:**
  - **Leer:** große Ablagefläche (Ziehen im ganzen Fenster), Format-Etiketten, „Ihre Dateien verlassen
    den Rechner nicht.“
  - **Befund:** je Datei eine Karte mit Typsymbol, Name, Größe und Status (orange, grün oder grau).
    Die Fundstellen sind nach Bedeutung gruppiert und verständlich benannt. GPS und andere
    Ortsangaben sind deutlich hervorgehoben („Aufnahmeort ist in der Datei gespeichert“). Ab 4
    Dateien sind die Karten zugeklappt, oben steht eine Zusammenfassung („3 Fotos mit Aufnahmeort“,
    „3 Dateien mit Kommentaren“ …).
  - **Ergebnis:** Die bereinigte Datei wird erneut eingelesen. Die Karte zeigt „Entfernt: X ·
    Ersetzt: … · Von Ihnen gesetzt: … · Behalten: …“. Was wider Erwarten noch drinsteht, erscheint
    als „Bitte prüfen“. Downloads gibt es je Datei („-bereinigt“) und „Alle als ZIP“.
- **Feste Leiste unten** mit der Hauptaktion „Alle bereinigen (N Dateien)“, danach „Alle als ZIP
  herunterladen“. Dazu „Auswahl ändern“ (zurück, die Auswahl bleibt) und „Neu beginnen“.
- **Umschalter je Fundstelle:**
  - Grundsätzlich: Entfernen (vorausgewählt) · Behalten · Ändern.
  - „Ändern“ gibt es nur bei Autor, zuletzt bearbeitet von, Firma, Titel, Betreff, Stichwörtern,
    Kommentar-Namen und Urheber/Copyright; bei Fotos nur Urheber und Copyright. Ort, Datum, Gerät,
    Software und Bearbeitungszeit haben kein „Ändern“.
  - „Für alle Dateien übernehmen“ setzt den Wert auch in Dateien, denen das Feld fehlt. Dort steht
    dann „Wird neu gesetzt“ mit der Möglichkeit „Nicht setzen“.
- **Inhalte im gelben Feld:**
  - Kommentare: Anzahl und Autoren, Schalter „Kommentare entfernen“ (aus).
  - Nachverfolgte Änderungen: Sie werden nicht angenommen, dazu die vorgegebene Warnung.
  - PDF: Hinweis, dass Kommentare und Formularfelder erhalten bleiben.
- **Formate:** siehe README, Tabelle „Formate und Regeln“. Die Erkennung läuft über den Dateiinhalt,
  nicht über die Endung.
- **Eingehaltene Grundsätze:** Original wird nie verändert. Keine externen Ressourcen, kein Tracking,
  keine Cookies und kein Speicher im Browser (getestet). Mobil voll bedienbar (Ziele ≥ 44 px gemessen).

**Abweichungen von der Vorgabe, bewusst:**

1. **Kommentar-Namen haben kein „Behalten“.** Die Vorgabe sagt „Autorennamen werden immer ersetzt“.
   Der Umschalter zeigt deshalb „Ersetzen · Ändern“.
2. **persons (Excel) und authors (PowerPoint) werden nur mit den Kommentaren entfernt.** Bleiben die
   Kommentare, werden diese Teile anonymisiert: Name ersetzt, E-Mail-Kennung entfernt. Die
   Kommentare verweisen auf diese Einträge; ein Entfernen führt zur Reparaturmeldung in Office.
   Word-`people.xml` wird immer entfernt.
3. **Zeitstempel von Kommentaren und Änderungen bleiben** (Begründung unter „Grenzen“).

## Testergebnisse

`npm test`: **222 bestanden, 0 fehlgeschlagen**, Exit-Code 0.

| Gruppe | Läuft über | Ergebnis |
|---|---|---|
| vercel.json – Build, Header, Cache | Node, `@vercel/routing-utils` | 13 / 0 |
| Kern: Format-Module | Node, unabhängige Leser | 101 / 0 |
| Oberfläche | Edge headless, Testserver mit Headern aus `vercel.json` | 76 / 0 |
| Office per COM | Word, Excel, PowerPoint (unsichtbar, schreibgeschützt, Makros aus) | 32 / 0 |

**Was die Tests nachweisen:**

- **Entfernen:**
  - Alle Testwerte (je Format 4 bis 24) kommen in keinem Byte der Ausgabe vor.
  - Durchsucht werden die Datei selbst, jeder entpackte ZIP-Teil, jeder entpackte PDF-Stream und
    entpackte PNG-Texte, jeweils in UTF-8, Latin-1, UTF-16 LE/BE und Hex.
  - Gegenprobe: Alle Werte sind im Original auffindbar.
  - Beim PDF gilt das auch für den Autor eines **früheren Speichervorgangs**, der im Original noch als
    totes Objekt steht.
- **Behalten:** Firma und Titel (Word), Kamera und GPS (Foto), Titel (PDF), Autor (PNG) stehen
  unverändert drin, alles andere ist weg. Die Zusammenfassung nennt genau diese Felder.
- **Ändern:**
  - Der neue Wert steht drin, der alte nirgends: Autor, Firma (mit `&` korrekt maskiert),
    Kommentar-Namen samt Initialen und dem „Name:“-Präfix im Excel-Kommentartext, Urheber und
    Copyright im JPEG (EXIF neu aufgebaut), PDF-Autor.
  - Neu setzen funktioniert auch ohne vorhandenes Feld: JPEG ohne EXIF; PowerPoint ohne `core.xml`,
    die dann samt Beziehung und Content-Type angelegt wird.
- **„Für alle Dateien übernehmen“** in der Oberfläche:
  - Der Autor aus Word wirkt auf Excel, PowerPoint und PDF („in 3 weiteren Dateien“).
  - Der Urheber aus dem Foto wirkt auf das JPEG ohne Metadaten („in 1 weiterer Datei“). PNG und WebP
    haben kein solches Feld und bleiben unberührt.
  - Die heruntergeladenen Dateien enthalten die Werte.
- **Kein „Ändern“** bei GPS, Aufnahme- und Änderungsdatum, Kamera, Software, Bearbeitungszeit und
  Vorlage. Das ist im Kern für alle Formate geprüft und in der Oberfläche an den Bedienelementen.
- **Gültigkeit der Ausgaben:**
  - **Office:** 28 Dateien öffnen ohne Fehler: Originale, Oberflächen-Ausgaben, alle sechs Varianten
    (docx, dotx, xlsx, xlsm, pptx, potx), jeweils mit Kommentaren behalten, entfernt und geändert.
    Kommentarzahl, Änderungszahl, Autoren („Autor“ bzw. eigener Name) und sichtbarer Text stimmen.
  - **Gegenproben:** Kaputte Word-, PowerPoint- und Excel-Dateien werden als Fehler erkannt. Eine
    bloß schemawidrige Excel-Datei repariert Excel still; sie fällt über die verlorenen Kommentare
    auf. Deshalb vergleicht der Test Inhalte, statt sich nur auf „öffnet“ zu verlassen.
  - **JPEG:** Bilddaten-Segmente byte-gleich zum Original. Ausrichtung 6 bleibt, auch wenn alles
    entfernt wird (minimaler EXIF-Block von unter 64 Byte). Edge stellt das bereinigte Foto wie das
    Original gedreht dar (240 × 320).
  - **PNG/WebP:** Bilddaten byte-gleich, Ausrichtung erhalten.
  - **PDF:** lädt, 1 Seite, Anmerkung und Formularfeld vorhanden, kein „pdf-lib“ als Erzeuger.
- **Sicherheit:**
  - 0 CSP-Verstöße, 0 externe Anfragen, 0 Konsolenfehler oder -warnungen.
  - Der Server sah nur `GET` auf `/`, `/assets/…` und `/favicon.svg`: kein Upload, keine 404.
  - pdf-lib wird erst bei einer PDF geladen.
- **Darstellung bei 375 und 1280 px, hell und dunkel**, je in den Zuständen leer, Befund und Ergebnis:
  - kein waagerechter Überlauf, alle Bedienelemente ≥ 44 × 44 px
  - schwächster Textkontrast hell 5,62:1, dunkel 6,65:1; Symbole ≥ 3:1
  - Screenshots unter `tests/.tmp/screenshots` (16 Bilder), durchgesehen.

**Zusätzlich einmalig geprüft, nicht Teil von `npm test`:**

- Word, Excel und PowerPoint haben die Testdateien selbst neu gespeichert. So entstehen echte
  Office-Dateien mit 16 bis 20 Teilen, inklusive des Benutzernamens dieses Rechners als „zuletzt
  bearbeitet von“.
- Nach dem Bereinigen ist kein Testwert und **nicht der von Office eingetragene Name** mehr in der
  Datei.
- Alle 6 Ergebnisse (je Kommentare behalten bzw. entfernt) öffnen fehlerfrei in Office.

## Grenzen

Ausführlich im README, Abschnitt „Grenzen“. Kurz:

- Sichtbarer Inhalt bleibt unverändert: Namen im Text, Kopf- und Fußzeilen, ausgeblendete
  Blätter/Texte, PowerPoint-Notizen, Bilder in Office-Dateien mit ihren eigenen EXIF-Daten.
- Zeitstempel von Kommentaren und nachverfolgten Änderungen bleiben. Sie gehören zum Inhalt; sie zu
  ändern wäre eine Fälschung der Zeit.
- Nicht untersucht werden Makro-Code (Hinweis bei Makrodateien), Custom-XML-/SharePoint-Teile sowie
  bei PDFs eingebettete Dateien, Lesezeichen und Ebenen.
- XMP und IPTC werden nur als Ganzes entfernt oder behalten.
- MakerNote beim Behalten: Interne Verweise mancher Hersteller können nach dem EXIF-Neuaufbau nicht
  mehr stimmen.
- pdf-lib 1.17.1 ist seit 2021 ohne neue Version.

## Offene Punkte

1. **Office-Prozesse aus meinen Testläufen.** Auf diesem Rechner laufen noch **drei unsichtbare
   Word-Instanzen** ohne Fenster und ohne Dokument: PID 8752 (19:53), 40104 (20:06), 34748 (20:08).
   - Ursache: `Word.Quit(0)` scheitert in Windows PowerShell 5.1 mit einem Parameterfehler, den das
     Skript verschluckt hat. Das ist behoben (`Quit()`).
   - `tests/office.ps1` merkt sich jetzt die Prozess-ID der selbst gestarteten Instanz. Hängt sie
     doch, beendet das Skript nur diese. Nach einer beschädigten Datei startet es eine neue Instanz.
     Der letzte `npm test` hat keine Instanz hinterlassen.
   - Die drei alten Instanzen durfte ich nicht beenden; die Rechteprüfung hat das abgelehnt. Ein
     reguläres `Quit` über COM ist nicht möglich, weil sich Automatisierungsinstanzen nicht
     registrieren. Bitte im Task-Manager beenden oder mit
     `Stop-Process -Id 8752,40104,34748`. Vorher kurz prüfen, dass keine eigene Word-Arbeit offen ist.
   - Ungetestet ist noch der Weg „PowerPoint lief vorher nicht und wird vom Skript beendet“: Beim
     letzten Lauf lief bereits eine PowerPoint-Instanz aus einem früheren Lauf.
2. **Erst auf Vercel prüfbar:**
   - Header kommen wie übersetzt an (Prüfbefehle im README).
   - MIME-Typen (`.woff2`, `.ico`).
   - HTTPS-Weiterleitung und HSTS.
   - CDN-Cache beachtet `no-cache` für `/`.
3. **Einrichtung:** Vercel-Projekt, Domain `metadaten.dusberger.com`, CNAME. Bewusst nicht erledigt.
4. **Startseite dusberger-com:** Die Kachel „Metadaten entfernen“ steht dort noch als „bald“. Beim
   Umstellen auf „live“ läuft die Titelzeile laut Bericht dort im Zweierraster um 44 px über; der
   dortige Vorschlag (Etikett darf umbrechen) wäre vorher umzusetzen.
5. **Datenschutz:** Die Erklärung auf www.dusberger.com sollte die Subdomain und Vercel als Hoster
   abdecken. Rechtstexte wurden nicht verändert.
6. **`npm audit`:** 2 „high“ in `path-to-regexp` über `@vercel/routing-utils`. Die Bibliothek ist nur
   Testabhängigkeit und wird nicht ausgeliefert, wie in den anderen Projekten.
7. **Echte Fotos:** Die Tests nutzen selbst erzeugte Dateien. Stichproben mit Handyfotos (iPhone,
   Android mit Bewegtbild, Samsung-Trailer) und Kamera-JPEGs mit MakerNote wären sinnvoll, bevor das
   Werkzeug live geht.
8. Die Änderungen sind **nicht committet** (Repository nur angelegt).
