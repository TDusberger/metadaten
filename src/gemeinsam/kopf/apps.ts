// Kategorien und Werkzeuge – eine Quelle für Startseite (Karten, Menüs) und die Kopfleiste aller
// Werkzeuge. Teil des Moduls gemeinsam/kopf (siehe LIESMICH.md).
//
// - status: "live"    = verfügbar: Link „Name … Öffnen →“ in ihrer Kategorie und Link im Menü,
//           "bald"    = angekündigt: auf der Startseite in ihrer Kategorie als graue Zeile „Name … In Arbeit“
//                       unter den fertigen, im Menü mit Etikett „In Arbeit“ – ohne Link (url wird
//                       nicht verwendet),
//           "geplant" = bleibt hier stehen, erscheint aber nirgends.
// - kategorie: eine der KATEGORIEN. Auf der Startseite erscheinen alle Kategorien mit mindestens
//   einem sichtbaren Werkzeug ("live" oder "bald"); im Menü erscheinen alle Kategorien.
// - url: volle https-Adresse des Werkzeugs (eigenes Vercel-Projekt auf eigener Subdomain). Noch
//   unbekannte Adressen: PLATZHALTER_URL – ein live-Werkzeug mit Platzhalter bricht den Build ab
//   (scripts/check-build.mjs).
// - quellcode: öffentliches Repository (MIT-Lizenz) – nur bei quelloffenen Werkzeugen; die Fußzeile
//   des Werkzeugs verlinkt es als „Quellcode (MIT)“ (fussHtml in kopf.ts).
// - en: Name und Kurzbeschreibung für die englische Fassung (/en/). Die Werkzeuge selbst gibt es
//   nur auf Deutsch; die englische Seite zeigt dazu das Etikett „German only“.
import type { Sprache } from "./texte.ts";

export type AppStatus = "live" | "bald" | "geplant";

export const KATEGORIEN = [
  { id: "dokumente", name: { de: "Dokumente & PDF", en: "Documents & PDF" }, text: { de: "Umwandeln, unterschreiben, erfassen", en: "Convert, sign and scan" } },
  { id: "datenschutz", name: { de: "Datenschutz", en: "Privacy" }, text: { de: "Prüfen, bevor Sie etwas weitergeben", en: "Check before you share" } },
  { id: "ki", name: { de: "KI", en: "AI" }, text: { de: "Mit KI arbeiten, nachvollziehbar", en: "Working with AI, transparently" } },
  { id: "video", name: { de: "Bildschirm & Video", en: "Screen & video" }, text: { de: "Aufnehmen und kürzen", en: "Record and trim" } },
  { id: "text", name: { de: "Text & Daten", en: "Text & data" }, text: { de: "Vergleichen und reparieren", en: "Compare and repair" } },
  { id: "it", name: { de: "IT am Arbeitsplatz", en: "Workplace IT" }, text: { de: "Für Windows", en: "For Windows" } },
] as const;

export type KategorieId = (typeof KATEGORIEN)[number]["id"];
export type Kategorie = (typeof KATEGORIEN)[number];

export interface App {
  id: string;
  kategorie: KategorieId;
  name: string;
  /** Ein kurzer Satz unter dem Namen (Karte und Aufklappmenü); höchstens zwei Zeilen auf der Karte. */
  kurzbeschreibung: string;
  en: { name: string; kurzbeschreibung: string };
  url: string;
  status: AppStatus;
  /** Öffentliches Repository des Werkzeugs (MIT-Lizenz), z. B. https://github.com/TDusberger/metadaten. */
  quellcode?: string;
}

/** Markiert eine noch nicht festgelegte Adresse. */
export const PLATZHALTER_URL = "https://PLATZHALTER-adresse-folgt.dusberger.com";

