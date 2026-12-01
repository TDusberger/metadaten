// Klartext für technische EXIF-Angaben (Sammelposten „Aufnahmeeinstellungen“): deutsche
// Schreibweise, Komma als Dezimaltrennzeichen, verständliche Namen statt Kürzel.
// `rang` bestimmt die Reihenfolge – die wichtigsten Werte stehen vorn.
// Hier stehen NUR Angaben ohne Bezug zu Person, Gerät oder Ort; identifizierende Felder
// (Seriennummern, Besitzer, Objektiv, Bildkennung, Zeitzone …) ordnet exif.ts einzeln zu.
import type { Angabe } from "../modell.ts";

/** Zahl mit Komma, höchstens `stellen` Nachkommastellen, ohne Nullen am Ende. */
export function dez(x: number, stellen = 1): string {
  if (!Number.isFinite(x)) return "?";
  const s = x.toFixed(stellen).replace(/\.?0+$/, "");
  return s.replace(".", ",").replace(/^-0$/, "0");
}

function belichtung(x: number): string {
  if (x <= 0) return "?";
  if (x >= 1) return `${dez(x)} s`;
  const n = 1 / x;
  return `1/${Math.abs(n - Math.round(n)) < 0.05 || n > 10 ? Math.round(n) : dez(n)} s`;
}

const liste = (m: Record<number, string>) => (n: number[]) => m[n[0]] ?? `Wert ${n[0]}`;

const PROGRAMM = liste({ 0: "nicht angegeben", 1: "manuell", 2: "Programmautomatik", 3: "Zeitautomatik (Blendenvorwahl)", 4: "Blendenautomatik (Zeitvorwahl)", 5: "Kreativprogramm (Schärfentiefe)", 6: "Actionprogramm (kurze Zeit)", 7: "Porträt", 8: "Landschaft" });
const MESSUNG = liste({ 0: "unbekannt", 1: "Durchschnitt", 2: "mittenbetont", 3: "Spot", 4: "Mehrfachspot", 5: "Mehrfeld", 6: "Teilbereich", 255: "andere" });
const LICHT = liste({ 0: "unbekannt", 1: "Tageslicht", 2: "Leuchtstofflampe", 3: "Glühlampe", 4: "Blitz", 9: "schönes Wetter", 10: "bewölkt", 11: "Schatten", 12: "Tageslicht-Leuchtstofflampe", 13: "Tagesweiß-Leuchtstofflampe", 14: "Kaltweiß-Leuchtstofflampe", 15: "Weiß-Leuchtstofflampe", 17: "Normlicht A", 18: "Normlicht B", 19: "Normlicht C", 20: "D55", 21: "D65", 22: "D75", 23: "D50", 24: "Studio-Kunstlicht", 255: "andere" });
const MODUS = liste({ 0: "automatisch", 1: "manuell", 2: "Belichtungsreihe" });
const MOTIV = liste({ 0: "Standard", 1: "Landschaft", 2: "Porträt", 3: "Nachtaufnahme" });
const STUFE = liste({ 0: "normal", 1: "weich", 2: "hart" });
const SAETTIGUNG = liste({ 0: "normal", 1: "gering", 2: "hoch" });
const VERSTAERKUNG = liste({ 0: "keine", 1: "leicht erhöht", 2: "stark erhöht", 3: "leicht verringert", 4: "stark verringert" });
const ENTFERNUNG = liste({ 0: "unbekannt", 1: "Makro", 2: "nah", 3: "fern" });
const SENSOR = liste({ 1: "nicht angegeben", 2: "Ein-Chip-Farbsensor", 3: "Zwei-Chip-Farbsensor", 4: "Drei-Chip-Farbsensor", 5: "Farbsequenzsensor", 7: "Trilinearsensor", 8: "Farbsequenz-Zeilensensor" });
const FARBRAUM = liste({ 1: "sRGB", 2: "Adobe RGB", 0xffff: "nicht kalibriert" });
const QUELLE = liste({ 1: "Durchlichtscanner", 2: "Auflichtscanner", 3: "Digitalkamera" });
const VERARBEITUNG = liste({ 0: "normal", 1: "angepasst", 2: "normal", 3: "Panorama", 4: "Porträt", 6: "HDR", 7: "HDR", 8: "HDR" });
const KOMPOSIT = liste({ 0: "unbekannt", 1: "kein zusammengesetztes Bild", 2: "zusammengesetztes Bild", 3: "bei der Aufnahme zusammengesetzt" });
const EMPF_ART = liste({ 0: "unbekannt", 1: "Standard-Ausgabeempfindlichkeit", 2: "empfohlener Belichtungsindex", 3: "ISO-Empfindlichkeit", 4: "SOS und REI", 5: "SOS und ISO", 6: "REI und ISO", 7: "SOS, REI und ISO" });
const EINHEIT = liste({ 1: "keine", 2: "Zoll", 3: "cm", 4: "mm", 5: "µm" });
const KOMPRESSION = liste({ 1: "unkomprimiert", 6: "JPEG (alt)", 7: "JPEG", 8: "Deflate", 32773: "PackBits", 34892: "verlustbehaftetes JPEG" });

