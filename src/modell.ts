// Gemeinsames Datenmodell: Was in einer Datei gefunden wurde (Befund mit Fundstellen) und was der
// Nutzer damit tun möchte (Auswahl). Die Format-Module unter src/formate/ liefern Befunde und
// bereinigen nach einer Auswahl. Keine Abhängigkeit vom Browser – läuft auch in Node (Tests).

/** Gruppen nach Bedeutung – Reihenfolge = Anzeige-Reihenfolge. */
export type Gruppe = "personen" | "organisation" | "ort" | "zeit" | "weitere";

export const GRUPPEN: readonly { id: Gruppe; titel: string }[] = [
  { id: "personen", titel: "Personen" },
  { id: "organisation", titel: "Organisation" },
  { id: "ort", titel: "Ort" },
  { id: "zeit", titel: "Zeit und Gerät" },
  { id: "weitere", titel: "Weitere eingebettete Angaben" },
];

/**
 * Felder, die man über „Ändern“ auf einen eigenen Wert setzen kann. Derselbe Schlüssel in
 * verschiedenen Dateien = dasselbe Feld („Für alle Dateien übernehmen“).
 * Ort, Zeit, Gerät und Software sind bewusst NICHT dabei (keine Fälschung von Ort oder Zeit).
 */
export type Feld = "autor" | "zuletztVon" | "firma" | "titel" | "betreff" | "stichwoerter" | "kommentarAutoren" | "urheber" | "copyright";

export const FELD_NAMEN: Record<Feld, string> = {
  autor: "Autor",
  zuletztVon: "Zuletzt bearbeitet von",
  firma: "Firma",
  titel: "Titel",
  betreff: "Betreff",
  stichwoerter: "Stichwörter",
  kommentarAutoren: "Namen in Kommentaren und Änderungen",
  urheber: "Urheber",
  copyright: "Copyright",
};

/** Ersatzname für Kommentar-/Änderungsautoren, wenn der Nutzer nichts anderes einträgt. */
export const ERSATZ_AUTOR = "Autor";

export interface Fund {
  /** Stabil über erneutes Einlesen hinweg (für die Zusammenfassung nach dem Bereinigen). */
  id: string;
  gruppe: Gruppe;
  /** Verständlicher Name, z. B. „Autor“, „Aufnahmeort (GPS)“. */
  titel: string;
  /** Anzeige des gefundenen Werts (gekürzt, lesbar). */
  wert: string;
  /** Gesetzt, wenn „Ändern“ möglich ist. */
  feld?: Feld;
  /** false: nur „Entfernen“ (bzw. Ersetzen) – z. B. Kommentar-Autoren werden immer ersetzt. */
  behaltbar: boolean;
  /** Zusatzhinweis in der Zeile. */
  hinweis?: string;
  /** Enthält eine Ortsangabe – zählt für die eine Ortswarnung der Datei (Gruppe „Ort“). */
  ort?: boolean;
  /**
   * Einzelne Inhalte eines Sammelpostens (statt nur einer Anzahl), wichtigste zuerst. Die Übersicht
   * zeigt die ersten Kurzformen, ausgeklappt stehen alle mit Klartextnamen. `wert` = alle Kurzformen.
   */
  angaben?: Angabe[];
  /** Deutlich hervorgehobene Warnung in der Zeile, z. B. bei Seriennummern. */
  warnung?: string;
}

/** Eine einzelne Angabe in einem Sammelposten. */
export interface Angabe {
  /** Klartextname, z. B. „Belichtungszeit“. */
  name: string;
  /** Lesbarer Wert, z. B. „1/120 s“. */
  wert: string;
  /** Kurzform für die einzeilige Übersicht, z. B. „1/120 s“ oder „Blitz aus“ (sonst „Name: Wert“). */
  kurz?: string;
}

export function angabeKurz(a: Angabe): string {
  return a.kurz ?? `${a.name}: ${a.wert}`;
}

export function angabenText(liste: Angabe[]): string {
  return liste.map(angabeKurz).join(" · ");
}

/** Hinweis bei Seriennummern. */
export const GERAET_WARNUNG = "Ordnet das Foto eindeutig einem Gerät zu.";

export interface Inhalte {
  /** Kommentare in Office-Dateien. */
  kommentare?: { anzahl: number; autoren: string[] };
  /** Nachverfolgte Änderungen (Word). */
  aenderungen?: { anzahl: number; autoren: string[] };
  /** PDF: Anmerkungen/Kommentare und Formularfelder bleiben erhalten. */
  pdf?: { anmerkungen: number; autoren: string[]; formularfelder: number };
}

export type Art = "dokument" | "tabelle" | "praesentation" | "foto" | "pdf";

export interface Befund {
  /** Kurzname des Formats für die Anzeige, z. B. „Word-Dokument“. */
  formatName: string;
  art: Art;
  funde: Fund[];
  inhalte: Inhalte;
  /** Felder, die in dieser Datei neu gesetzt werden können, auch wenn sie fehlen. */
  setzbar: Feld[];
  /** Hinweise zum Format (z. B. PDF: Kommentare bleiben). */
  hinweise: string[];
}

export type Entscheidung = { art: "entfernen" } | { art: "behalten" } | { art: "aendern"; wert: string };

export interface Auswahl {
  /** Je Fund-ID; fehlt ein Eintrag, gilt „Entfernen“. */
  entscheidungen: Record<string, Entscheidung>;
  /** Felder, die neu gesetzt werden, obwohl die Datei sie (noch) nicht hat. */
  gesetzt: Partial<Record<Feld, string>>;
  /** Kommentare vollständig entfernen (Office). */
  kommentareEntfernen: boolean;
}

export const LEERE_AUSWAHL: Auswahl = { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: false };

/** Ergebnis der Auswahl für einen Fund: entfernen, behalten oder auf einen Wert setzen. */
export type Ziel = { aktion: "entfernen" } | { aktion: "behalten" } | { aktion: "setzen"; wert: string };

export function ziel(a: Auswahl, f: Fund | undefined, feld?: Feld): Ziel {
  const e = f ? a.entscheidungen[f.id] : undefined;
  if (e?.art === "behalten" && (!f || f.behaltbar)) return { aktion: "behalten" };
  if (e?.art === "aendern" && (f?.feld ?? feld)) return { aktion: "setzen", wert: e.wert };
  if (!f && feld && a.gesetzt[feld] !== undefined) return { aktion: "setzen", wert: a.gesetzt[feld]! };
  return { aktion: "entfernen" };
}

/** Ersatzname für Kommentar-/Änderungsautoren aus der Auswahl. */
export function ersatzAutor(a: Auswahl, f: Fund | undefined): string {
  const z = ziel(a, f, "kommentarAutoren");
  const w = z.aktion === "setzen" ? z.wert.trim() : "";
  return w || ERSATZ_AUTOR;
}

/** Fehler, die dem Nutzer als „nicht unterstützt“ gemeldet werden (statt eines Absturzes). */
export class NichtUnterstuetzt extends Error {}

export interface FormatModul {
  analysieren(bytes: Uint8Array): Promise<Befund>;
  bereinigen(bytes: Uint8Array, auswahl: Auswahl): Promise<Uint8Array>;
}
