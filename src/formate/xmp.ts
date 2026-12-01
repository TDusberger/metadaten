// XMP- und IPTC-Blöcke: werden nur gemeinsam entfernt oder behalten. Für die Anzeige werden die
// wichtigsten Inhalte herausgelesen. Sie stehen immer unter „Weitere eingebettete Angaben“; enthält
// ein Block Ortsangaben, ist er mit `ort` markiert und zählt für die eine Ortswarnung der Datei.
import type { Angabe, Fund } from "../modell.ts";
import { angabenText, GERAET_WARNUNG } from "../modell.ts";
import { datumLesbar, kurz, u16be, u32be } from "./bytes.ts";
import { nurText, xmlUnesc } from "./xml.ts";

const XMP_FELDER: [string, string, boolean?][] = [
  ["dc:creator", "Urheber"],
  ["dc:rights", "Copyright"],
  ["xmpRights:Owner", "Rechteinhaber"],
  ["photoshop:Credit", "Bildnachweis"],
  ["photoshop:AuthorsPosition", "Position"],
  ["Iptc4xmpCore:CiEmailWork", "E-Mail"],
  ["Iptc4xmpCore:CiTelWork", "Telefon"],
  ["Iptc4xmpCore:CiUrlWork", "Webseite"],
  ["Iptc4xmpCore:CiAdrExtadr", "Adresse"],
  ["Iptc4xmpCore:CiAdrCity", "Ort (Kontakt)"],
  ["exifEX:CameraOwnerName", "Besitzer der Kamera"],
  ["aux:OwnerName", "Besitzer der Kamera"],
  ["exifEX:BodySerialNumber", "Seriennummer der Kamera"],
  ["aux:SerialNumber", "Seriennummer der Kamera"],
  ["exifEX:LensSerialNumber", "Seriennummer des Objektivs"],
  ["aux:LensSerialNumber", "Seriennummer des Objektivs"],
  ["exifEX:LensModel", "Objektiv"],
  ["aux:Lens", "Objektiv"],
  ["exifEX:ImageUniqueID", "Eindeutige Bildkennung"],
  ["exif:ImageUniqueID", "Eindeutige Bildkennung"],
  ["xmpMM:DocumentID", "Dokumentkennung"],
  ["xmpMM:OriginalDocumentID", "Ursprüngliche Dokumentkennung"],
  ["xmpMM:InstanceID", "Fassungskennung"],
  ["xmp:CreatorTool", "Software"],
  ["xmp:CreateDate", "Erstellt", true],
  ["xmp:ModifyDate", "Geändert", true],
  ["exif:DateTimeOriginal", "Aufnahme", true],
  ["photoshop:DateCreated", "Erstellt", true],
  ["dc:title", "Titel"],
  ["dc:description", "Beschreibung"],
  ["dc:subject", "Stichwörter"],
  ["tiff:Make", "Kamera"],
  ["tiff:Model", "Modell"],
  ["exif:GPSLatitude", "GPS-Breite"],
  ["exif:GPSLongitude", "GPS-Länge"],
  ["exif:GPSAltitude", "GPS-Höhe"],
  ["photoshop:City", "Ort"],
  ["photoshop:State", "Region"],
  ["photoshop:Country", "Land"],
  ["Iptc4xmpCore:Location", "Ort"],
  ["Iptc4xmpCore:CountryCode", "Ländercode"],
  ["pdf:Author", "Autor"],
  ["pdf:Producer", "Erzeuger"],
  ["pdf:Keywords", "Stichwörter"],
];

/** Felder, deren Vorkommen eine Seriennummer bedeutet (Warnung wie bei EXIF). */
const XMP_SERIE = /(exifEX:(Body|Lens)SerialNumber|aux:(Lens)?SerialNumber)/;

