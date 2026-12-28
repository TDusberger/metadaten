// Gemeinsame Kopfleiste (und für die Werkzeuge die gemeinsame Fußzeile, fussHtml) für www.dusberger.com und alle Werkzeuge: Logo „Schlüsselloch“, Marke
// „Dusberger · Tools“, „Werkzeuge ▾“ mit Aufklappmenü aller Kategorien, „Quellcode“, „Über mich“,
// „Kontakt“ (umrandeter Knopf) und – nur auf der Startseite – die Sprachwahl DE | EN. Unter 1000 px
// ein helles Vollbild-Menü mit denselben Punkten. Erzeugt fertiges HTML beim Build (Node oder
// Vite) – keine Browser-APIs, nichts wird zur Laufzeit nachgeladen.
// Teil des Moduls gemeinsam/kopf (siehe LIESMICH.md). Alle Klassen beginnen mit „dk-“, damit sie
// nicht mit den Klassen der Werkzeuge zusammenstoßen.
import { APPS, appText, kategorienMitApps, quellcodeVon, type KategorieMitApps } from "./apps.ts";
import { GITHUB_KONTO, KOPF_TEXTE, STARTSEITE_URL, type Sprache } from "./texte.ts";

export interface KopfOptionen {
  sprache: Sprache;
  /**
   * Wohin „Start“, „Werkzeuge“, „Über mich“ und „Kontakt“ führen:
   * "" = diese Seite ist die Startseite (Sprungmarken „#…“),
   * sonst Adresse der Startseite mit Schrägstrich am Ende, z. B. "/" oder "/en/" (Unterseiten) bzw.
   * "https://www.dusberger.com/" (Werkzeuge; Voreinstellung).
   */
  startseite?: string;
  /** Sprachwahl DE | EN (nur auf den Startseiten): Adressen der beiden Fassungen. */
  sprachwahl?: { de: string; en: string };
  /** id des Werkzeugs, auf dessen Seite die Kopfleiste steht (Menü: aria-current="page"; „Quellcode“ = sein Repository). */
  aktuell?: string;
}

/** Farbe der Browserleiste (theme-color): Seitengrund, es gibt nur noch das helle Erscheinungsbild. */
export const THEMA_FARBE = "#f2f3f2";

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (z) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[z]!);
}

// Linien-Zeichen im 24er-Raster (Farbe aus CSS über currentColor)
const PFADE = {
  winkel: '<path d="M6 9l6 6 6-6"/>',
  hoch: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  schloss: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2"/>',
} as const;

function zeichen(name: keyof typeof PFADE, klasse: string): string {
  return (
    `<svg class="dk-icon ${klasse}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" ` +
    `stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PFADE[name]}</svg>`
  );
}

/** Logo „Schlüsselloch“: weißes Schlüsselloch auf der schieferblauen Kachel (Kachel aus CSS). */
export function logoKleinHtml(): string {
  return (
    `<svg class="dk-marke__logo" viewBox="0 0 20 24" width="20" height="24" aria-hidden="true" focusable="false">` +
    `<circle cx="10" cy="8" r="6" fill="#ffffff"/><path d="M6.5 11 L13.5 11 L15 22 L5 22 Z" fill="#ffffff"/></svg>`
  );
}

/**
 * Adresse für „Quellcode“: auf der Startseite (ohne aktuelles Werkzeug) das GitHub-Konto, in einem
 * Werkzeug sein Repository aus apps.ts; ohne eingetragenes Repository entfällt der Punkt (null).
 */
export function quellcodeZiel(o: KopfOptionen): string | null {
  if (!o.aktuell) return GITHUB_KONTO;
  return APPS.find((a) => a.id === o.aktuell)?.quellcode ? quellcodeVon(o.aktuell) : null;
}

