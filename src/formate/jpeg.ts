// JPEG: Metadaten-Segmente (EXIF, XMP, IPTC, Kommentare, Herstellerdaten) verlustfrei bearbeiten.
// Das Bild wird NICHT neu kodiert: Alle Bilddaten-Segmente (Tabellen, Frame, Scans) werden
// byte-gleich übernommen. Die Ausrichtung bleibt immer erhalten (notfalls als minimaler EXIF-Block).
import type { Auswahl, Befund, FormatModul, Fund } from "../modell.ts";
import { NichtUnterstuetzt, ziel } from "../modell.ts";
import { ascii, beginntMit, u16be, verbinden } from "./bytes.ts";
import { exifBereinigen, exifFunde, leeresTiff, tiffLesen, tiffSchreiben, type Tiff } from "./exif.ts";
import { iptcFund, xmpFund } from "./xmp.ts";

interface Segment {
  marker: number;
  /** Komplettes Segment inkl. Marker (bei SOS inkl. Bilddaten). */
  roh: Uint8Array;
  /** Nutzdaten nach dem Längenfeld. */
  daten: Uint8Array;
}

const EXIF_KENNUNG = "Exif\0\0";
const XMP_KENNUNG = "http://ns.adobe.com/xap/1.0/\0";
const XMP_ERW_KENNUNG = "http://ns.adobe.com/xmp/extension/\0";

export function jpegZerlegen(b: Uint8Array): { segmente: Segment[]; anhang: Uint8Array } {
  if (!(b[0] === 0xff && b[1] === 0xd8)) throw new NichtUnterstuetzt("Keine gültige JPEG-Datei.");
  const segmente: Segment[] = [];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new NichtUnterstuetzt("JPEG-Struktur beschädigt.");
    while (b[i + 1] === 0xff) i++; // Füllbytes
    const marker = b[i + 1];
    if (marker === 0xd9) {
      segmente.push({ marker, roh: b.subarray(i, i + 2), daten: new Uint8Array(0) });
      i += 2;
      break;
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      segmente.push({ marker, roh: b.subarray(i, i + 2), daten: new Uint8Array(0) });
      i += 2;
      continue;
    }
    if (i + 4 > b.length) throw new NichtUnterstuetzt("JPEG-Datei unvollständig.");
    const laenge = u16be(b, i + 2);
    let ende = i + 2 + laenge;
    if (ende > b.length) throw new NichtUnterstuetzt("JPEG-Datei unvollständig.");
    if (marker === 0xda) {
      // Bilddaten bis zum nächsten echten Marker (nicht FF00, nicht RSTn)
      let j = ende;
      while (j < b.length - 1) {
        if (b[j] === 0xff) {
          const n = b[j + 1];
          if (n !== 0x00 && n !== 0xff && !(n >= 0xd0 && n <= 0xd7)) break;
        }
        j++;
      }
      ende = j >= b.length - 1 ? b.length : j;
    }
    segmente.push({ marker, roh: b.subarray(i, ende), daten: b.subarray(i + 4, i + 2 + laenge) });
    i = ende;
  }
  return { segmente, anhang: b.subarray(i) };
}

type Art = "exif" | "xmp" | "iptc" | "kommentar" | "sonstige" | "jfxx" | "mpf" | "technik" | "bild";

function art(s: Segment): Art {
  const m = s.marker;
  if (m === 0xfe) return "kommentar";
  if (m < 0xe0 || m > 0xef) return "bild";
  if (m === 0xe0) return beginntMit(s.daten, "JFXX\0") ? "jfxx" : "technik"; // JFIF
  if (m === 0xe1 && beginntMit(s.daten, EXIF_KENNUNG)) return "exif";
  if (m === 0xe1 && (beginntMit(s.daten, XMP_KENNUNG) || beginntMit(s.daten, XMP_ERW_KENNUNG))) return "xmp";
  if (m === 0xe2 && beginntMit(s.daten, "ICC_PROFILE\0")) return "technik"; // Farbprofil
  if (m === 0xe2 && beginntMit(s.daten, "MPF\0")) return "mpf";
  if (m === 0xed && beginntMit(s.daten, "Photoshop 3.0\0")) return "iptc";
  if (m === 0xee && beginntMit(s.daten, "Adobe")) return "technik"; // Farbumwandlung – nötig zum Dekodieren
  return "sonstige";
}

/** Bilddaten-Segmente (alles außer APPn/COM) – für den Vergleich „Pixeldaten byte-gleich“. */
export function jpegBilddaten(b: Uint8Array): Uint8Array {
  const { segmente } = jpegZerlegen(b);
  return verbinden(segmente.filter((s) => art(s) === "bild").map((s) => s.roh));
}

function hatAnhang(anhang: Uint8Array): boolean {
  return anhang.some((x) => x !== 0);
}

