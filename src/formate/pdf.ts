// PDF: Dokumentinfo (Autor, Titel, Betreff, Stichwörter, Ersteller, Erzeuger, Daten, eigene
// Einträge) und XMP-Metadaten bearbeiten – mit pdf-lib. Die Datei wird vollständig neu
// geschrieben; Objekte, auf die nichts mehr verweist (z. B. alte Fassungen der Dokumentinfo aus
// früheren Speichervorgängen), entfallen dabei. Kommentare und Formularfelder bleiben erhalten.
import type { Auswahl, Befund, Feld, FormatModul, Fund, Gruppe } from "../modell.ts";
import { NichtUnterstuetzt, ziel } from "../modell.ts";
import { datumLesbar, kurz } from "./bytes.ts";
import { xmpFund } from "./xmp.ts";

type PdfLib = typeof import("pdf-lib");
let lib: PdfLib | null = null;
/** pdf-lib wird erst geladen, wenn eine PDF verarbeitet wird (eigene Datei im Build). */
async function pdfLib(): Promise<PdfLib> {
  return (lib ??= await import("pdf-lib"));
}

const INFO: Record<string, { gruppe: Gruppe; titel: string; feld?: Feld; datum?: boolean }> = {
  Author: { gruppe: "personen", titel: "Autor", feld: "autor" },
  Title: { gruppe: "weitere", titel: "Titel", feld: "titel" },
  Subject: { gruppe: "weitere", titel: "Betreff", feld: "betreff" },
  Keywords: { gruppe: "weitere", titel: "Stichwörter", feld: "stichwoerter" },
  Creator: { gruppe: "zeit", titel: "Erstellt mit (Programm)" },
  Producer: { gruppe: "zeit", titel: "PDF erzeugt mit" },
  CreationDate: { gruppe: "zeit", titel: "Erstellt am", datum: true },
  ModDate: { gruppe: "zeit", titel: "Zuletzt geändert am", datum: true },
};
/** Technische Einträge ohne Personenbezug – bleiben still erhalten. */
const INFO_TECHNISCH = new Set(["Trapped"]);
const SETZBAR: Feld[] = ["autor", "titel", "betreff", "stichwoerter"];

function pdfDatum(s: string): string {
  const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(s);
  if (!m) return kurz(s);
  return datumLesbar(`${m[1]}-${m[2] ?? "01"}-${m[3] ?? "01"}${m[4] ? `T${m[4]}:${m[5] ?? "00"}` : ""}`);
}

async function laden(b: Uint8Array) {
  const L = await pdfLib();
  try {
    return { L, doc: await L.PDFDocument.load(b, { updateMetadata: false }) };
  } catch (e) {
    if (e instanceof Error && /encrypt/i.test(e.name + e.message)) throw new NichtUnterstuetzt("Verschlüsselte oder passwortgeschützte PDF – wird nicht unterstützt.");
    throw new NichtUnterstuetzt("Die PDF-Datei konnte nicht gelesen werden.");
  }
}

type Doc = Awaited<ReturnType<typeof laden>>["doc"];

function infoDict(L: PdfLib, doc: Doc) {
  const info = doc.context.trailerInfo.Info;
  if (!info) return undefined;
  const d = doc.context.lookup(info);
  return d instanceof L.PDFDict ? d : undefined;
}

function textVon(L: PdfLib, o: unknown): string {
  if (o instanceof L.PDFString || o instanceof L.PDFHexString) return o.decodeText();
  if (o instanceof L.PDFName) return o.decodeText();
  return o ? String(o) : "";
}

/** Alle Objekte (indirekt) mit Schlüssel /Metadata bzw. /PieceInfo außer dem Katalog-XMP. */
function nebenMetadaten(L: PdfLib, doc: Doc) {
  const katalog = doc.catalog;
  let xmp = 0, piece = 0;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const d = obj instanceof L.PDFDict ? obj : obj instanceof L.PDFStream ? obj.dict : null;
    if (!d) continue;
    if (d !== katalog && d.has(L.PDFName.of("Metadata"))) xmp++;
    if (d.has(L.PDFName.of("PieceInfo"))) piece++;
  }
  return { xmp, piece };
}

