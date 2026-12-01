// Formaterkennung am Dateiinhalt (nicht nur an der Endung) und Zuordnung zum Format-Modul.
import type { FormatModul } from "../modell.ts";
import { beginntMit } from "./bytes.ts";
import { jpeg } from "./jpeg.ts";
import { ooxml } from "./ooxml.ts";
import { pdf } from "./pdf.ts";
import { png } from "./png.ts";
import { webp } from "./webp.ts";

export type Erkennung = { modul: FormatModul } | { nicht: string };

export const NICHT_UNTERSTUETZT = "Format nicht unterstützt.";

export function erkennen(name: string, kopf: Uint8Array): Erkennung {
  const endung = name.toLowerCase().split(".").pop() ?? "";
  if (kopf[0] === 0xff && kopf[1] === 0xd8 && kopf[2] === 0xff) return { modul: jpeg };
  if (kopf[0] === 0x89 && beginntMit(kopf, "PNG", 1)) return { modul: png };
  if (beginntMit(kopf, "RIFF") && beginntMit(kopf, "WEBP", 8)) return { modul: webp };
  if (beginntMit(kopf, "PK\x03\x04")) {
    if (["odt", "ods", "odp", "odg", "epub", "zip", "jar", "apk"].includes(endung)) return { nicht: `${NICHT_UNTERSTUETZT} Unterstützt werden Word-, Excel- und PowerPoint-Dateien (.docx, .xlsx, .pptx).` };
    return { modul: ooxml };
  }
  // %PDF- in den ersten 1024 Bytes
  const pdfStart = new TextDecoder("latin1").decode(kopf.subarray(0, 1024)).indexOf("%PDF-");
  if (pdfStart >= 0) return { modul: pdf };
  if (kopf[0] === 0xd0 && kopf[1] === 0xcf && kopf[2] === 0x11 && kopf[3] === 0xe0) {
    return { nicht: `${NICHT_UNTERSTUETZT} Ältere Office-Dateien (.doc, .xls, .ppt) bitte zuerst in Word, Excel bzw. PowerPoint im neuen Format (.docx, .xlsx, .pptx) speichern.` };
  }
  if (beginntMit(kopf, "ftyp", 4)) {
    const marke = new TextDecoder("latin1").decode(kopf.subarray(8, 12));
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif|avis)$/.test(marke)) {
      return { nicht: `${NICHT_UNTERSTUETZT} HEIC-/AVIF-Fotos bitte zuerst als JPEG exportieren (z. B. in der Fotos-App „Kopie speichern als JPEG“).` };
    }
  }
  return { nicht: NICHT_UNTERSTUETZT };
}

/** „Bericht.docx“ → „Bericht-bereinigt.docx“ */
export function bereinigterName(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? `${name.slice(0, i)}-bereinigt${name.slice(i)}` : `${name}-bereinigt`;
}
