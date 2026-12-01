// EXIF (TIFF-Struktur) lesen, nach Bedeutung einordnen und gezielt neu aufbauen.
// Wird von JPEG (APP1), PNG (eXIf) und WebP (EXIF-Chunk) gemeinsam genutzt.
//
// Neuaufbau: Die Einträge werden mit ihren Rohwerten (in der ursprünglichen Byte-Reihenfolge)
// übernommen, nur Zeiger (Exif-, GPS-, Interop-IFD, Vorschaubild) werden neu berechnet.
// Die Ausrichtung (Orientation, 0x0112) bleibt IMMER erhalten und wird nicht angezeigt.
import type { Angabe, Auswahl, Fund, Gruppe } from "../modell.ts";
import { angabenText, GERAET_WARNUNG, ziel } from "../modell.ts";
import { datumLesbar, kurz } from "./bytes.ts";
import { dez, istTechnisch, objektivDaten, technischeAngabe, type Bereich } from "./exifwerte.ts";
import { iptcAngaben, iptcDatensaetze, iptcHatOrt, iptcLesen, NUR_GEMEINSAM, xmpAngaben, xmpHatOrt } from "./xmp.ts";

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

export function zahlen(e: Eintrag, le: boolean): number[] {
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
  if (breite || laenge) return [breite, laenge].filter(Boolean).join(", ");
  return "Koordinaten oder Ortsangaben vorhanden";
}

// ---------- Einordnung nach Bedeutung ----------
//
// Identifizierende Felder stehen EINZELN in ihrer Gruppe (Personen; Zeit und Gerät), nie im
// Sammelposten „Aufnahmeeinstellungen“. Grundlage: EXIF 2.32/3.0 (CIPA DC-008), TIFF/EP und DNG.
// Der Sammelposten enthält nur Tags, die exifwerte.ts ausdrücklich als technisch kennt; alles
// Unbekannte landet sichtbar unter „Sonstige EXIF-Angaben“ (mit Tag-Nummer und Wert).

type Regel = { id: string; gruppe: Gruppe; titel: string; feld?: "urheber" | "copyright"; datum?: boolean; hinweis?: string; warnung?: string };

const R = {
  urheber: { id: "exif:urheber", gruppe: "personen", titel: "Urheber (Fotograf)", feld: "urheber" },
  xpautor: { id: "exif:xpautor", gruppe: "personen", titel: "Autor (Windows-Eigenschaft)" },
  besitzer: { id: "exif:besitzer", gruppe: "personen", titel: "Besitzer der Kamera" },
  fotograf: { id: "exif:fotograf", gruppe: "personen", titel: "Fotograf (EXIF 3.0)" },
  bearbeiter: { id: "exif:bildbearbeiter", gruppe: "personen", titel: "Bildbearbeiter (Person)" },
  copyright: { id: "exif:copyright", gruppe: "weitere", titel: "Copyright", feld: "copyright" },
  geaendert: { id: "exif:geaendert", gruppe: "zeit", titel: "Zuletzt geändert", datum: true },
  aufnahme: { id: "exif:aufnahme", gruppe: "zeit", titel: "Aufnahmedatum", datum: true },
  zeitzone: { id: "exif:zeitzone", gruppe: "zeit", titel: "Zeitzone", hinweis: "Lässt auf die Region schließen." },
  kamera: { id: "exif:kamera", gruppe: "zeit", titel: "Kamera" },
  serieKamera: { id: "exif:seriennummer-kamera", gruppe: "zeit", titel: "Seriennummer der Kamera", warnung: GERAET_WARNUNG },
  serieObjektiv: { id: "exif:seriennummer-objektiv", gruppe: "zeit", titel: "Seriennummer des Objektivs", warnung: GERAET_WARNUNG },
  objektiv: { id: "exif:objektiv", gruppe: "zeit", titel: "Objektiv" },
  bildkennung: { id: "exif:bildkennung", gruppe: "zeit", titel: "Eindeutige Bildkennung", hinweis: "Macht das Foto über Kopien hinweg wiedererkennbar." },
  bildnummer: { id: "exif:bildnummer", gruppe: "zeit", titel: "Bildnummer (Zähler der Kamera)", hinweis: "Kann Fotos derselben Kamera miteinander verknüpfen." },
  firmware: { id: "exif:firmware", gruppe: "zeit", titel: "Kamera-Firmware" },
  software: { id: "exif:software", gruppe: "zeit", titel: "Software" },
  computer: { id: "exif:computer", gruppe: "zeit", titel: "Computername", hinweis: "Enthält oft den Namen einer Person oder Firma." },
  herstellerdaten: { id: "exif:herstellerdaten", gruppe: "zeit", titel: "Herstellerdaten der Kamera (MakerNote)", hinweis: "Kann Seriennummern und weitere Gerätedaten enthalten." },
  beschreibung: { id: "exif:beschreibung", gruppe: "weitere", titel: "Bildbeschreibung" },
  bildtitel: { id: "exif:bildtitel", gruppe: "weitere", titel: "Bildtitel" },
  dokumentname: { id: "exif:dokumentname", gruppe: "weitere", titel: "Dokumentname" },
  kommentar: { id: "exif:kommentar", gruppe: "weitere", titel: "Kommentar" },
  xptitel: { id: "exif:xptitel", gruppe: "weitere", titel: "Titel (Windows-Eigenschaft)" },
  xpkommentar: { id: "exif:xpkommentar", gruppe: "weitere", titel: "Kommentar (Windows-Eigenschaft)" },
  xpstichwoerter: { id: "exif:xpstichwoerter", gruppe: "weitere", titel: "Stichwörter (Windows-Eigenschaft)" },
  xpbetreff: { id: "exif:xpbetreff", gruppe: "weitere", titel: "Betreff (Windows-Eigenschaft)" },
  bewertung: { id: "exif:bewertung", gruppe: "weitere", titel: "Bewertung" },
  xmp: { id: "exif:xmp", gruppe: "weitere", titel: "Zusatzangaben im EXIF (XMP)", hinweis: NUR_GEMEINSAM },
  iptc: { id: "exif:iptc", gruppe: "weitere", titel: "Zusatzangaben im EXIF (IPTC)", hinweis: NUR_GEMEINSAM },
} satisfies Record<string, Regel>;

