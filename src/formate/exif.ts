// EXIF (TIFF-Struktur) lesen, nach Bedeutung einordnen und gezielt neu aufbauen.
// Wird von JPEG (APP1), PNG (eXIf) und WebP (EXIF-Chunk) gemeinsam genutzt.
//
// Neuaufbau: Die Einträge werden mit ihren Rohwerten (in der ursprünglichen Byte-Reihenfolge)
// übernommen, nur Zeiger (Exif-, GPS-, Interop-IFD, Vorschaubild) werden neu berechnet.
// Die Ausrichtung (Orientation, 0x0112) bleibt IMMER erhalten und wird nicht angezeigt.
import type { Auswahl, Fund, Gruppe } from "../modell.ts";
import { ziel } from "../modell.ts";
import { datumLesbar, kurz } from "./bytes.ts";

const GROESSE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };

export interface Eintrag {
  tag: number;
  typ: number;
  anzahl: number;
  /** Rohwert (Länge = anzahl × Typgröße), Byte-Reihenfolge wie im Original. */
  wert: Uint8Array;
}

export interface Tiff {
  le: boolean;
  ifd0: Eintrag[];
  exif: Eintrag[];
  gps: Eintrag[];
  interop: Eintrag[];
  ifd1: Eintrag[];
  vorschau?: Uint8Array;
}

const T = {
  EXIF_ZEIGER: 0x8769,
  GPS_ZEIGER: 0x8825,
  INTEROP_ZEIGER: 0xa005,
  VORSCHAU_OFFSET: 0x0201,
  VORSCHAU_LAENGE: 0x0202,
  AUSRICHTUNG: 0x0112,
  KUENSTLER: 0x013b,
  COPYRIGHT: 0x8298,
} as const;

const ZEIGER = new Set<number>([T.EXIF_ZEIGER, T.GPS_ZEIGER, T.INTEROP_ZEIGER]);

