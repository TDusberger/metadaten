// Kern-Tests in Node: Die Format-Module (src/formate/*.ts) werden direkt geladen (Node 24 entfernt
// die Typangaben selbst). Geprüft wird mit EIGENEN, vom Programmcode unabhängigen Lesern:
//  - Entfernen: gesuchte Testwerte kommen in KEINEM Byte der Ausgabe vor (ZIP entpackt, PDF-Streams
//    entpackt, alle Kodierungen: UTF-8, Latin-1, UTF-16, Hex)
//  - Behalten: Wert steht unverändert drin; Ändern: neuer Wert drin, alter nirgends
//  - JPEG/PNG/WebP: Bilddaten byte-gleich, Ausrichtung erhalten
//  - PDF lädt, Kommentare und Formularfelder bleiben
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { finden, gruppe, PROJEKT } from "./hilfen.mjs";
import { fixturesErzeugen, gesuchteWerte, GPS_BREITE, W } from "./fixtures.mjs";

const { erkennen, bereinigterName } = await import("../src/formate/index.ts");
const { zusammenfassen, zusammenfassungText } = await import("../src/zusammenfassung.ts");

const ALLES_WEG = { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: true };
const STANDARD = { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: false };

// ---------- unabhängige Leser ----------

function jpegSegmente(b) {
  const out = [];
  let i = 2;
  while (i < b.length) {
    const m = b[i + 1];
    if (m === 0xd9) { out.push({ m, roh: b.subarray(i, i + 2) }); break; }
    const l = b.readUInt16BE(i + 2);
    let e = i + 2 + l;
    if (m === 0xda) { while (e < b.length - 1 && !(b[e] === 0xff && b[e + 1] !== 0 && !(b[e + 1] >= 0xd0 && b[e + 1] <= 0xd7))) e++; }
    out.push({ m, roh: b.subarray(i, e) });
    i = e;
  }
  return out;
}
/** Bilddaten = alle Segmente außer APPn (E0–EF) und COM (FE). */
const jpegBild = (b) => Buffer.concat(jpegSegmente(b).filter((s) => !(s.m >= 0xe0 && s.m <= 0xef) && s.m !== 0xfe).map((s) => s.roh));
/** Ausrichtung aus dem EXIF-APP1 (unabhängig gelesen). */
function exifAusrichtung(tiff) {
  if (!tiff) return undefined;
  const le = tiff[0] === 0x49;
  const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd = u32(4);
  for (let k = 0; k < u16(ifd); k++) { const e = ifd + 2 + 12 * k; if (u16(e) === 0x0112) return u16(e + 8); }
  return undefined;
}
const jpegTiff = (b) => { const s = jpegSegmente(b).find((x) => x.m === 0xe1 && x.roh.toString("latin1", 4, 10) === "Exif\0\0"); return s ? Buffer.from(s.roh.subarray(10)) : null; };
function pngChunks(b) { const out = []; let o = 8; while (o + 12 <= b.length) { const l = b.readUInt32BE(o); out.push({ typ: b.toString("latin1", o + 4, o + 8), roh: b.subarray(o, o + 12 + l), daten: b.subarray(o + 8, o + 8 + l) }); o += 12 + l; } return out; }
const pngBild = (b) => Buffer.concat(pngChunks(b).filter((c) => ["IHDR", "PLTE", "IDAT", "IEND", "tRNS"].includes(c.typ)).map((c) => c.roh));
function webpChunks(b) { const out = []; let o = 12; while (o + 8 <= b.length) { const l = b.readUInt32LE(o + 4); out.push({ typ: b.toString("latin1", o, o + 4), daten: b.subarray(o + 8, o + 8 + l) }); o += 8 + l + (l % 2); } return out; }
const zipTeile = (b) => Object.keys(unzipSync(new Uint8Array(b)));
const zipText = (b, n) => Buffer.from(unzipSync(new Uint8Array(b))[n] ?? []).toString("utf8");

async function verarbeiten(pfad, auswahl) {
  const ein = new Uint8Array(readFileSync(pfad));
  const e = erkennen(pfad, ein);
  const befund = await e.modul.analysieren(ein);
  const aus = Buffer.from(await e.modul.bereinigen(ein, auswahl));
  const nachher = await e.modul.analysieren(new Uint8Array(aus));
  return { ein: Buffer.from(ein), aus, befund, nachher, zus: zusammenfassen(befund, nachher, auswahl), modul: e.modul };
}

