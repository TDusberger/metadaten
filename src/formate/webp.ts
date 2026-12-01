// WebP: EXIF- und XMP-Chunk entfernen oder behalten. Bilddaten bleiben byte-gleich; RIFF-Länge und
// die Kennzeichen im VP8X-Kopf werden angepasst. Eine EXIF-Ausrichtung bleibt erhalten.
import type { Auswahl, Befund, FormatModul, Fund } from "../modell.ts";
import { NichtUnterstuetzt, ziel } from "../modell.ts";
import { ascii, beginntMit, kurz, schreibeU32le, u32le, verbinden } from "./bytes.ts";
import { ausrichtung, exifBereinigen, exifFunde, tiffLesen, tiffSchreiben, type Tiff } from "./exif.ts";
import { xmpFund } from "./xmp.ts";

interface Chunk {
  typ: string;
  daten: Uint8Array;
}

export function webpZerlegen(b: Uint8Array): Chunk[] {
  if (!beginntMit(b, "RIFF") || !beginntMit(b, "WEBP", 8)) throw new NichtUnterstuetzt("Keine gültige WebP-Datei.");
  const ende = Math.min(b.length, 8 + u32le(b, 4));
  const out: Chunk[] = [];
  let o = 12;
  while (o + 8 <= ende) {
    const typ = ascii(b, o, 4);
    const l = u32le(b, o + 4);
    if (o + 8 + l > ende) throw new NichtUnterstuetzt("WebP-Datei unvollständig.");
    out.push({ typ, daten: b.subarray(o + 8, o + 8 + l) });
    o += 8 + l + (l % 2);
  }
  return out;
}

function exifTiff(d: Uint8Array): Tiff | null {
  return tiffLesen(beginntMit(d, "Exif\0\0") ? d.subarray(6) : d);
}

function funde(chunks: Chunk[]): Fund[] {
  const out: Fund[] = [];
  for (const c of chunks) {
    if (c.typ === "EXIF" && !out.some((f) => f.id === "webp:exif")) {
      const t = exifTiff(c.daten);
      const einzel = t ? exifFunde(t, "webp:") : [];
      const gps = einzel.find((f) => f.ort);
      const teile = einzel.filter((f) => !f.ort).map((f) => `${f.titel}: ${f.wert}`);
      if (gps || teile.length || !t) {
        out.push({
          id: "webp:exif", gruppe: gps ? "ort" : "zeit", titel: gps ? "Aufnahmeort und weitere EXIF-Angaben" : "EXIF-Angaben (Kamera, Datum …)",
          wert: kurz([gps ? `GPS: ${gps.wert}` : "", ...teile].filter(Boolean).join(" · ") || "EXIF-Block", 220), behaltbar: true, ort: gps ? true : undefined,
        });
      }
    }
    if (c.typ === "XMP " && !out.some((f) => f.id === "webp:xmp")) out.push(xmpFund(new TextDecoder("utf-8").decode(c.daten), "webp:xmp"));
  }
  return out;
}

async function analysieren(b: Uint8Array): Promise<Befund> {
  return { formatName: "WebP-Bild", art: "foto", funde: funde(webpZerlegen(b)), inhalte: {}, setzbar: [], hinweise: [] };
}

async function bereinigen(b: Uint8Array, a: Auswahl): Promise<Uint8Array> {
  const chunks = webpZerlegen(b);
  const f = funde(chunks);
  const behalten = (id: string) => ziel(a, f.find((x) => x.id === id)).aktion === "behalten";
  const neu: Chunk[] = [];
  for (const c of chunks) {
    if (c.typ === "EXIF" && !behalten("webp:exif")) {
      const t = exifTiff(c.daten);
      if (t && ausrichtung(t) !== undefined) {
        const rest = exifBereinigen(t, { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: false }, [], "", false);
        if (rest) neu.push({ typ: "EXIF", daten: tiffSchreiben(rest) });
      }
      continue;
    }
    if (c.typ === "XMP " && !behalten("webp:xmp")) continue;
    neu.push(c);
  }
  // VP8X-Kennzeichen anpassen (EXIF 0x08, XMP 0x04)
  const vp8x = neu.find((c) => c.typ === "VP8X");
  if (vp8x) {
    const d = vp8x.daten.slice();
    d[0] &= ~(0x08 | 0x04);
    if (neu.some((c) => c.typ === "EXIF")) d[0] |= 0x08;
    if (neu.some((c) => c.typ === "XMP ")) d[0] |= 0x04;
    vp8x.daten = d;
  }
  const teile: Uint8Array[] = [];
  for (const c of neu) {
    teile.push(new TextEncoder().encode(c.typ), schreibeU32le(c.daten.length), c.daten);
    if (c.daten.length % 2) teile.push(new Uint8Array(1));
  }
  const koerper = verbinden(teile);
  return verbinden([new TextEncoder().encode("RIFF"), schreibeU32le(koerper.length + 4), new TextEncoder().encode("WEBP"), koerper]);
}

export const webp: FormatModul = { analysieren, bereinigen };
