# Gemeinsame Kopfleiste (gemeinsam/kopf)

Eine Quelle für die Kopfleiste von www.dusberger.com und allen Werkzeugen: Logo „Schlüsselloch“
(weiß auf Schieferblau), Marke „Dusberger · Tools“ (DE und EN gleich), dann **Werkzeuge ▾**
(Aufklappmenü aller Kategorien), **Quellcode**, **Über mich**, **Kontakt** (umrandeter Knopf) und –
nur auf der Startseite – die Sprachwahl **DE | EN** als Segment. Unter 1000 px ein helles
Vollbild-Menü mit denselben Punkten (inkl. Sprachwahl). Dazu die Werkzeug-Daten (`apps.ts`).

Es gibt **nur ein helles Erscheinungsbild** (Schieferblau `#1F3A5F`, kein Dunkelmodus, kein
Hell/Dunkel-Schalter, kein `farbschema.js`). Ein früher gespeicherter Wert `farbschema` im
localStorage wird von `kopfStarten()` gelöscht.

**Nur in `dusberger-com/gemeinsam/kopf/` ändern.** Danach in dusberger-com:

```
npm run kopf-verteilen
```

Das kopiert den Ordner nach `src/gemeinsam/kopf/` in metadaten, ki-spuren, pdf-zu-bild und
screen-recorder (Ordner nebeneinander unter demselben Elternordner), entfernt dort Dateien, die es in
der Quelle nicht mehr gibt, und schreibt `PRUEFSUMME.txt`. Jedes Werkzeug prüft in `npm test`, dass
seine Kopie zur Prüfsumme passt; die Startseite prüft, dass alle vier Kopien gleich der Quelle sind.
In den Werkzeugen danach `npm test` und committen.

| Datei | Inhalt |
|---|---|
| `apps.ts` | Kategorien und Werkzeuge (Name, Kurzbeschreibung DE/EN, Adresse, Status, bei quelloffenen Werkzeugen `quellcode` = öffentliches Repository) |
| `texte.ts` | Texte der Kopfleiste (DE/EN), Adresse der Startseite, GitHub-Konto |
| `kopf.ts` | `kopfHtml(optionen)` – fertiges HTML, beim Build erzeugt (Node oder Vite); `quellcodeLinkHtml(id)` – Fußzeilen-Link „Quellcode (MIT)“; `THEMA_FARBE` für `<meta name="theme-color">` |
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

Die Seite kann setzen: `--dk-breite` (Inhaltsbreite), `--dk-rand` (seitlicher Abstand),
`--dk-start-oben` (nur Startseite).

Regeln: nichts wird zur Laufzeit von dusberger.com geladen; keine Netzwerkzugriffe; kein
`innerHTML`; die CSP der Seiten bleibt unverändert (im screen-recorder werden HTML, CSS und Skript
beim Erstellen eingebettet und die Hashes neu berechnet).
