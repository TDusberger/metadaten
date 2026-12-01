// PNG: Textangaben (tEXt, iTXt, zTXt), EXIF (eXIf), Änderungszeit (tIME) und unbekannte
// Zusatz-Chunks entfernen oder behalten. Bilddaten und Darstellungs-Chunks bleiben byte-gleich.
// Eine EXIF-Ausrichtung bleibt erhalten (minimaler eXIf-Block).
import { unzlibSync } from "fflate";
import type { Auswahl, Befund, FormatModul, Fund, Gruppe } from "../modell.ts";
import { NichtUnterstuetzt, ziel } from "../modell.ts";
import { ascii, datumLesbar, kurz, latin1, schreibeU32be, u32be, verbinden } from "./bytes.ts";
import { ausrichtung, exifBereinigen, exifFunde, tiffLesen, tiffSchreiben } from "./exif.ts";
import { xmpFund } from "./xmp.ts";

const SIGNATUR = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

interface Chunk {
  typ: string;
  daten: Uint8Array;
  roh: Uint8Array;
}

export function pngZerlegen(b: Uint8Array): Chunk[] {
  if (!SIGNATUR.every((x, i) => b[i] === x)) throw new NichtUnterstuetzt("Keine gültige PNG-Datei.");
  const out: Chunk[] = [];
  let o = 8;
  while (o + 12 <= b.length) {
    const l = u32be(b, o);
    const typ = ascii(b, o + 4, 4);
    if (o + 12 + l > b.length) throw new NichtUnterstuetzt("PNG-Datei unvollständig.");
    out.push({ typ, daten: b.subarray(o + 8, o + 8 + l), roh: b.subarray(o, o + 12 + l) });
    o += 12 + l;
    if (typ === "IEND") break;
  }
  return out;
}

/** Chunks, die für die Darstellung nötig oder harmlos sind – bleiben immer. */
const DARSTELLUNG = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "hIST", "pHYs", "sPLT", "cICP", "mDCv", "cLLI", "acTL", "fcTL", "fdAT"]);
const TEXT = new Set(["tEXt", "zTXt", "iTXt"]);

const SCHLUESSEL: Record<string, { gruppe: Gruppe; titel: string; datum?: boolean }> = {
  title: { gruppe: "weitere", titel: "Titel" },
  author: { gruppe: "personen", titel: "Autor" },
  description: { gruppe: "weitere", titel: "Beschreibung" },
  copyright: { gruppe: "weitere", titel: "Copyright" },
  "creation time": { gruppe: "zeit", titel: "Erstellt am", datum: true },
  software: { gruppe: "zeit", titel: "Software" },
  disclaimer: { gruppe: "weitere", titel: "Haftungsausschluss" },
  warning: { gruppe: "weitere", titel: "Warnhinweis" },
  source: { gruppe: "zeit", titel: "Gerät (Quelle)" },
  comment: { gruppe: "weitere", titel: "Kommentar" },
  "date:create": { gruppe: "zeit", titel: "Erstellt am", datum: true },
  "date:modify": { gruppe: "zeit", titel: "Geändert am", datum: true },
  "date:timestamp": { gruppe: "zeit", titel: "Zeitstempel", datum: true },
  parameters: { gruppe: "weitere", titel: "Erzeugungsparameter (KI-Bildgenerator)" },
  prompt: { gruppe: "weitere", titel: "Erzeugungsparameter (KI-Bildgenerator)" },
};

function textChunkLesen(c: Chunk): { schluessel: string; wert: string } {
  const d = c.daten;
  const null1 = d.indexOf(0);
  const schluessel = latin1(d.subarray(0, null1 < 0 ? d.length : null1));
  if (null1 < 0) return { schluessel, wert: "" };
  try {
    if (c.typ === "tEXt") return { schluessel, wert: latin1(d.subarray(null1 + 1)) };
    if (c.typ === "zTXt") return { schluessel, wert: latin1(unzlibSync(d.subarray(null1 + 2))) };
    // iTXt: Schlüssel\0 Flag Methode Sprache\0 übersetzter Schlüssel\0 Text
    const komprimiert = d[null1 + 1] === 1;
    let p = null1 + 3;
    p = d.indexOf(0, p) + 1;
    p = d.indexOf(0, p) + 1;
    const roh = d.subarray(p);
    return { schluessel, wert: new TextDecoder("utf-8").decode(komprimiert ? unzlibSync(roh) : roh) };
  } catch {
    return { schluessel, wert: "(nicht lesbar)" };
  }
}

