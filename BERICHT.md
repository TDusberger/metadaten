# Bericht: Metadaten entfernen (metadaten.dusberger.com)

Stand: 01.12.2026 · `npm run build` grün · `npm test` grün (Exit-Code 0, **281 bestanden, 0 fehlgeschlagen**, ca. 48 s)

## Nachtrag (01.12.2026): Ortswarnung, EXIF-Zuordnung, lesbare Werte, Fußzeile

Weiterhin nichts committet und nichts deployt.

**1. Aufnahmeort wird nur einmal gemeldet.**
- In der Gruppe „Ort“ steht genau ein Hinweis „Aufnahmeort ist in der Datei gespeichert“, sobald
  irgendeine Ortsquelle vorhanden ist (EXIF-GPS, XMP, IPTC, PNG-/WebP-EXIF). Darunter stehen die
  Einzelzeilen ohne wiederholte Überschrift.
- XMP und IPTC sind keine eigenen Ort-Kästen mehr. Sie stehen als „Zusatzangaben (XMP)“ bzw.
  „Zusatzangaben (IPTC)“ mit ihrer Inhaltsliste in der Gruppe **„Weitere eingebettete Angaben“** (so
  heißt die frühere Gruppe „Weitere“ jetzt in allen Formaten). Enthalten sie Ortsangaben, steht in
  der Zeile ein Ort-Symbol und „enthält Ortsangaben“.
- **Auslegung, bitte prüfen:** Vorausgewählt ist überall „Entfernen“. Wörtlich genommen wäre die
  Warnung also anfangs nie zu sehen. Umgesetzt ist deshalb: Der Satz steht immer genau einmal da.
  Stehen alle Ortsquellen auf „Entfernen“, ist er ein ruhiger Hinweis („– wird beim Bereinigen
  entfernt.“). Steht eine Quelle auf „Behalten“, wird er zur orange hervorgehobenen Warnung
  („– wird behalten: Zusatzangaben (IPTC).“). Erst wenn alle wieder auf „Entfernen“ stehen,
  verschwindet die Hervorhebung. Im Ergebnis erscheint zusätzlich „Aufnahmeort ist weiterhin
  gespeichert (behalten: …)“. Soll der Hinweis bei „alles entfernen“ ganz fehlen, ist das eine
  Zeile in `ortHinweis()` in `src/main.ts`.

**2. Neuer Text** bei XMP, IPTC und PDF-XMP: „Diese Angaben lassen sich nur gemeinsam entfernen oder
behalten.“ (statt „Wird als Ganzes entfernt oder behalten.“).

**3. Identifizierende EXIF-Felder stehen einzeln in ihrer Gruppe**, nie im Sammelposten. Geprüft
gegen EXIF 2.32 und 3.0 (CIPA DC-008), TIFF/EP und DNG:

