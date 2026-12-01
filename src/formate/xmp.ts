// XMP- und IPTC-Blöcke: werden als Ganzes entfernt oder behalten. Für die Anzeige werden die
// wichtigsten Inhalte herausgelesen; enthält ein Block Ortsangaben, steht er unter „Ort“.
import type { Fund } from "../modell.ts";
import { datumLesbar, kurz, u16be, u32be } from "./bytes.ts";
import { nurText, xmlUnesc } from "./xml.ts";

const XMP_FELDER: [string, string, boolean?][] = [
  ["dc:creator", "Urheber"],
  ["dc:rights", "Copyright"],
  ["photoshop:AuthorsPosition", "Position"],
  ["xmp:CreatorTool", "Software"],
  ["xmp:CreateDate", "Erstellt", true],
  ["exif:DateTimeOriginal", "Aufnahme", true],
  ["photoshop:DateCreated", "Erstellt", true],
  ["dc:title", "Titel"],
  ["dc:description", "Beschreibung"],
  ["dc:subject", "Stichwörter"],
  ["tiff:Make", "Kamera"],
  ["tiff:Model", "Modell"],
  ["photoshop:City", "Ort"],
  ["photoshop:State", "Region"],
  ["photoshop:Country", "Land"],
  ["Iptc4xmpCore:Location", "Ort"],
  ["pdf:Author", "Autor"],
  ["pdf:Producer", "Erzeuger"],
  ["pdf:Keywords", "Stichwörter"],
];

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

/** Fundstelle für einen XMP-Block. */
export function xmpFund(xml: string, id = "xmp"): Fund {
  const teile: string[] = [];
  for (const [q, name, datum] of XMP_FELDER) {
    const w = xmpWert(xml, q);
    if (w && !teile.some((t) => t === `${name}: ${w}`)) teile.push(`${name}: ${datum ? datumLesbar(w) : w}`);
  }
  const ort = xmpHatOrt(xml);
  if (/exif:GPS(Latitude|Longitude)/.test(xml)) teile.unshift("GPS-Koordinaten");
  return {
    id,
    gruppe: ort ? "ort" : "weitere",
    titel: ort ? "Aufnahmeort und weitere Angaben (XMP)" : "XMP-Metadaten",
    wert: kurz(teile.join(" · ") || "Erweiterte Metadaten", 200),
    behaltbar: true,
    ort: ort || undefined,
    hinweis: "Wird als Ganzes entfernt oder behalten.",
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
  101: "Land",
  105: "Überschrift",
  110: "Quelle",
  115: "Herkunft",
  116: "Copyright",
  120: "Beschreibung",
  122: "Verfasser der Beschreibung",
};
const IPTC_ORT = new Set([90, 92, 95, 100, 101]);

/** Liest IPTC-Datensätze (Record 2) aus einem Photoshop-Ressourcenblock („8BIM“). */
export function iptcLesen(b: Uint8Array): { feld: number; wert: string }[] {
  const out: { feld: number; wert: string }[] = [];
  let o = 0;
  while (o + 12 <= b.length) {
    if (!(b[o] === 0x38 && b[o + 1] === 0x42 && b[o + 2] === 0x49 && b[o + 3] === 0x4d)) break; // „8BIM“
    const id = u16be(b, o + 4);
    const namenLaenge = b[o + 6];
    let p = o + 7 + namenLaenge;
    if ((namenLaenge + 1) % 2) p++;
    const laenge = u32be(b, p);
    p += 4;
    if (id === 0x0404) {
      let q = p;
      while (q + 5 <= p + laenge && b[q] === 0x1c) {
        const rec = b[q + 1], ds = b[q + 2], l = u16be(b, q + 3);
        if (rec === 2 && IPTC_FELDER[ds]) out.push({ feld: ds, wert: new TextDecoder("utf-8").decode(b.slice(q + 5, q + 5 + l)) });
        if (rec === 2 && IPTC_ORT.has(ds) && !IPTC_FELDER[ds]) out.push({ feld: ds, wert: "" });
        q += 5 + l;
      }
    }
    o = p + laenge + (laenge % 2);
  }
  return out;
}

export function iptcFund(b: Uint8Array, id = "iptc"): Fund {
  const felder = iptcLesen(b);
  const ort = felder.some((f) => IPTC_ORT.has(f.feld));
  const teile = felder.filter((f) => f.wert).map((f) => `${IPTC_FELDER[f.feld]}: ${f.feld === 55 ? datumLesbar(f.wert.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3")) : f.wert}`);
  return {
    id,
    gruppe: ort ? "ort" : "weitere",
    titel: ort ? "Ortsangaben und weitere Angaben (IPTC)" : "IPTC-/Photoshop-Angaben",
    wert: kurz(teile.join(" · ") || "Photoshop-Ressourcen (z. B. Vorschaubild, Bearbeitungsdaten)", 200),
    behaltbar: true,
    ort: ort || undefined,
    hinweis: "Wird als Ganzes entfernt oder behalten.",
  };
}