function xmpWert(xml: string, qname: string): string {
  const n = qname.replace(":", "\\:");
  // Attributform: <rdf:Description photoshop:City="…">
  const a = new RegExp(`\\s${n}\\s*=\\s*"([^"]*)"`).exec(xml);
  if (a) return xmlUnesc(a[1]);
  const e = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`).exec(xml);
  if (!e) return "";
  const lis = [...e[1].matchAll(/<rdf:li(?:\s[^>]*)?>([\s\S]*?)<\/rdf:li>/g)].map((m) => nurText(m[1]));
  return lis.length ? lis.filter(Boolean).join(", ") : nurText(e[1]);
}

export function xmpHatOrt(xml: string): boolean {
  return /exif:GPS(Latitude|Longitude)|photoshop:(City|State|Country)|Iptc4xmpCore:(Location|CountryCode)|Iptc4xmpExt:LocationShown|Iptc4xmpExt:LocationCreated/.test(xml);
}

/** Hinweis für Blöcke, die sich nicht feldweise bearbeiten lassen. */
export const NUR_GEMEINSAM = "Diese Angaben lassen sich nur gemeinsam entfernen oder behalten.";

/** Lesbare Inhalte eines XMP-Pakets (Name + Wert). */
export function xmpAngaben(xml: string): Angabe[] {
  const out: Angabe[] = [];
  for (const [q, name, datum] of XMP_FELDER) {
    const roh = xmpWert(xml, q);
    if (!roh) continue;
    const wert = kurz(datum ? datumLesbar(roh) : roh, 160);
    if (!out.some((a) => a.name === name && a.wert === wert)) out.push({ name, wert });
  }
  return out;
}

/** Fundstelle für einen XMP-Block. */
export function xmpFund(xml: string, id = "xmp"): Fund {
  const angaben = xmpAngaben(xml);
  return {
    id,
    gruppe: "weitere",
    titel: "Zusatzangaben (XMP)",
    wert: angabenText(angaben) || "Erweiterte Metadaten ohne lesbare Standardfelder",
    angaben: angaben.length ? angaben : undefined,
    behaltbar: true,
    ort: xmpHatOrt(xml) || undefined,
    hinweis: NUR_GEMEINSAM,
    warnung: XMP_SERIE.test(xml) ? GERAET_WARNUNG : undefined,
  };
}

// ---------- IPTC (Photoshop-Block, APP13) ----------

const IPTC_FELDER: Record<number, string> = {
  5: "Titel",
  25: "Stichwörter",
  55: "Erstellt",
  80: "Urheber",
  85: "Position",
  90: "Stadt",
  92: "Ortsteil",
  95: "Region",
  100: "Ländercode",
  101: "Land",
  105: "Überschrift",
  110: "Bildnachweis",
  115: "Herkunft",
  116: "Copyright",
  118: "Kontakt",
  120: "Beschreibung",
  122: "Verfasser der Beschreibung",
};
const IPTC_ORT = new Set([90, 92, 95, 100, 101]);

type IptcFeld = { feld: number; wert: string };

/** IPTC-Datensätze (Record 2) aus rohen IIM-Daten (0x1C …), z. B. EXIF-Tag 0x83BB. */
export function iptcDatensaetze(b: Uint8Array, start: number, ende: number): IptcFeld[] {
  const out: IptcFeld[] = [];
  let q = start;
  while (q + 5 <= ende && b[q] === 0x1c) {
    const rec = b[q + 1], ds = b[q + 2], l = u16be(b, q + 3);
    if (rec === 2 && (IPTC_FELDER[ds] || IPTC_ORT.has(ds))) out.push({ feld: ds, wert: new TextDecoder("utf-8").decode(b.slice(q + 5, q + 5 + l)) });
    q += 5 + l;
  }
  return out;
}

/** Liest IPTC-Datensätze (Record 2) aus einem Photoshop-Ressourcenblock („8BIM“). */
export function iptcLesen(b: Uint8Array): IptcFeld[] {
  const out: IptcFeld[] = [];
  let o = 0;
  while (o + 12 <= b.length) {
    if (!(b[o] === 0x38 && b[o + 1] === 0x42 && b[o + 2] === 0x49 && b[o + 3] === 0x4d)) break; // „8BIM“
    const id = u16be(b, o + 4);
    const namenLaenge = b[o + 6];
    let p = o + 7 + namenLaenge;
    if ((namenLaenge + 1) % 2) p++;
    const laenge = u32be(b, p);
    p += 4;
    if (id === 0x0404) out.push(...iptcDatensaetze(b, p, Math.min(b.length, p + laenge)));
    o = p + laenge + (laenge % 2);
  }
  return out;
}

export const iptcHatOrt = (felder: IptcFeld[]) => felder.some((f) => IPTC_ORT.has(f.feld));

export function iptcAngaben(felder: IptcFeld[]): Angabe[] {
  const out: Angabe[] = [];
  for (const f of felder) {
    if (!f.wert) continue;
    const wert = kurz(f.feld === 55 ? datumLesbar(f.wert.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3")) : f.wert, 160);
    const name = IPTC_FELDER[f.feld] ?? "Ortsangabe";
    if (!out.some((a) => a.name === name && a.wert === wert)) out.push({ name, wert });
  }
  return out;
}

export function iptcFund(b: Uint8Array, id = "iptc"): Fund {
  const felder = iptcLesen(b);
  const angaben = iptcAngaben(felder);
  return {
    id,
    gruppe: "weitere",
    titel: "Zusatzangaben (IPTC)",
    wert: angabenText(angaben) || "Photoshop-Ressourcen ohne IPTC-Texte (z. B. Vorschaubild, Bearbeitungsdaten)",
    angaben: angaben.length ? angaben : undefined,
    behaltbar: true,
    ort: iptcHatOrt(felder) || undefined,
    hinweis: NUR_GEMEINSAM,
  };
}