export async function ausfuehren() {
  const g = gruppe("Kern: Format-Module (Node, unabhängige Prüfung)");
  const p = await fixturesErzeugen();
  const ARTEN = ["docx", "dotx", "xlsx", "xlsm", "pptx", "potx", "jpeg", "png", "webp", "pdf"];

  g.abschnitt("Testdateien enthalten die gesuchten Werte (Gegenprobe)");
  for (const art of ARTEN) {
    const ein = readFileSync(p[art]);
    const fehlt = gesuchteWerte(art).filter((w) => !finden(ein, w).length);
    g.pruefe(`${art}: alle ${gesuchteWerte(art).length} Testwerte im Original auffindbar`, !fehlt.length, fehlt.join(", "));
  }

  g.abschnitt("Entfernen (ohne jede Auswahl, Kommentare entfernt): kein Testwert in irgendeinem Byte");
  for (const art of ARTEN) {
    const r = await verarbeiten(p[art], ALLES_WEG);
    const reste = gesuchteWerte(art).map((w) => [w, finden(r.aus, w)]).filter(([, t]) => t.length);
    g.pruefe(`${art}: ${r.befund.funde.length} Fundstellen → kein Testwert mehr in der Ausgabe`, !reste.length, JSON.stringify(reste));
    g.pruefe(`${art}: Zusammenfassung ohne Probleme („${zusammenfassungText(r.zus)}“)`, !r.zus.probleme.length && r.zus.entfernt > 0, r.zus.probleme.join("; "));
  }

  g.abschnitt("Standard (Kommentare bleiben): Namen ersetzt, Kontokennungen weg");
  for (const art of ["docx", "xlsx", "pptx", "potx"]) {
    const r = await verarbeiten(p[art], STANDARD);
    const namen = [W.kommentarAutor, W.kommentarAutor2, W.aenderungsAutor, W.email, W.email2].filter((w) => finden(r.aus, w).length);
    g.pruefe(`${art}: keine Kommentar-/Änderungsnamen, keine E-Mail-Kennungen`, !namen.length, namen.join(", "));
    const k = r.nachher.inhalte.kommentare;
    g.pruefe(`${art}: Kommentare noch vorhanden (${k?.anzahl}), Autor jetzt „Autor“`, k?.anzahl === r.befund.inhalte.kommentare.anzahl && k.autoren.every((a) => a === "Autor"), JSON.stringify(k));
    g.pruefe(`${art}: Zusammenfassung „Ersetzt: … „Autor““`, r.zus.ersetzt.length === 1 && !r.zus.probleme.length, zusammenfassungText(r.zus));
  }
  {
    const r = await verarbeiten(p.docx, STANDARD);
    const teile = zipTeile(r.aus);
    g.pruefe("docx: people.xml entfernt, Beziehung und Content-Type ebenfalls", !teile.includes("word/people.xml") && !zipText(r.aus, "word/_rels/document.xml.rels").includes("people") && !zipText(r.aus, "[Content_Types].xml").includes("people"));
    g.pruefe("docx: nachverfolgte Änderungen NICHT angenommen (w:ins/w:del noch da, Autor ersetzt)", /<w:del w:id="10" w:author="Autor"/.test(zipText(r.aus, "word/document.xml")) && zipText(r.aus, "word/document.xml").includes("geloeschter Text"));
    g.pruefe("docx: Initialen der Kommentare ersetzt (w:initials=\"A\")", !/w:initials="(HK|AZ)"/.test(zipText(r.aus, "word/comments.xml")) && zipText(r.aus, "word/comments.xml").includes('w:initials="A"'));
  }

  g.abschnitt("Kommentare entfernen: Teile, Beziehungen, Verweise sauber weg");
  {
    const r = await verarbeiten(p.docx, ALLES_WEG);
    const t = zipTeile(r.aus), doc = zipText(r.aus, "word/document.xml");
    g.pruefe("docx: comments/commentsExtended/commentsIds weg", !t.some((n) => /comments/i.test(n)), t.join(", "));
    g.pruefe("docx: keine commentRangeStart/End/commentReference im Text", !/comment(RangeStart|RangeEnd|Reference)/.test(doc));
    g.pruefe("docx: sichtbarer Text erhalten", doc.includes("Kommentierter Satz.") && doc.includes("Sichtbarer Text im Dokument."));
    g.pruefe("docx: keine Overrides/Beziehungen auf fehlende Teile", !/comments/i.test(zipText(r.aus, "[Content_Types].xml")) && !/comments/i.test(zipText(r.aus, "word/_rels/document.xml.rels")));
    const x = await verarbeiten(p.xlsx, ALLES_WEG);
    const xt = zipTeile(x.aus);
    g.pruefe("xlsx: Kommentare, threaded comments, persons und Notiz-Zeichnung weg; legacyDrawing entfernt",
      !xt.some((n) => /comment|person|vmlDrawing/i.test(n)) && !zipText(x.aus, "xl/worksheets/sheet1.xml").includes("legacyDrawing"), xt.join(", "));
    const pp = await verarbeiten(p.pptx, ALLES_WEG);
    const pt = zipTeile(pp.aus), folie = zipText(pp.aus, "ppt/slides/slide1.xml");
    g.pruefe("pptx: moderner Kommentar, authors.xml weg; commentRel aus der Folie entfernt", !pt.some((n) => /comment|authors/i.test(n)) && !folie.includes("commentRel") && folie.includes("creationId"), pt.join(", "));
    const pv = await verarbeiten(p.potx, ALLES_WEG);
    g.pruefe("potx: klassischer Kommentar und commentAuthors weg", !zipTeile(pv.aus).some((n) => /comment/i.test(n)));
  }

  g.abschnitt("Behalten: Wert steht unverändert drin");
  {
    const docx = await verarbeiten(p.docx, { ...STANDARD, entscheidungen: { "app:Company": { art: "behalten" }, "core:title": { art: "behalten" }, "exif:gps": { art: "behalten" } } });
    g.pruefe("docx: Firma und Titel behalten, Autor trotzdem weg", zipText(docx.aus, "docProps/app.xml").includes(`<Company>${W.firma}</Company>`) && zipText(docx.aus, "docProps/core.xml").includes(`<dc:title>${W.titel}</dc:title>`) && !finden(docx.aus, W.autor).length);
    g.pruefe("docx: Zusammenfassung nennt „Behalten: Titel, Firma“", docx.zus.behalten.join() === "Titel,Firma", zusammenfassungText(docx.zus));
    const jpg = await verarbeiten(p.jpeg, { ...STANDARD, entscheidungen: { "exif:kamera": { art: "behalten" }, "exif:gps": { art: "behalten" } } });
    g.pruefe("jpeg: Kamera und GPS behalten (Werte und GPS-Rohdaten unverändert)", finden(jpg.aus, W.hersteller).length > 0 && finden(jpg.aus, W.modell).length > 0 && jpg.aus.includes(GPS_BREITE) && finden(jpg.aus, W.gpsDatum).length > 0);
    g.pruefe("jpeg: übrige Angaben trotzdem weg (Urheber, Seriennummer, XMP, IPTC)", ![W.urheber, W.seriennummer, W.xmpMarker, W.iptcStadt].some((w) => finden(jpg.aus, w).length));
    const pdf = await verarbeiten(p.pdf, { ...STANDARD, entscheidungen: { "pdf:Title": { art: "behalten" } } });
    const doc = await PDFDocument.load(pdf.aus, { updateMetadata: false });
    g.pruefe("pdf: Titel behalten, Autor weg", doc.getTitle() === W.titel && doc.getAuthor() === undefined && !finden(pdf.aus, W.autor).length);
    const png = await verarbeiten(p.png, { ...STANDARD, entscheidungen: { "png:text:author:0": { art: "behalten" } } });
    g.pruefe("png: Autor (tEXt) behalten, Rest weg", finden(png.aus, W.autor).length > 0 && !finden(png.aus, W.pngKommentar).length && !png.aus.includes(GPS_BREITE));
  }

  g.abschnitt("Ändern: neuer Wert drin, alter nirgends");
  {
    const NEU = "Neue Autorin Kiwi";
    const docx = await verarbeiten(p.docx, { ...STANDARD, entscheidungen: { "core:creator": { art: "aendern", wert: NEU }, "app:Company": { art: "aendern", wert: "Firma Neu & Co" }, "ooxml:kommentarAutoren": { art: "aendern", wert: "Team Redaktion" } } });
    g.pruefe("docx: Autor geändert", zipText(docx.aus, "docProps/core.xml").includes(`<dc:creator>${NEU}</dc:creator>`) && !finden(docx.aus, W.autor).length);
    g.pruefe("docx: Firma geändert (mit &-Zeichen korrekt maskiert)", zipText(docx.aus, "docProps/app.xml").includes("<Company>Firma Neu &amp; Co</Company>") && !finden(docx.aus, W.firma).length);
    g.pruefe("docx: Kommentar-/Änderungsnamen → „Team Redaktion“, Initialen „TR“", /w:author="Team Redaktion"/.test(zipText(docx.aus, "word/comments.xml")) && /w:initials="TR"/.test(zipText(docx.aus, "word/comments.xml")) && /w:del w:id="10" w:author="Team Redaktion"/.test(zipText(docx.aus, "word/document.xml")));
    g.pruefe("docx: Zusammenfassung „Von Ihnen gesetzt“ enthält Autor, Firma, Namen", docx.zus.gesetzt.length === 3 && !docx.zus.probleme.length, zusammenfassungText(docx.zus));
    const x = await verarbeiten(p.xlsx, { ...STANDARD, entscheidungen: { "ooxml:kommentarAutoren": { art: "aendern", wert: "Team Redaktion" } } });
    g.pruefe("xlsx: Name im Kommentartext („Name:“), authors und persons ersetzt", zipText(x.aus, "xl/comments1.xml").includes(">Team Redaktion:</t>") && /<person displayName="Team Redaktion"/.test(zipText(x.aus, "xl/persons/person.xml")) && !/userId=/.test(zipText(x.aus, "xl/persons/person.xml")));
    const jpg = await verarbeiten(p.jpeg, { ...STANDARD, entscheidungen: { "exif:urheber": { art: "aendern", wert: "Fotostudio Möwe" }, "exif:copyright": { art: "aendern", wert: "© 2026 Möwe" } } });
    g.pruefe("jpeg: Urheber und Copyright geändert (EXIF neu aufgebaut), alte Werte nirgends", finden(jpg.aus, "Fotostudio Möwe").length > 0 && finden(jpg.aus, "© 2026 Möwe").length > 0 && !finden(jpg.aus, W.urheber).length && !finden(jpg.aus, W.copyright).length);
    g.pruefe("jpeg: Zusammenfassung erkennt beide gesetzten Werte", jpg.zus.gesetzt.length === 2 && !jpg.zus.probleme.length, zusammenfassungText(jpg.zus));
    const pdf = await verarbeiten(p.pdf, { ...STANDARD, entscheidungen: { "pdf:Author": { art: "aendern", wert: "Neue Autorin Kiwi" } } });
    const doc = await PDFDocument.load(pdf.aus, { updateMetadata: false });
    g.pruefe("pdf: Autor geändert, alte Fassungen (auch aus früherem Speichervorgang) weg", doc.getAuthor() === NEU && !finden(pdf.aus, W.autor).length && !finden(pdf.aus, W.pdfAlterAutor).length);
  }

  g.abschnitt("Neu setzen in Dateien ohne das Feld (Grundlage für „Für alle Dateien übernehmen“)");
  {
    const jpg = await verarbeiten(p.jpegLeer, { ...STANDARD, gesetzt: { urheber: "Fotostudio Möwe" } });
    g.pruefe("jpeg ohne EXIF: Urheber neu gesetzt (EXIF-Block angelegt)", jpg.nachher.funde.some((f) => f.feld === "urheber" && f.wert === "Fotostudio Möwe") && jpg.zus.gesetzt.length === 1);
    g.pruefe("jpeg ohne EXIF: Bilddaten byte-gleich", jpegBild(jpg.aus).equals(jpegBild(jpg.ein)));
    // Ausgangsdatei ohne Firma und ohne core.xml: die vollständig bereinigte Präsentation
    const ohne = (await verarbeiten(p.pptx, ALLES_WEG)).aus;
    const { ooxml } = await import("../src/formate/ooxml.ts");
    const aus = Buffer.from(await ooxml.bereinigen(new Uint8Array(ohne), { ...STANDARD, gesetzt: { firma: "Firma Neu", autor: "Neue Autorin Kiwi" } }));
    g.pruefe("pptx ohne Firma/Autor: beide über „gesetzt“ angelegt (app.xml, neue core.xml samt Beziehung und Content-Type)",
      !zipTeile(ohne).includes("docProps/core.xml") && zipText(aus, "docProps/app.xml").includes("<Company>Firma Neu</Company>") && zipText(aus, "docProps/core.xml").includes("<dc:creator>Neue Autorin Kiwi</dc:creator>") &&
        zipText(aus, "_rels/.rels").includes("core-properties") && zipText(aus, "[Content_Types].xml").includes("/docProps/core.xml"));
  }

  g.abschnitt("Kein „Ändern“ für Ort, Zeit, Gerät und Software; Kommentarnamen nicht behaltbar");
  for (const art of ARTEN) {
    const r = await verarbeiten(p[art], STANDARD);
    const falsch = r.befund.funde.filter((f) => (f.gruppe === "ort" || f.gruppe === "zeit") && f.feld);
    g.pruefe(`${art}: Ort/Zeit/Gerät ohne „Ändern“`, !falsch.length, falsch.map((f) => f.titel).join(", "));
    if (["jpeg", "png", "webp"].includes(art)) {
      const nichtErlaubt = r.befund.funde.filter((f) => f.feld && !["urheber", "copyright"].includes(f.feld));
      g.pruefe(`${art}: „Ändern“ bei Fotos nur für Urheber und Copyright`, !nichtErlaubt.length, nichtErlaubt.map((f) => f.titel).join(", "));
    }
  }
  {
    const r = await verarbeiten(p.docx, { ...STANDARD, entscheidungen: { "ooxml:kommentarAutoren": { art: "behalten" } } });
    g.pruefe("Kommentarnamen: „Behalten“ wird ignoriert – Namen werden immer ersetzt", r.befund.funde.find((f) => f.id === "ooxml:kommentarAutoren").behaltbar === false && !finden(r.aus, W.kommentarAutor).length);
  }

  g.abschnitt("Identifizierende EXIF-Felder einzeln, Sammelposten nur technisch und lesbar");
  {
    const r = await verarbeiten(p.jpeg, ALLES_WEG);
    const f = (id) => r.befund.funde.find((x) => x.id === id);
    const WARN = "Ordnet das Foto eindeutig einem Gerät zu.";
    const erwartet = [
      ["exif:besitzer", "personen", W.besitzer], ["exif:urheber", "personen", W.urheber],
      ["exif:seriennummer-kamera", "zeit", W.seriennummer], ["exif:seriennummer-objektiv", "zeit", W.objektivSerie],
      ["exif:objektiv", "zeit", W.objektiv], ["exif:bildkennung", "zeit", W.bildkennung], ["exif:zeitzone", "zeit", "UTC+05:45"], ["exif:computer", "zeit", W.computer],
    ];
    for (const [id, gr, wert] of erwartet) g.pruefe(`jpeg: ${id} eigene Zeile in „${gr}“ mit Wert „${wert}“`, f(id)?.gruppe === gr && f(id)?.wert.includes(wert), JSON.stringify(f(id)));
    g.pruefe("jpeg: Objektiv nennt Hersteller, Modell und Daten („Linsenbau Kranich · Objektiv Luchs 50mm · 4,3 mm f/1,8“)", f("exif:objektiv")?.wert === `${W.objektivHersteller} · ${W.objektiv} · 4,3 mm f/1,8`, f("exif:objektiv")?.wert);
    g.pruefe("jpeg: Seriennummern deutlich markiert („Ordnet das Foto eindeutig einem Gerät zu.“)", f("exif:seriennummer-kamera")?.warnung === WARN && f("exif:seriennummer-objektiv")?.warnung === WARN && !f("exif:objektiv")?.warnung);
    g.pruefe("jpeg: Zeitzone mit Hinweis „Lässt auf die Region schließen.“", f("exif:zeitzone")?.hinweis === "Lässt auf die Region schließen.");
    const e = f("exif:einstellungen");
    g.pruefe("jpeg: Sammelposten zeigt Werte statt Anzahl: „1/120 s · f/1,8 · ISO 100 · 4,3 mm · Blitz aus · Weißabgleich automatisch …“",
      e?.wert.startsWith("1/120 s · f/1,8 · ISO 100 · 4,3 mm · Blitz aus · Weißabgleich automatisch · Korrektur −0,3 EV") && !/\d+ Angaben/.test(e.wert), e?.wert);
    g.pruefe("jpeg: Sammelposten hat 12 Angaben mit Klartextnamen (Belichtungszeit, Blende … EXIF-Version 2.32, Farbraum sRGB)",
      e?.angaben?.length === 12 && e.angaben[0].name === "Belichtungszeit" && e.angaben.some((a) => a.name === "EXIF-Version" && a.wert === "2.32") && e.angaben.some((a) => a.name === "Farbraum" && a.wert === "sRGB") && e.angaben.some((a) => a.name === "Belichtungsmessung" && a.wert === "Mehrfeld"),
      JSON.stringify(e?.angaben));
    const ident = [W.besitzer, W.seriennummer, W.objektivSerie, W.objektiv, W.objektivHersteller, W.bildkennung, W.zeitzone, W.computer, W.urheber];
    g.pruefe("jpeg: Sammelposten enthält keine identifizierenden Werte", !ident.some((w) => e?.wert.includes(w)));
    g.pruefe("jpeg: nach Entfernen kein identifizierender Wert mehr in irgendeinem Byte", !ident.some((w) => finden(r.aus, w).length), ident.filter((w) => finden(r.aus, w).length).join(", "));
    const nurSerie = await verarbeiten(p.jpeg, { ...ALLES_WEG, entscheidungen: { "exif:seriennummer-kamera": { art: "behalten" } } });
    g.pruefe("jpeg: nur Kamera-Seriennummer behalten → sie bleibt, Objektiv-Seriennummer und Besitzer weg",
      finden(nurSerie.aus, W.seriennummer).length > 0 && !finden(nurSerie.aus, W.objektivSerie).length && !finden(nurSerie.aus, W.besitzer).length);
    const nurTechnik = await verarbeiten(p.jpeg, { ...ALLES_WEG, entscheidungen: { "exif:einstellungen": { art: "behalten" } } });
    g.pruefe("jpeg: Aufnahmeeinstellungen behalten → Werte bleiben, keine identifizierenden Felder", nurTechnik.nachher.funde.find((x) => x.id === "exif:einstellungen")?.angaben?.length === 12 &&
      !ident.some((w) => finden(nurTechnik.aus, w).length), nurTechnik.nachher.funde.map((x) => x.id).join());
    // Kein Posten zeigt nur eine Anzahl
    const zaehlend = [];
    for (const art of ARTEN) {
      const b = await verarbeiten(p[art], STANDARD);
      for (const x of b.befund.funde) if (/^\d+ (Angaben?|Stellen?|Einträge|Elemente)$/.test(x.wert)) zaehlend.push(`${art}:${x.id}=${x.wert}`);
    }
    g.pruefe("Kein Posten in irgendeinem Format zeigt nur eine Anzahl", !zaehlend.length, zaehlend.join(", "));
    const pdf = await verarbeiten(p.pdf, STANDARD);
    const pf = (id) => pdf.befund.funde.find((x) => x.id === id);
    g.pruefe("pdf: Seiten-XMP nennt Ort und Inhalt („Seite 1: Software: …“)", pf("pdf:xmp-neben")?.wert === `Seite 1: Software: ${W.pdfSeitenXmp}`, pf("pdf:xmp-neben")?.wert);
    g.pruefe("pdf: Programmdaten nennen Programm und Datum („Seite 1: Illustrator (zuletzt geändert 01.02.2021, 12:00)“)", pf("pdf:pieceinfo")?.wert === "Seite 1: Illustrator (zuletzt geändert 01.02.2021, 12:00)", pf("pdf:pieceinfo")?.wert);
    const png = await verarbeiten(p.png, STANDARD);
    const pe = png.befund.funde.find((x) => x.id === "png:exif");
    g.pruefe("png: EXIF-Block nennt seine Inhalte einzeln (GPS zuerst, Kamera, Aufnahmedatum)", pe?.angaben?.[0]?.name === "Aufnahmeort (GPS)" && pe.angaben.some((a) => a.name === "Kamera" && a.wert === W.hersteller), JSON.stringify(pe?.angaben));
  }
  {
    const { technischeAngabe, dez, objektivDaten } = await import("../src/formate/exifwerte.ts");
    const k = (tag, n, t = "") => { const a = technischeAngabe("exif", tag, n, t); return a.kurz ?? `${a.name}: ${a.wert}`; };
    g.pruefe("Schreibweise: 1/120 s, 2,5 s, 1/3 s, f/1,8, ISO 100, 4,3 mm, Blitz ausgelöst, kein Blitz vorhanden, ±0 EV",
      k(0x829a, [1 / 120]) === "1/120 s" && k(0x829a, [2.5]) === "2,5 s" && k(0x829a, [1 / 3]) === "1/3 s" && k(0x829d, [1.8]) === "f/1,8" && k(0x8827, [100]) === "ISO 100" && k(0x920a, [4.25]) === "4,3 mm" &&
        k(0x9209, [0x19]) === "Blitz ausgelöst" && technischeAngabe("exif", 0x9209, [0x19], "").wert === "ausgelöst (automatisch)" && k(0x9209, [0x20]) === "kein Blitz vorhanden" && k(0x9204, [0]) === "Korrektur ±0 EV" &&
        dez(1013.25, 2) === "1013,25" && objektivDaten([24, 70, 2.8, 2.8]) === "24–70 mm f/2,8",
      [k(0x829a, [1 / 120]), k(0x829a, [2.5]), k(0x829a, [1 / 3]), k(0x9209, [0x19]), k(0x9204, [0])].join(" | "));
  }

  g.abschnitt("Echte Fotos (optional: tests/echt/*.jpg – vorher anonymisieren, wird nicht eingecheckt)");
  {
    const ordner = join(PROJEKT, "tests", "echt");
    const dateien = existsSync(ordner) ? readdirSync(ordner).filter((n) => /\.(jpe?g|png|webp)$/i.test(n)) : [];
    if (!dateien.length) console.log("  – keine echten Fotos in tests/echt/ – übersprungen");
    for (const n of dateien) {
      const r = await verarbeiten(join(ordner, n), ALLES_WEG);
      const ident = r.befund.funde.filter((x) => /exif:(besitzer|urheber|fotograf|bildbearbeiter|seriennummer|bildkennung|computer|objektiv|zeitzone|kamera)/.test(x.id)).flatMap((x) => x.wert.split(" · ")).filter((w) => w.length >= 4 && !w.startsWith("UTC"));
      const gefunden = ident.filter((w) => finden(r.aus, w).length);
      const e = r.befund.funde.find((x) => x.id === "exif:einstellungen");
      g.pruefe(`${n}: ${ident.length} identifizierende Werte erkannt, nach Entfernen in keinem Byte mehr`, !gefunden.length, gefunden.join(", "));
      g.pruefe(`${n}: Aufnahmeeinstellungen lesbar (${e ? e.wert.slice(0, 60) : "keine"})`, !e || !/^\d+ Angaben$/.test(e.wert));
      if (/\.jpe?g$/i.test(n)) g.pruefe(`${n}: Bilddaten byte-gleich`, jpegBild(r.aus).equals(jpegBild(r.ein)));
    }
  }

  g.abschnitt("Ortsquellen: GPS unter „Ort“, XMP/IPTC als Zusatzangaben mit Ort-Markierung");
  {
    const r = await verarbeiten(p.jpeg, STANDARD);
    const f = (id) => r.befund.funde.find((x) => x.id === id);
    const HINWEIS = "Diese Angaben lassen sich nur gemeinsam entfernen oder behalten.";
    g.pruefe("jpeg: GPS steht unter „Ort“ und ist als Ortsquelle markiert", f("exif:gps")?.gruppe === "ort" && f("exif:gps")?.ort === true);
    g.pruefe("jpeg: XMP = „Zusatzangaben (XMP)“ unter „Weitere“, mit Ortsangaben markiert, Inhaltsliste",
      f("xmp")?.gruppe === "weitere" && f("xmp")?.titel === "Zusatzangaben (XMP)" && f("xmp")?.ort === true && f("xmp")?.wert.includes(W.xmpMarker) && f("xmp")?.hinweis === HINWEIS, JSON.stringify(f("xmp")));
    g.pruefe("jpeg: IPTC = „Zusatzangaben (IPTC)“ unter „Weitere“, mit Ortsangaben markiert, Inhaltsliste",
      f("iptc")?.gruppe === "weitere" && f("iptc")?.titel === "Zusatzangaben (IPTC)" && f("iptc")?.ort === true && f("iptc")?.wert.includes(W.iptcStadt) && f("iptc")?.hinweis === HINWEIS, JSON.stringify(f("iptc")));
    g.pruefe("jpeg: genau drei Ortsquellen (GPS, XMP, IPTC), nur GPS in der Gruppe „Ort“",
      r.befund.funde.filter((x) => x.ort).map((x) => x.id).join() === "exif:gps,xmp,iptc" && r.befund.funde.filter((x) => x.gruppe === "ort").length === 1, r.befund.funde.filter((x) => x.ort).map((x) => x.id).join());
    const w = await verarbeiten(p.webp, STANDARD);
    const wx = w.befund.funde.find((x) => x.id === "webp:xmp");
    g.pruefe("webp: XMP ohne Ortsangaben = „Zusatzangaben (XMP)“ ohne Ort-Markierung", wx?.titel === "Zusatzangaben (XMP)" && wx?.gruppe === "weitere" && !wx?.ort, JSON.stringify(wx));
    const alt = [...r.befund.funde, ...w.befund.funde].filter((x) => /als Ganzes/.test(x.hinweis ?? ""));
    g.pruefe("Alter Text „Wird als Ganzes entfernt oder behalten.“ kommt nicht mehr vor", !alt.length);
  }

  g.abschnitt("Bilder: Bilddaten byte-gleich, Ausrichtung erhalten");
  {
    const r = await verarbeiten(p.jpeg, ALLES_WEG);
    g.pruefe("jpeg: Bilddaten (DQT, SOF, DHT, SOS …) byte-gleich zum Original", jpegBild(r.aus).equals(jpegBild(r.ein)), `${jpegBild(r.aus).length} / ${jpegBild(r.ein).length} Byte`);
    g.pruefe("jpeg: Ausrichtung 6 erhalten (minimaler EXIF-Block), sonst nichts im EXIF", exifAusrichtung(jpegTiff(r.aus)) === 6 && jpegTiff(r.aus).length < 64, `${jpegTiff(r.aus)?.length} Byte EXIF`);
    g.pruefe("jpeg: Ausrichtung wird nicht als Fundstelle angezeigt", !r.befund.funde.some((f) => /ausrichtung|orientation/i.test(f.titel)) && r.nachher.funde.length === 0);
    g.pruefe("jpeg: Ausgabe deutlich kleiner, nichts hinter dem Bildende", r.aus.length < r.ein.length && r.aus.subarray(-2).equals(Buffer.from([0xff, 0xd9])));
    const k = await verarbeiten(p.jpeg, { ...STANDARD, entscheidungen: { "exif:urheber": { art: "behalten" }, "exif:vorschau": { art: "behalten" } } });
    g.pruefe("jpeg: EXIF mit behaltenen Feldern neu aufgebaut – Ausrichtung weiterhin 6, Vorschaubild erhalten", exifAusrichtung(jpegTiff(k.aus)) === 6 && k.nachher.funde.some((f) => f.id === "exif:vorschau") && finden(k.aus, W.urheber).length > 0);
    const png = await verarbeiten(p.png, ALLES_WEG);
    const exifPng = pngChunks(png.aus).find((c) => c.typ === "eXIf");
    g.pruefe("png: IHDR/IDAT/IEND byte-gleich", pngBild(png.aus).equals(pngBild(png.ein)));
    g.pruefe("png: nur Ausrichtung (3) im eXIf, alle Textblöcke/tIME/Privatchunk weg", exifPng && exifAusrichtung(Buffer.from(exifPng.daten)) === 3 && !pngChunks(png.aus).some((c) => ["tEXt", "iTXt", "zTXt", "tIME", "prVt"].includes(c.typ)));
    const wp = await verarbeiten(p.webp, ALLES_WEG);
    const wc = webpChunks(wp.aus);
    g.pruefe("webp: VP8-Bilddaten byte-gleich", wc.find((c) => c.typ === "VP8 ").daten.equals(webpChunks(wp.ein).find((c) => c.typ === "VP8 ").daten));
    g.pruefe("webp: XMP weg, EXIF nur mit Ausrichtung (8), VP8X-Kennzeichen passend, RIFF-Länge stimmt",
      !wc.some((c) => c.typ === "XMP ") && exifAusrichtung(Buffer.from(wc.find((c) => c.typ === "EXIF").daten)) === 8 && (wc[0].daten[0] & 0x0c) === 0x08 && wp.aus.readUInt32LE(4) === wp.aus.length - 8);
  }

  g.abschnitt("PDF: lädt, Kommentare und Formularfelder bleiben");
  {
    const r = await verarbeiten(p.pdf, ALLES_WEG);
    let doc = null, fehler = "";
    try { doc = await PDFDocument.load(r.aus, { updateMetadata: false }); } catch (e) { fehler = e.message; }
    g.pruefe("pdf: Ausgabe lädt (pdf-lib), 1 Seite, keine Dokumentinfo, kein XMP", doc && doc.getPageCount() === 1 && !doc.getAuthor() && !doc.getTitle() && !doc.catalog.get(doc.catalog.context.obj("Metadata")), fehler);
    g.pruefe("pdf: Anmerkung (mit Autor) und Formularfeld erhalten", r.nachher.inhalte.pdf?.anmerkungen === 1 && r.nachher.inhalte.pdf?.formularfelder === 1 && finden(r.aus, W.pdfAnmerkungAutor).length > 0);
    g.pruefe("pdf: Hinweis „Kommentare und Formularfelder bleiben erhalten“", r.befund.hinweise.some((h) => /Kommentare und Formularfelder/.test(h)));
    g.pruefe("pdf: kein „pdf-lib“ als Erzeuger eingetragen", !finden(r.aus, "pdf-lib").length);
  }

  g.abschnitt("Nicht unterstützt, Dateinamen");
  for (const [art, re] of [["doc", /\.doc, \.xls, \.ppt/], ["heic", /HEIC/], ["txt", /^Format nicht unterstützt\.$/]]) {
    const e = erkennen(p[art], new Uint8Array(readFileSync(p[art])));
    g.pruefe(`${art}: klare Meldung „Format nicht unterstützt“`, "nicht" in e && re.test(e.nicht), e.nicht);
  }
  g.pruefe("Dateiname „Bericht.docx“ → „Bericht-bereinigt.docx“, ohne Endung „-bereinigt“ angehängt", bereinigterName("Bericht.docx") === "Bericht-bereinigt.docx" && bereinigterName("a.b.jpg") === "a.b-bereinigt.jpg" && bereinigterName("LIESMICH") === "LIESMICH-bereinigt");
  g.pruefe("Original wird nicht verändert (Eingabepuffer nach Bereinigung gleich)", await (async () => {
    const ein = new Uint8Array(readFileSync(p.jpeg)); const kopie = ein.slice();
    await erkennen(p.jpeg, ein).modul.bereinigen(ein, ALLES_WEG);
    return Buffer.from(ein).equals(Buffer.from(kopie));
  })());
  return g;
}