function blitz(n: number[]): string {
  const v = n[0] ?? 0;
  if (v & 0x20) return "kein Blitz vorhanden";
  const teile = [v & 1 ? "ausgelöst" : "aus"];
  const modus = (v >> 3) & 3;
  if (modus === 3) teile.push("automatisch");
  else if (modus === 1) teile.push("erzwungen");
  else if (modus === 2 && !(v & 1)) teile.push("unterdrückt");
  if (v & 0x40) teile.push("Rote-Augen-Reduktion");
  return teile.length > 1 ? `${teile[0]} (${teile.slice(1).join(", ")})` : teile[0];
}

function version(roh: number[], text: string): string {
  const s = /^\d{4}$/.test(text) ? text : String.fromCharCode(...roh.slice(0, 4));
  return /^\d{4}$/.test(s) ? `${Number(s.slice(0, 2))}.${s.slice(2).replace(/0$/, "") || "0"}` : text;
}

type Def = {
  rang: number;
  name: string;
  wert: (n: number[], text: string) => string;
  /** Einzeilige Kurzform für die Übersicht; ohne Angabe „Name: Wert“. */
  kurz?: (w: string, n: number[]) => string;
};

const nur = (w: string) => w;
const zahl = (stellen = 1, einheit = "") => (n: number[]) => n.map((x) => dez(x, stellen)).join(", ") + einheit;

