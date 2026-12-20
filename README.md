# Metadaten entfernen

Zum Ausprobieren: [metadaten.dusberger.com](https://metadaten.dusberger.com) – weitere Werkzeuge finden Sie auf [www.dusberger.com](https://www.dusberger.com).

Web-Werkzeug für **https://metadaten.dusberger.com**, Teil der Werkzeugsammlung auf www.dusberger.com.
Es findet versteckte Angaben in Office-Dateien, Fotos und PDFs (Autor, Firma, Aufnahmeort, Kamera,
Bearbeitungszeit …), zeigt sie verständlich an und entfernt sie. Wahlweise bleiben sie erhalten oder
werden auf einen eigenen Wert gesetzt.

**Alles läuft lokal im Browser.** Dateien werden nur gelesen, nichts wird übertragen. Es gibt kein
Tracking und keine Cookies. Die Originale bleiben unverändert, die bereinigten Dateien werden als
Download angeboten (Name mit „-bereinigt“, einzeln oder „Alle als ZIP“).

## Bedienung

1. **Leer:** Dateien auf die Fläche ziehen oder „Dateien auswählen“ (mehrere möglich).
2. **Befund:** Je Datei eine Karte mit Status. Orange heißt „N Angaben gefunden“, grün „Keine
   Metadaten gefunden“, grau „Format nicht unterstützt“. Aufgeklappt sind die Fundstellen nach
   Bedeutung gruppiert: Personen, Organisation, Ort, Zeit und Gerät, Weitere eingebettete Angaben.
   Ein Aufnahmeort wird genau einmal gemeldet (hervorgehoben, sobald eine Ortsquelle behalten wird).
   Seriennummern sind gelb markiert. Sammelposten nennen ihre Werte („1/120 s · f/1,8 · ISO 100 …“,
   ab 7 Werten „+ N weitere“ zum Aufklappen). Jede Zeile hat einen
   Umschalter **Entfernen** (vorausgewählt) · **Behalten** · **Ändern**. „Ändern“ gibt es nur bei
   Textfeldern, nie bei Ort, Zeit, Gerät oder Software. Ein geänderter Wert lässt sich mit „Für alle
   Dateien übernehmen“ auf alle Dateien anwenden, die das Feld haben oder haben können. Ab 4 Dateien
   sind die Karten zugeklappt, oben steht eine Zusammenfassung (z. B. „3 Fotos mit Aufnahmeort“).
3. **Ergebnis:** Nach „Alle bereinigen (N Dateien)“ wird jede bereinigte Datei erneut eingelesen. Die
   Karte zeigt dann ehrlich „Entfernt: X · Ersetzt: … · Von Ihnen gesetzt: … · Behalten: …“. Steht
   etwas noch drin, das weg sollte, erscheint „Bitte prüfen“.

Ohne jede Eingabe gilt: alles entfernen. Ein Klick genügt.

## Formate und Regeln

| Format | Was bearbeitet wird |
|---|---|
| **Word, Excel, PowerPoint** (.docx/.docm/.dotx/.dotm, .xlsx/.xlsm/.xltx/.xltm, .pptx/.pptm/.potx/.potm/.ppsx) | `docProps/core.xml` (Autor, zuletzt bearbeitet von, Titel, Betreff, Stichwörter, Kommentar, Kategorie, Status, Daten, Anzahl Speichervorgänge …), `app.xml` (Firma, Manager, Vorlage, Bearbeitungszeit, Software, Linkbasis; Statistik und Gliederung bleiben), `custom.xml` (eigene Eigenschaften), Vorschaubild. Word: verknüpfte Dokumentvorlage (Pfad). Excel: Speicherort beim letzten Speichern (`absPath`), Name beim Schreibschutz. |
| Kommentare (alle drei) | Anzahl und Autoren werden angezeigt. **Namen werden immer ersetzt**, standardmäßig durch „Autor“, über „Ändern“ anpassbar. Initialen werden angepasst, Konto-Kennungen (E-Mail) entfernt. Der Schalter „Kommentare entfernen“ entfernt alle Kommentarteile samt Beziehungen und Verweisen im Text (Word: Kommentarbereiche und -zeichen; Excel: Notizen, threaded comments, persons, Notiz-Zeichnung; PowerPoint: klassische und moderne Kommentare, `commentRel` in der Folie). |
| Nachverfolgte Änderungen (Word) | Werden **nicht** angenommen. Warnung: „In Word annehmen oder ablehnen, bevor Sie die Datei weitergeben“. Die Namen darin werden ersetzt. |
| people.xml / persons / authors | Word: `people.xml` wird entfernt (Word legt sie bei Bedarf neu an). Excel `persons` und PowerPoint `authors`/`commentAuthors`: werden mit den Kommentaren entfernt. Bleiben die Kommentare, werden die Einträge anonymisiert, weil die Kommentare auf sie verweisen. |
| **JPEG** | EXIF, XMP (auch erweitert), IPTC/Photoshop, Kommentar-Segmente, sonstige Hersteller-Segmente, Zusatzdaten hinter dem Bild. **Verlustfrei, ohne Neukodierung:** Alle Bilddaten-Segmente bleiben byte-gleich. Werden EXIF-Felder behalten oder geändert, wird der EXIF-Block korrekt neu aufgebaut. Die **Ausrichtung bleibt immer erhalten** (notfalls als minimaler EXIF-Block) und wird nicht angezeigt. „Ändern“ nur für Urheber (Artist) und Copyright. Farbprofil (ICC), JFIF und Adobe-Segment bleiben. |
| **PNG** | tEXt, iTXt, zTXt (auch XMP und „Raw profile“), eXIf, tIME, unbekannte Zusatz-Chunks: Entfernen oder Behalten. Bild- und Darstellungs-Chunks bleiben byte-gleich. Die Ausrichtung aus eXIf bleibt. |
| **WebP** | EXIF und XMP: Entfernen oder Behalten. VP8X-Kennzeichen und RIFF-Länge werden angepasst, die Ausrichtung bleibt. |
| **PDF** | Dokumentinfo (Autor, Titel, Betreff, Stichwörter, Ersteller, Erzeuger, Daten, eigene Einträge) und XMP des Dokuments; weitere XMP-Metadaten an Seiten/Bildern; Programmdaten (`PieceInfo`). Die Datei wird neu geschrieben, Objekte ohne Verweis (z. B. alte Dokumentinfo aus früheren Speichervorgängen) entfallen. **Kommentare und Formularfelder bleiben erhalten**, darauf weist die Oberfläche hin. „Ändern“ für Autor, Titel, Betreff, Stichwörter. |
| **Nicht unterstützt** | .doc/.xls/.ppt (mit Hinweis: im neuen Format speichern), HEIC/AVIF (Hinweis: als JPEG exportieren), .xlsb, verschlüsselte PDFs, alles andere: klare Meldung, keine Bearbeitung. |

Die Oberfläche weist darauf hin: **Sichtbarer Inhalt (z. B. Namen im Text) bleibt unverändert.**

## Grenzen

- **Sichtbarer Inhalt** wird nicht angefasst: Namen im Text, in Kopf- und Fußzeilen, Zellinhalte,
  Folientexte, ausgeblendete Tabellenblätter, ausgeblendeter Text, Notizen in PowerPoint, Inhalte von
  Kommentaren, eingebettete Objekte und Bilder in Office-Dateien (deren eigene EXIF-Daten bleiben).
- **Zeitstempel von Kommentaren und nachverfolgten Änderungen** (`w:date`, `dT`, `created`) bleiben.
  Sie gehören zum Inhalt; sie zu ändern wäre eine Fälschung der Zeit.
- **Makros** (VBA-Projekt) werden nicht untersucht. Bei Makrodateien erscheint ein Hinweis.
- **Custom XML / SharePoint-Daten** (`customXml/…`) bleiben, weil Inhaltssteuerelemente daran
  gebunden sein können.
- **JPEG MakerNote:** Beim Behalten wird sie unverändert übernommen. Hersteller mit absoluten Offsets
  in der MakerNote können nach dem EXIF-Neuaufbau falsche Verweise darin haben. Das Bild selbst ist
  davon nicht betroffen.
- **XMP und IPTC** lassen sich nur gemeinsam entfernen oder behalten, nicht feldweise. Wer Urheber/Copyright
  ändert und XMP behält, behält dort den alten Wert. Die Zusammenfassung zeigt „Behalten: …“.
- **PDF:** Kommentare (samt Autorennamen) und Formularfelder bleiben; eingebettete Dateien, Lesezeichen
  und Ebenen werden nicht untersucht. pdf-lib (1.17.1) wird seit 2021 nicht mehr weiterentwickelt.
- **Größe:** Dateien über 500 MB werden abgewiesen; alles wird im Arbeitsspeicher verarbeitet.

## Aufbau

```
index.html            Seitengerüst (Platzhalter für die Kopfleiste, drei Zustände, feste Aktionsleiste, Fußzeile)
src/main.ts           Oberfläche und Ablauf (ohne innerHTML für Nutzerdaten)
src/modell.ts         Befund, Fundstelle, Auswahl (Entfernen/Behalten/Ändern), Felder
src/zusammenfassung.ts  Vergleich vorher/nachher → „Entfernt · Ersetzt · Gesetzt · Behalten“
src/formate/          ooxml.ts, jpeg.ts, png.ts, webp.ts, pdf.ts, exif.ts (TIFF lesen/schreiben),
                      xmp.ts (XMP/IPTC), xml.ts, bytes.ts, index.ts (Erkennung am Inhalt)
src/icons.ts          Symbole (Inline-SVG)
src/style.css         Gestaltung wie www.dusberger.com (Petrol & Kupfer, Standard dunkel, hell über den Schalter,
                      Breite bis 1600 px), Schriften lokal (src/fonts); bindet src/gemeinsam/kopf/kopf.css ein
src/gemeinsam/kopf/   Gemeinsame Kopfleiste aller Seiten (Logo, „Werkzeuge ▾“, Über mich, Kontakt, Hell/Dunkel,
                      Vollbild-Menü unter 1000 px; mitlaufend; Knopf „Nach oben“, der über Leisten mit dem
                      Attribut data-kopf-unten sitzt – hier die Aktionsleiste). Kopie aus dusberger-com („npm run kopf-verteilen“) –
                      hier NICHT ändern; PRUEFSUMME.txt wird in npm test und im Build geprüft
public/farbschema.js  = src/gemeinsam/kopf/farbschema.js (byte-gleich): setzt die gespeicherte Wahl vor dem CSS
                      (kein Aufblitzen; eigene Datei wegen CSP); ohne Wahl gilt dunkel
vite.config.ts        Build; setzt Kopfleiste, Jahr, Symbole und Lizenztexte (aus node_modules) in index.html ein
scripts/check-build.mjs  Prüft dist/: keine externen Ressourcen, CSP-tauglich, pdf-lib nachgeladen
vercel.json           Header, CSP, Cache-Regeln
tests/                siehe unten
```

Bibliotheken: **fflate** (ZIP), **pdf-lib** (PDF; samt pako, @pdf-lib/standard-fonts,
@pdf-lib/upng, tslib). pdf-lib wird erst geladen, wenn eine PDF verarbeitet wird. Die Format-Module
nutzen keine Browser-APIs außer TextEncoder/TextDecoder und laufen deshalb auch in Node (Tests).

## Entwickeln und testen

```
npm install
npm run dev        # Entwicklungsserver (ohne die Header aus vercel.json)
npm run build      # tsc + vite build + Build-Prüfung → dist/
npm run preview    # dist/ mit den Headern aus vercel.json: http://127.0.0.1:4173/
npm test           # baut und führt alle Tests aus
```

`npm test` (Windows, Microsoft Edge und Microsoft Office erforderlich) hat sechs Gruppen:

- **vercel.json:** Build-Einstellungen, CSP, Sicherheits-Header und Cache-Regeln für jede Datei in
  `dist/`, übersetzt mit `@vercel/routing-utils`.
- **Kern (Node):** Die Testdateien entstehen in `tests/fixtures.mjs` mit bekannten Werten (inkl.
  Kommentaren, Änderungsverfolgung, people.xml, threaded comments, modernen PowerPoint-Kommentaren,
  GPS und Ausrichtung, PDF mit früherem Speichervorgang). Geprüft wird mit eigenen, vom Programmcode
  unabhängigen Lesern: Entfernte Werte kommen in **keinem Byte** vor (ZIP entpackt, PDF-Streams
  entpackt, UTF-8/Latin-1/UTF-16/Hex). Behalten und Ändern, Bilddaten byte-gleich, Ausrichtung.
  Optional prüft `npm test` auch echte, vorher anonymisierte Fotos aus `tests/echt/` (nicht
  eingecheckt, steht in `.gitignore`).
- **Gemeinsame Kopfleiste:** Prüfsumme der Kopie `src/gemeinsam/kopf` (mit Gegenprobe), Logo, Aufklappmenü
  „Werkzeuge“ mit allen Kategorien und diesem Werkzeug als aktuell (`aria-current="page"`), Links „Über mich“
  und „Kontakt“ auf www.dusberger.com, keine Sprachwahl, Escape/Klick außerhalb, unter 1000 px nur Logo und
  „Menü“ mit Vollbild-Menü (Hell/Dunkel, Fokusfalle), keine CSP-Verstöße und externen Anfragen.
- **Oberfläche (Edge headless):** über `tests/vercel-server.mjs` mit den Headern aus `vercel.json`.
  Ganzer Ablauf mit Klicks, „Für alle Dateien übernehmen“, Downloads und ZIP, deren Bytes geprüft
  werden; keine CSP-Verstöße, keine externen Anfragen, keine Konsolenfehler; Kontrast, Zielgrößen
  ≥ 44 px, kein Überlauf bei 375–3840 px; Standard dunkel unabhängig vom System (vollständig, Kontrast in
  beiden Schemata, auch mit geöffneten Menüs), Schalter Hell/Dunkel mit localStorage, kein Aufblitzen,
  ohne JavaScript dunkel, Logo, Fokusring, Fußzeile. Screenshots unter `tests/.tmp/screenshots`.
- **Feinheiten (Auftrag 08, `tests/feinheiten.test.mjs`):** Fußzeile bei kurzem Inhalt am unteren
  Fensterrand, bei langem am Seitenende; mitlaufende Kopfleiste mit Ergebnis aus 14 Testdateien (aus- und
  eingeblendet, deckend mit Trennlinie, bleibt bei offenem Menü und bei Fokus, kein Layout-Sprung);
  Knopf „Nach oben“ über der Aktionsleiste (Unterkante ≤ Oberkante der Leiste, auch bei 390 × 844),
  Schwellwert, Fokus auf den Logo-Link, Kontrast; Stapelreihenfolge Aktionsleiste (4) < Knopf (14) <
  Kopfleiste (15) < Vollbild-Menü (20); reduced motion, ohne JavaScript nicht fixiert; Aufklappmenü
  deckend; Name unter 430 px ohne Abschneiden; geplante Werkzeuge neutral grau.
- **Office per COM** (`tests/office.ps1`): Word, Excel und PowerPoint öffnen Originale und Ausgaben
  unsichtbar und schreibgeschützt. Geprüft werden Kommentare, Änderungen, Autoren und sichtbarer
  Text. Beschädigte Dateien dienen als Gegenprobe. Ohne Office: `METADATEN_OHNE_OFFICE=1` überspringt
  die Gruppe.

## Veröffentlichen auf Vercel (metadaten.dusberger.com)

Eigenes Vercel-Projekt, wie bei pdf.dusberger.com:

1. Repository bei Vercel importieren. `vercel.json` legt fest: Framework „Other“ (`framework: null`),
   Region `fra1`, Build `npm run build`, Ausgabe `dist`. Node-Version 24 (`engines`).
2. Unter *Settings → Domains* `metadaten.dusberger.com` hinzufügen und beim DNS-Anbieter den
   angezeigten CNAME-Eintrag (in der Regel `cname.vercel-dns.com`) setzen.
3. Nach dem Deployment prüfen:
   ```
   curl.exe -sI https://metadaten.dusberger.com/
   curl.exe -sI https://metadaten.dusberger.com/favicon.svg
   ```
   Erwartet: `content-security-policy` wie in `vercel.json`, `strict-transport-security`,
   `x-frame-options: DENY`, `cache-control: no-cache` für `/`, `max-age=604800` für die Favicons;
   Dateien unter `/assets/` mit `immutable`.

**CSP:** `default-src 'self'` und alles einzeln auf `'self'`. Strenger als bei pdf-zu-bild sind
`connect-src 'none'`, `worker-src 'none'` und `manifest-src 'none'`: Das Werkzeug braucht weder
Netzwerkzugriffe noch Worker noch ein Manifest, also kann die Seite technisch nichts senden, auch
nicht an den eigenen Server. Dazu kommen `object-src 'none'`, `form-action 'none'` und
`frame-ancestors 'none'`. Es gibt **keine Ausnahmen**: kein `unsafe-inline`, kein `data:`, kein
`blob:`. Downloads über `blob:`-Links sind Navigationen und fallen nicht unter die CSP.

**Datenschutz:** Die Datenschutzerklärung auf www.dusberger.com sollte die Subdomain und Vercel als
Hoster abdecken (wie bei den anderen Werkzeugen). Das Werkzeug selbst verarbeitet keine Daten auf dem
Server.

## Lizenz und Haftung

Der eigene Quellcode dieses Werkzeugs steht unter der **MIT-Lizenz** (siehe [LICENSE](LICENSE)),
Copyright 2026 Thorsten Dusberger.

- Das Werkzeug wird **kostenlos** und **ohne Gewähr** bereitgestellt – ohne Zusicherung, dass es
  fehlerfrei ist oder für einen bestimmten Zweck taugt (siehe LICENSE).
- Es wird **nicht kommerziell** und außerhalb einer Geschäftstätigkeit bereitgestellt: keine
  Bezahlung, keine Werbung, kein Tracking, keine Gegenleistung in Form von Daten.
- Fremdbestandteile behalten ihre eigenen Lizenzen; die Texte stehen im Repository und in der
  ausgelieferten Seite unter „Lizenzen“:
  - pdf-lib (MIT) samt pako (MIT und Zlib), tslib (0BSD), @pdf-lib/standard-fonts (MIT) und
    @pdf-lib/upng (MIT); fflate (MIT) – Lizenztexte werden beim Build aus `node_modules` in die Seite
    übernommen.
  - Schriften Inter und Source Serif 4 – SIL Open Font License 1.1 (`src/fonts/OFL-*.txt`).