| Zeile | Gruppe | EXIF-Felder (Tag) |
|---|---|---|
| Urheber (Fotograf) | Personen | Artist (0x013B) |
| Autor (Windows-Eigenschaft) | Personen | XPAuthor (0x9C9D) |
| Besitzer der Kamera | Personen | CameraOwnerName/OwnerName (0xA430) |
| Fotograf (EXIF 3.0) | Personen | Photographer (0xA437) |
| Bildbearbeiter (Person) | Personen | ImageEditor (0xA438) |
| **Seriennummer der Kamera** ⚠ | Zeit und Gerät | BodySerialNumber (0xA431), DNG CameraSerialNumber (0xC62F) |
| **Seriennummer des Objektivs** ⚠ | Zeit und Gerät | LensSerialNumber (0xA435) |
| Objektiv | Zeit und Gerät | LensMake (0xA433), LensModel (0xA434), LensSpecification (0xA432) |
| Eindeutige Bildkennung | Zeit und Gerät | ImageUniqueID (0xA420) |
| Zeitzone („Lässt auf die Region schließen.“) | Zeit und Gerät | OffsetTime, OffsetTimeOriginal, OffsetTimeDigitized (0x9010–0x9012), TIFF/EP TimeZoneOffset (0x882A) |
| Bildnummer (Zähler der Kamera) | Zeit und Gerät | ImageNumber (0x9211) |
| Kamera | Zeit und Gerät | Make, Model, DNG UniqueCameraModel, LocalizedCameraModel |
| Kamera-Firmware | Zeit und Gerät | CameraFirmware (0xA439, EXIF 3.0) |
| Software | Zeit und Gerät | Software, ProcessingSoftware, EXIF-3.0-Bearbeitungsprogramme (0xA43A–0xA43C) |
| Computername („Enthält oft den Namen einer Person oder Firma.“) | Zeit und Gerät | HostComputer (0x013C) |
| Herstellerdaten (MakerNote) | Zeit und Gerät | MakerNote (0x927C), mit Hersteller und Größe |
| Bildtitel, Dokumentname, Bewertung | Weitere eingebettete Angaben | ImageTitle (0xA436), DocumentName (0x010D), Rating (0x4746/0x4749) |
| Zusatzangaben im EXIF (XMP/IPTC) | Weitere eingebettete Angaben | XMP (0x02BC), IPTC-NAA (0x83BB), Photoshop (0x8649) im TIFF-Kopf |

- Seriennummern sind gelb hervorgehoben: „Ordnet das Foto eindeutig einem Gerät zu.“
- Im XMP-Block werden jetzt auch identifizierende Felder angezeigt: Seriennummern und Besitzer
  (`exifEX:`/`aux:`), Objektiv, Bildkennung, Dokument- und Fassungskennungen (`xmpMM:`) sowie
  Kontaktdaten (E-Mail, Telefon, Adresse). Ein XMP-Block mit Seriennummer bekommt dieselbe Warnung.
  Er bleibt aber ein Block, der nur gemeinsam entfernt oder behalten werden kann.
- **Nicht im Einzelnen gelesen:** die Seriennummern **in** der MakerNote (z. B. Canon, Nikon, Sony,
  Apple, Samsung). Jedes Herstellerformat ist anders. Die MakerNote ist deshalb eine eigene Zeile mit
  dem Hinweis „Kann Seriennummern und weitere Gerätedaten enthalten.“ und wird standardmäßig ganz
  entfernt.
- Unbekannte EXIF-Felder landen nicht mehr im Sammelposten, sondern sichtbar unter „Sonstige
  EXIF-Angaben“, mit Tag-Nummer und Wert.

**4. Werte statt Anzahl.**
- „Aufnahmeeinstellungen“ enthält nur noch rein technische Werte, die wichtigsten zuerst und in
  deutscher Schreibweise: „1/120 s · f/1,8 · ISO 100 · 4,3 mm · Blitz aus · Weißabgleich
  automatisch“. Bei mehr als 6 Werten folgt „+ N weitere“. Ausgeklappt stehen alle Werte mit
  Klartextnamen (Belichtungszeit, Belichtungsmessung: Mehrfeld, EXIF-Version: 2.32 …).
  Belichtungskorrektur und Helligkeit stehen in „EV“. Das Kürzel kennen die meisten von der Kamera.
  „LW“ (Lichtwert) ist weniger geläufig.
- Dieselbe Regel gilt für alle Zeilen, die vorher nur gezählt haben:
  - „Sonstige EXIF-Angaben“
  - bei PDFs „Weitere XMP-Metadaten“: Ort und Inhalt, z. B. „Seite 1: Software: …“
  - bei PDFs „Programmdaten“: z. B. „Seite 1: Illustrator (zuletzt geändert 01.02.2021, 12:00)“
  - der EXIF-Block von PNG und WebP
  - die vorher gekürzten Listen von XMP und IPTC
- Größenangaben bleiben, denn dort gibt es keinen lesbaren Inhalt: Vorschaubild („Verkleinerte Kopie
  des Fotos, 2 KB“), angehängte Daten, Farbprofile.

