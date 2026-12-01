// Minimale XML-Helfer auf Textebene. Bewusst ohne DOMParser: Die Format-Module laufen auch in Node
// (Tests), und Office-XML soll bis auf die gezielt geänderten Stellen byte-gleich bleiben.

export function xmlEsc(s: string): string {
  return s.replace(/[&<>"']/g, (z) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[z]!);
}

export function xmlUnesc(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k === "amp") return "&";
    if (k === "lt") return "<";
    if (k === "gt") return ">";
    if (k === "quot") return '"';
    if (k === "apos") return "'";
    const n = k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(n) ? String.fromCodePoint(n) : m;
  });
}

/** Text ohne Tags (für Anzeige), Entities aufgelöst. */
export function nurText(xml: string): string {
  return xmlUnesc(xml.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

export interface Attribut {
  name: string;
  wert: string;
}

/** Attribute eines Start-Tags (Rohtext zwischen Name und „>“). */
export function attribute(tag: string): Attribut[] {
  const out: Attribut[] = [];
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out.push({ name: m[1], wert: xmlUnesc(m[2] ?? m[3] ?? "") });
  return out;
}

export function attr(tag: string, name: string): string | undefined {
  return attribute(tag).find((a) => a.name === name)?.wert;
}

/** Setzt/ersetzt ein Attribut in einem Start-Tag (Rohtext „<x … >“). */
export function attrSetzen(tag: string, name: string, wert: string): string {
  const re = new RegExp(`(\\s${name.replace(/[.:]/g, "\\$&")}\\s*=\\s*)(?:"[^"]*"|'[^']*')`);
  if (re.test(tag)) return tag.replace(re, `$1"${xmlEsc(wert)}"`);
  return tag.replace(/\s*(\/?>)$/, ` ${name}="${xmlEsc(wert)}"$1`);
}

export function attrEntfernen(tag: string, name: string): string {
  const re = new RegExp(`\\s${name.replace(/[.:]/g, "\\$&")}\\s*=\\s*(?:"[^"]*"|'[^']*')`, "g");
  return tag.replace(re, "");
}

export interface Kind {
  /** Qualifizierter Name wie im Text, z. B. „dc:creator“. */
  name: string;
  /** Lokaler Name ohne Präfix, z. B. „creator“. */
  lokal: string;
  /** Start-Tag-Attribute (Rohtext). */
  attrs: string;
  /** Inhalt (Rohtext, kann Kindelemente enthalten). */
  inhalt: string;
  /** Kompletter Rohtext des Elements. */
  roh: string;
}

/**
 * Zerlegt den Inhalt des Wurzelelements in direkte Kindelemente (für flache Strukturen wie
 * core.xml, app.xml, custom.xml). Liefert Kopf (alles bis einschließlich Start-Tag der Wurzel),
 * die Kinder und den Fuß (End-Tag). Kommentare/Leerraum zwischen Kindern entfallen.
 */
export function wurzelZerlegen(xml: string): { kopf: string; wurzelName: string; kinder: Kind[]; fuss: string } | null {
  const start = /<([\w:.-]+)(\s[^>]*?)?(\/?)>/g;
  let m: RegExpExecArray | null;
  // erstes Element, das kein <?…?> oder <!…> ist
  while ((m = start.exec(xml))) {
    if (m[0].startsWith("<?") || m[0].startsWith("<!")) continue;
    break;
  }
  if (!m) return null;
  const wurzelName = m[1];
  const kopf = xml.slice(0, m.index + m[0].length);
  if (m[3] === "/") return { kopf: kopf.replace(/\/>$/, ">"), wurzelName, kinder: [], fuss: `</${wurzelName}>` };
  const endeIdx = xml.lastIndexOf(`</${wurzelName}`);
  if (endeIdx < 0) return null;
  const innen = xml.slice(m.index + m[0].length, endeIdx);
  const kinder: Kind[] = [];
  let i = 0;
  while (i < innen.length) {
    const lt = innen.indexOf("<", i);
    if (lt < 0) break;
    if (innen.startsWith("<!--", lt)) {
      const e = innen.indexOf("-->", lt);
      i = e < 0 ? innen.length : e + 3;
      continue;
    }
    if (innen.startsWith("<?", lt) || innen.startsWith("<!", lt)) {
      const e = innen.indexOf(">", lt);
      i = e < 0 ? innen.length : e + 1;
      continue;
    }
    const tm = /^<([\w:.-]+)(\s[^>]*?)?(\/?)>/.exec(innen.slice(lt));
    if (!tm) {
      i = lt + 1;
      continue;
    }
    const name = tm[1];
    const lokal = name.includes(":") ? name.slice(name.indexOf(":") + 1) : name;
    const attrs = tm[2] ?? "";
    if (tm[3] === "/") {
      kinder.push({ name, lokal, attrs, inhalt: "", roh: tm[0] });
      i = lt + tm[0].length;
      continue;
    }
    // passendes End-Tag unter Beachtung gleichnamiger Verschachtelung
    let tiefe = 1;
    let j = lt + tm[0].length;
    const re = new RegExp(`<(/?)${name.replace(/[.:]/g, "\\$&")}(?:\\s[^>]*?)?(/?)>`, "g");
    re.lastIndex = j;
    let em: RegExpExecArray | null;
    let ende = -1;
    while ((em = re.exec(innen))) {
      if (em[1] === "/") tiefe--;
      else if (em[2] !== "/") tiefe++;
      if (tiefe === 0) {
        ende = em.index;
        j = em.index + em[0].length;
        break;
      }
    }
    if (ende < 0) return null;
    kinder.push({ name, lokal, attrs, inhalt: innen.slice(lt + tm[0].length, ende), roh: innen.slice(lt, j) });
    i = j;
  }
  return { kopf, wurzelName, kinder, fuss: xml.slice(endeIdx) };
}

/** Entfernt alle Vorkommen eines Elements (mit Inhalt oder selbstschließend). Elemente gleichen Namens dürfen nicht verschachtelt sein. */
export function elementeEntfernen(xml: string, qname: string, nurWenn?: (roh: string) => boolean): string {
  const n = qname.replace(/[.:]/g, "\\$&");
  const re = new RegExp(`<${n}(?:\\s[^>]*?)?(?:/>|>(?:(?!</${n}>)[\\s\\S])*?</${n}>)`, "g");
  return xml.replace(re, (roh) => (nurWenn && !nurWenn(roh) ? roh : ""));
}