const IFD0_REGELN: Record<number, Regel> = {
  0x013b: R.urheber, 0x9c9d: R.xpautor, 0x8298: R.copyright, 0x0132: R.geaendert,
  0x010f: R.kamera, 0x0110: R.kamera, 0xc614: R.kamera, 0xc615: R.kamera, // Make, Model, DNG UniqueCameraModel, LocalizedCameraModel
  0xc62f: R.serieKamera, // DNG CameraSerialNumber
  0x0131: R.software, 0x000b: R.software, // Software, ProcessingSoftware
  0x013c: R.computer, // HostComputer
  0x882a: R.zeitzone, // TIFF/EP TimeZoneOffset
  0x9211: R.bildnummer, // TIFF/EP ImageNumber
  0x010e: R.beschreibung, 0x010d: R.dokumentname,
  0x9c9b: R.xptitel, 0x9c9c: R.xpkommentar, 0x9c9e: R.xpstichwoerter, 0x9c9f: R.xpbetreff,
  0x4746: R.bewertung, 0x4749: R.bewertung, // Rating, RatingPercent (Windows)
  0x02bc: R.xmp, 0x83bb: R.iptc, 0x8649: R.iptc, // XMP, IPTC-NAA, Photoshop-Ressourcen
};

const EXIF_REGELN: Record<number, Regel> = {
  0x9003: R.aufnahme, 0x9004: R.aufnahme, 0x9290: R.aufnahme, 0x9291: R.aufnahme, 0x9292: R.aufnahme,
  0x9010: R.zeitzone, 0x9011: R.zeitzone, 0x9012: R.zeitzone, 0x882a: R.zeitzone,
  0xa430: R.besitzer, 0xa437: R.fotograf, 0xa438: R.bearbeiter,
  0xa431: R.serieKamera, 0xa435: R.serieObjektiv,
  0xa432: R.objektiv, 0xa433: R.objektiv, 0xa434: R.objektiv,
  0xa420: R.bildkennung, 0x9211: R.bildnummer, 0xa439: R.firmware,
  0xa43a: R.software, 0xa43b: R.software, 0xa43c: R.software,
  0xa436: R.bildtitel, 0x9286: R.kommentar, 0x927c: R.herstellerdaten,
};

const EINSTELLUNGEN: Regel = { id: "exif:einstellungen", gruppe: "zeit", titel: "Aufnahmeeinstellungen (Belichtung, Blende, ISO …)" };
const SONSTIGE: Regel = { id: "exif:sonstige", gruppe: "weitere", titel: "Sonstige EXIF-Angaben" };
const GPS: Regel = { id: "exif:gps", gruppe: "ort", titel: "Aufnahmeort (GPS)" };
const VORSCHAU: Regel = { id: "exif:vorschau", gruppe: "weitere", titel: "Vorschaubild in den EXIF-Daten" };

/** Technische Angaben in IFD0, die nichts über Person, Ort, Zeit oder Gerät verraten – bleiben still erhalten. */
const IFD0_TECHNISCH = new Set([0x011a, 0x011b, 0x0128, 0x0213]);