**5. Fußzeile als dunkelblaues Band** (#1F2A5C, im Dunkelmodus wie die Kopfleiste).
- Links stehen das Schloss-Symbol und „Verarbeitung lokal im Browser – keine Übertragung, kein
  Tracking.“, darunter der Link „Lizenzen“. Die Liste dahinter ist unverändert.
- Rechts stehen „Impressum“ und „Datenschutz“ auf einer Linie mit der ersten Zeile; unter 600 px
  stehen sie untereinander.
- Der graue Streifen ist weg. Das Band reicht unter der festen Leiste weiter, und zwar genau um
  deren Höhe. Die Höhe misst `main.ts` per `ResizeObserver`, gesetzt wird sie als CSS-Variable über
  CSSOM, also ohne Inline-Stil im HTML und CSP-tauglich. Am Seitenende liegt die Fußzeile damit
  vollständig über der Leiste.
- Fokusrahmen orange, Kontrast zum Blau mindestens 3:1. Texte und Links sind weiß bzw. hellblau auf
  Blau, über 4,5:1.

**Tests:** Kern 129, Oberfläche 107; neu bzw. angepasst sind unter anderem:
- genau eine Ortswarnung bei GPS + XMP + IPTC, die Warnung reagiert auf die Umschalter
- Testfoto mit Kamera- und Objektiv-Seriennummer, Besitzer, ImageUniqueID, OffsetTime,
  LensMake/LensModel/LensSpecification und HostComputer: jedes Feld einzeln in der richtigen
  Gruppe, nach Entfernen in keinem Byte mehr
- nur eine Seriennummer behalten → nur sie bleibt
- Sammelposten mit 12 Werten, „+ 6 weitere“, Aufklappen und Zuklappen mit Fokus
- kein Posten in irgendeinem Format zeigt nur eine Anzahl
- Schreibweisen (1/120 s, 2,5 s, f/1,8, Blitz …)
- Fußzeile: Band über die volle Breite, Inhalt in Seitenbreite, Links absolut mit neuem Tab,
  sichtbarer Fokus; am Seitenende vollständig über der festen Leiste und bis zum Fensterrand, bei
  375 und 1280 px, hell und dunkel, in allen drei Zuständen
- neue Screenshots `*-ende-*`, `befund-geraet-*`, `befund-einstellungen-*`

**Echtes Handyfoto:** nicht verwendet. Ich habe bewusst nicht in privaten Bildordnern gesucht. Für
Stichproben gibt es den Ordner `tests/echt/` (in `.gitignore`). Liegen dort anonymisierte JPEG-,
PNG- oder WebP-Dateien, prüft `npm test` zusätzlich: Alle erkannten identifizierenden Werte
(Besitzer, Seriennummern, Objektiv, Bildkennung, Computer, Kamera) sind nach dem Entfernen in keinem
Byte mehr vorhanden, die Aufnahmeeinstellungen sind lesbar und die JPEG-Bilddaten byte-gleich. Ohne
Dateien wird die Prüfung übersprungen.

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

`npm test`: **281 bestanden, 0 fehlgeschlagen**, Exit-Code 0 (Stand nach dem Nachtrag oben).

| Gruppe | Läuft über | Ergebnis |
|---|---|---|
| vercel.json – Build, Header, Cache | Node, `@vercel/routing-utils` | 13 / 0 |
| Kern: Format-Module | Node, unabhängige Leser | 129 / 0 |
| Oberfläche | Edge headless, Testserver mit Headern aus `vercel.json` | 107 / 0 |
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
- XMP und IPTC lassen sich nur gemeinsam entfernen oder behalten (Inhalte werden aber einzeln angezeigt).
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
   Werkzeug live geht: anonymisiert in `tests/echt/` legen, `npm test` prüft sie mit (siehe Nachtrag).
8. Die Änderungen sind **nicht committet** (Repository nur angelegt).
