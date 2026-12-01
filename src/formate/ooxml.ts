// Office-Dateien (DOCX, XLSX, PPTX und die Makro-/Vorlagenvarianten mit gleichem Aufbau).
//
// Bearbeitet werden:
//  - docProps/core.xml, app.xml, custom.xml (Entfernen, Behalten, Ändern bzw. neu Setzen)
//  - Vorschaubild (docProps/thumbnail.*)
//  - Namen in Kommentaren und nachverfolgten Änderungen (werden ersetzt), people.xml (Word)
//    bzw. persons/authors (Excel/PowerPoint: anonymisiert, entfernt mit den Kommentaren)
//  - optional: Kommentare vollständig entfernen (Teile, Beziehungen, Verweise im Text)
//  - Word: Pfad einer verknüpften Dokumentvorlage; Excel: Speicherort, Name beim Schreibschutz
// Danach werden Beziehungen und [Content_Types].xml konsistent gehalten: Teile, die über keine
// Beziehung mehr erreichbar sind, entfallen; Overrides fehlender Teile ebenso.
import { unzipSync, zipSync, type Zippable } from "fflate";
import type { Art, Auswahl, Befund, FormatModul, Fund, Gruppe } from "../modell.ts";
import { ersatzAutor, NichtUnterstuetzt, ziel } from "../modell.ts";
import { bytes, datumLesbar, kurz, text } from "./bytes.ts";
import { attr, attrEntfernen, attrSetzen, elementeEntfernen, nurText, wurzelZerlegen, xmlEsc, xmlUnesc } from "./xml.ts";

// ---------- Paket (ZIP) ----------

class Paket {
  private teile = new Map<string, Uint8Array>();
  reihenfolge: string[] = [];

  constructor(b: Uint8Array) {
    let z: Record<string, Uint8Array>;
    try {
      z = unzipSync(b);
    } catch {
      throw new NichtUnterstuetzt("Die Datei ist beschädigt oder kein Office-Dokument.");
    }
    for (const [n, d] of Object.entries(z)) {
      if (n.endsWith("/")) continue;
      this.teile.set(n, d);
      this.reihenfolge.push(n);
    }
  }
  hat(n: string) { return this.teile.has(n); }
  roh(n: string) { return this.teile.get(n); }
  text(n: string): string | undefined {
    const d = this.teile.get(n);
    return d ? text(d) : undefined;
  }
  setzen(n: string, s: string) {
    if (!this.teile.has(n)) this.reihenfolge.push(n);
    this.teile.set(n, bytes(s));
  }
  entfernen(n: string) {
    this.teile.delete(n);
    this.reihenfolge = this.reihenfolge.filter((x) => x !== n);
  }
  namen() { return [...this.reihenfolge]; }
  schreiben(): Uint8Array {
    const z: Zippable = {};
    const mtime = new Date(1980, 0, 1, 0, 0, 0); // wie Office: keine Zeitangaben im ZIP
    // [Content_Types].xml zuerst (Konvention, manche Programme erwarten das)
    const namen = [...this.reihenfolge].sort((a, b) => (a === "[Content_Types].xml" ? -1 : b === "[Content_Types].xml" ? 1 : 0));
    for (const n of namen) {
      const schonKomprimiert = /\.(jpe?g|png|gif|mp4|m4a|mp3|wdp|webp|zip)$/i.test(n);
      z[n] = [this.teile.get(n)!, { level: schonKomprimiert ? 0 : 6, mtime }];
    }
    return zipSync(z);
  }
}

// ---------- Beziehungen ----------

interface Rel {
  id: string;
  typ: string;
  ziel: string;
  extern: boolean;
  /** Aufgelöster Teilname (ohne führenden Schrägstrich), nur intern. */
  teil: string;
}

const typIst = (typ: string, endung: string) => typ.endsWith("/" + endung);

function verzeichnis(teil: string) {
  const i = teil.lastIndexOf("/");
  return i < 0 ? "" : teil.slice(0, i);
}

function relsPfad(teil: string) {
  if (!teil) return "_rels/.rels";
  const d = verzeichnis(teil);
  const n = teil.slice(d ? d.length + 1 : 0);
  return `${d ? d + "/" : ""}_rels/${n}.rels`;
}

function aufloesen(von: string, ziel: string): string {
  let z = ziel.split("#")[0];
  try { z = decodeURIComponent(z); } catch { /* unverändert */ }
  if (z.startsWith("/")) return z.slice(1);
  const teile = verzeichnis(von).split("/").filter(Boolean);
  for (const s of z.split("/")) {
    if (s === "..") teile.pop();
    else if (s && s !== ".") teile.push(s);
  }
  return teile.join("/");
}