/** Sprachwahl DE | EN als Segment (role="group"); die aktive Sprache trägt aria-current="page". */
function sprachSegment(o: KopfOptionen, klasse: string): string {
  if (!o.sprachwahl) return "";
  const x = KOPF_TEXTE[o.sprache];
  const knopf = (s: Sprache) =>
    `<a class="dk-segment__knopf" href="${esc(o.sprachwahl![s])}" hreflang="${s}" lang="${s}"${o.sprache === s ? ' aria-current="page"' : ""}>${s.toUpperCase()}</a>`;
  return `<div class="dk-segment ${klasse}" role="group" aria-label="${esc(x.sprache)}">${knopf("de")}${knopf("en")}</div>`;
}

/**
 * Schriftzug „Dusberger · Tools“: Der Zusatz ab „ · “ wird unter 430 px nur optisch ausgeblendet
 * (bleibt für Screenreader im Linknamen), damit nichts abgeschnitten wird.
 */
function markeHtml(marke: string): string {
  const i = marke.indexOf(" · ");
  if (i < 0) return esc(marke);
  return `${esc(marke.slice(0, i))}<span class="dk-marke__zusatz">${esc(marke.slice(i))}</span>`;
}

/**
 * Name mit nachgestelltem Pfeil „→“: Das letzte Wort und der Pfeil stehen mit geschütztem Leerzeichen in einem
 * nicht umbrechenden Element, damit der Pfeil nie allein in die nächste Zeile rutscht (z. B. „PDF ausfüllen &
 * unterschreiben →“). Etiketten danach („geöffnet“, „German only“) bleiben eigenständig und dürfen umbrechen.
 */
export function nameMitPfeilHtml(name: string): string {
  const i = name.lastIndexOf(" ");
  const vorn = i < 0 ? "" : name.slice(0, i + 1), letztes = name.slice(i + 1);
  return `${esc(vorn)}<span class="dk-zusammen">${esc(letztes)}\u00a0→</span>`;
}

/** Einträge einer Kategorie für Aufklapp- und Vollbild-Menü (alle Kategorien, auch ohne fertiges Werkzeug). */
function kategorieHtml(k: KategorieMitApps, o: KopfOptionen, mitText: boolean): string {
  const x = KOPF_TEXTE[o.sprache];
  const live = k.live.map((a) => {
    const t = appText(a, o.sprache);
    const istAktuell = a.id === o.aktuell;
    const etikett = x.nurDeutsch ? ` <span class="dk-menue__etikett">${esc(x.nurDeutsch)}</span>` : "";
    const markierung = istAktuell ? ` <span class="dk-menue__aktuell">${esc(x.aktuell)}</span>` : "";
    const kurz = mitText ? `<span class="dk-menue__kurz">${esc(t.kurzbeschreibung)}</span>` : "";
    return (
      `<li><a class="dk-menue__link" href="${esc(a.url)}"${o.sprache === "en" ? ' hreflang="de"' : ""}${istAktuell ? ' aria-current="page"' : ""} data-menue-link>` +
      `<span class="dk-menue__name">${nameMitPfeilHtml(t.name)}${etikett}${markierung}</span>${kurz}</a></li>`
    );
  });
  const bald = k.bald.map(
    (a) =>
      `<li class="dk-menue__bald" data-app="${esc(a.id)}"><span class="dk-menue__baldname">${esc(appText(a, o.sprache).name)}</span> ` +
      `<span class="dk-menue__baldetikett">${esc(x.bald)}</span></li>`,
  );
  return `<div class="dk-menue__kategorie" data-kategorie="${k.kategorie.id}">
            <p class="dk-menue__kategoriename">${esc(k.kategorie.name[o.sprache])}</p>
            <ul class="dk-menue__liste">${[...live, ...bald].join("")}</ul>
          </div>`;
}

/**
 * Kopfleiste mit Aufklappmenü und Vollbild-Menü. Ohne JavaScript ist „Werkzeuge“ ein einfacher Link;
 * Knöpfe (Menüs, „Nach oben“) erscheinen erst mit JavaScript (Klasse „js“ am <html>, gesetzt von
 * kopfStarten() in kopf-verhalten.ts).
 */
