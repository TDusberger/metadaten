# Gemeinsame Kopfleiste (gemeinsam/kopf)

Eine Quelle für die Kopfleiste von www.dusberger.com und allen Werkzeugen: Logo „Schlüsselloch“
(weiß auf Schieferblau), Marke „Dusberger · Tools“ (DE und EN gleich), dann **Werkzeuge ▾**
(Aufklappmenü aller Kategorien mit sichtbaren Werkzeugen), **Quellcode**, **Über mich**, **Kontakt** (umrandeter Knopf) und –
nur auf der Startseite – die Sprachwahl **DE | EN** als Segment. Unter 1000 px ein helles
Vollbild-Menü mit denselben Punkten (inkl. Sprachwahl). Dazu die Werkzeug-Daten (`apps.ts`) und –
seit Auftrag 13 – **Fußzeile und Seitenrahmen der Werkzeuge** (gleiche Breite, gleicher Seitentitel).
Die Startseite behält ihre eigene, größere Fußzeile.

Es gibt **nur ein helles Erscheinungsbild** (Schieferblau `#1F3A5F`, kein Dunkelmodus, kein
Hell/Dunkel-Schalter, kein `farbschema.js`). Ein früher gespeicherter Wert `farbschema` im
localStorage wird von `kopfStarten()` gelöscht.

**Nur in `dusberger-com/gemeinsam/kopf/` ändern.** Danach in dusberger-com:

```
npm run kopf-verteilen
```

Das kopiert den Ordner nach `src/gemeinsam/kopf/` in metadaten, ki-spuren, pdf-zu-bild,
screen-recorder, pdf-ausfuellen, anonymitaets-check und video-kuerzen (Ordner nebeneinander unter demselben Elternordner), entfernt dort Dateien, die es in
der Quelle nicht mehr gibt, und schreibt `PRUEFSUMME.txt`. Jedes Werkzeug prüft in `npm test`, dass
seine Kopie zur Prüfsumme passt; die Startseite prüft, dass alle Kopien gleich der Quelle sind.
In den Werkzeugen danach `npm test` und committen.

| Datei | Inhalt |
|---|---|
| `apps.ts` | Kategorien und Werkzeuge (Name, Kurzbeschreibung DE/EN, Adresse, Status – `intern` erscheint nirgends –, bei quelloffenen Werkzeugen `quellcode` = öffentliches Repository) |
| `texte.ts` | Texte der Kopfleiste (DE/EN), Adresse der Startseite, GitHub-Konto |
| `kopf.ts` | `kopfHtml(optionen)` – fertiges HTML, beim Build erzeugt (Node oder Vite); `fussHtml(optionen)` – Fußzeile der Werkzeuge; `THEMA_FARBE` für `<meta name="theme-color">` |
| `kopf.css` | Gestaltung; alle Klassen und Variablen mit `dk-` |
| `kopf-verhalten.ts` | `kopfStarten()` – setzt die Klasse `js`, Menüs, mitlaufende Kopfleiste und Knopf „Nach oben“ (nur löschbare TS-Syntax) |
| `pruefsumme.mjs` | Prüfsumme berechnen und prüfen |

**„Quellcode“:** Auf der Startseite (ohne `aktuell`) führt der Punkt zu `https://github.com/TDusberger`,
in einem Werkzeug (`kopfHtml({ sprache: "de", aktuell: "<id>" })`) zum eigenen Repository aus
`apps.ts` (Feld `quellcode`). Fehlt das Feld, entfällt der Punkt in Leiste und Vollbild-Menü.

**Sprachwahl:** nur mit `sprachwahl: { de, en }` (Startseiten `/` und `/en/`). Segment mit
`role="group"` und `aria-label="Sprache"`; die aktive Sprache trägt `aria-current="page"`, jeder Link
`lang` und `hreflang`. Die Werkzeuge sind nur deutsch und zeigen sie nicht.

**Schriften:** Text in Inter, Marke und Überschriften im Vollbild-Menü in **Outfit 500** (bzw. 300
für die großen Menüpunkte). Jede Seite bringt die Schriften selbst lokal mit (`@font-face`); fehlt
Outfit, greift Inter.