export const APPS: App[] = [
  {
    id: "pdf-zu-bild",
    kategorie: "dokumente",
    name: "PDF zu Bild",
    kurzbeschreibung: "PDF-Seiten als Bild kopieren oder speichern.",
    en: { name: "PDF to image", kurzbeschreibung: "Copy or save PDF pages as images." },
    url: "https://pdf.dusberger.com",
    status: "live",
    quellcode: "https://github.com/TDusberger/pdf-zu-bild",
  },
  {
    id: "pdf-ausfuellen",
    kategorie: "dokumente",
    name: "PDF ausfüllen & unterschreiben",
    kurzbeschreibung: "Formulare ausfüllen, Text einfügen und unterschreiben.",
    en: { name: "Fill in & sign PDF", kurzbeschreibung: "Fill in forms, add text and sign." },
    url: "https://ausfuellen.dusberger.com",
    status: "live",
    quellcode: "https://github.com/TDusberger/pdf-ausfuellen",
  },
  {
    id: "scanner",
    kategorie: "dokumente",
    name: "Handy-Scanner",
    kurzbeschreibung: "Belege mit dem Handy als PDF erfassen.",
    en: { name: "Phone scanner", kurzbeschreibung: "Scan receipts to PDF with your phone." },
    url: PLATZHALTER_URL, // wird bei status "bald" nicht verwendet
    status: "bald",
  },
  {
    id: "metadaten",
    kategorie: "datenschutz",
    name: "Metadaten entfernen",
    kurzbeschreibung: "Autor, GPS und andere versteckte Angaben aus Dateien entfernen.",
    en: { name: "Remove metadata", kurzbeschreibung: "Remove author, GPS and other hidden data from files." },
    url: "https://metadaten.dusberger.com",
    status: "live",
    quellcode: "https://github.com/TDusberger/metadaten",
  },
  {
    id: "anonymitaets-check",
    kategorie: "datenschutz",
    name: "Anonymitäts-Check",
    kurzbeschreibung: "Dateien auf personenbezogene Daten prüfen.",
    en: { name: "Anonymity check", kurzbeschreibung: "Check files for personal data." },
    url: "https://check.dusberger.com",
    status: "live",
    quellcode: "https://github.com/TDusberger/anonymitaets-check",
  },
  {
    id: "ki-spuren",
    kategorie: "ki",
    name: "KI\u2011Spuren-Check", // \u2011: kein Umbruch nach „KI-“
    kurzbeschreibung: "Office- und PDF-Dateien auf Spuren von KI\u2011Werkzeugen prüfen.",
    en: { name: "AI trace check", kurzbeschreibung: "Check Office and PDF files for traces of AI tools." },
    url: "https://ki-spuren.dusberger.com",
    status: "live",
    quellcode: "https://github.com/TDusberger/ki-spuren",
  },
  {
    id: "screen-recorder",
    kategorie: "video",
    name: "Screen-Recorder",
    kurzbeschreibung: "Bildschirmvideos aufnehmen und als MP4 speichern.",
    en: { name: "Screen recorder", kurzbeschreibung: "Record your screen and save it as MP4." },
    url: "https://screenrecorder.dusberger.com",
    status: "live",
    quellcode: "https://github.com/TDusberger/screen-recorder",
  },
  {
    id: "video",
    kategorie: "video",
    name: "Video kürzen",
    kurzbeschreibung: "Videos kürzen und Teile herausschneiden – auf eine genaue oder ungefähre Länge.",
    en: { name: "Trim video", kurzbeschreibung: "Trim videos and cut out parts – to an exact or approximate length." },
    url: "https://video.dusberger.com",
    status: "live",
    quellcode: "https://github.com/TDusberger/video-kuerzen",
  },
  {
    id: "textvergleich",
    kategorie: "text",
    name: "Textvergleich",
    kurzbeschreibung: "Zwei Textfassungen vergleichen.",
    en: { name: "Text compare", kurzbeschreibung: "Compare two versions of a text." },
    url: PLATZHALTER_URL,
    status: "bald",
  },
  {
    id: "csv",
    kategorie: "text",
    name: "CSV reparieren",
    kurzbeschreibung: "Umlaute und Trennzeichen reparieren.",
    en: { name: "Repair CSV", kurzbeschreibung: "Fix characters and separators." },
    url: PLATZHALTER_URL,
    status: "bald",
  },
  {
    id: "printer-finder",
    kategorie: "it",
    name: "Printer Finder",
    kurzbeschreibung: "Netzwerkdrucker finden und verbinden.",
    en: { name: "Printer Finder", kurzbeschreibung: "Find and connect network printers." },
    url: PLATZHALTER_URL,
    status: "bald",
  },
];

/** Alle Werkzeuge, die erscheinen ("live" und "bald"). */
export function sichtbareApps(apps: readonly App[] = APPS): App[] {
  return apps.filter((a) => a.status === "live" || a.status === "bald");
}

/** Verfügbare Werkzeuge mit Link ("live"). */
export function liveApps(apps: readonly App[] = APPS): App[] {
  return apps.filter((a) => a.status === "live");
}

/** Angekündigte Werkzeuge ("bald"). */
export function baldApps(apps: readonly App[] = APPS): App[] {
  return apps.filter((a) => a.status === "bald");
}

export interface KategorieMitApps {
  kategorie: Kategorie;
  live: App[];
  bald: App[];
}

/** Alle Kategorien mit ihren sichtbaren Werkzeugen, in der Reihenfolge von KATEGORIEN. */
export function kategorienMitApps(apps: readonly App[] = APPS): KategorieMitApps[] {
  return KATEGORIEN.map((k) => ({
    kategorie: k,
    live: liveApps(apps).filter((a) => a.kategorie === k.id),
    bald: baldApps(apps).filter((a) => a.kategorie === k.id),
  }));
}

/** Kategorien für die Startseite: alle mit mindestens einem sichtbaren Werkzeug (fertig oder in Arbeit). */
export function kategorienSeite(apps: readonly App[] = APPS): KategorieMitApps[] {
  return kategorienMitApps(apps).filter((k) => k.live.length + k.bald.length > 0);
}

/** Öffentliches Repository eines Werkzeugs; Fehler, wenn keins eingetragen ist (Build bricht ab). */
export function quellcodeVon(id: string, apps: readonly App[] = APPS): string {
  const app = apps.find((a) => a.id === id);
  if (!app?.quellcode) throw new Error(`apps.ts: kein Feld „quellcode“ für „${id}“`);
  if (!/^https:\/\/github\.com\/TDusberger\/[a-z0-9-]+$/.test(app.quellcode)) throw new Error(`apps.ts: „quellcode“ von „${id}“ ist keine Repo-Adresse`);
  return app.quellcode;
}

/** Name und Kurzbeschreibung in der gewünschten Sprache. */
export function appText(app: App, sprache: Sprache): { name: string; kurzbeschreibung: string } {
  return sprache === "en" ? app.en : { name: app.name, kurzbeschreibung: app.kurzbeschreibung };
}