export function kopfHtml(o: KopfOptionen): string {
  const x = KOPF_TEXTE[o.sprache];
  const basis = o.startseite ?? STARTSEITE_URL + "/";
  const start = basis === "";
  const heim = start ? "#start" : basis;
  const kats = kategorienMitApps();
  const quellcode = quellcodeZiel(o);
  const quellcodePill = quellcode ? `\n          <a class="dk-pill" href="${esc(quellcode)}" rel="noopener">${esc(x.quellcodeKurz)}</a>` : "";
  const quellcodeVoll = quellcode ? `\n          <li><a href="${esc(quellcode)}" rel="noopener" data-menue-link>${esc(x.quellcodeKurz)}</a></li>` : "";
  return `<header class="dk-kopf${start ? " dk-kopf--start" : ""}" id="top">
      <div class="dk-kopf__innen">
        <a class="dk-marke" href="${esc(heim)}">
          <span class="dk-marke__zeichen">${logoKleinHtml()}</span>
          <span class="dk-marke__name">${markeHtml(x.marke)}</span>
        </a>
        <nav class="dk-kopf__nav" aria-label="${esc(x.hauptnavigation)}">
          <button type="button" class="dk-pill dk-pill--werkzeuge dk-nur-mit-js" id="werkzeuge-knopf" aria-expanded="false" aria-controls="werkzeuge-menue">${esc(x.werkzeuge)}${zeichen("winkel", "dk-icon--winkel")}</button>
          <!-- Menü direkt hinter dem Knopf: Tab führt aus dem Knopf in die Einträge -->
          <div class="dk-aufklapp" id="werkzeuge-menue" role="region" aria-label="${esc(x.werkzeuge)}" hidden>
            <div class="dk-aufklapp__innen">
              ${kats.map((k) => kategorieHtml(k, o, true)).join("\n              ")}
            </div>
          </div>
          <a class="dk-pill dk-nur-ohne-js" href="${esc(basis)}#werkzeuge">${esc(x.werkzeuge)}</a>${quellcodePill}
          <a class="dk-pill" href="${esc(basis)}#ueber">${esc(x.ueber)}</a>
          <a class="dk-pill dk-pill--kontakt" href="${esc(basis)}#kontakt">${esc(x.kontaktKurz)}</a>
          ${sprachSegment(o, "dk-segment--kopf")}
        </nav>
        <button type="button" class="dk-menueknopf dk-nur-mit-js" id="menue-knopf" aria-expanded="false" aria-controls="vollmenue">${esc(x.menue)}</button>
      </div>
    </header>
    <div class="dk-vollmenue" id="vollmenue" role="dialog" aria-modal="true" aria-label="${esc(x.menue)}" hidden>
      <div class="dk-vollmenue__kopf">
        <span class="dk-vollmenue__marke">${markeHtml(x.marke)}</span>
        <button type="button" class="dk-vollmenue__zu" data-menue-zu>${esc(x.schliessen)}</button>
      </div>
      ${sprachSegment(o, "dk-segment--voll")}
      <nav class="dk-vollmenue__nav" aria-label="${esc(x.menue)}">
        <ul class="dk-vollmenue__haupt">
          <li><a href="${esc(heim)}" data-menue-link>${esc(x.start)}</a></li>
          <li><a href="${esc(basis)}#werkzeuge" data-menue-link>${esc(x.werkzeuge)}</a></li>${quellcodeVoll}
          <li><a href="${esc(basis)}#ueber" data-menue-link>${esc(x.ueber)}</a></li>
          <li><a href="${esc(basis)}#kontakt" data-menue-link>${esc(x.kontaktKurz)}</a></li>
        </ul>
        <div class="dk-vollmenue__kategorien">
          ${kats.map((k) => kategorieHtml(k, o, false)).join("\n          ")}
        </div>
      </nav>
      <p class="dk-vollmenue__lokal">${esc(x.lokal)}</p>
    </div>
    <button type="button" class="dk-nach-oben dk-nur-mit-js" id="nach-oben" aria-label="${esc(x.nachOben)}" title="${esc(x.nachOben)}" hidden>${zeichen("hoch", "dk-icon--hoch")}</button>`;
}

