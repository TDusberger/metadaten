// Gemeinsame Kopfleiste für www.dusberger.com und alle Werkzeuge: Logo, „Werkzeuge ▾“ mit
// Aufklappmenü aller Kategorien, „Über mich“, „Kontakt“, Hell/Dunkel und unter 1000 px ein
// Vollbild-Menü (dort auch DE/EN und Hell/Dunkel). Erzeugt fertiges HTML beim Build (Node oder
// Vite) – keine Browser-APIs, nichts wird zur Laufzeit nachgeladen.
// Teil des Moduls gemeinsam/kopf (siehe LIESMICH.md). Alle Klassen beginnen mit „dk-“, damit sie
// nicht mit den Klassen der Werkzeuge zusammenstoßen.
import { appText, kategorienMitApps, quellcodeVon, type KategorieMitApps } from "./apps.ts";
import { KOPF_TEXTE, STARTSEITE_URL, type Sprache } from "./texte.ts";

export interface KopfOptionen {
  sprache: Sprache;
  /**
   * Wohin „Start“, „Werkzeuge“, „Über mich“ und „Kontakt“ führen:
   * "" = diese Seite ist die Startseite (Sprungmarken „#…“),
   * sonst Adresse der Startseite mit Schrägstrich am Ende, z. B. "/" oder "/en/" (Unterseiten) bzw.
   * "https://www.dusberger.com/" (Werkzeuge; Voreinstellung).
   */
  startseite?: string;
  /** Sprachwahl DE/EN (nur auf den Startseiten): Adressen der beiden Fassungen. */
  sprachwahl?: { de: string; en: string };
  /** id des Werkzeugs, auf dessen Seite die Kopfleiste steht (Menü: aria-current="page"). */
  aktuell?: string;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (z) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[z]!);
}

// Linien-Zeichen im 24er-Raster (Farbe aus CSS über currentColor)
const PFADE = {
  winkel: '<path d="M6 9l6 6 6-6"/>',
  mond: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  hoch: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
} as const;

function zeichen(name: keyof typeof PFADE, klasse: string): string {
  return (
    `<svg class="dk-icon ${klasse}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" ` +
    `stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PFADE[name]}</svg>`
  );
}

/** Logo „Schlüsselloch“ (weißer Rahmen, Schlüsselloch Kupfer) für die Kopfleiste, auf Petrol-Kachel. */
export function logoKleinHtml(): string {
  return (
    `<svg class="dk-marke__logo" viewBox="0 0 100 100" width="30" height="30" aria-hidden="true" focusable="false">` +
    `<rect x="14" y="14" width="72" height="72" rx="20" fill="none" stroke="#ffffff" stroke-width="8"/>` +
    `<circle cx="50" cy="43" r="11" fill="#e8b98a"/><path d="M44.5 50 L40 70 H60 L55.5 50 Z" fill="#e8b98a"/></svg>`
  );
}

function schemaKnoepfe(o: KopfOptionen): string {
  const x = KOPF_TEXTE[o.sprache];
  return `<div class="dk-schalter dk-nur-mit-js" role="group" aria-label="${esc(x.darstellung)}">
            <button type="button" class="dk-schalter__knopf" data-farbschema-wahl="dunkel" aria-pressed="false" aria-label="${esc(x.dunkel)}">${zeichen("mond", "dk-icon--schalter")}</button>
            <button type="button" class="dk-schalter__knopf" data-farbschema-wahl="hell" aria-pressed="false" aria-label="${esc(x.hell)}">${zeichen("sonne", "dk-icon--schalter")}</button>
          </div>`;
}

function sprachKnoepfe(o: KopfOptionen): string {
  if (!o.sprachwahl) return "";
  const x = KOPF_TEXTE[o.sprache];
  const knopf = (s: Sprache) =>
    `<a class="dk-schalter__knopf" href="${esc(o.sprachwahl![s])}" hreflang="${s}" lang="${s}"${o.sprache === s ? ' aria-current="page"' : ""}>${s.toUpperCase()}</a>`;
  return `<nav class="dk-schalter dk-sprachwahl" aria-label="${esc(x.sprache)}">
            ${knopf("de")}
            ${knopf("en")}
          </nav>`;
}