function analysierenSync(b: Uint8Array): { befund: Befund; tiff: Tiff | null } {
  const { segmente, anhang } = jpegZerlegen(b);
  const funde: Fund[] = [];
  let tiff: Tiff | null = null;
  const sonstige: string[] = [];
  for (const s of segmente) {
    const a = art(s);
    if (a === "exif" && !tiff) {
      tiff = tiffLesen(s.daten.subarray(6));
      if (tiff) funde.push(...exifFunde(tiff));
    } else if (a === "exif") sonstige.push("weiterer EXIF-Block");
    else if (a === "xmp" && !funde.some((f) => f.id === "xmp")) {
      const xml = new TextDecoder("utf-8").decode(s.daten);
      funde.push(xmpFund(xml));
    } else if (a === "iptc" && !funde.some((f) => f.id === "iptc")) funde.push(iptcFund(s.daten.subarray(14)));
    else if (a === "kommentar" && !funde.some((f) => f.id === "jpeg:kommentar")) {
      funde.push({ id: "jpeg:kommentar", gruppe: "weitere", titel: "JPEG-Kommentar", wert: new TextDecoder("utf-8").decode(s.daten).replace(/\0+$/, "").trim().slice(0, 200) || "(leer)", behaltbar: true });
    } else if (a === "jfxx") sonstige.push("Vorschaubild (JFIF)");
    else if (a === "sonstige") {
      const kennung = ascii(s.daten, 0, 16).split("\0")[0].replace(/[^\x20-\x7e]/g, "").trim();
      sonstige.push(`APP${s.marker - 0xe0}${kennung ? ` (${kennung})` : ""}`);
    }
  }
  if (sonstige.length) funde.push({ id: "jpeg:sonstige", gruppe: "weitere", titel: "Sonstige Zusatzdaten (Hersteller, Programme)", wert: [...new Set(sonstige)].join(", "), behaltbar: true });
  if (segmente.some((s) => art(s) === "mpf") || hatAnhang(anhang)) {
    funde.push({ id: "jpeg:anhang", gruppe: "weitere", titel: "Angehängte Daten (z. B. Zusatzbilder, Bewegtbild)", wert: `${Math.max(1, Math.round(anhang.length / 1024))} KB hinter dem Bild`, behaltbar: true });
  }
  return {
    befund: { formatName: "JPEG-Foto", art: "foto", funde, inhalte: {}, setzbar: ["urheber", "copyright"], hinweise: [] },
    tiff,
  };
}

async function analysieren(b: Uint8Array): Promise<Befund> {
  return analysierenSync(b).befund;
}

async function bereinigen(b: Uint8Array, a: Auswahl): Promise<Uint8Array> {
  const { befund, tiff } = analysierenSync(b);
  const { segmente, anhang } = jpegZerlegen(b);
  const fund = (id: string) => befund.funde.find((f) => f.id === id);
  const behalten = (id: string) => ziel(a, fund(id)).aktion === "behalten";

  // Neuer EXIF-Block (oder keiner)
  let exifSegment: Uint8Array | null = null;
  const neu = exifBereinigen(tiff ?? leeresTiff(), a, befund.funde);
  if (neu) {
    let tiffBytes = tiffSchreiben(neu);
    if (tiffBytes.length + 8 > 0xffff && neu.vorschau) tiffBytes = tiffSchreiben({ ...neu, vorschau: undefined, ifd1: [] });
    if (tiffBytes.length + 8 > 0xffff) throw new Error("EXIF-Block zu groß.");
    const laenge = tiffBytes.length + 8;
    exifSegment = verbinden([new Uint8Array([0xff, 0xe1, laenge >> 8, laenge & 255]), new TextEncoder().encode(EXIF_KENNUNG), tiffBytes]);
  }

  const teile: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  let exifGeschrieben = false;
  const exifEinfuegen = () => {
    if (exifSegment && !exifGeschrieben) teile.push(exifSegment);
    exifGeschrieben = true;
  };
  let ersteExif = true;
  for (const s of segmente) {
    const x = art(s);
    // EXIF dort einsetzen, wo es war – sonst hinter JFIF bzw. direkt nach SOI
    if (x === "exif") {
      if (ersteExif) exifEinfuegen();
      else if (behalten("jpeg:sonstige")) teile.push(s.roh);
      ersteExif = false;
      continue;
    }
    if (!exifGeschrieben && !(x === "technik" && s.marker === 0xe0)) exifEinfuegen();
    if (x === "bild" || x === "technik") teile.push(s.roh);
    else if (x === "xmp" && behalten("xmp")) teile.push(s.roh);
    else if (x === "iptc" && behalten("iptc")) teile.push(s.roh);
    else if (x === "kommentar" && behalten("jpeg:kommentar")) teile.push(s.roh);
    else if ((x === "sonstige" || x === "jfxx") && behalten("jpeg:sonstige")) teile.push(s.roh);
    else if (x === "mpf" && behalten("jpeg:anhang")) teile.push(s.roh);
  }
  if (behalten("jpeg:anhang")) teile.push(anhang);
  return verbinden(teile);
}

export const jpeg: FormatModul = { analysieren, bereinigen };