/** EXIF-IFD (bzw. Interop-IFD mit Präfix „i“). */
const DEFS: Record<number, Def> = {
  0x829a: { rang: 1, name: "Belichtungszeit", wert: (n) => belichtung(n[0]), kurz: nur },
  0x829d: { rang: 2, name: "Blende", wert: (n) => `f/${dez(n[0])}`, kurz: nur },
  0x8827: { rang: 3, name: "Empfindlichkeit", wert: (n) => `ISO ${n[0]}`, kurz: nur },
  0x920a: { rang: 4, name: "Brennweite", wert: (n) => `${dez(n[0])} mm`, kurz: nur },
  0x9209: { rang: 5, name: "Blitz", wert: blitz, kurz: (w) => (w.startsWith("kein") ? w : `Blitz ${w.replace(/ \(.*\)$/, "")}`) },
  0xa403: { rang: 6, name: "Weißabgleich", wert: liste({ 0: "automatisch", 1: "manuell" }), kurz: (w) => `Weißabgleich ${w}` },
  0x9204: { rang: 7, name: "Belichtungskorrektur", wert: (n) => `${n[0] > 0 ? "+" : n[0] < 0 ? "−" : "±"}${dez(Math.abs(n[0]))} EV`, kurz: (w) => `Korrektur ${w}` },
  0x8822: { rang: 8, name: "Belichtungsprogramm", wert: PROGRAMM },
  0xa402: { rang: 9, name: "Belichtungsmodus", wert: MODUS },
  0x9207: { rang: 10, name: "Belichtungsmessung", wert: MESSUNG },
  0xa405: { rang: 11, name: "Brennweite (Kleinbild-Entsprechung)", wert: (n) => `${n[0]} mm` },
  0xa406: { rang: 12, name: "Motivprogramm", wert: MOTIV },
  0x9208: { rang: 13, name: "Lichtquelle", wert: LICHT },
  0x9205: { rang: 14, name: "Größte Blende", wert: (n) => `f/${dez(Math.pow(2, n[0] / 2))}` },
  0x9201: { rang: 15, name: "Verschlusszeit (APEX)", wert: (n) => belichtung(Math.pow(2, -n[0])) },
  0x9202: { rang: 16, name: "Blende (APEX)", wert: (n) => `f/${dez(Math.pow(2, n[0] / 2))}` },
  0x9203: { rang: 17, name: "Helligkeit", wert: (n) => `${dez(n[0], 2)} EV` },
  0x9206: { rang: 18, name: "Entfernung zum Motiv", wert: (n) => (n[0] >= 4294967295 ? "unendlich" : `${dez(n[0], 2)} m`) },
  0xa40c: { rang: 19, name: "Entfernungsbereich", wert: ENTFERNUNG },
  0xa404: { rang: 20, name: "Digitalzoom", wert: (n) => (n[0] ? `${dez(n[0])}×` : "nicht verwendet") },
  0xa408: { rang: 21, name: "Kontrast", wert: STUFE },
  0xa409: { rang: 22, name: "Sättigung", wert: SAETTIGUNG },
  0xa40a: { rang: 23, name: "Schärfe", wert: STUFE },
  0xa407: { rang: 24, name: "Verstärkung", wert: VERSTAERKUNG },
  0xa401: { rang: 25, name: "Bildverarbeitung", wert: VERARBEITUNG },
  0xa460: { rang: 26, name: "Zusammengesetztes Bild", wert: KOMPOSIT },
  0xa461: { rang: 27, name: "Anzahl Einzelbilder", wert: zahl(0) },
  0xa462: { rang: 27, name: "Belichtungszeiten der Einzelbilder", wert: () => "vorhanden" },
  0xa002: { rang: 30, name: "Bildbreite", wert: (n) => `${n[0]} Pixel` },
  0xa003: { rang: 31, name: "Bildhöhe", wert: (n) => `${n[0]} Pixel` },
  0xa001: { rang: 32, name: "Farbraum", wert: FARBRAUM },
  0xa217: { rang: 33, name: "Sensorart", wert: SENSOR },
  0x8830: { rang: 34, name: "Art der Empfindlichkeitsangabe", wert: EMPF_ART },
  0x8831: { rang: 35, name: "Standard-Ausgabeempfindlichkeit", wert: zahl(0) },
  0x8832: { rang: 35, name: "Empfohlener Belichtungsindex", wert: zahl(0) },
  0x8833: { rang: 35, name: "ISO-Empfindlichkeit", wert: zahl(0) },
  0x8834: { rang: 35, name: "ISO-Spielraum (oben)", wert: zahl(0) },
  0x8835: { rang: 35, name: "ISO-Spielraum (unten)", wert: zahl(0) },
  0xa215: { rang: 36, name: "Belichtungsindex", wert: zahl(1) },
  0x9214: { rang: 37, name: "Motivbereich", wert: zahl(0) },
  0xa214: { rang: 37, name: "Motivposition", wert: zahl(0) },
  0xa20e: { rang: 38, name: "Sensorauflösung waagerecht", wert: zahl(1) },
  0xa20f: { rang: 38, name: "Sensorauflösung senkrecht", wert: zahl(1) },
  0xa210: { rang: 38, name: "Einheit der Sensorauflösung", wert: EINHEIT },
  0x9400: { rang: 39, name: "Umgebungstemperatur", wert: (n) => `${dez(n[0])} °C` },
  0x9401: { rang: 39, name: "Luftfeuchtigkeit", wert: (n) => `${dez(n[0])} %` },
  0x9402: { rang: 39, name: "Luftdruck", wert: (n) => `${dez(n[0])} hPa` },
  0x9403: { rang: 39, name: "Wassertiefe", wert: (n) => `${dez(n[0])} m` },
  0x9404: { rang: 39, name: "Beschleunigung", wert: (n) => `${dez(n[0])} mGal` },
  0x9405: { rang: 39, name: "Neigung der Kamera", wert: (n) => `${dez(n[0])}°` },
  0xa300: { rang: 40, name: "Bildquelle", wert: QUELLE },
  0xa301: { rang: 41, name: "Aufnahmeart", wert: (n) => (n[0] === 1 ? "direkt fotografiert" : `Wert ${n[0]}`) },
  0xa302: { rang: 42, name: "Farbfilter-Muster des Sensors", wert: () => "vorhanden" },
  0xa40b: { rang: 42, name: "Geräteeinstellungen", wert: () => "vorhanden" },
  0xa20c: { rang: 42, name: "Ortsfrequenzgang", wert: () => "vorhanden" },
  0x8828: { rang: 42, name: "Optoelektronische Kennlinie", wert: () => "vorhanden" },
  0x8824: { rang: 42, name: "Spektrale Empfindlichkeit", wert: (_n, t) => t || "vorhanden" },
  0xa500: { rang: 43, name: "Gamma", wert: zahl(2) },
  0x9102: { rang: 44, name: "Komprimierung (Bit je Pixel)", wert: zahl(1) },
  0x9101: { rang: 45, name: "Farbkomponenten", wert: (n) => n.map((x) => ["", "Y", "Cb", "Cr", "R", "G", "B"][x] ?? "").filter(Boolean).join(" ") || "–" },
  0x9000: { rang: 46, name: "EXIF-Version", wert: version },
  0xa000: { rang: 47, name: "Flashpix-Version", wert: version },
};

