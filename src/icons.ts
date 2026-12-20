// Symbole als Inline-SVG (24er-Raster, Strich 1,8, runde Enden – Stil wie auf www.dusberger.com).
// Keine style-Attribute (CSP), Farbe über currentColor.
import type { Art, Gruppe } from "./modell.ts";

const PFADE = {
  hochladen: '<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  schild: '<path d="M12 3 5 6v5c0 4.5 3 8.3 7 9.5 4-1.2 7-5 7-9.5V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
  dokument: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M8.5 13h7M8.5 16.5h7"/>',
  tabelle: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
  praesentation: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M7 12l3-3 2 2 4-4"/>',
  foto: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 15-4.5-4.5L8 19"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M8.5 17v-4h1.5a1.25 1.25 0 0 1 0 2.5H8.5"/><path d="M13 13v4h1a2 2 0 0 0 0-4h-1Z"/>',
  unbekannt: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M10 12.5a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2"/><path d="M12 18h.01"/>',
  personen: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  organisation: '<path d="M4 20V6l7-3v17"/><path d="M11 9h7a2 2 0 0 1 2 2v9"/><path d="M3 20h18M7 8h1M7 12h1M7 16h1M15 13h1M15 17h1"/>',
  ort: '<path d="M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  zeit: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  weitere: '<path d="M3.5 12.5V5a1.5 1.5 0 0 1 1.5-1.5h7.5l8 8-9 9-8-8Z"/><circle cx="8" cy="8" r="1.4"/>',
  pfeil: '<path d="m9 6 6 6-6 6"/>',
  warnung: '<path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  kommentar: '<path d="M20 15a2 2 0 0 1-2 2H8l-4 3.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9Z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  haken: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  herunterladen: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/>',
  schliessen: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  schloss: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2"/>',
  mond: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
} as const;

export type IconName = keyof typeof PFADE;

export function icon(name: IconName, klasse = "icon"): string {
  return `<svg class="${klasse}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PFADE[name]}</svg>`;
}

export const ART_ICON: Record<Art, IconName> = { dokument: "dokument", tabelle: "tabelle", praesentation: "praesentation", foto: "foto", pdf: "pdf" };
export const GRUPPEN_ICON: Record<Gruppe, IconName> = { personen: "personen", organisation: "organisation", ort: "ort", zeit: "zeit", weitere: "weitere" };

/** Logo „Schlüsselloch“ wie www.dusberger.com (Farben als SVG-Attribute, kein style-Attribut – CSP). */
export const LOGO = '<svg viewBox="0 0 100 100" width="30" height="30" aria-hidden="true" focusable="false"><rect x="14" y="14" width="72" height="72" rx="20" fill="none" stroke="#ffffff" stroke-width="8"/><circle cx="50" cy="43" r="11" fill="#e8b98a"/><path d="M44.5 50 L40 70 H60 L55.5 50 Z" fill="#e8b98a"/></svg>';
