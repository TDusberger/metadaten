# Gemeinsame Kopfleiste (gemeinsam/kopf)

Eine Quelle für die Kopfleiste von www.dusberger.com und allen Werkzeugen: Logo „Schlüsselloch“,
„Werkzeuge ▾“ mit Aufklappmenü aller Kategorien, „Über mich“, „Kontakt“, Hell/Dunkel und unter
1000 px das Vollbild-Menü. Dazu die Werkzeug-Daten (`apps.ts`) und das Farbschema-Skript.

**Nur in `dusberger-com/gemeinsam/kopf/` ändern.** Danach in dusberger-com:

```
npm run kopf-verteilen
```

Das kopiert den Ordner nach `src/gemeinsam/kopf/` in metadaten, ki-spuren, pdf-zu-bild und
screen-recorder (Ordner nebeneinander unter demselben Elternordner) und schreibt `PRUEFSUMME.txt`.
Jedes Werkzeug prüft in `npm test`, dass seine Kopie zur Prüfsumme passt; die Startseite prüft, dass
alle vier Kopien gleich der Quelle sind. In den Werkzeugen danach `npm test` und committen.

| Datei | Inhalt |
|---|---|
| `apps.ts` | Kategorien und Werkzeuge (Name, Kurzbeschreibung DE/EN, Adresse, Status) |
| `texte.ts` | Texte der Kopfleiste (DE/EN), Adresse der Startseite |
| `kopf.ts` | `kopfHtml(optionen)` – fertiges HTML, beim Build erzeugt (Node oder Vite) |
| `kopf.css` | Gestaltung; alle Klassen und Variablen mit `dk-`; Standard dunkel, `data-farbschema="hell"` hell |
| `kopf-verhalten.ts` | `kopfStarten()` – Menüs und Hell/Dunkel im Browser (nur löschbare TS-Syntax) |
| `farbschema.js` | synchron im `<head>` vor dem CSS: gespeicherte Wahl setzen, Klasse `js` |
| `pruefsumme.mjs` | Prüfsumme berechnen und prüfen |

Regeln: nichts wird zur Laufzeit von dusberger.com geladen; keine Netzwerkzugriffe; kein
`innerHTML`; die CSP der Seiten bleibt unverändert (im screen-recorder werden HTML, CSS und Skript
beim Erstellen eingebettet und die Hashes neu berechnet).