/** IFD0: rein technische Bildangaben. */
const DEFS_IFD0: Record<number, Def> = {
  0x0100: { rang: 30, name: "Bildbreite", wert: (n) => `${n[0]} Pixel` },
  0x0101: { rang: 31, name: "Bildhöhe", wert: (n) => `${n[0]} Pixel` },
  0x0102: { rang: 50, name: "Bit je Farbkanal", wert: zahl(0) },
  0x0103: { rang: 51, name: "Komprimierung", wert: KOMPRESSION },
  0x0106: { rang: 52, name: "Farbmodell", wert: liste({ 0: "Weiß ist null", 1: "Schwarz ist null", 2: "RGB", 6: "YCbCr", 32844: "LogL", 34892: "LinearRaw" }) },
  0x0115: { rang: 53, name: "Farbkanäle", wert: zahl(0) },
  0x011c: { rang: 54, name: "Datenanordnung", wert: liste({ 1: "verschachtelt", 2: "getrennt" }) },
  0x012d: { rang: 55, name: "Übertragungsfunktion", wert: () => "vorhanden" },
  0x013e: { rang: 56, name: "Weißpunkt", wert: zahl(4) },
  0x013f: { rang: 57, name: "Primärfarben", wert: zahl(3) },
  0x0211: { rang: 58, name: "YCbCr-Koeffizienten", wert: zahl(4) },
  0x0212: { rang: 59, name: "YCbCr-Unterabtastung", wert: zahl(0) },
  0x0214: { rang: 60, name: "Schwarz-/Weißwerte", wert: zahl(0) },
};

/** Interop-IFD. */
const DEFS_INTEROP: Record<number, Def> = {
  0x0001: { rang: 70, name: "Interoperabilität", wert: (_n, t) => (t === "R98" ? "R98 (sRGB)" : t === "R03" ? "R03 (Adobe RGB)" : t || "–") },
  0x0002: { rang: 71, name: "Interoperabilitäts-Version", wert: version },
  0x1000: { rang: 72, name: "Zugehöriges Dateiformat", wert: (_n, t) => t || "–" },
  0x1001: { rang: 73, name: "Zugehörige Bildbreite", wert: (n) => `${n[0]} Pixel` },
  0x1002: { rang: 74, name: "Zugehörige Bildhöhe", wert: (n) => `${n[0]} Pixel` },
};

export type Bereich = "ifd0" | "exif" | "interop";

/** Ist die Angabe rein technisch (gehört in den Sammelposten „Aufnahmeeinstellungen“)? */
export function istTechnisch(bereich: Bereich, tag: number): boolean {
  return !!(bereich === "exif" ? DEFS : bereich === "ifd0" ? DEFS_IFD0 : DEFS_INTEROP)[tag];
}

/** Lesbare Angabe für einen technischen Wert (null, wenn unbekannt). */
export function technischeAngabe(bereich: Bereich, tag: number, n: number[], text: string): (Angabe & { rang: number }) | null {
  const d = (bereich === "exif" ? DEFS : bereich === "ifd0" ? DEFS_IFD0 : DEFS_INTEROP)[tag];
  if (!d) return null;
  let wert: string;
  try {
    wert = d.wert(n, text);
  } catch {
    wert = text || "?";
  }
  return { rang: d.rang, name: d.name, wert, kurz: d.kurz ? d.kurz(wert, n) : undefined };
}

/** Objektivdaten (LensSpecification): „4,3–6,1 mm f/1,8–2,4“. */
export function objektivDaten(n: number[]): string {
  const [fmin = 0, fmax = 0, bmin = 0, bmax = 0] = n;
  const f = fmin && fmax && fmin !== fmax ? `${dez(fmin)}–${dez(fmax)} mm` : fmin ? `${dez(fmin)} mm` : "";
  const b = bmin && bmax && bmin !== bmax ? `f/${dez(bmin)}–${dez(bmax)}` : bmin ? `f/${dez(bmin)}` : "";
  return [f, b].filter(Boolean).join(" ");
}