function relsLesen(p: Paket, teil: string): Rel[] {
  const xml = p.text(relsPfad(teil));
  if (!xml) return [];
  const out: Rel[] = [];
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id") ?? "", typ = attr(m[0], "Type") ?? "", z = attr(m[0], "Target") ?? "";
    const extern = attr(m[0], "TargetMode") === "External";
    out.push({ id, typ, ziel: z, extern, teil: extern ? "" : aufloesen(teil, z) });
  }
  return out;
}

function relEntfernen(p: Paket, teil: string, id: string) {
  const pfad = relsPfad(teil);
  const xml = p.text(pfad);
  if (!xml) return;
  const neu = xml.replace(/<Relationship\b[^>]*?(?:\/>|>[\s\S]*?<\/Relationship>)/g, (roh) => (attr(roh, "Id") === id ? "" : roh));
  p.setzen(pfad, neu);
}

function relHinzufuegen(p: Paket, teil: string, typ: string, ziel: string): string {
  const pfad = relsPfad(teil);
  const xml = p.text(pfad) ?? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  const ids = new Set(relsLesen(p, teil).map((r) => r.id));
  let n = ids.size + 1;
  while (ids.has(`rId${n}`)) n++;
  const id = `rId${n}`;
  p.setzen(pfad, xml.replace(/<\/Relationships>\s*$/, `<Relationship Id="${id}" Type="${typ}" Target="${xmlEsc(ziel)}"/></Relationships>`));
  return id;
}

// ---------- Content-Types ----------