/**
 * Schriftzug „Dusberger · Werkzeuge“: Der Zusatz ab „ · “ wird unter 430 px nur optisch ausgeblendet
 * (bleibt für Screenreader im Linknamen), damit nichts abgeschnitten wird.
 */
function markeHtml(marke: string): string {
  const i = marke.indexOf(" · ");
  if (i < 0) return esc(marke);
  return `${esc(marke.slice(0, i))}<span class="dk-marke__zusatz">${esc(marke.slice(i))}</span>`;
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
      `<span class="dk-menue__name">${esc(t.name)} →${etikett}${markierung}</span>${kurz}</a></li>`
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
 * Link „Quellcode (MIT)“ auf das öffentliche Repository eines Werkzeugs (für die Fußzeile), Adresse aus
 * apps.ts; öffnet im selben Tab. Die Gestaltung übernimmt die Seite (Klasse frei wählbar).
 */
export function quellcodeLinkHtml(id: string, klasse = "fuss__quellcode", sprache: Sprache = "de"): string {
  return `<a class="${esc(klasse)}" href="${esc(quellcodeVon(id))}" rel="noopener">${esc(KOPF_TEXTE[sprache].quellcode)}</a>`;
}

/**
 * Kopfleiste mit Aufklappmenü und Vollbild-Menü. Ohne JavaScript sind „Werkzeuge“, „Über mich“ und
 * „Kontakt“ einfache Links; Knöpfe (Menüs, Hell/Dunkel) erscheinen erst mit JavaScript (Klasse
 * „js“ am <html>, gesetzt von farbschema.js).
 */
export function kopfHtml(o: KopfOptionen): string {
  const x = KOPF_TEXTE[o.sprache];
  const basis = o.startseite ?? STARTSEITE_URL + "/";
  const start = basis === "";
  const heim = start ? "#start" : basis;
  const kats = kategorienMitApps();
  const andere: Sprache = o.sprache === "de" ? "en" : "de";
  const andereSprache = o.sprachwahl
    ? `<a class="dk-vollmenue__sprache" href="${esc(o.sprachwahl[andere])}" hreflang="${andere}" lang="${andere}">${esc(x.andereSprache)}</a>`
    : "";
  return `<header class="dk-kopf${start ? " dk-kopf--szene" : ""}" id="top">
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
          <a class="dk-pill dk-nur-ohne-js" href="${esc(basis)}#werkzeuge">${esc(x.werkzeuge)}</a>
          <a class="dk-pill" href="${esc(basis)}#ueber">${esc(x.ueber)}</a>
          <a class="dk-pill" href="${esc(basis)}#kontakt">${esc(x.kontaktKurz)}</a>
        </nav>
        <div class="dk-kopf__rechts">
          ${sprachKnoepfe(o)}
          ${schemaKnoepfe(o)}
        </div>
        <button type="button" class="dk-menueknopf dk-nur-mit-js" id="menue-knopf" aria-expanded="false" aria-controls="vollmenue">${esc(x.menue)}</button>
      </div>
    </header>
    <div class="dk-vollmenue" id="vollmenue" role="dialog" aria-modal="true" aria-label="${esc(x.menue)}" hidden>
      <div class="dk-vollmenue__kopf">
        <span class="dk-vollmenue__marke">${markeHtml(x.marke)}</span>
        <button type="button" class="dk-vollmenue__zu" data-menue-zu>${esc(x.schliessen)}</button>
      </div>
      <div class="dk-vollmenue__einstellungen">
        ${andereSprache}
        ${schemaKnoepfe(o)}
      </div>
      <nav class="dk-vollmenue__nav" aria-label="${esc(x.menue)}">
        <ul class="dk-vollmenue__haupt">
          <li><a href="${esc(heim)}" data-menue-link>${esc(x.start)}</a></li>
          <li><a href="${esc(basis)}#werkzeuge" data-menue-link>${esc(x.werkzeuge)}</a></li>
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