function analyse(L: PdfLib, doc: Doc): Befund {
  const funde: Fund[] = [];
  const info = infoDict(L, doc);
  for (const [k, v] of info?.entries() ?? []) {
    const name = k.decodeText();
    if (INFO_TECHNISCH.has(name)) continue;
    const r = INFO[name];
    const w = textVon(L, doc.context.lookup(v));
    if (!w.trim()) continue;
    funde.push({
      id: `pdf:${name}`, gruppe: r?.gruppe ?? "weitere", titel: r?.titel ?? `Eigene Eigenschaft „${kurz(name, 50)}“`,
      wert: r?.datum ? pdfDatum(w) : kurz(w), feld: r?.feld, behaltbar: true,
    });
  }
  const meta = doc.catalog.lookup(L.PDFName.of("Metadata"));
  if (meta instanceof L.PDFRawStream || meta instanceof L.PDFStream) {
    let xml = "";
    try {
      xml = new TextDecoder("utf-8").decode(meta instanceof L.PDFRawStream ? L.decodePDFRawStream(meta).decode() : meta.getContents());
    } catch { /* nicht dekodierbar */ }
    const f = xmpFund(xml, "pdf:xmp");
    if (f.gruppe === "weitere") f.titel = "XMP-Metadaten (Autor, Titel, Programme …)";
    f.hinweis = "Wird als Ganzes entfernt oder behalten. Enthält oft dieselben Angaben wie die Dokumentinfo.";
    funde.push(f);
  }
  const neben = nebenMetadaten(L, doc);
  if (neben.xmp) funde.push({ id: "pdf:xmp-neben", gruppe: "weitere", titel: "Weitere XMP-Metadaten (Seiten, Bilder)", wert: `${neben.xmp} Stelle${neben.xmp === 1 ? "" : "n"}`, behaltbar: true });
  if (neben.piece) funde.push({ id: "pdf:pieceinfo", gruppe: "weitere", titel: "Programmdaten (z. B. Bearbeitungsstand aus Illustrator)", wert: `${neben.piece} Stelle${neben.piece === 1 ? "" : "n"}`, behaltbar: true });

  // Kommentare (Anmerkungen) und Formularfelder – bleiben erhalten, werden nur angezeigt
  let anmerkungen = 0;
  const autoren = new Set<string>();
  for (const seite of doc.getPages()) {
    const annots = seite.node.Annots();
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const a = annots!.lookup(i);
      if (!(a instanceof L.PDFDict)) continue;
      const typ = a.lookup(L.PDFName.of("Subtype"));
      if (typ instanceof L.PDFName && ["Link", "Widget", "Popup"].includes(typ.decodeText())) continue;
      anmerkungen++;
      const t = textVon(L, a.lookup(L.PDFName.of("T")));
      if (t) autoren.add(t);
    }
  }
  let formularfelder = 0;
  try { formularfelder = doc.getForm().getFields().length; } catch { /* kein/fehlerhaftes Formular */ }
  return {
    formatName: "PDF-Dokument",
    art: "pdf",
    funde,
    inhalte: anmerkungen || formularfelder ? { pdf: { anmerkungen, autoren: [...autoren], formularfelder } } : {},
    setzbar: SETZBAR,
    hinweise: ["Kommentare und Formularfelder im PDF bleiben erhalten."],
  };
}

async function analysieren(b: Uint8Array): Promise<Befund> {
  const { L, doc } = await laden(b);
  return analyse(L, doc);
}

async function bereinigen(b: Uint8Array, a: Auswahl): Promise<Uint8Array> {
  const { L, doc } = await laden(b);
  const befund = analyse(L, doc);
  const fund = (id: string) => befund.funde.find((f) => f.id === id);
  const ctx = doc.context;

  // Neue Dokumentinfo nur mit behaltenen bzw. gesetzten Einträgen
  const alt = infoDict(L, doc);
  const neu = new Map<string, unknown>();
  for (const [k, v] of alt?.entries() ?? []) {
    const name = k.decodeText();
    if (INFO_TECHNISCH.has(name)) { neu.set(name, v); continue; }
    const z = ziel(a, fund(`pdf:${name}`), INFO[name]?.feld);
    if (z.aktion === "behalten") neu.set(name, v);
    else if (z.aktion === "setzen" && INFO[name]?.feld) neu.set(name, L.PDFHexString.fromText(z.wert));
  }
  for (const [name, r] of Object.entries(INFO)) {
    if (!r.feld || alt?.has(L.PDFName.of(name))) continue;
    const z = ziel(a, undefined, r.feld);
    if (z.aktion === "setzen") neu.set(name, L.PDFHexString.fromText(z.wert));
  }
  if (neu.size) {
    const d = ctx.obj({});
    for (const [k, v] of neu) d.set(L.PDFName.of(k), v as never);
    ctx.trailerInfo.Info = ctx.register(d);
  } else {
    ctx.trailerInfo.Info = undefined;
  }

  // XMP des Dokuments
  if (ziel(a, fund("pdf:xmp")).aktion !== "behalten") doc.catalog.delete(L.PDFName.of("Metadata"));
  // XMP an Seiten/Bildern und Programmdaten
  const nebenWeg = ziel(a, fund("pdf:xmp-neben")).aktion !== "behalten";
  const pieceWeg = ziel(a, fund("pdf:pieceinfo")).aktion !== "behalten";
  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    const d = obj instanceof L.PDFDict ? obj : obj instanceof L.PDFStream ? obj.dict : null;
    if (!d) continue;
    if (nebenWeg && d !== doc.catalog) d.delete(L.PDFName.of("Metadata"));
    if (pieceWeg) d.delete(L.PDFName.of("PieceInfo"));
  }

  // Unerreichbare Objekte entfernen (alte Dokumentinfo, alte XMP-Streams, frühere Fassungen)
  const erreichbar = new Set<string>();
  const offen: unknown[] = [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt].filter(Boolean);
  while (offen.length) {
    const o = offen.pop();
    if (o instanceof L.PDFRef) {
      if (erreichbar.has(o.tag)) continue;
      erreichbar.add(o.tag);
      const z = ctx.lookup(o);
      if (z) offen.push(z);
    } else if (o instanceof L.PDFDict) {
      for (const [, v] of o.entries()) offen.push(v);
    } else if (o instanceof L.PDFArray) {
      for (let i = 0; i < o.size(); i++) offen.push(o.get(i));
    } else if (o instanceof L.PDFStream) {
      offen.push(o.dict);
    }
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!erreichbar.has(ref.tag)) ctx.delete(ref);

  return doc.save({ updateFieldAppearances: false, addDefaultPage: false });
}

export const pdf: FormatModul = { analysieren, bereinigen };