function inhaltsTyp(p: Paket, teil: string): string {
  const ct = p.text("[Content_Types].xml") ?? "";
  for (const m of ct.matchAll(/<Override\b[^>]*>/g)) if ((attr(m[0], "PartName") ?? "").replace(/^\//, "").toLowerCase() === teil.toLowerCase()) return attr(m[0], "ContentType") ?? "";
  const ext = teil.slice(teil.lastIndexOf(".") + 1).toLowerCase();
  for (const m of ct.matchAll(/<Default\b[^>]*>/g)) if ((attr(m[0], "Extension") ?? "").toLowerCase() === ext) return attr(m[0], "ContentType") ?? "";
  return "";
}

function overrideHinzufuegen(p: Paket, teil: string, typ: string) {
  const ct = p.text("[Content_Types].xml");
  if (!ct || inhaltsTyp(p, teil) === typ) return;
  p.setzen("[Content_Types].xml", ct.replace(/<\/Types>\s*$/, `<Override PartName="/${xmlEsc(teil)}" ContentType="${typ}"/></Types>`));
}

/**
 * Konsistenz: Teile, die von der Paketwurzel aus über Beziehungen nicht mehr erreichbar sind,
 * entfallen (samt eigener .rels); Beziehungen auf fehlende Teile und Overrides fehlender Teile auch.
 */
function aufraeumen(p: Paket) {
  const erreichbar = new Set<string>();
  const offen = [""];
  while (offen.length) {
    const t = offen.pop()!;
    for (const r of relsLesen(p, t)) {
      if (r.extern || erreichbar.has(r.teil) || !p.hat(r.teil)) continue;
      erreichbar.add(r.teil);
      offen.push(r.teil);
    }
  }
  for (const n of p.namen()) {
    if (n === "[Content_Types].xml" || n.endsWith(".rels")) continue;
    if (!erreichbar.has(n)) p.entfernen(n);
  }
  for (const n of p.namen()) {
    if (!n.endsWith(".rels")) continue;
    const m = /^(.*?)_rels\/([^/]*)\.rels$/.exec(n);
    const quelle = m ? m[1] + m[2] : "";
    if (n !== "_rels/.rels" && !p.hat(quelle)) { p.entfernen(n); continue; }
    for (const r of relsLesen(p, quelle)) if (!r.extern && !p.hat(r.teil)) relEntfernen(p, quelle, r.id);
  }
  const ct = p.text("[Content_Types].xml");
  if (ct) {
    p.setzen("[Content_Types].xml", ct.replace(/<Override\b[^>]*?(?:\/>|>\s*<\/Override>)/g, (roh) => (p.hat((attr(roh, "PartName") ?? "").replace(/^\//, "")) ? roh : "")));
  }
}

// ---------- Aufbau erkennen ----------

interface Aufbau {
  art: Exclude<Art, "foto" | "pdf">;
  haupt: string;
  formatName: string;
  makros: boolean;
}

function aufbau(p: Paket): Aufbau {
  if (!p.hat("[Content_Types].xml")) throw new NichtUnterstuetzt("Kein Office-Dokument (ZIP-Archiv ohne Office-Aufbau).");
  const haupt = relsLesen(p, "").find((r) => typIst(r.typ, "officeDocument") && !r.extern);
  if (!haupt || !p.hat(haupt.teil)) throw new NichtUnterstuetzt("Kein Office-Dokument (Hauptteil fehlt).");
  const typ = inhaltsTyp(p, haupt.teil);
  const makros = /macroEnabled/i.test(typ);
  const vorlage = /template/i.test(typ);
  if (haupt.teil.endsWith(".bin")) throw new NichtUnterstuetzt("Binäre Excel-Arbeitsmappen (.xlsb) werden nicht unterstützt.");
  if (/wordprocessingml|ms-word/.test(typ)) return { art: "dokument", haupt: haupt.teil, makros, formatName: vorlage ? "Word-Vorlage" : "Word-Dokument" };
  if (/spreadsheetml|ms-excel/.test(typ)) return { art: "tabelle", haupt: haupt.teil, makros, formatName: vorlage ? "Excel-Vorlage" : "Excel-Arbeitsmappe" };
  if (/presentationml|ms-powerpoint/.test(typ)) return { art: "praesentation", haupt: haupt.teil, makros, formatName: vorlage ? "PowerPoint-Vorlage" : /slideshow/i.test(typ) ? "PowerPoint-Bildschirmpräsentation" : "PowerPoint-Präsentation" };
  throw new NichtUnterstuetzt("Dieses Office-Format wird nicht unterstützt.");
}

// ---------- Dokumenteigenschaften ----------

const REL = {
  core: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
  app: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties",
};
const CT = {
  core: "application/vnd.openxmlformats-package.core-properties+xml",
  app: "application/vnd.openxmlformats-officedocument.extended-properties+xml",
};
const NS_CORE =
  'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';

type FeldRegel = { gruppe: Gruppe; titel: string; feld?: Fund["feld"]; datum?: boolean; neu?: string };

const CORE: Record<string, FeldRegel> = {
  creator: { gruppe: "personen", titel: "Autor", feld: "autor", neu: "dc:creator" },
  lastModifiedBy: { gruppe: "personen", titel: "Zuletzt bearbeitet von", feld: "zuletztVon", neu: "cp:lastModifiedBy" },
  title: { gruppe: "weitere", titel: "Titel", feld: "titel", neu: "dc:title" },
  subject: { gruppe: "weitere", titel: "Betreff", feld: "betreff", neu: "dc:subject" },
  keywords: { gruppe: "weitere", titel: "Stichwörter", feld: "stichwoerter", neu: "cp:keywords" },
  description: { gruppe: "weitere", titel: "Kommentar in den Eigenschaften" },
  category: { gruppe: "weitere", titel: "Kategorie" },
  contentStatus: { gruppe: "weitere", titel: "Status" },
  identifier: { gruppe: "weitere", titel: "Kennung" },
  language: { gruppe: "weitere", titel: "Sprache" },
  version: { gruppe: "weitere", titel: "Versionsnummer" },
  created: { gruppe: "zeit", titel: "Erstellt am", datum: true },
  modified: { gruppe: "zeit", titel: "Zuletzt geändert am", datum: true },
  lastPrinted: { gruppe: "zeit", titel: "Zuletzt gedruckt am", datum: true },
  revision: { gruppe: "zeit", titel: "Anzahl der Speichervorgänge" },
};

const APP: Record<string, FeldRegel & { id?: string }> = {
  Company: { gruppe: "organisation", titel: "Firma", feld: "firma", neu: "Company" },
  Manager: { gruppe: "organisation", titel: "Vorgesetzter (Manager)" },
  Template: { gruppe: "organisation", titel: "Vorlage" },
  TotalTime: { gruppe: "zeit", titel: "Bearbeitungszeit" },
  Application: { gruppe: "zeit", titel: "Software", id: "app:software" },
  AppVersion: { gruppe: "zeit", titel: "Software", id: "app:software" },
  HyperlinkBase: { gruppe: "weitere", titel: "Basisadresse für Links" },
};

function kernTeil(p: Paket, suffix: string): Rel | undefined {
  return relsLesen(p, "").find((r) => !r.extern && typIst(r.typ, suffix) && p.hat(r.teil));
}

function minuten(s: string): string {
  const n = parseInt(s, 10);
  if (!Number.isFinite(n)) return s;
  if (n < 60) return `${n} Minute${n === 1 ? "" : "n"}`;
  const h = Math.floor(n / 60), m = n % 60;
  return `${h} Std. ${m} Min.`;
}

function eigenschaftenFunde(p: Paket): Fund[] {
  const funde: Fund[] = [];
  const core = kernTeil(p, "metadata/core-properties");
  const coreXml = core && p.text(core.teil);
  const zerlegt = coreXml ? wurzelZerlegen(coreXml) : null;
  for (const k of zerlegt?.kinder ?? []) {
    const r = CORE[k.lokal] ?? { gruppe: "weitere" as Gruppe, titel: `Eigenschaft „${k.lokal}“` };
    const w = nurText(k.inhalt);
    if (!w) continue; // leere Elemente verraten nichts – werden beim Bereinigen trotzdem entfernt
    funde.push({ id: `core:${k.lokal}`, gruppe: r.gruppe, titel: r.titel, wert: r.datum ? datumLesbar(w) : kurz(w), feld: r.feld, behaltbar: true });
  }
  const app = kernTeil(p, "extended-properties");
  const appXml = app && p.text(app.teil);
  const appZ = appXml ? wurzelZerlegen(appXml) : null;
  const software: string[] = [];
  for (const k of appZ?.kinder ?? []) {
    const r = APP[k.lokal];
    if (!r) continue;
    const w = nurText(k.inhalt);
    if (!w) continue;
    if (r.id === "app:software") { software.push(w); continue; }
    funde.push({ id: `app:${k.lokal}`, gruppe: r.gruppe, titel: r.titel, wert: k.lokal === "TotalTime" ? minuten(w) : kurz(w), feld: r.feld, behaltbar: true });
  }
  if (software.length) funde.push({ id: "app:software", gruppe: "zeit", titel: "Software", wert: software.join(" "), behaltbar: true });
  const custom = kernTeil(p, "custom-properties");
  const customXml = custom && p.text(custom.teil);
  for (const m of customXml?.matchAll(/<(?:\w+:)?property\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?property>/g) ?? []) {
    const name = attr(m[1], "name") ?? "?";
    funde.push({ id: `custom:${name}`, gruppe: "weitere", titel: `Eigene Eigenschaft „${kurz(name, 50)}“`, wert: kurz(nurText(m[2])) || "(leer)", behaltbar: true });
  }
  const vorschau = kernTeil(p, "metadata/thumbnail");
  if (vorschau) funde.push({ id: "ooxml:vorschau", gruppe: "weitere", titel: "Vorschaubild", wert: `${Math.max(1, Math.round((p.roh(vorschau.teil)?.length ?? 0) / 1024))} KB`, behaltbar: true });
  return funde;
}

function eigenschaftenBereinigen(p: Paket, a: Auswahl, funde: Fund[]) {
  const fund = (id: string) => funde.find((f) => f.id === id);

  // core.xml
  const core = kernTeil(p, "metadata/core-properties");
  const coreXml = core ? p.text(core.teil)! : "";
  const z = coreXml ? wurzelZerlegen(coreXml) : null;
  const kinder: string[] = [];
  const vorhanden = new Set<string>();
  for (const k of z?.kinder ?? []) {
    vorhanden.add(k.lokal);
    const zz = ziel(a, fund(`core:${k.lokal}`), CORE[k.lokal]?.feld);
    if (zz.aktion === "behalten") kinder.push(k.roh);
    else if (zz.aktion === "setzen" && CORE[k.lokal]?.feld) kinder.push(`<${k.name}>${xmlEsc(zz.wert)}</${k.name}>`);
  }
  for (const [lokal, r] of Object.entries(CORE)) {
    if (!r.feld || vorhanden.has(lokal)) continue;
    const zz = ziel(a, undefined, r.feld);
    if (zz.aktion === "setzen") kinder.push(`<${r.neu}>${xmlEsc(zz.wert)}</${r.neu}>`);
  }
  if (kinder.length) {
    let kopf = z?.kopf ?? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties ${NS_CORE}>`;
    for (const ns of NS_CORE.split(" ")) {
      const name = ns.split("=")[0];
      if (!kopf.includes(name + "=")) kopf = kopf.replace(/>$/, ` ${ns}>`);
    }
    const fuss = z?.fuss ?? "</cp:coreProperties>";
    const teil = core?.teil ?? "docProps/core.xml";
    p.setzen(teil, kopf + kinder.join("") + fuss);
    if (!core) {
      relHinzufuegen(p, "", REL.core, "docProps/core.xml");
      overrideHinzufuegen(p, teil, CT.core);
    }
  } else if (core) {
    relEntfernen(p, "", core.id);
  }

  // app.xml – nur die persönlichen bzw. verräterischen Angaben; Statistik und Gliederung bleiben
  const app = kernTeil(p, "extended-properties");
  const appXml = app ? p.text(app.teil)! : "";
  const az = appXml ? wurzelZerlegen(appXml) : null;
  if (az || ziel(a, undefined, "firma").aktion === "setzen") {
    const teile: string[] = [];
    let firmaDa = false;
    for (const k of az?.kinder ?? []) {
      const r = APP[k.lokal];
      if (!r) { teile.push(k.roh); continue; }
      if (k.lokal === "Company") firmaDa = true;
      const zz = ziel(a, fund(r.id ?? `app:${k.lokal}`), r.feld);
      if (zz.aktion === "behalten") teile.push(k.roh);
      else if (zz.aktion === "setzen" && r.feld) teile.push(`<${k.name}>${xmlEsc(zz.wert)}</${k.name}>`);
    }
    if (!firmaDa) {
      const zz = ziel(a, undefined, "firma");
      if (zz.aktion === "setzen") teile.push(`<Company>${xmlEsc(zz.wert)}</Company>`);
    }
    const kopf = az?.kopf ?? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">';
    const teil = app?.teil ?? "docProps/app.xml";
    p.setzen(teil, kopf + teile.join("") + (az?.fuss ?? "</Properties>"));
    if (!app) {
      relHinzufuegen(p, "", REL.app, "docProps/app.xml");
      overrideHinzufuegen(p, teil, CT.app);
    }
  }

  // custom.xml
  const custom = kernTeil(p, "custom-properties");
  if (custom) {
    let uebrig = 0;
    const xml = p.text(custom.teil)!.replace(/<((?:\w+:)?property)\b([^>]*)>[\s\S]*?<\/\1>/g, (roh, _q, attrs: string) => {
      const name = attr(attrs, "name") ?? "?";
      if (ziel(a, fund(`custom:${name}`)).aktion === "behalten") { uebrig++; return roh; }
      return "";
    });
    if (uebrig) p.setzen(custom.teil, xml);
    else relEntfernen(p, "", custom.id);
  }

  // Vorschaubild
  const vorschau = kernTeil(p, "metadata/thumbnail");
  if (vorschau && ziel(a, fund("ooxml:vorschau")).aktion !== "behalten") relEntfernen(p, "", vorschau.id);
}

// ---------- Kommentare, Änderungen, Namen ----------

function initialen(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 3) || "A";
}

const WORD_AENDERUNG = /<w:(ins|del|moveFrom|moveTo|rPrChange|pPrChange|sectPrChange|tblPrChange|trPrChange|tcPrChange|tblGridChange|numberingChange|cellIns|cellDel|cellMerge)\b[^>]*>/g;

function xmlTeileUnter(p: Paket, dir: string): string[] {
  return p.namen().filter((n) => n.startsWith(dir + "/") && n.endsWith(".xml"));
}

interface Personen {
  kommentare: number;
  kommentarAutoren: Set<string>;
  aenderungen: number;
  aenderungsAutoren: Set<string>;
  weitereNamen: Set<string>;
  funde: Fund[];
}

function wordPersonen(p: Paket, au: Aufbau): Personen {
  const r: Personen = { kommentare: 0, kommentarAutoren: new Set(), aenderungen: 0, aenderungsAutoren: new Set(), weitereNamen: new Set(), funde: [] };
  const rels = relsLesen(p, au.haupt);
  const kommentarTeile = new Set(rels.filter((x) => typIst(x.typ, "comments") && !x.extern).map((x) => x.teil));
  for (const n of xmlTeileUnter(p, verzeichnis(au.haupt))) {
    const xml = p.text(n)!;
    if (kommentarTeile.has(n)) {
      for (const m of xml.matchAll(/<w:comment\b[^>]*>/g)) {
        r.kommentare++;
        const w = attr(m[0], "w:author");
        if (w) r.kommentarAutoren.add(w);
      }
    }
    for (const m of xml.matchAll(WORD_AENDERUNG)) {
      r.aenderungen++;
      const w = attr(m[0], "w:author");
      if (w) r.aenderungsAutoren.add(w);
    }
    for (const m of xml.matchAll(/<w15:person\b[^>]*>/g)) {
      const w = attr(m[0], "w15:author");
      if (w) r.weitereNamen.add(w);
    }
  }
  // Verknüpfte Vorlage (Pfad kann den Benutzernamen enthalten)
  const settings = rels.find((x) => typIst(x.typ, "settings") && !x.extern);
  if (settings) {
    const sxml = p.text(settings.teil) ?? "";
    const m = /<w:attachedTemplate\b[^>]*>/.exec(sxml);
    const rid = m && attr(m[0], "r:id");
    const vorlage = rid && relsLesen(p, settings.teil).find((x) => x.id === rid);
    if (vorlage) r.funde.push({ id: "word:vorlagenpfad", gruppe: "organisation", titel: "Verknüpfte Dokumentvorlage (Pfad)", wert: kurz(xmlUnesc(vorlage.ziel)), behaltbar: true });
  }
  return r;
}

function wordBereinigen(p: Paket, au: Aufbau, a: Auswahl, ersatz: string, funde: Fund[]) {
  const ini = initialen(ersatz);
  const rels = relsLesen(p, au.haupt);
  const dir = verzeichnis(au.haupt);
  for (const n of xmlTeileUnter(p, dir)) {
    let xml = p.text(n)!;
    const vorher = xml;
    xml = xml.replace(/(\sw:author\s*=\s*)"[^"]*"/g, `$1"${xmlEsc(ersatz)}"`).replace(/(\sw:initials\s*=\s*)"[^"]*"/g, `$1"${xmlEsc(ini)}"`);
    if (a.kommentareEntfernen) {
      xml = elementeEntfernen(xml, "w:commentRangeStart");
      xml = elementeEntfernen(xml, "w:commentRangeEnd");
      xml = xml.replace(/<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:commentReference\b[^>]*\/>(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/g, "");
      xml = elementeEntfernen(xml, "w:commentReference");
    }
    if (xml !== vorher) p.setzen(n, xml);
  }
  // people.xml (Namen und Konto-Kennungen der Bearbeiter) – Word legt sie bei Bedarf neu an
  for (const r of rels) if (typIst(r.typ, "people")) relEntfernen(p, au.haupt, r.id);
  if (a.kommentareEntfernen) {
    for (const r of rels) if (/(^|\/)(comments|commentsExtended|commentsIds|commentsExtensible)$/.test(r.typ.slice(r.typ.lastIndexOf("/")))) relEntfernen(p, au.haupt, r.id);
  }
  // Verknüpfte Vorlage
  const f = funde.find((x) => x.id === "word:vorlagenpfad");
  if (f && ziel(a, f).aktion !== "behalten") {
    const settings = rels.find((x) => typIst(x.typ, "settings") && !x.extern)!;
    const sxml = p.text(settings.teil)!;
    const m = /<w:attachedTemplate\b[^>]*>/.exec(sxml);
    const rid = m && attr(m[0], "r:id");
    p.setzen(settings.teil, elementeEntfernen(sxml, "w:attachedTemplate"));
    if (rid) relEntfernen(p, settings.teil, rid);
  }
}

function blaetter(p: Paket, au: Aufbau, typ: string): string[] {
  return relsLesen(p, au.haupt).filter((r) => typIst(r.typ, typ) && !r.extern && p.hat(r.teil)).map((r) => r.teil);
}

function excelPersonen(p: Paket, au: Aufbau): Personen {
  const r: Personen = { kommentare: 0, kommentarAutoren: new Set(), aenderungen: 0, aenderungsAutoren: new Set(), weitereNamen: new Set(), funde: [] };
  for (const blatt of blaetter(p, au, "worksheet")) {
    const rels = relsLesen(p, blatt);
    let legacy = 0, threaded = 0;
    for (const x of rels) {
      if (x.extern || !p.hat(x.teil)) continue;
      const xml = p.text(x.teil)!;
      if (typIst(x.typ, "comments")) {
        legacy += [...xml.matchAll(/<comment\b/g)].length;
        for (const m of xml.matchAll(/<author>([\s\S]*?)<\/author>/g)) {
          const w = xmlUnesc(m[1]);
          if (w && !w.startsWith("tc=")) r.kommentarAutoren.add(w);
        }
      }
      if (typIst(x.typ, "threadedComment")) threaded += [...xml.matchAll(/<threadedComment\b/g)].length;
    }
    r.kommentare += threaded || legacy;
  }
  for (const x of relsLesen(p, au.haupt)) {
    if (!typIst(x.typ, "person") || !p.hat(x.teil)) continue;
    for (const m of p.text(x.teil)!.matchAll(/<person\b[^>]*>/g)) {
      const w = attr(m[0], "displayName");
      if (w) r.kommentarAutoren.add(w);
    }
  }
  const wb = p.text(au.haupt)!;
  const pfad = /<x15ac:absPath\b[^>]*>/.exec(wb);
  if (pfad) r.funde.push({ id: "xlsx:pfad", gruppe: "weitere", titel: "Speicherort beim letzten Speichern", wert: kurz(attr(pfad[0], "url") ?? ""), behaltbar: true });
  const fs = /<fileSharing\b[^>]*>/.exec(wb);
  const fsName = fs && attr(fs[0], "userName");
  if (fsName) r.funde.push({ id: "xlsx:schreibschutz", gruppe: "personen", titel: "Name beim Schreibschutz", wert: kurz(fsName), behaltbar: true });
  return r;
}

function excelBereinigen(p: Paket, au: Aufbau, a: Auswahl, ersatz: string, funde: Fund[], namen: Set<string>) {
  for (const blatt of blaetter(p, au, "worksheet")) {
    const rels = relsLesen(p, blatt);
    let blattXml = p.text(blatt)!;
    for (const x of rels) {
      if (x.extern || !p.hat(x.teil)) continue;
      if (typIst(x.typ, "comments")) {
        if (a.kommentareEntfernen) { relEntfernen(p, blatt, x.id); continue; }
        let xml = p.text(x.teil)!;
        xml = xml.replace(/<author>([\s\S]*?)<\/author>/g, (roh, w: string) => (xmlUnesc(w).startsWith("tc=") ? roh : `<author>${xmlEsc(ersatz)}</author>`));
        // Excel schreibt den Namen fett an den Anfang des Kommentartexts („Name:“)
        for (const n of namen) xml = xml.split(`>${xmlEsc(n)}:</t>`).join(`>${xmlEsc(ersatz)}:</t>`);
        p.setzen(x.teil, xml);
      } else if (typIst(x.typ, "threadedComment") && a.kommentareEntfernen) {
        relEntfernen(p, blatt, x.id);
      } else if (typIst(x.typ, "vmlDrawing") && a.kommentareEntfernen) {
        const vml = p.text(x.teil)!;
        const arten = [...vml.matchAll(/ObjectType\s*=\s*"(\w+)"/g)].map((m) => m[1]);
        if (arten.length && arten.every((t) => t === "Note")) {
          relEntfernen(p, blatt, x.id);
          blattXml = blattXml.replace(/<legacyDrawing\b[^>]*\/>/g, (roh) => (attr(roh, "r:id") === x.id ? "" : roh));
        }
      }
    }
    p.setzen(blatt, blattXml);
  }
  for (const x of relsLesen(p, au.haupt)) {
    if (!typIst(x.typ, "person") || !p.hat(x.teil)) continue;
    if (a.kommentareEntfernen) { relEntfernen(p, au.haupt, x.id); continue; }
    p.setzen(x.teil, p.text(x.teil)!.replace(/<person\b[^>]*>/g, (tag) => attrEntfernen(attrEntfernen(attrSetzen(tag, "displayName", ersatz), "userId"), "providerId")));
  }
  let wb = p.text(au.haupt)!;
  if (ziel(a, funde.find((f) => f.id === "xlsx:pfad")).aktion !== "behalten") {
    wb = wb.replace(/<mc:AlternateContent\b[^>]*>(?:(?!<\/mc:AlternateContent>)[\s\S])*?<x15ac:absPath\b[\s\S]*?<\/mc:AlternateContent>/g, "");
    wb = elementeEntfernen(wb, "x15ac:absPath");
  }
  if (ziel(a, funde.find((f) => f.id === "xlsx:schreibschutz")).aktion !== "behalten") {
    wb = wb.replace(/<fileSharing\b[^>]*>/g, (tag) => attrEntfernen(tag, "userName"));
  }
  p.setzen(au.haupt, wb);
}

function folien(p: Paket, au: Aufbau): string[] {
  return blaetter(p, au, "slide");
}

function pptPersonen(p: Paket, au: Aufbau): Personen {
  const r: Personen = { kommentare: 0, kommentarAutoren: new Set(), aenderungen: 0, aenderungsAutoren: new Set(), weitereNamen: new Set(), funde: [] };
  for (const f of folien(p, au)) {
    for (const x of relsLesen(p, f)) {
      if (!typIst(x.typ, "comments") || !p.hat(x.teil)) continue;
      r.kommentare += [...p.text(x.teil)!.matchAll(/<\w+:(cm|reply)\b/g)].length;
    }
  }
  for (const x of relsLesen(p, au.haupt)) {
    if (!p.hat(x.teil)) continue;
    if (typIst(x.typ, "commentAuthors")) for (const m of p.text(x.teil)!.matchAll(/<p:cmAuthor\b[^>]*>/g)) { const w = attr(m[0], "name"); if (w) r.kommentarAutoren.add(w); }
    if (typIst(x.typ, "authors")) for (const m of p.text(x.teil)!.matchAll(/<\w+:author\b[^>]*>/g)) { const w = attr(m[0], "name"); if (w) r.kommentarAutoren.add(w); }
  }
  return r;
}

function pptBereinigen(p: Paket, au: Aufbau, a: Auswahl, ersatz: string) {
  const ini = initialen(ersatz);
  if (a.kommentareEntfernen) {
    for (const f of folien(p, au)) {
      for (const x of relsLesen(p, f)) if (typIst(x.typ, "comments")) relEntfernen(p, f, x.id);
      let xml = p.text(f)!;
      // Verweis der modernen Kommentare in der Folie (p188:commentRel) samt leerer Erweiterungsliste
      xml = xml.replace(/<p:ext\b[^>]*>(?:(?!<\/p:ext>)[\s\S])*?commentRel\b[\s\S]*?<\/p:ext>/g, "");
      xml = xml.replace(/<p:extLst>\s*<\/p:extLst>/g, "");
      p.setzen(f, xml);
    }
  }
  for (const x of relsLesen(p, au.haupt)) {
    if (!p.hat(x.teil)) continue;
    const autoren = typIst(x.typ, "commentAuthors") || (typIst(x.typ, "authors") && /2018\/10/.test(x.typ));
    if (!autoren) continue;
    if (a.kommentareEntfernen) { relEntfernen(p, au.haupt, x.id); continue; }
    let xml = p.text(x.teil)!;
    xml = xml.replace(/<p:cmAuthor\b[^>]*>/g, (tag) => attrSetzen(attrSetzen(tag, "name", ersatz), "initials", ini));
    xml = xml.replace(/<(\w+):author\b[^>]*>/g, (tag) => attrSetzen(attrSetzen(attrSetzen(attrSetzen(tag, "name", ersatz), "initials", ini), "userId", ersatz), "providerId", "None"));
    // Konto-Kennung (E-Mail) der klassischen Kommentarautoren: ganze Erweiterung entfernen
    xml = xml.replace(/<p:ext\b[^>]*>(?:(?!<\/p:ext>)[\s\S])*?presenceInfo\b[\s\S]*?<\/p:ext>/g, "");
    xml = elementeEntfernen(xml, "p15:presenceInfo");
    xml = xml.replace(/<p:extLst>\s*<\/p:extLst>/g, "");
    p.setzen(x.teil, xml);
  }
}

// ---------- Analyse und Bereinigung ----------

function personen(p: Paket, au: Aufbau): Personen {
  return au.art === "dokument" ? wordPersonen(p, au) : au.art === "tabelle" ? excelPersonen(p, au) : pptPersonen(p, au);
}

function analysierenSync(b: Uint8Array): { befund: Befund; p: Paket; au: Aufbau; pers: Personen } {
  const p = new Paket(b);
  const au = aufbau(p);
  const funde = eigenschaftenFunde(p);
  const pers = personen(p, au);
  funde.push(...pers.funde);
  const namen = new Set([...pers.kommentarAutoren, ...pers.aenderungsAutoren, ...pers.weitereNamen]);
  if (namen.size) {
    funde.push({
      id: "ooxml:kommentarAutoren", gruppe: "personen", titel: "Namen in Kommentaren und Änderungen", wert: kurz([...namen].join(", ")),
      feld: "kommentarAutoren", behaltbar: false, hinweis: "Werden durch „Autor“ ersetzt – über „Ändern“ anpassbar.",
    });
  }
  const befund: Befund = {
    formatName: au.formatName,
    art: au.art,
    funde,
    inhalte: {},
    setzbar: ["autor", "zuletztVon", "firma", "titel", "betreff", "stichwoerter"],
    hinweise: au.makros ? ["Die Datei enthält Makros. Angaben im Makro-Code werden nicht geprüft."] : [],
  };
  if (pers.kommentare) befund.inhalte.kommentare = { anzahl: pers.kommentare, autoren: [...pers.kommentarAutoren] };
  if (pers.aenderungen) befund.inhalte.aenderungen = { anzahl: pers.aenderungen, autoren: [...pers.aenderungsAutoren] };
  return { befund, p, au, pers };
}

async function analysieren(b: Uint8Array): Promise<Befund> {
  return analysierenSync(b).befund;
}

async function bereinigen(b: Uint8Array, a: Auswahl): Promise<Uint8Array> {
  const { befund, p, au, pers } = analysierenSync(b);
  const autorFund = befund.funde.find((f) => f.id === "ooxml:kommentarAutoren");
  const ersatz = ersatzAutor(a, autorFund);
  eigenschaftenBereinigen(p, a, befund.funde);
  if (au.art === "dokument") wordBereinigen(p, au, a, ersatz, befund.funde);
  else if (au.art === "tabelle") excelBereinigen(p, au, a, ersatz, befund.funde, pers.kommentarAutoren);
  else pptBereinigen(p, au, a, ersatz);
  aufraeumen(p);
  return p.schreiben();
}

export const ooxml: FormatModul = { analysieren, bereinigen };