export interface FussOptionen {
  /** id des Werkzeugs: „Quellcode (MIT)“ führt zu seinem Repository aus apps.ts (fehlt es, entfällt der Link). */
  aktuell: string;
  /**
   * Inhalt von „Lizenzen“ (fertiges HTML, beim Build erzeugt – keine Nutzereingaben). Ohne diesen Wert entfällt
   * „Lizenzen“. Das <details> trägt id="lizenzen", damit die Seite dort weitere Einträge ergänzen kann.
   */
  lizenzen?: string;
  /** Zusätzliche Einträge vor „Impressum“ (fertiges HTML, z. B. ein Knopf „Datenschutz-Hinweis“). */
  zusatz?: string;
  /**
   * Zusätzliches Klappfeld vor „Impressum“ (z. B. „Datenschutz-Hinweis“ mit Angaben zu diesem Werkzeug). html ist
   * fertiges HTML, beim Build erzeugt. Aufgeklappt erscheint der Inhalt über die volle Breite zwischen Hinweis und Links.
   */
  klapp?: { id: string; titel: string; html: string };
  /** Jahr hinter „©“; Voreinstellung: Jahr beim Build. */
  jahr?: number;
}

/**
 * Gemeinsame Fußzeile der Werkzeuge: schieferblaues Band. Ab 1000 px links der Hinweis zur lokalen Verarbeitung mit
 * „© Jahr Thorsten Dusberger“ darunter, rechts in einer Zeile Impressum, Datenschutz, Quellcode (MIT), Lizenzen
 * (alles in einer Zeile bräuchte rund 1070 px, die Inhaltsbreite bei 1280 px Fenster ist 912 px). Schmaler: Hinweis,
 * darunter die Links, © am Ende. Steht bei kurzem Inhalt am unteren Fensterrand, wenn die Seite den Seitenrahmen nutzt (<body class="dk-seite">, Inhalt mit Klasse dk-haupt).
 * Die Startseite hat ihre eigene, größere Fußzeile.
 */
export function fussHtml(o: FussOptionen): string {
  const x = KOPF_TEXTE.de;
  const quellcode = APPS.find((a) => a.id === o.aktuell)?.quellcode
    ? `\n      <a class="dk-fuss__link" href="${esc(quellcodeVon(o.aktuell))}" rel="noopener">${esc(x.quellcode)}</a>`
    : "";
  const lizenzen = o.lizenzen
    ? `\n      <details class="dk-fuss__klapp dk-fuss__lizenzen" id="lizenzen">
        <summary class="dk-fuss__link">${esc(x.lizenzen)}</summary>
        <div class="dk-fuss__lizenzinhalt">${o.lizenzen}</div>
      </details>`
    : "";
  const klapp = o.klapp
    ? `\n      <details class="dk-fuss__klapp" id="${esc(o.klapp.id)}">
        <summary class="dk-fuss__link">${esc(o.klapp.titel)}</summary>
        <div class="dk-fuss__lizenzinhalt">${o.klapp.html}</div>
      </details>`
    : "";
  // Mit eigenem Eintrag (zusatz, klapp) ist die Linkzeile länger: dann bricht der Hinweis links zweizeilig um (dk-fuss--zusatz)
  return `<footer class="dk-fuss${o.zusatz || o.klapp ? " dk-fuss--zusatz" : ""}">
    <div class="dk-fuss__innen">
      <div class="dk-fuss__info">
        <p class="dk-fuss__hinweis">${zeichen("schloss", "dk-icon--schloss")}<span>${esc(x.fussHinweis)}</span></p>
        <p class="dk-fuss__copy">© ${o.jahr ?? new Date().getFullYear()} ${esc(x.inhaber)}</p>
      </div>${klapp}
      <nav class="dk-fuss__nav" aria-label="${esc(x.rechtliches)}">${o.zusatz ?? ""}
        <a class="dk-fuss__link" href="${STARTSEITE_URL}/impressum/" target="_blank" rel="noopener">${esc(x.impressum)}</a>
        <a class="dk-fuss__link" href="${STARTSEITE_URL}/datenschutz/" target="_blank" rel="noopener">${esc(x.datenschutz)}</a>
      </nav>${quellcode}${lizenzen}
    </div>
  </footer>`;
}