/** ImageMagick legt EXIF als Hex-Text ab („Raw profile type exif“). */
function rohprofilBytes(wert: string): Uint8Array | null {
  const m = /^\s*\S+\s+\d+\s+([0-9a-f\s]+)$/i.exec(wert);
  if (!m) return null;
  const hex = m[1].replace(/\s+/g, "");
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Ordnet jedem Metadaten-Chunk eine Fund-ID zu (stabil: Schlüssel + laufende Nummer). */
function zuordnen(chunks: Chunk[]) {
  const zaehler = new Map<string, number>();
  const funde: Fund[] = [];
  const idVon = new Map<Chunk, string>();
  let tiff = null as ReturnType<typeof tiffLesen>;
  for (const c of chunks) {
    if (DARSTELLUNG.has(c.typ)) continue;
    if (TEXT.has(c.typ)) {
      const { schluessel, wert } = textChunkLesen(c);
      const k = schluessel.toLowerCase();
      const n = zaehler.get(k) ?? 0;
      zaehler.set(k, n + 1);
      const id = `png:text:${k}:${n}`;
      idVon.set(c, id);
      if (k === "xml:com.adobe.xmp") {
        funde.push(xmpFund(wert, id));
        continue;
      }
      if (k.startsWith("raw profile type")) {
        const roh = rohprofilBytes(wert);
        const t = roh ? tiffLesen(roh.subarray(roh[0] === 0x45 ? 6 : 0)) : null;
        const gps = !!t?.gps.length;
        funde.push({ id, gruppe: gps ? "ort" : "zeit", titel: gps ? "Aufnahmeort und Kameradaten (Textblock)" : `Eingebettete Profildaten (${schluessel.slice(17)})`, wert: gps ? "GPS-Koordinaten vorhanden" : `${Math.round(wert.length / 2048)} KB`, behaltbar: true, ort: gps || undefined });
        continue;
      }
      const s = SCHLUESSEL[k] ?? { gruppe: "weitere" as Gruppe, titel: `Textangabe „${kurz(schluessel, 40)}“` };
      funde.push({ id, gruppe: s.gruppe, titel: s.titel, wert: (s.datum ? datumLesbar(wert) : kurz(wert, 200)) || "(leer)", behaltbar: true });
    } else if (c.typ === "eXIf") {
      idVon.set(c, "png:exif");
      tiff = tiffLesen(c.daten);
      if (tiff) {
        // Ein Block – nur Entfernen/Behalten; einzelne Angaben werden zur Information angezeigt
        const einzel = exifFunde(tiff, "png:");
        const gps = einzel.find((f) => f.ort);
        const teile = einzel.filter((f) => !f.ort).map((f) => `${f.titel}: ${f.wert}`);
        if (gps || teile.length) {
          funde.push({
            id: "png:exif", gruppe: gps ? "ort" : "zeit", titel: gps ? "Aufnahmeort und weitere EXIF-Angaben" : "EXIF-Angaben (Kamera, Datum …)",
            wert: kurz([gps ? `GPS: ${gps.wert}` : "", ...teile].filter(Boolean).join(" · "), 220), behaltbar: true, ort: gps ? true : undefined,
          });
        }
      }
    } else if (c.typ === "tIME") {
      idVon.set(c, "png:time");
      const d = c.daten;
      const w = d.length >= 7 ? `${String(d[3]).padStart(2, "0")}.${String(d[2]).padStart(2, "0")}.${(d[0] << 8) | d[1]}, ${String(d[4]).padStart(2, "0")}:${String(d[5]).padStart(2, "0")}` : "";
      funde.push({ id: "png:time", gruppe: "zeit", titel: "Zuletzt geändert", wert: w, behaltbar: true });
    } else {
      idVon.set(c, "png:sonstige");
      const f = funde.find((x) => x.id === "png:sonstige");
      if (f) f.wert += `, ${c.typ}`;
      else funde.push({ id: "png:sonstige", gruppe: "weitere", titel: "Sonstige Zusatzdaten", wert: c.typ, behaltbar: true });
    }
  }
  return { funde, idVon, tiff };
}

function crc32(b: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunkBauen(typ: string, daten: Uint8Array): Uint8Array {
  const kopf = new TextEncoder().encode(typ);
  return verbinden([schreibeU32be(daten.length), kopf, daten, schreibeU32be(crc32(verbinden([kopf, daten])))]);
}

async function analysieren(b: Uint8Array): Promise<Befund> {
  const { funde } = zuordnen(pngZerlegen(b));
  return { formatName: "PNG-Bild", art: "foto", funde, inhalte: {}, setzbar: [], hinweise: [] };
}

async function bereinigen(b: Uint8Array, a: Auswahl): Promise<Uint8Array> {
  const chunks = pngZerlegen(b);
  const { funde, idVon, tiff } = zuordnen(chunks);
  const teile: Uint8Array[] = [new Uint8Array(SIGNATUR)];
  for (const c of chunks) {
    const id = idVon.get(c);
    if (!id) { teile.push(c.roh); continue; }
    const behalten = ziel(a, funde.find((f) => f.id === id)).aktion === "behalten";
    if (behalten) { teile.push(c.roh); continue; }
    // eXIf entfernt: Ausrichtung als minimalen Block erhalten
    if (id === "png:exif" && tiff && ausrichtung(tiff) !== undefined) {
      const rest = exifBereinigen(tiff, { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: false }, [], "", false);
      if (rest) teile.push(chunkBauen("eXIf", tiffSchreiben(rest)));
    }
  }
  return verbinden(teile);
}

export const png: FormatModul = { analysieren, bereinigen };