export function tiffLesen(b: Uint8Array): Tiff | null {
  if (b.length < 8) return null;
  const le = b[0] === 0x49 && b[1] === 0x49;
  if (!le && !(b[0] === 0x4d && b[1] === 0x4d)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => dv.getUint16(o, le);
  const u32 = (o: number) => dv.getUint32(o, le);
  if (u16(2) !== 42) return null;
  const besucht = new Set<number>();

  const ifdLesen = (o: number): { eintraege: Eintrag[]; naechstes: number } => {
    if (!o || o + 2 > b.length || besucht.has(o)) return { eintraege: [], naechstes: 0 };
    besucht.add(o);
    const n = u16(o);
    const eintraege: Eintrag[] = [];
    for (let i = 0; i < n; i++) {
      const e = o + 2 + i * 12;
      if (e + 12 > b.length) break;
      const tag = u16(e), typ = u16(e + 2), anzahl = u32(e + 4);
      const g = GROESSE[typ];
      if (!g) continue;
      const laenge = g * anzahl;
      if (laenge > b.length) continue;
      const start = laenge <= 4 ? e + 8 : u32(e + 8);
      if (start + laenge > b.length) continue;
      eintraege.push({ tag, typ, anzahl, wert: b.slice(start, start + laenge) });
    }
    const nx = o + 2 + n * 12;
    return { eintraege, naechstes: nx + 4 <= b.length ? u32(nx) : 0 };
  };
  const zeigerWert = (e: Eintrag | undefined) => (e && e.wert.length >= 4 ? new DataView(e.wert.buffer, e.wert.byteOffset, 4).getUint32(0, le) : 0);

  const ifd0 = ifdLesen(u32(4));
  const exif = ifdLesen(zeigerWert(ifd0.eintraege.find((e) => e.tag === T.EXIF_ZEIGER)));
  const gps = ifdLesen(zeigerWert(ifd0.eintraege.find((e) => e.tag === T.GPS_ZEIGER)));
  const interop = ifdLesen(zeigerWert(exif.eintraege.find((e) => e.tag === T.INTEROP_ZEIGER)));
  const ifd1 = ifdLesen(ifd0.naechstes);
  let vorschau: Uint8Array | undefined;
  const vo = zeigerWert(ifd1.eintraege.find((e) => e.tag === T.VORSCHAU_OFFSET));
  const vl = zeigerWert(ifd1.eintraege.find((e) => e.tag === T.VORSCHAU_LAENGE));
  if (vo && vl && vo + vl <= b.length) vorschau = b.slice(vo, vo + vl);
  return {
    le,
    ifd0: ifd0.eintraege.filter((e) => !ZEIGER.has(e.tag)),
    exif: exif.eintraege.filter((e) => !ZEIGER.has(e.tag)),
    gps: gps.eintraege,
    interop: interop.eintraege,
    ifd1: ifd1.eintraege.filter((e) => e.tag !== T.VORSCHAU_OFFSET && e.tag !== T.VORSCHAU_LAENGE),
    vorschau,
  };
}

/** Schreibt eine TIFF-Struktur (Header + IFDs). Leere IFDs entfallen samt Zeiger. */
export function tiffSchreiben(t: Tiff): Uint8Array {
  const le = t.le;
  let pos = 8;
  const alle = [t.ifd0, t.exif, t.gps, t.interop, t.ifd1].flat();
  const platz = 64 + alle.reduce((s, e) => s + e.wert.length + 14, 0) + 5 * 24 + (t.vorschau?.length ?? 0);
  const puffer = new Uint8Array(platz);
  const dv = new DataView(puffer.buffer);
  const w16 = (o: number, v: number) => dv.setUint16(o, v, le);
  const w32 = (o: number, v: number) => dv.setUint32(o, v >>> 0, le);

  const zeigerEintrag = (tag: number): Eintrag => ({ tag, typ: 4, anzahl: 1, wert: new Uint8Array(4) });

  /** Schreibt ein IFD an pos; liefert Offset des IFD und Funktionen zum Nachtragen von Zeigern. */
  const ifdSchreiben = (eintraege: Eintrag[]) => {
    const liste = [...eintraege].sort((a, b) => a.tag - b.tag);
    const start = pos;
    w16(start, liste.length);
    let daten = start + 2 + liste.length * 12 + 4;
    const zeigerStellen = new Map<number, number>();
    liste.forEach((e, i) => {
      const o = start + 2 + i * 12;
      w16(o, e.tag);
      w16(o + 2, e.typ);
      w32(o + 4, e.anzahl);
      if (e.wert.length <= 4) {
        puffer.set(e.wert, o + 8);
        zeigerStellen.set(e.tag, o + 8);
      } else {
        if (daten % 2) daten++;
        w32(o + 8, daten);
        puffer.set(e.wert, daten);
        daten += e.wert.length;
      }
    });
    const naechstesStelle = start + 2 + liste.length * 12;
    w32(naechstesStelle, 0);
    pos = daten + (daten % 2);
    return { start, zeigerStellen, naechstesStelle };
  };

  // Header
  puffer[0] = puffer[1] = le ? 0x49 : 0x4d;
  w16(2, 42);
  w32(4, 8);

  const hatExif = t.exif.length > 0 || t.interop.length > 0;
  const hatGps = t.gps.length > 0;
  const ifd0 = ifdSchreiben([...t.ifd0, ...(hatExif ? [zeigerEintrag(T.EXIF_ZEIGER)] : []), ...(hatGps ? [zeigerEintrag(T.GPS_ZEIGER)] : [])]);
  if (hatExif) {
    const exif = ifdSchreiben([...t.exif, ...(t.interop.length ? [zeigerEintrag(T.INTEROP_ZEIGER)] : [])]);
    w32(ifd0.zeigerStellen.get(T.EXIF_ZEIGER)!, exif.start);
    if (t.interop.length) {
      const io = ifdSchreiben(t.interop);
      w32(exif.zeigerStellen.get(T.INTEROP_ZEIGER)!, io.start);
    }
  }
  if (hatGps) {
    const g = ifdSchreiben(t.gps);
    w32(ifd0.zeigerStellen.get(T.GPS_ZEIGER)!, g.start);
  }
  if (t.vorschau?.length) {
    const ifd1 = ifdSchreiben([...t.ifd1, zeigerEintrag(T.VORSCHAU_OFFSET), zeigerEintrag(T.VORSCHAU_LAENGE)]);
    w32(ifd0.naechstesStelle, ifd1.start);
    const vstart = pos;
    puffer.set(t.vorschau, vstart);
    pos += t.vorschau.length;
    w32(ifd1.zeigerStellen.get(T.VORSCHAU_OFFSET)!, vstart);
    w32(ifd1.zeigerStellen.get(T.VORSCHAU_LAENGE)!, t.vorschau.length);
  }
  return puffer.slice(0, pos);
}

// ---------- Werte lesen ----------

function dvVon(e: Eintrag) {
  return new DataView(e.wert.buffer, e.wert.byteOffset, e.wert.byteLength);
}

export function textWert(e: Eintrag | undefined, le = false): string {
  if (!e) return "";
  if (e.typ === 2 || e.typ === 7 || e.typ === 1) {
    let b = e.wert;
    // UserComment: 8 Byte Zeichensatz-Kennung
    if (e.tag === 0x9286 && b.length >= 8) {
      const kennung = String.fromCharCode(...b.slice(0, 5));
      b = b.slice(8);
      if (kennung === "UNICO") return new TextDecoder("utf-16le").decode(b).replace(/\0+$/, "").trim();
    }
    // XP-Tags (Windows): UTF-16LE
    if (e.tag >= 0x9c9b && e.tag <= 0x9c9f) return new TextDecoder("utf-16le").decode(b).replace(/\0+$/, "").trim();
    return new TextDecoder("utf-8").decode(b).replace(/\0+$/, "").replace(/\0/g, " ").trim();
  }
  return zahlen(e, le).map((z) => (Number.isInteger(z) ? String(z) : z.toFixed(4).replace(/0+$/, ""))).join(", ");
}

function zahlen(e: Eintrag, le: boolean): number[] {
  const d = dvVon(e);
  const out: number[] = [];
  const g = GROESSE[e.typ] ?? 1;
  for (let i = 0; i < e.anzahl && (i + 1) * g <= e.wert.length; i++) {
    const o = i * g;
    switch (e.typ) {
      case 3: out.push(d.getUint16(o, le)); break;
      case 8: out.push(d.getInt16(o, le)); break;
      case 4: case 13: out.push(d.getUint32(o, le)); break;
      case 9: out.push(d.getInt32(o, le)); break;
      case 5: { const n = d.getUint32(o + 4, le); out.push(n ? d.getUint32(o, le) / n : 0); break; }
      case 10: { const n = d.getInt32(o + 4, le); out.push(n ? d.getInt32(o, le) / n : 0); break; }
      case 11: out.push(d.getFloat32(o, le)); break;
      case 12: out.push(d.getFloat64(o, le)); break;
      default: out.push(e.wert[i]);
    }
  }
  return out;
}

export function ausrichtung(t: Tiff): number | undefined {
  const e = t.ifd0.find((x) => x.tag === T.AUSRICHTUNG);
  return e ? zahlen(e, t.le)[0] : undefined;
}

function gpsText(t: Tiff): string {
  const get = (tag: number) => t.gps.find((e) => e.tag === tag);
  const grad = (tag: number, refTag: number, pos: string, neg: string) => {
    const e = get(tag);
    if (!e) return "";
    const [g = 0, m = 0, s = 0] = zahlen(e, t.le);
    const ref = textWert(get(refTag)).toUpperCase();
    const wert = g + m / 60 + s / 3600;
    return `${wert.toFixed(5).replace(".", ",")}° ${ref === "S" || ref === "W" ? neg : pos}`;
  };
  const breite = grad(2, 1, "N", "S"), laenge = grad(4, 3, "O", "W");
  if (breite && laenge) return `${breite}, ${laenge}`;
  return "Koordinaten oder Ortsangaben vorhanden";
}

// ---------- Einordnung nach Bedeutung ----------

type Regel = { id: string; gruppe: Gruppe; titel: string; feld?: "urheber" | "copyright"; datum?: boolean };

const IFD0_REGELN: Record<number, Regel> = {
  0x013b: { id: "exif:urheber", gruppe: "personen", titel: "Urheber (Fotograf)", feld: "urheber" },
  0x9c9d: { id: "exif:xpautor", gruppe: "personen", titel: "Autor (Windows-Eigenschaft)" },
  0x8298: { id: "exif:copyright", gruppe: "weitere", titel: "Copyright", feld: "copyright" },
  0x0132: { id: "exif:geaendert", gruppe: "zeit", titel: "Zuletzt geändert", datum: true },
  0x010f: { id: "exif:kamera", gruppe: "zeit", titel: "Kamera" },
  0x0110: { id: "exif:kamera", gruppe: "zeit", titel: "Kamera" },
  0x0131: { id: "exif:software", gruppe: "zeit", titel: "Software" },
  0x000b: { id: "exif:software", gruppe: "zeit", titel: "Software" },
  0x010e: { id: "exif:beschreibung", gruppe: "weitere", titel: "Bildbeschreibung" },
  0x9c9b: { id: "exif:xptitel", gruppe: "weitere", titel: "Titel (Windows-Eigenschaft)" },
  0x9c9c: { id: "exif:xpkommentar", gruppe: "weitere", titel: "Kommentar (Windows-Eigenschaft)" },
  0x9c9e: { id: "exif:xpstichwoerter", gruppe: "weitere", titel: "Stichwörter (Windows-Eigenschaft)" },
  0x9c9f: { id: "exif:xpbetreff", gruppe: "weitere", titel: "Betreff (Windows-Eigenschaft)" },
};

const EXIF_REGELN: Record<number, Regel> = {
  0x9003: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0x9004: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0x9010: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0x9011: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0x9012: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0x9290: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0x9291: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0x9292: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  0xa430: { id: "exif:besitzer", gruppe: "personen", titel: "Besitzer der Kamera" },
  0xa431: { id: "exif:seriennummer", gruppe: "zeit", titel: "Seriennummer von Kamera/Objektiv" },
  0xa435: { id: "exif:seriennummer", gruppe: "zeit", titel: "Seriennummer von Kamera/Objektiv" },
  0xa432: { id: "exif:objektiv", gruppe: "zeit", titel: "Objektiv" },
  0xa433: { id: "exif:objektiv", gruppe: "zeit", titel: "Objektiv" },
  0xa434: { id: "exif:objektiv", gruppe: "zeit", titel: "Objektiv" },
  0x927c: { id: "exif:herstellerdaten", gruppe: "zeit", titel: "Herstellerdaten der Kamera (MakerNote)" },
  0x9286: { id: "exif:kommentar", gruppe: "weitere", titel: "Kommentar" },
  0xa420: { id: "exif:bildkennung", gruppe: "weitere", titel: "Eindeutige Bildkennung" },
};

const EINSTELLUNGEN: Regel = { id: "exif:einstellungen", gruppe: "zeit", titel: "Aufnahmeeinstellungen (Belichtung, Blende, ISO …)" };
const SONSTIGE: Regel = { id: "exif:sonstige", gruppe: "weitere", titel: "Sonstige EXIF-Angaben" };
const GPS: Regel = { id: "exif:gps", gruppe: "ort", titel: "Aufnahmeort (GPS)" };
const VORSCHAU: Regel = { id: "exif:vorschau", gruppe: "weitere", titel: "Vorschaubild in den EXIF-Daten" };

/** Technische Angaben in IFD0, die nichts über Person, Ort, Zeit oder Gerät verraten – bleiben still erhalten. */
const IFD0_TECHNISCH = new Set([0x011a, 0x011b, 0x0128, 0x0213]);

function regelFuer(ifd: "ifd0" | "exif" | "gps" | "interop" | "ifd1", tag: number): Regel | null {
  if (ifd === "gps") return GPS;
  if (ifd === "ifd1") return VORSCHAU;
  if (ifd === "interop") return EINSTELLUNGEN;
  if (ifd === "ifd0") {
    if (tag === T.AUSRICHTUNG || IFD0_TECHNISCH.has(tag)) return null;
    return IFD0_REGELN[tag] ?? SONSTIGE;
  }
  return EXIF_REGELN[tag] ?? EINSTELLUNGEN;
}

function ifdsMit(t: Tiff) {
  return [["ifd0", t.ifd0], ["exif", t.exif], ["gps", t.gps], ["interop", t.interop], ["ifd1", t.ifd1]] as const;
}

/** Fundstellen aus EXIF; Präfix trennt mehrere EXIF-Quellen (z. B. „png:“). */
export function exifFunde(t: Tiff, praefix = ""): Fund[] {
  const funde = new Map<string, Fund>();
  const werte = new Map<string, string[]>();
  const hinzu = (r: Regel, w: string) => {
    const id = praefix + r.id;
    if (!funde.has(id)) {
      funde.set(id, { id, gruppe: r.gruppe, titel: r.titel, wert: "", feld: r.feld, behaltbar: true, ort: r.gruppe === "ort" || undefined });
      werte.set(id, []);
    }
    if (w && !werte.get(id)!.includes(w)) werte.get(id)!.push(w);
  };
  for (const [ifd, liste] of ifdsMit(t)) {
    for (const e of liste) {
      const r = regelFuer(ifd, e.tag);
      if (!r) continue;
      if (r === GPS || r === VORSCHAU || r === EINSTELLUNGEN || r === SONSTIGE || r.id === "exif:herstellerdaten") hinzu(r, "");
      else {
        const w = textWert(e, t.le);
        hinzu(r, r.datum && e.tag !== 0x9010 && e.tag !== 0x9011 && e.tag !== 0x9012 && !(e.tag >= 0x9290 && e.tag <= 0x9292) ? datumLesbar(w) : w);
      }
    }
  }
  if (t.vorschau?.length) hinzu(VORSCHAU, "");
  for (const [id, f] of funde) {
    const w = werte.get(id)!;
    if (id === praefix + GPS.id) f.wert = gpsText(t);
    else if (id === praefix + VORSCHAU.id) f.wert = t.vorschau ? `${Math.round(t.vorschau.length / 1024)} KB` : "vorhanden";
    else if (id === praefix + EINSTELLUNGEN.id) f.wert = `${t.exif.filter((e) => regelFuer("exif", e.tag) === EINSTELLUNGEN).length + t.interop.length} Angaben`;
    else if (id === praefix + SONSTIGE.id) f.wert = `${t.ifd0.filter((e) => regelFuer("ifd0", e.tag) === SONSTIGE).length} Angaben`;
    else if (id === praefix + "exif:herstellerdaten") f.wert = "Kamerainterne Daten, ggf. mit Seriennummer";
    else f.wert = kurz(w.join(" · ")) || "(leer)";
    if (id === praefix + "exif:aufnahme") f.wert = kurz(w.filter((x) => /\d{2}\.\d{2}\.\d{4}/.test(x)).join(" · ") || w.join(" · "));
  }
  return [...funde.values()];
}

/** Bereinigt eine TIFF-Struktur nach Auswahl. Liefert null, wenn nichts übrig bleibt (auch keine Ausrichtung). */
export function exifBereinigen(t: Tiff, a: Auswahl, funde: Fund[], praefix = "", setzbar = true): Tiff | null {
  const fundVon = (id: string) => funde.find((f) => f.id === praefix + id);
  const behalten = (r: Regel) => ziel(a, fundVon(r.id)).aktion === "behalten";
  const filtern = (ifd: "ifd0" | "exif" | "gps" | "interop" | "ifd1", liste: Eintrag[]) =>
    liste.filter((e) => {
      if (ifd === "ifd0" && e.tag === T.AUSRICHTUNG) return true; // immer erhalten
      const r = regelFuer(ifd, e.tag);
      if (!r) return true; // technische Angaben (Auflösung)
      return behalten(r);
    });
  const neu: Tiff = {
    le: t.le,
    ifd0: filtern("ifd0", t.ifd0),
    exif: filtern("exif", t.exif),
    gps: filtern("gps", t.gps),
    interop: filtern("interop", t.interop),
    ifd1: behalten(VORSCHAU) ? t.ifd1 : [],
    vorschau: behalten(VORSCHAU) ? t.vorschau : undefined,
  };
  if (setzbar) {
    for (const [tag, feld, id] of [[T.KUENSTLER, "urheber", "exif:urheber"], [T.COPYRIGHT, "copyright", "exif:copyright"]] as const) {
      const z = ziel(a, fundVon(id), feld);
      if (z.aktion !== "setzen") continue;
      neu.ifd0 = neu.ifd0.filter((e) => e.tag !== tag);
      const w = new TextEncoder().encode(z.wert + "\0");
      neu.ifd0.push({ tag, typ: 2, anzahl: w.length, wert: w });
    }
  }
  // Nur technische Angaben ohne Ausrichtung übrig → EXIF ganz weglassen
  const sinnvoll = neu.ifd0.some((e) => !IFD0_TECHNISCH.has(e.tag)) || neu.exif.length || neu.gps.length || neu.vorschau;
  if (!sinnvoll) return null;
  // Ist nur die Ausrichtung übrig, auch die Auflösungsangaben weglassen (minimaler Block)
  if (!neu.exif.length && !neu.gps.length && !neu.vorschau && neu.ifd0.every((e) => e.tag === T.AUSRICHTUNG || IFD0_TECHNISCH.has(e.tag))) {
    neu.ifd0 = neu.ifd0.filter((e) => e.tag === T.AUSRICHTUNG);
  }
  return neu;
}

/** Leere TIFF-Struktur (für neu gesetzte Felder in Dateien ohne EXIF). */
export function leeresTiff(): Tiff {
  return { le: false, ifd0: [], exif: [], gps: [], interop: [], ifd1: [] };
}