/** Bekannte, nicht identifizierende Tags, die unter „Sonstige“ mit Namen erscheinen. */
const SONSTIGE_NAMEN: Record<number, string> = {
  0xc4a5: "Druckeinstellungen (PrintIM)", 0x011d: "Seitenname", 0x0129: "Seitennummer", 0x013d: "Prädiktor",
  0xea1c: "Platzhalter (Windows)", 0xea1d: "Versatz (Windows)", 0x0201: "Vorschaubild-Position", 0x0202: "Vorschaubild-Länge",
};

function regelFuer(ifd: "ifd0" | "exif" | "gps" | "interop" | "ifd1", tag: number): Regel | null {
  if (ifd === "gps") return GPS;
  if (ifd === "ifd1") return VORSCHAU;
  if (ifd === "interop") return istTechnisch("interop", tag) ? EINSTELLUNGEN : SONSTIGE;
  if (ifd === "ifd0") {
    if (tag === T.AUSRICHTUNG || IFD0_TECHNISCH.has(tag)) return null;
    return IFD0_REGELN[tag] ?? (istTechnisch("ifd0", tag) ? EINSTELLUNGEN : SONSTIGE);
  }
  return EXIF_REGELN[tag] ?? (istTechnisch("exif", tag) ? EINSTELLUNGEN : SONSTIGE);
}

function ifdsMit(t: Tiff) {
  return [["ifd0", t.ifd0], ["exif", t.exif], ["gps", t.gps], ["interop", t.interop], ["ifd1", t.ifd1]] as const;
}

/** Wert eines unbekannten Tags: Text, Zahlen oder Größe (bei Binärdaten). */
function rohLesbar(e: Eintrag, le: boolean): string {
  if (e.typ === 2 || e.typ === 7 || e.typ === 1) {
    const t = textWert(e, le);
    if (t && /^[\p{L}\p{N}\p{P}\p{S} ]+$/u.test(t) && !t.includes("�")) return kurz(t, 80);
    return e.typ === 2 ? "(leer)" : `${e.wert.length} Byte Binärdaten`;
  }
  const n = zahlen(e, le);
  return n.length > 6 ? `${n.slice(0, 6).map((x) => dez(x, 3)).join(", ")} … (${n.length} Werte)` : n.map((x) => dez(x, 3)).join(", ");
}

function zeitzoneText(e: Eintrag, le: boolean): string {
  if (e.tag === 0x882a) {
    const h = zahlen(e, le)[0] ?? 0;
    return `UTC${h >= 0 ? "+" : "−"}${String(Math.abs(h)).padStart(2, "0")}:00`;
  }
  const t = textWert(e, le);
  return /^[+-]\d{2}:\d{2}$/.test(t) ? `UTC${t.replace("-", "−")}` : t;
}

function herstellerdatenText(e: Eintrag): string {
  const kopf = new TextDecoder("latin1").decode(e.wert.subarray(0, 12));
  const hersteller = [["Apple iOS", "Apple"], ["Nikon", "Nikon"], ["SONY", "Sony"], ["FUJIFILM", "Fujifilm"], ["OLYMPUS", "Olympus"], ["OM SYSTEM", "OM System"], ["Panasonic", "Panasonic"], ["LEICA", "Leica"], ["PENTAX", "Pentax"], ["AOC", "Pentax"], ["SAMSUNG", "Samsung"], ["HUAWEI", "Huawei"], ["QVC", "Casio"], ["Ricoh", "Ricoh"]].find(([k]) => kopf.startsWith(k))?.[1];
  const kb = Math.max(1, Math.round(e.wert.length / 1024));
  return `Kamerainterne Daten${hersteller ? ` (${hersteller})` : ""}, ${kb} KB`;
}

