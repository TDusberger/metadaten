// Kleine Helfer für Bytes und Texte (ohne Browser-APIs außer TextEncoder/TextDecoder).

export const utf8 = new TextEncoder();
const dec = new TextDecoder("utf-8");
const decLatin1 = new TextDecoder("latin1");

export function text(b: Uint8Array): string {
  return dec.decode(b);
}
export function latin1(b: Uint8Array): string {
  return decLatin1.decode(b);
}
export function bytes(s: string): Uint8Array {
  return utf8.encode(s);
}
export function ascii(b: Uint8Array, start: number, laenge: number): string {
  let s = "";
  for (let i = start; i < start + laenge && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

export function verbinden(teile: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const t of teile) n += t.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const t of teile) {
    out.set(t, o);
    o += t.length;
  }
  return out;
}

export function gleich(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function beginntMit(b: Uint8Array, s: string, ab = 0): boolean {
  if (b.length < ab + s.length) return false;
  for (let i = 0; i < s.length; i++) if (b[ab + i] !== s.charCodeAt(i)) return false;
  return true;
}

export const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
export const u32be = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
export const u32le = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

export function schreibeU32be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}
export function schreibeU32le(n: number): Uint8Array {
  return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
}

/** Kürzt lange Werte für die Anzeige. */
export function kurz(s: string, max = 120): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

/** ISO-Datum oder EXIF-Datum („2019:03:14 15:09:26“) lesbar: „14.03.2019, 15:09“. */
export function datumLesbar(s: string): string {
  const m = /^(\d{4})[-:](\d{2})[-:](\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s.trim());
  if (!m) return kurz(s);
  return `${m[3]}.${m[2]}.${m[1]}${m[4] ? `, ${m[4]}:${m[5]}` : ""}`;
}
