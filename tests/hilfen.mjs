// Gemeinsame Hilfen für alle Tests (Muster wie in pdf-zu-bild und dusberger-com).
//  - Edge läuft immer headless (Playwright, channel „msedge“).
//  - Temporäre Dateien nur unter tests/.tmp (in .gitignore).
import { chromium } from "playwright-core";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync, inflateRawSync } from "node:zlib";
import { unzipSync } from "fflate";

export const PROJEKT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const TMP = join(PROJEKT, "tests", ".tmp");

export function tmpOrdner(name, leeren = true) {
  const d = join(TMP, name);
  if (leeren) rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  return d;
}

export async function browserStarten() {
  return chromium.launch({ channel: "msedge", headless: true });
}

/** Testgruppe mit Zähler. */
export function gruppe(titel) {
  const g = {
    titel, ok: 0, nok: 0, fehlschlaege: [],
    pruefe(text, bedingung, info = "") {
      if (bedingung) g.ok++;
      else { g.nok++; g.fehlschlaege.push(text + (info ? `  – ${info}` : "")); }
      console.log(`  ${bedingung ? "✓" : "✗"} ${text}${info ? "  – " + info : ""}`);
    },
    abschnitt(text) { console.log(`  == ${text}`); },
  };
  console.log(`\n### ${titel}`);
  return g;
}

// ---------- „In keinem Byte“: alle Darstellungen eines Werts in allen Teilen suchen ----------

const hex = (b) => Buffer.from(b).toString("hex");

/** Mögliche Byte-Darstellungen eines Textes (UTF-8, Latin-1, UTF-16 LE/BE, Hex wie in PDF-Strings). */
export function darstellungen(wert) {
  const utf8 = Buffer.from(wert, "utf8");
  const latin1 = Buffer.from(wert, "latin1");
  const le = Buffer.from(wert, "utf16le");
  const be = Buffer.from(le).swap16();
  const v = [utf8, latin1, le, be];
  for (const b of [utf8, latin1, be]) {
    v.push(Buffer.from(hex(b), "latin1"), Buffer.from(hex(b).toUpperCase(), "latin1"));
  }
  // XML-escaped (z. B. „&“ in Office-XML)
  const esc = wert.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (esc !== wert) v.push(Buffer.from(esc, "utf8"));
  return v.filter((b, i) => b.length && v.findIndex((x) => x.equals(b)) === i);
}

/**
 * Alle „Schichten“ einer Datei: die Datei selbst, bei ZIP jeder entpackte Teil, bei PDF jeder
 * entpackte Stream (Flate), bei PNG jeder entpackte zTXt/iTXt-Inhalt.
 */
export function schichten(buf, name = "datei") {
  const out = [{ wo: name, b: Buffer.from(buf) }];
  const b = Buffer.from(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) {
    try {
      for (const [n, d] of Object.entries(unzipSync(new Uint8Array(b)))) out.push(...schichten(d, `${name}/${n}`));
    } catch { /* kein gültiges ZIP */ }
  }
  if (b.includes(Buffer.from("%PDF-"))) {
    let i = 0;
    while ((i = b.indexOf("stream", i)) >= 0) {
      // „endstream“ ist kein Stream-Anfang
      if (i >= 3 && b.toString("latin1", i - 3, i) === "end") { i += 6; continue; }
      let s = i + 6;
      if (b[s] === 0x0d) s++;
      if (b[s] === 0x0a) s++;
      const e = b.indexOf("endstream", s);
      if (e < 0) break;
      const roh = b.subarray(s, e);
      for (const f of [inflateSync, inflateRawSync]) {
        try { out.push({ wo: `${name}#stream@${i}`, b: f(roh) }); break; } catch { /* nicht Flate */ }
      }
      i = e + 9;
    }
  }
  if (b.readUInt32BE(0) === 0x89504e47) {
    let o = 8;
    while (o + 12 <= b.length) {
      const l = b.readUInt32BE(o), typ = b.toString("latin1", o + 4, o + 8);
      const d = b.subarray(o + 8, o + 8 + l);
      if (typ === "zTXt" || typ === "iTXt") {
        const z = d.indexOf(0);
        for (let k = z + 1; k < Math.min(d.length, z + 200); k++) {
          try { out.push({ wo: `${name}#${typ}`, b: inflateSync(d.subarray(k)) }); break; } catch { /* weiter */ }
        }
      }
      o += 12 + l;
    }
  }
  return out;
}

/** Liefert die Fundorte eines Werts (leer = kommt in keinem Byte vor). */
export function finden(buf, wert) {
  const treffer = [];
  for (const s of schichten(buf)) for (const d of darstellungen(wert)) if (s.b.includes(d)) { treffer.push(s.wo); break; }
  return [...new Set(treffer)];
}