/** Fundstellen aus EXIF; Präfix trennt mehrere EXIF-Quellen (z. B. „png:“). */
export function exifFunde(t: Tiff, praefix = ""): Fund[] {
  const funde = new Map<string, Fund>();
  const angaben = new Map<string, (Angabe & { rang: number })[]>();
  const hinzu = (r: Regel, a?: Angabe & { rang?: number }) => {
    const id = praefix + r.id;
    if (!funde.has(id)) {
      funde.set(id, { id, gruppe: r.gruppe, titel: r.titel, wert: "", feld: r.feld, behaltbar: true, ort: r.gruppe === "ort" || undefined, hinweis: r.hinweis, warnung: r.warnung });
      angaben.set(id, []);
    }
    const liste = angaben.get(id)!;
    if (a && a.wert && !liste.some((x) => x.name === a.name && x.wert === a.wert)) liste.push({ rang: 100, ...a });
  };
  for (const [ifd, liste] of ifdsMit(t)) {
    for (const e of liste) {
      const r = regelFuer(ifd, e.tag);
      if (!r) continue;
      if (r === GPS || r === VORSCHAU) hinzu(r);
      else if (r === EINSTELLUNGEN) hinzu(r, technischeAngabe(ifd as Bereich, e.tag, zahlen(e, t.le), textWert(e, t.le)) ?? undefined);
      else if (r === SONSTIGE) hinzu(r, { name: SONSTIGE_NAMEN[e.tag] ?? `Unbekannte Angabe (Tag 0x${e.tag.toString(16).padStart(4, "0").toUpperCase()})`, wert: rohLesbar(e, t.le) });
      else if (r === R.herstellerdaten) hinzu(r, { name: "", wert: herstellerdatenText(e) });
      else if (r === R.zeitzone) hinzu(r, { name: "", wert: zeitzoneText(e, t.le) });
      else if (r === R.objektiv && e.tag === 0xa432) hinzu(r, { name: "", wert: objektivDaten(zahlen(e, t.le)), rang: 2 });
      else if (r === R.objektiv) hinzu(r, { name: "", wert: textWert(e, t.le), rang: e.tag === 0xa433 ? 0 : 1 });
      else if (r === R.bewertung) hinzu(r, { name: "", wert: e.tag === 0x4749 ? `${zahlen(e, t.le)[0]} %` : `${zahlen(e, t.le)[0]} von 5 Sternen` });
      else if (r === R.xmp) {
        const xml = new TextDecoder("utf-8").decode(e.wert);
        for (const a of xmpAngaben(xml)) hinzu(r, a);
        if (xmpHatOrt(xml)) funde.get(praefix + r.id)!.ort = true;
      } else if (r === R.iptc) {
        const felder = e.tag === 0x8649 ? iptcLesen(e.wert) : iptcDatensaetze(e.wert, 0, e.wert.length);
        for (const a of iptcAngaben(felder)) hinzu(r, a);
        if (iptcHatOrt(felder)) funde.get(praefix + r.id)!.ort = true;
      } else {
        const w = textWert(e, t.le);
        hinzu(r, { name: "", wert: r.datum && !(e.tag >= 0x9290 && e.tag <= 0x9292) ? datumLesbar(w) : w });
      }
    }
  }
  if (t.vorschau?.length) hinzu(VORSCHAU);
  for (const [id, f] of funde) {
    const liste = angaben.get(id)!.sort((a, b) => a.rang - b.rang);
    if (id === praefix + GPS.id) f.wert = gpsText(t);
    else if (id === praefix + VORSCHAU.id) f.wert = t.vorschau ? `Verkleinerte Kopie des Fotos, ${Math.max(1, Math.round(t.vorschau.length / 1024))} KB` : "Verkleinerte Kopie des Fotos";
    else if (id === praefix + R.aufnahme.id) f.wert = kurz(liste.map((a) => a.wert).filter((x) => /\d{2}\.\d{2}\.\d{4}/.test(x)).join(" · ") || liste.map((a) => a.wert).join(" · "));
    else if ([EINSTELLUNGEN.id, SONSTIGE.id, R.xmp.id, R.iptc.id].some((x) => id === praefix + x)) {
      f.angaben = liste.map(({ name, wert, kurz }) => ({ name, wert, kurz }));
      f.wert = angabenText(f.angaben) || "(leer)";
    } else f.wert = kurz(liste.map((a) => a.wert).join(" · "), 200) || "(leer)";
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

/**
 * Ein EXIF-Block als EIN Posten (PNG eXIf, WebP EXIF – nur Entfernen/Behalten): Die einzelnen
 * Angaben erscheinen als Liste (Ort zuerst), Seriennummern lösen die Gerätewarnung aus.
 */
export function exifSammelFund(einzel: Fund[], id: string): Fund | null {
  if (!einzel.length) return null;
  const ort = einzel.some((f) => f.ort);
  const angaben: Angabe[] = [];
  for (const f of [...einzel].sort((a, b) => Number(!!b.ort) - Number(!!a.ort))) {
    if (f.angaben?.length) angaben.push(...f.angaben.map((a) => ({ ...a, kurz: a.kurz ?? `${a.name}: ${a.wert}` })));
    else angaben.push({ name: f.titel, wert: f.wert });
  }
  return {
    id, gruppe: ort ? "ort" : "zeit", titel: ort ? "Aufnahmeort und weitere EXIF-Angaben" : "EXIF-Angaben (Kamera, Datum …)",
    wert: angabenText(angaben), angaben, behaltbar: true, ort: ort || undefined,
    warnung: einzel.some((f) => f.warnung) ? `Enthält Seriennummern – ${GERAET_WARNUNG.charAt(0).toLowerCase()}${GERAET_WARNUNG.slice(1)}` : undefined,
  };
}