**Mitlaufende Kopfleiste:** Mit JavaScript ist `.dk-kopf` `position: sticky` (Startseite: `fixed`,
sie liegt dort auf dem Glaskasten; Abstand nach oben über `--dk-start-oben`). Beim Herunterscrollen
blendet sie sich aus (`dk-kopf--versteckt`), beim Hochscrollen erscheint sie als **schmale Leiste aus
hellem Glas** (`dk-kopf--abgesetzt`: `rgba(255,255,255,.72)`, `backdrop-filter: blur`, dünne
Trennlinie; ohne `backdrop-filter`-Unterstützung deckend hell). In den Werkzeugen ist die Leiste von
Anfang an schmal, damit beim Mitlaufen nichts springt. Sie bleibt sichtbar bei offenem Menü und bei
Fokus darin. Damit sticky wirkt, darf kein Vorfahr `overflow` ≠ visible haben, und Seitenelemente
sollten unter z-index 15 bleiben (Vollbild-Menü 20, Knopf 14).

**Knopf „Nach oben“** (`#nach-oben`, Schieferblau): erscheint nach mehr als einer Fensterhöhe
Scrollweg, scrollt nach oben und setzt den Fokus auf den Logo-Link. Leisten am unteren Fensterrand
(z. B. eine Aktionsleiste) bekommen das Attribut `data-kopf-unten`; der Knopf sitzt dann darüber.

**Seitenrahmen der Werkzeuge** (Klassen aus `kopf.css`, Werte in px, weil pdf-zu-bild eine
Grundschrift von 15 px hat):

```html
<body class="dk-seite">            <!-- Flex-Spalte, mindestens Fensterhöhe (100svh) -->
  {{kopfleiste}}
  <main class="dk-inhalt dk-haupt"> <!-- Breite --dk-breite, Ränder --dk-rand, füllt den Rest (flex: 1) -->
    <div class="dk-seitenkopf">
      <h1 class="dk-seitentitel">…</h1>   <!-- Outfit 300, 28–40 px (ab 1600 px bis 56 px) -->
      <p class="dk-unterzeile">…</p>      <!-- Nebentext, 16–18 px, höchstens 736 px breit -->
    </div>
    …
  </main>
  {{fuss}}                          <!-- fussHtml(…) -->
</body>
```

- `--dk-breite: clamp(960px, 62vw, 1600px)` (Wert wie bisher bei metadaten), `--dk-rand: clamp(16px, 4vw, 24px)`.
  Kopfleiste, Inhalt und Fußzeile nutzen beide Variablen; eine Aktionsleiste o. ä. sollte sie ebenfalls nutzen.
- Ist der Inhalt kurz, steht die Fußzeile am unteren Fensterrand; bei langem Inhalt danach. Sie ist nie fixiert.

**Fußzeile** – `fussHtml({ aktuell, lizenzen?, zusatz?, klapp?, jahr? })`: schieferblaues Band, Schrift 14 px.
Links der Hinweis „Verarbeitung lokal im Browser – keine Übertragung, kein Tracking.“ mit „© Jahr
Thorsten Dusberger“ darunter, rechts in einer Zeile Impressum, Datenschutz (beide auf
www.dusberger.com, neuer Tab), Quellcode (MIT) (nur mit `quellcode` in `apps.ts`) und Lizenzen (nur mit
`lizenzen`, ein `<details id="lizenzen">`). `zusatz` setzt eigene Einträge vor „Impressum“ (screen-recorder:
Knopf „Datenschutz-Hinweis“); `klapp: { id, titel, html }` setzt dort stattdessen ein Klappfeld, dessen
Inhalt aufgeklappt über die volle Breite erscheint (pdf-ausfuellen: „Datenschutz-Hinweis“). In beiden Fällen bricht der Hinweis links zweizeilig um (`dk-fuss--zusatz`). Unter
1000 px: Hinweis, darunter die Links, © am Ende. Alle Links mindestens 44 px hoch. Das Jahr ist das Jahr
beim Build (der screen-recorder ist statisch und setzt es zur Laufzeit per `textContent`).

Die Seite kann außerdem setzen: `--dk-start-oben` (nur Startseite).

Regeln: nichts wird zur Laufzeit von dusberger.com geladen; keine Netzwerkzugriffe; kein
`innerHTML`; die CSP der Seiten bleibt unverändert (im screen-recorder werden HTML, CSS und Skript
beim Erstellen eingebettet und die Hashes neu berechnet).
