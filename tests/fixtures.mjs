// Erzeugt die Testdateien unter tests/.tmp/fixtures – alle selbst gebaut, mit bekannten Werten.
// Bildpunkte (JPEG/PNG/WebP) kommen aus Edge (Canvas), die Metadaten werden hier mit einem
// EIGENEN, vom Programmcode unabhängigen Schreiber eingesetzt. Office-Dateien sind von Hand
// aufgebautes OOXML nach dem Muster echter Office-Dateien (inkl. people.xml, threaded comments,
// moderne PowerPoint-Kommentare), PDF mit pdf-lib plus einem von Hand angehängten Speichervorgang.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { zipSync, strToU8 } from "fflate";
import { PDFDocument, PDFName, PDFHexString, StandardFonts } from "pdf-lib";
import { browserStarten, TMP } from "./hilfen.mjs";

export const FIX = join(TMP, "fixtures");

/** Bekannte Testwerte – jeder kommt nur in den Metadaten vor, nie im sichtbaren Inhalt. */
export const W = {
  autor: "Erika Mustermann-Testautorin",
  zuletzt: "Max Zuletztbearbeiter",
  firma: "Kranich Testfirma GmbH",
  manager: "Vorgesetzte Okapi",
  vorlage: "Vorlage-Gecko.dotm",
  titel: "Titel Zebra-42",
  betreff: "Betreff Pelikan",
  stichwoerter: "Quasar; Nebula",
  beschreibung: "Beschreibung Walross",
  kategorie: "Kategorie Tukan",
  kommentarAutor: "Hugo Kommentator",
  kommentarAutor2: "Anna Zweitkommentar",
  aenderungsAutor: "Lisa Revisorin",
  email: "hugo.kommentator@example.org",
  email2: "anna.zweit@example.org",
  eigeneEig: "Projekt Falke-7731",
  pfad: "C:\\Users\\testnutzer-gnu\\Dokumente\\",
  vorlagenpfad: "file:///C:/Users/testnutzer-gnu/Vorlagen/Gecko.dotm",
  officeSoftware: "Textwerk Pro",
  erstellt: "2019-03-14T15:09:26Z",
  geaendert: "2020-07-21T08:30:00Z",
  gedruckt: "2021-01-02T03:04:05Z",
  // Fotos
  hersteller: "TestKamera AG",
  modell: "Modell XZ-9",
  bildSoftware: "Bildbearbeiter 3000",
  urheber: "Fotograf Ilse Linse",
  copyright: "Bildrechte Wombat",
  besitzer: "Kamerabesitzer Uhu",
  seriennummer: "SN-99887766",
  objektiv: "Objektiv Luchs 50mm",
  objektivHersteller: "Linsenbau Kranich",
  objektivSerie: "LSN-55443322",
  bildkennung: "BILDKENNUNG-Fisch-0042",
  zeitzone: "+05:45",
  computer: "Rechner-Wackelzahn",
  aufnahme: "2018:05:06 07:08:09",
  exifGeaendert: "2018:06:07 08:09:10",
  bildBeschreibung: "Bildbeschreibung Biber",
  makernote: "MAKERNOTE-Marker-Igel",
  gpsDatum: "WGS-84-Sperling",
  xmpMarker: "XMP-Ort Lummerland",
  iptcStadt: "IPTC-Stadt Kummerland",
  jpegKommentar: "JPEG-Kommentar Dachs",
  ducky: "Ducky-Marker-Hamster",
  anhang: "ANHANG-Marker-Elch",
  pngKommentar: "PNG-Kommentar Marder",
  pngPrivat: "Privatchunk-Marker-Molch",
  // PDF
  pdfCreator: "Schreibprogramm Eule 7",
  pdfProducer: "PDF-Werk Fuchs 2",
  pdfAlterAutor: "Alter Autor Specht",
  pdfXmpMarker: "XMP-PDF-Marker Otter",
  pdfAnmerkungAutor: "Notiz-Autor Pirol",
  pdfSeitenXmp: "Seiten-XMP-Marker Hummel",
  pdfPiece: "Piece-Marker-Kranich",
};

/** GPS: 52° 31' 12,34" N, 13° 24' 56,78" O – als Rohbytes (Big Endian Rationals) für die Suche. */
export const GPS_BREITE = Buffer.from([0, 0, 0, 52, 0, 0, 0, 1, 0, 0, 0, 31, 0, 0, 0, 1, 0, 0, 0x04, 0xd2, 0, 0, 0, 100]);

// ---------- TIFF/EXIF-Schreiber (unabhängig vom Programmcode, Big Endian) ----------

const enc = (s) => Buffer.from(s, "utf8");
function ascii(s) { const b = Buffer.concat([enc(s), Buffer.from([0])]); return { typ: 2, anzahl: b.length, wert: b }; }
function kurz16(...n) { const b = Buffer.alloc(2 * n.length); n.forEach((x, i) => b.writeUInt16BE(x, 2 * i)); return { typ: 3, anzahl: n.length, wert: b }; }
function rational(...paare) { const b = Buffer.alloc(8 * paare.length); paare.forEach(([z, n], i) => { b.writeUInt32BE(z, 8 * i); b.writeUInt32BE(n, 8 * i + 4); }); return { typ: 5, anzahl: paare.length, wert: b }; }
function undef(b) { return { typ: 7, anzahl: b.length, wert: b }; }
function bytes1(...n) { return { typ: 1, anzahl: n.length, wert: Buffer.from(n) }; }
function srational(z, n) { const b = Buffer.alloc(8); b.writeInt32BE(z, 0); b.writeInt32BE(n, 4); return { typ: 10, anzahl: 1, wert: b }; }

/** ifds: { ifd0: {tag: wert}, exif, gps, thumb (JPEG-Bytes) } → TIFF (Big Endian). */
export function tiffBauen({ ifd0 = {}, exif = {}, gps = {}, thumb = null }) {
  const teile = [];
  let pos = 8;
  const ifd = (eintraege, extra = []) => {
    const liste = [...Object.entries(eintraege).map(([t, v]) => ({ tag: Number(t), ...v })), ...extra].sort((a, b) => a.tag - b.tag);
    const start = pos;
    const kopf = Buffer.alloc(2 + liste.length * 12 + 4);
    kopf.writeUInt16BE(liste.length, 0);
    let daten = start + kopf.length;
    const datenTeile = [];
    const zeiger = {};
    liste.forEach((e, i) => {
      const o = 2 + i * 12;
      kopf.writeUInt16BE(e.tag, o); kopf.writeUInt16BE(e.typ, o + 2); kopf.writeUInt32BE(e.anzahl, o + 4);
      if (e.wert.length <= 4) { e.wert.copy(kopf, o + 8); zeiger[e.tag] = start + o + 8; }
      else { kopf.writeUInt32BE(daten, o + 8); datenTeile.push(e.wert); daten += e.wert.length; if (daten % 2) { datenTeile.push(Buffer.alloc(1)); daten++; } }
    });
    teile.push({ start, buf: Buffer.concat([kopf, ...datenTeile]) });
    pos = daten;
    return { start, zeiger, naechstes: start + 2 + liste.length * 12 };
  };
  const z = (tag) => ({ tag, typ: 4, anzahl: 1, wert: Buffer.alloc(4) });
  const extra0 = [];
  if (Object.keys(exif).length) extra0.push(z(0x8769));
  if (Object.keys(gps).length) extra0.push(z(0x8825));
  const i0 = ifd(ifd0, extra0);
  const patch = [];
  if (Object.keys(exif).length) { const e = ifd(exif); patch.push([i0.zeiger[0x8769], e.start]); }
  if (Object.keys(gps).length) { const g = ifd(gps); patch.push([i0.zeiger[0x8825], g.start]); }
  if (thumb) {
    const i1 = ifd({ 0x0103: kurz16(6) }, [z(0x0201), z(0x0202)]);
    patch.push([i0.naechstes, i1.start]);
    const tStart = pos;
    teile.push({ start: tStart, buf: thumb });
    pos += thumb.length;
    patch.push([i1.zeiger[0x0201], tStart], [i1.zeiger[0x0202], thumb.length]);
  }
  const out = Buffer.alloc(pos);
  out.write("MM", 0, "latin1"); out.writeUInt16BE(42, 2); out.writeUInt32BE(8, 4);
  for (const t of teile) t.buf.copy(out, t.start);
  for (const [o, v] of patch) out.writeUInt32BE(v, o);
  return out;
}

function segment(marker, daten) {
  const l = Buffer.alloc(4); l[0] = 0xff; l[1] = marker; l.writeUInt16BE(daten.length + 2, 2);
  return Buffer.concat([l, daten]);
}

function xmpPaket(inhalt) {
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">${inhalt}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
}

function iptcBlock(felder) {
  const datensaetze = Buffer.concat(felder.map(([ds, w]) => { const b = enc(w); const k = Buffer.from([0x1c, 2, ds, 0, 0]); k.writeUInt16BE(b.length, 3); return Buffer.concat([k, b]); }));
  const kopf = Buffer.alloc(12);
  kopf.write("8BIM", 0, "latin1"); kopf.writeUInt16BE(0x0404, 4); kopf[6] = 0; kopf[7] = 0; kopf.writeUInt32BE(datensaetze.length, 8);
  return Buffer.concat([Buffer.from("Photoshop 3.0\0", "latin1"), kopf, datensaetze, datensaetze.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}

// XPAuthor (UTF-16LE) nachträglich korrekt eintragen
function mitXpAutor(ifd0) {
  const b = Buffer.concat([Buffer.from(W.autor, "utf16le"), Buffer.alloc(2)]);
  ifd0[0x9c9d] = { typ: 1, anzahl: b.length, wert: b };
  return ifd0;
}

export function jpegMitAllem(basis, thumb, ausrichtung = 6) {
  // Basis aus Edge: SOI, APP0 JFIF, Bilddaten …
  const app0Ende = 4 + basis.readUInt16BE(4);
  const tiff = tiffBauen({
    ifd0: mitXpAutor({
      0x010e: ascii(W.bildBeschreibung), 0x010f: ascii(W.hersteller), 0x0110: ascii(W.modell), 0x0112: kurz16(ausrichtung),
      0x011a: rational([72, 1]), 0x011b: rational([72, 1]), 0x0128: kurz16(2), 0x0131: ascii(W.bildSoftware),
      0x0132: ascii(W.exifGeaendert), 0x013b: ascii(W.urheber), 0x013c: ascii(W.computer), 0x8298: ascii(W.copyright),
    }),
    exif: {
      // technische Werte (Sammelposten „Aufnahmeeinstellungen“) – 12 Stück, also mit „+ N weitere“
      0x829a: rational([1, 120]), 0x829d: rational([18, 10]), 0x8827: kurz16(100), 0x920a: rational([43, 10]),
      0x9209: kurz16(16), 0xa403: kurz16(0), 0x9204: srational(-1, 3), 0x8822: kurz16(2), 0x9207: kurz16(5),
      0xa405: kurz16(26), 0x9000: undef(Buffer.from("0232", "latin1")), 0xa001: kurz16(1),
      // identifizierend – jeweils eigene Zeile
      0x9003: ascii(W.aufnahme), 0x9004: ascii(W.aufnahme), 0x9010: ascii(W.zeitzone), 0x9011: ascii(W.zeitzone), 0x927c: undef(enc(W.makernote)),
      0xa420: ascii(W.bildkennung), 0xa430: ascii(W.besitzer), 0xa431: ascii(W.seriennummer),
      0xa432: rational([43, 10], [43, 10], [18, 10], [18, 10]), 0xa433: ascii(W.objektivHersteller), 0xa434: ascii(W.objektiv), 0xa435: ascii(W.objektivSerie),
    },
    gps: {
      0x0000: bytes1(2, 3, 0, 0), 0x0001: ascii("N"), 0x0002: { typ: 5, anzahl: 3, wert: GPS_BREITE },
      0x0003: ascii("E"), 0x0004: rational([13, 1], [24, 1], [5678, 100]), 0x0012: ascii(W.gpsDatum),
    },
    thumb,
  });
  const exif = segment(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]));
  const xmp = segment(0xe1, Buffer.concat([Buffer.from("http://ns.adobe.com/xap/1.0/\0", "latin1"), enc(xmpPaket(
    `<dc:creator><rdf:Seq><rdf:li>${W.autor}</rdf:li></rdf:Seq></dc:creator><photoshop:City>${W.xmpMarker}</photoshop:City><exif:GPSLatitude>52,31.2057N</exif:GPSLatitude><xmp:CreatorTool>${W.bildSoftware}</xmp:CreatorTool>`))]));
  const iptc = segment(0xed, iptcBlock([[80, W.urheber], [90, W.iptcStadt], [116, W.copyright]]));
  const com = segment(0xfe, enc(W.jpegKommentar));
  const ducky = segment(0xec, Buffer.concat([Buffer.from("Ducky", "latin1"), enc(W.ducky)]));
  return Buffer.concat([basis.subarray(0, app0Ende), exif, xmp, iptc, ducky, com, basis.subarray(app0Ende), enc(W.anhang)]);
}

// ---------- PNG ----------

function crc32(b) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }
function chunk(typ, daten) {
  const l = Buffer.alloc(4); l.writeUInt32BE(daten.length);
  const td = Buffer.concat([Buffer.from(typ, "latin1"), daten]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td));
  return Buffer.concat([l, td, c]);
}
export function pngMitAllem(basis) {
  const ihdrEnde = 8 + 12 + basis.readUInt32BE(8);
  const exif = tiffBauen({
    ifd0: { 0x010f: ascii(W.hersteller), 0x0112: kurz16(3) },
    exif: { 0x9003: ascii(W.aufnahme) },
    gps: { 0x0001: ascii("N"), 0x0002: { typ: 5, anzahl: 3, wert: GPS_BREITE }, 0x0012: ascii(W.gpsDatum) },
  });
  const time = Buffer.from([0x07, 0xe2, 5, 6, 7, 8, 9]);
  const meta = [
    chunk("tEXt", Buffer.concat([Buffer.from("Author\0", "latin1"), Buffer.from(W.autor, "latin1")])),
    chunk("tEXt", Buffer.concat([Buffer.from("Creation Time\0", "latin1"), Buffer.from(W.erstellt, "latin1")])),
    chunk("iTXt", Buffer.concat([Buffer.from("Copyright\0\0\0de\0Urheberrecht\0", "latin1"), enc(W.copyright + " © Hühnerstall")])),
    chunk("zTXt", Buffer.concat([Buffer.from("Comment\0\0", "latin1"), deflateSync(enc(W.pngKommentar))])),
    chunk("iTXt", Buffer.concat([Buffer.from("XML:com.adobe.xmp\0\0\0\0\0", "latin1"), enc(xmpPaket(`<photoshop:City>${W.xmpMarker}</photoshop:City>`))])),
    chunk("eXIf", exif),
    chunk("tIME", time),
    chunk("prVt", enc(W.pngPrivat)),
  ];
  return Buffer.concat([basis.subarray(0, ihdrEnde), ...meta, basis.subarray(ihdrEnde)]);
}

// ---------- WebP (aus einfachem VP8 → erweitertes Format mit VP8X, EXIF, XMP) ----------

function riffChunk(typ, daten) {
  const k = Buffer.alloc(8); k.write(typ, 0, "latin1"); k.writeUInt32LE(daten.length, 4);
  return Buffer.concat([k, daten, daten.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
export function webpMitAllem(basis, breite, hoehe) {
  const vp8 = basis.subarray(12); // erster Chunk (VP8 )
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x08 | 0x04;
  vp8x.writeUIntLE(breite - 1, 4, 3); vp8x.writeUIntLE(hoehe - 1, 7, 3);
  const exif = tiffBauen({
    ifd0: { 0x010f: ascii(W.hersteller), 0x0110: ascii(W.modell), 0x0112: kurz16(8) },
    gps: { 0x0001: ascii("N"), 0x0002: { typ: 5, anzahl: 3, wert: GPS_BREITE }, 0x0012: ascii(W.gpsDatum) },
  });
  const koerper = Buffer.concat([riffChunk("VP8X", vp8x), vp8, riffChunk("EXIF", exif), riffChunk("XMP ", enc(xmpPaket(`<dc:creator><rdf:Seq><rdf:li>${W.autor}</rdf:li></rdf:Seq></dc:creator>`)))]);
  const kopf = Buffer.alloc(12); kopf.write("RIFF", 0, "latin1"); kopf.writeUInt32LE(koerper.length + 4, 4); kopf.write("WEBP", 8, "latin1");
  return Buffer.concat([kopf, koerper]);
}

// ---------- Office ----------

const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const RP = "http://schemas.openxmlformats.org/package/2006/relationships";

function rels(liste) {
  return X + `<Relationships xmlns="${RP}">` + liste.map(([id, typ, ziel, extern]) => `<Relationship Id="${id}" Type="${typ}" Target="${ziel}"${extern ? ' TargetMode="External"' : ""}/>`).join("") + "</Relationships>";
}
function contentTypes(overrides, defaults = []) {
  return X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
    defaults.map(([e, t]) => `<Default Extension="${e}" ContentType="${t}"/>`).join("") +
    overrides.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join("") + "</Types>";
}
const CT_PROPS = [
  ["/docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml"],
  ["/docProps/app.xml", "application/vnd.openxmlformats-officedocument.extended-properties+xml"],
  ["/docProps/custom.xml", "application/vnd.openxmlformats-officedocument.custom-properties+xml"],
];
function wurzelRels(haupt) {
  return rels([
    ["rId1", `${R}/officeDocument`, haupt],
    ["rId2", `${RP}/metadata/core-properties`, "docProps/core.xml"],
    ["rId3", `${R}/extended-properties`, "docProps/app.xml"],
    ["rId4", `${R}/custom-properties`, "docProps/custom.xml"],
    ["rId5", `${RP}/metadata/thumbnail`, "docProps/thumbnail.jpeg"],
  ]);
}
function core() {
  return X + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${W.titel}</dc:title><dc:subject>${W.betreff}</dc:subject><dc:creator>${W.autor}</dc:creator><cp:keywords>${W.stichwoerter}</cp:keywords><dc:description>${W.beschreibung}</dc:description>` +
    `<cp:lastModifiedBy>${W.zuletzt}</cp:lastModifiedBy><cp:revision>17</cp:revision><cp:lastPrinted>${W.gedruckt}</cp:lastPrinted><dcterms:created xsi:type="dcterms:W3CDTF">${W.erstellt}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${W.geaendert}</dcterms:modified><cp:category>${W.kategorie}</cp:category></cp:coreProperties>`;
}
function app(extra = "") {
  return X + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Template>${W.vorlage}</Template><TotalTime>4711</TotalTime><Application>${W.officeSoftware}</Application><DocSecurity>0</DocSecurity>${extra}<Manager>${W.manager}</Manager><Company>${W.firma}</Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged><AppVersion>16.0000</AppVersion></Properties>`;
}
function custom() {
  return X + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="Projektnummer"><vt:lpwstr>${W.eigeneEig}</vt:lpwstr></property></Properties>`;
}
function zip(dateien) {
  const z = {};
  for (const [n, d] of Object.entries(dateien)) z[n] = typeof d === "string" ? strToU8(d) : new Uint8Array(d);
  return Buffer.from(zipSync(z, { level: 6, mtime: new Date(1980, 0, 1) }));
}

const WNS = 'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:w16cid="http://schemas.microsoft.com/office/word/2016/wordml/cid" mc:Ignorable="w14 w15 w16cid"';

export function docx(thumb, { vorlage = false } = {}) {
  const haupt = vorlage ? "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
  const d = (n) => `w:id="${n}" w:author="${W.aenderungsAutor}" w:date="2020-07-22T09:00:00Z"`;
  const dokument = X + `<w:document ${WNS}><w:body>` +
    `<w:p><w:r><w:t>Sichtbarer Text im Dokument.</w:t></w:r></w:p>` +
    `<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>Kommentierter Satz.</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:rPr><w:rStyle w:val="Kommentarzeichen"/></w:rPr><w:commentReference w:id="0"/></w:r></w:p>` +
    `<w:p><w:r><w:t xml:space="preserve">Alt: </w:t></w:r><w:del ${d(10)}><w:r><w:delText>geloeschter Text</w:delText></w:r></w:del><w:ins ${d(11)}><w:r><w:t>eingefuegter Text</w:t></w:r></w:ins></w:p>` +
    `<w:p><w:commentRangeStart w:id="1"/><w:r><w:t>Zweiter Kommentar.</w:t></w:r><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r></w:p>` +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const kommentare = X + `<w:comments ${WNS}>` +
    `<w:comment w:id="0" w:author="${W.kommentarAutor}" w:date="2019-03-16T11:00:00Z" w:initials="HK"><w:p w14:paraId="1A2B3C4D" w14:textId="77777777"><w:r><w:annotationRef/></w:r><w:r><w:t>Kommentartext eins</w:t></w:r></w:p></w:comment>` +
    `<w:comment w:id="1" w:author="${W.kommentarAutor2}" w:date="2019-03-15T10:00:00Z" w:initials="AZ"><w:p w14:paraId="2B3C4D5E" w14:textId="77777777"><w:r><w:annotationRef/></w:r><w:r><w:t>Kommentartext zwei</w:t></w:r></w:p></w:comment></w:comments>`;
  const kommentareEx = X + `<w15:commentsEx ${WNS}><w15:commentEx w15:paraId="1A2B3C4D" w15:done="0"/><w15:commentEx w15:paraId="2B3C4D5E" w15:done="0"/></w15:commentsEx>`;
  const kommentareIds = X + `<w16cid:commentsIds ${WNS}><w16cid:commentId w16cid:paraId="1A2B3C4D" w16cid:durableId="11223344"/><w16cid:commentId w16cid:paraId="2B3C4D5E" w16cid:durableId="22334455"/></w16cid:commentsIds>`;
  const people = X + `<w15:people ${WNS}><w15:person w15:author="${W.kommentarAutor}"><w15:presenceInfo w15:providerId="AD" w15:userId="${W.email}"/></w15:person><w15:person w15:author="${W.kommentarAutor2}"><w15:presenceInfo w15:providerId="AD" w15:userId="${W.email2}"/></w15:person></w15:people>`;
  const settings = X + `<w:settings ${WNS}><w:zoom w:percent="100"/><w:attachedTemplate r:id="rId1"/><w:defaultTabStop w:val="708"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  return zip({
    "[Content_Types].xml": contentTypes([
      ["/word/document.xml", haupt],
      ["/word/settings.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"],
      ["/word/comments.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"],
      ["/word/commentsExtended.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"],
      ["/word/commentsIds.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsIds+xml"],
      ["/word/people.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.people+xml"],
      ...CT_PROPS,
    ]),
    "_rels/.rels": wurzelRels("word/document.xml"),
    "word/document.xml": dokument,
    "word/_rels/document.xml.rels": rels([
      ["rId1", `${R}/settings`, "settings.xml"],
      ["rId2", `${R}/comments`, "comments.xml"],
      ["rId3", "http://schemas.microsoft.com/office/2011/relationships/commentsExtended", "commentsExtended.xml"],
      ["rId4", "http://schemas.microsoft.com/office/2016/09/relationships/commentsIds", "commentsIds.xml"],
      ["rId5", "http://schemas.microsoft.com/office/2011/relationships/people", "people.xml"],
    ]),
    "word/settings.xml": settings,
    "word/_rels/settings.xml.rels": rels([["rId1", `${R}/attachedTemplate`, W.vorlagenpfad, true]]),
    "word/comments.xml": kommentare,
    "word/commentsExtended.xml": kommentareEx,
    "word/commentsIds.xml": kommentareIds,
    "word/people.xml": people,
    "docProps/core.xml": core(),
    "docProps/app.xml": app("<Pages>1</Pages><Words>12</Words><Characters>80</Characters><Lines>4</Lines><Paragraphs>4</Paragraphs><ScaleCrop>false</ScaleCrop>"),
    "docProps/custom.xml": custom(),
    "docProps/thumbnail.jpeg": thumb,
  });
}

const XNS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
export function xlsx(thumb, { makros = false } = {}) {
  const haupt = makros ? "application/vnd.ms-excel.sheet.macroEnabled.main+xml" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
  const workbook = X + `<workbook ${XNS} xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x15" xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/main">` +
    `<fileVersion appName="xl" lastEdited="7" lowestEdited="7" rupBuild="27425"/><fileSharing userName="${W.zuletzt}"/><workbookPr defaultThemeVersion="166925"/>` +
    `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x15"><x15ac:absPath url="${W.pfad}" xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac"/></mc:Choice></mc:AlternateContent>` +
    `<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="16000" windowHeight="9000"/></bookViews><sheets><sheet name="Tabelle1" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029"/></workbook>`;
  const styles = X + `<styleSheet ${XNS}><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="9"/><color indexed="81"/><name val="Segoe UI"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const sheet = X + `<worksheet ${XNS}><dimension ref="A1:B2"/><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Sichtbarer Zellinhalt</t></is></c></row><row r="2"><c r="B2"><v>42</v></c></row></sheetData><pageMargins left="0.7" right="0.7" top="0.78740157499999996" bottom="0.78740157499999996" header="0.3" footer="0.3"/><legacyDrawing r:id="rId2"/></worksheet>`;
  const tcId = "{8A7E3F10-1111-4222-8333-944455556666}";
  const personId = "{5B6C7D8E-AAAA-4BBB-8CCC-DDDDEEEEFFFF}";
  const comments = X + `<comments ${XNS.replace(' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', "")} xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="xr" xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision"><authors><author>${W.kommentarAutor}</author><author>tc=${tcId}</author></authors><commentList>` +
    `<comment ref="A1" authorId="0" shapeId="0" xr:uid="{11111111-2222-4333-8444-555555555555}"><text><r><rPr><b/><sz val="9"/><color indexed="81"/><rFont val="Segoe UI"/><family val="2"/></rPr><t>${W.kommentarAutor}:</t></r><r><rPr><sz val="9"/><color indexed="81"/><rFont val="Segoe UI"/><family val="2"/></rPr><t xml:space="preserve">\nNotiz in Zelle A1</t></r></text></comment>` +
    `<comment ref="B2" authorId="1" shapeId="0" xr:uid="${tcId}"><text><t>[Threaded comment]\n\nYour version of Excel allows you to read this threaded comment; however, any edits to it will get removed if the file is opened in a newer version of Excel.\n\nComment:\n    Thread in B2</t></text></comment></commentList></comments>`;
  const threaded = X + `<ThreadedComments xmlns="http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments" xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><threadedComment ref="B2" dT="2019-03-14T15:09:26.00" personId="${personId}" id="${tcId}"><text>Thread in B2</text></threadedComment></ThreadedComments>`;
  const persons = X + `<personList xmlns="http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments" xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><person displayName="${W.kommentarAutor2}" id="${personId}" userId="${W.email2}" providerId="AD"/></personList>`;
  const form = (zeile, spalte) => `<v:shape id="_x0000_s${1025 + zeile}" type="#_x0000_t202" style="position:absolute;margin-left:59.25pt;margin-top:1.5pt;width:108pt;height:59.25pt;z-index:${zeile + 1};visibility:hidden" fillcolor="infoBackground [80]" o:insetmode="auto"><v:fill color2="infoBackground [80]"/><v:shadow color="none [81]" obscured="t"/><v:path o:connecttype="none"/><v:textbox style="mso-direction-alt:auto"><div style="text-align:left"></div></v:textbox><x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/><x:Anchor>1, 15, 0, 2, 3, 15, 4, 4</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>${zeile}</x:Row><x:Column>${spalte}</x:Column></x:ClientData></v:shape>`;
  const vml = `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="1"/></o:shapelayout><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>${form(0, 0)}${form(1, 1)}</xml>`;
  return zip({
    "[Content_Types].xml": contentTypes([
      ["/xl/workbook.xml", haupt],
      ["/xl/worksheets/sheet1.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"],
      ["/xl/styles.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"],
      ["/xl/comments1.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"],
      ["/xl/threadedComments/threadedComment1.xml", "application/vnd.ms-excel.threadedcomments+xml"],
      ["/xl/persons/person.xml", "application/vnd.ms-excel.person+xml"],
      ...CT_PROPS,
    ], [["vml", "application/vnd.openxmlformats-officedocument.vmlDrawing"]]),
    "_rels/.rels": wurzelRels("xl/workbook.xml"),
    "xl/workbook.xml": workbook,
    "xl/_rels/workbook.xml.rels": rels([
      ["rId1", `${R}/worksheet`, "worksheets/sheet1.xml"],
      ["rId2", `${R}/styles`, "styles.xml"],
      ["rId3", "http://schemas.microsoft.com/office/2017/10/relationships/person", "persons/person.xml"],
    ]),
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": sheet,
    "xl/worksheets/_rels/sheet1.xml.rels": rels([
      ["rId1", `${R}/comments`, "../comments1.xml"],
      ["rId2", `${R}/vmlDrawing`, "../drawings/vmlDrawing1.vml"],
      ["rId3", "http://schemas.microsoft.com/office/2017/10/relationships/threadedComment", "../threadedComments/threadedComment1.xml"],
    ]),
    "xl/comments1.xml": comments,
    "xl/threadedComments/threadedComment1.xml": threaded,
    "xl/persons/person.xml": persons,
    "xl/drawings/vmlDrawing1.vml": vml,
    "docProps/core.xml": core(),
    "docProps/app.xml": app("<ScaleCrop>false</ScaleCrop><HeadingPairs><vt:vector size=\"2\" baseType=\"variant\"><vt:variant><vt:lpstr>Arbeitsblätter</vt:lpstr></vt:variant><vt:variant><vt:i4>1</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size=\"1\" baseType=\"lpstr\"><vt:lpstr>Tabelle1</vt:lpstr></vt:vector></TitlesOfParts>"),
    "docProps/custom.xml": custom(),
    "docProps/thumbnail.jpeg": thumb,
  });
}

const PNS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const P188 = "http://schemas.microsoft.com/office/powerpoint/2018/8/main";
function theme() {
  const farbe = (n, w) => `<a:${n}><a:srgbClr val="${w}"/></a:${n}>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const ln = '<a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>';
  return X + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>` +
    farbe("dk2", "44546A") + farbe("lt2", "E7E6E6") + farbe("accent1", "4472C4") + farbe("accent2", "ED7D31") + farbe("accent3", "A5A5A5") + farbe("accent4", "FFC000") + farbe("accent5", "5B9BD5") + farbe("accent6", "70AD47") + farbe("hlink", "0563C1") + farbe("folHlink", "954F72") +
    `</a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
    `<a:fmtScheme name="Office"><a:fillStyleLst>${fill}${fill}${fill}</a:fillStyleLst><a:lnStyleLst>${ln}${ln}${ln}</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${fill}${fill}${fill}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
}
const SPTREE_LEER = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';

export function pptx(thumb, { vorlage = false } = {}) {
  const haupt = vorlage ? "application/vnd.openxmlformats-officedocument.presentationml.template.main+xml" : "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
  const modern = !vorlage; // Präsentation: moderne Kommentare; Vorlage: klassische Kommentare
  const autorId = "{B1F2C3D4-1111-4222-8333-444455556666}";
  const textfeld = '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Textfeld 1"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="6096000" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"><a:spAutoFit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="de-DE" dirty="0"/><a:t>Sichtbarer Folientext</a:t></a:r></a:p></p:txBody></p:sp>';
  const folie = X + `<p:sld ${PNS}><p:cSld>${SPTREE_LEER.replace("</p:spTree>", textfeld + "</p:spTree>")}<p:extLst><p:ext uri="{BB962C8B-B14F-4D97-AF65-F5344CB8AC3E}"><p14:creationId xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" val="439041357"/></p:ext></p:extLst></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>` +
    (modern ? `<p:extLst><p:ext uri="{6950BFC3-D8DA-4A85-94F7-54DA5524770B}"><p188:commentRel xmlns:p188="${P188}" r:id="rId2"/></p:ext></p:extLst>` : "") + `</p:sld>`;
  const master = X + `<p:sldMaster ${PNS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${SPTREE_LEER}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
  const layout = X + `<p:sldLayout ${PNS} type="blank" preserve="1"><p:cSld name="Leer">${SPTREE_LEER}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const praesentation = X + `<p:presentation ${PNS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>`;
  const autoren = modern
    ? X + `<p188:authorLst ${PNS} xmlns:p188="${P188}"><p188:author id="${autorId}" name="${W.kommentarAutor}" initials="HK" userId="${W.email}" providerId="AD"/></p188:authorLst>`
    : X + `<p:cmAuthorLst ${PNS}><p:cmAuthor id="1" name="${W.kommentarAutor2}" initials="AZ" lastIdx="1" clrIdx="0"><p:extLst><p:ext uri="{19B8F6BF-5375-455C-9EA6-DF929625EA0E}"><p15:presenceInfo xmlns:p15="http://schemas.microsoft.com/office/powerpoint/2012/main" userId="${W.email2}" providerId="AD"/></p:ext></p:extLst></p:cmAuthor></p:cmAuthorLst>`;
  const kommentare = modern
    ? X + `<p188:cmLst ${PNS} xmlns:p188="${P188}"><p188:cm id="{C1D2E3F4-1111-4222-8333-444455556666}" authorId="${autorId}" created="2019-03-14T15:09:26.000"><pc:sldMkLst xmlns:pc="http://schemas.microsoft.com/office/powerpoint/2013/main/command"><pc:docMk/><pc:sldMk cId="439041357" sldId="256"/></pc:sldMkLst><p188:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="de-DE"/><a:t>Kommentar auf Folie 1</a:t></a:r></a:p></p188:txBody></p188:cm></p188:cmLst>`
    : X + `<p:cmLst ${PNS}><p:cm authorId="1" dt="2019-03-14T15:09:26.000" idx="1"><p:pos x="10" y="10"/><p:text>Klassischer Kommentar</p:text></p:cm></p:cmLst>`;
  const kommentarTeil = modern ? "ppt/comments/modernComment_100_1A2B3C4D.xml" : "ppt/comments/comment1.xml";
  return zip({
    "[Content_Types].xml": contentTypes([
      ["/ppt/presentation.xml", haupt],
      ["/ppt/slides/slide1.xml", "application/vnd.openxmlformats-officedocument.presentationml.slide+xml"],
      ["/ppt/slideLayouts/slideLayout1.xml", "application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"],
      ["/ppt/slideMasters/slideMaster1.xml", "application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"],
      ["/ppt/theme/theme1.xml", "application/vnd.openxmlformats-officedocument.theme+xml"],
      ["/ppt/presProps.xml", "application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"],
      ["/ppt/viewProps.xml", "application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"],
      ["/ppt/tableStyles.xml", "application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"],
      modern ? ["/ppt/authors.xml", "application/vnd.ms-powerpoint.authors+xml"] : ["/ppt/commentAuthors.xml", "application/vnd.openxmlformats-officedocument.presentationml.commentAuthors+xml"],
      ["/" + kommentarTeil, modern ? "application/vnd.ms-powerpoint.comments+xml" : "application/vnd.openxmlformats-officedocument.presentationml.comments+xml"],
      ...CT_PROPS,
    ]),
    "_rels/.rels": wurzelRels("ppt/presentation.xml"),
    "ppt/presentation.xml": praesentation,
    "ppt/_rels/presentation.xml.rels": rels([
      ["rId1", `${R}/slideMaster`, "slideMasters/slideMaster1.xml"],
      ["rId2", `${R}/slide`, "slides/slide1.xml"],
      ["rId3", `${R}/theme`, "theme/theme1.xml"],
      ["rId4", `${R}/presProps`, "presProps.xml"],
      ["rId5", `${R}/viewProps`, "viewProps.xml"],
      ["rId6", `${R}/tableStyles`, "tableStyles.xml"],
      modern ? ["rId7", "http://schemas.microsoft.com/office/2018/10/relationships/authors", "authors.xml"] : ["rId7", `${R}/commentAuthors`, "commentAuthors.xml"],
    ]),
    "ppt/slides/slide1.xml": folie,
    "ppt/slides/_rels/slide1.xml.rels": rels([
      ["rId1", `${R}/slideLayout`, "../slideLayouts/slideLayout1.xml"],
      modern ? ["rId2", "http://schemas.microsoft.com/office/2018/10/relationships/comments", "../comments/modernComment_100_1A2B3C4D.xml"] : ["rId2", `${R}/comments`, "../comments/comment1.xml"],
    ]),
    "ppt/slideLayouts/slideLayout1.xml": layout,
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": rels([["rId1", `${R}/slideMaster`, "../slideMasters/slideMaster1.xml"]]),
    "ppt/slideMasters/slideMaster1.xml": master,
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": rels([["rId1", `${R}/slideLayout`, "../slideLayouts/slideLayout1.xml"], ["rId2", `${R}/theme`, "../theme/theme1.xml"]]),
    "ppt/theme/theme1.xml": theme(),
    "ppt/presProps.xml": X + `<p:presentationPr ${PNS}/>`,
    "ppt/viewProps.xml": X + `<p:viewPr ${PNS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="72008" cy="72008"/></p:viewPr>`,
    "ppt/tableStyles.xml": X + `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
    [modern ? "ppt/authors.xml" : "ppt/commentAuthors.xml"]: autoren,
    [kommentarTeil]: kommentare,
    "docProps/core.xml": core(),
    "docProps/app.xml": app("<PresentationFormat>Breitbild</PresentationFormat><Words>2</Words><Paragraphs>1</Paragraphs><Slides>1</Slides><Notes>0</Notes><HiddenSlides>0</HiddenSlides><MMClips>0</MMClips><ScaleCrop>false</ScaleCrop>"),
    "docProps/custom.xml": custom(),
    "docProps/thumbnail.jpeg": thumb,
  });
}

// ---------- PDF ----------

export async function pdfMitAllem() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const seite = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  seite.drawText("Sichtbarer PDF-Text", { x: 72, y: 760, size: 18, font });
  doc.setTitle(W.titel);
  doc.setAuthor(W.pdfAlterAutor); // wird im zweiten Speichervorgang ersetzt
  doc.setSubject(W.betreff);
  doc.setKeywords([W.stichwoerter]);
  doc.setCreator(W.pdfCreator);
  doc.setProducer(W.pdfProducer);
  doc.setCreationDate(new Date(Date.UTC(2019, 2, 14, 15, 9, 26)));
  doc.setModificationDate(new Date(Date.UTC(2020, 6, 21, 8, 30, 0)));
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  info.set(PDFName.of("Projektnummer"), PDFHexString.fromText(W.eigeneEig));
  // XMP des Dokuments
  const xmp = xmpPaket(`<dc:creator><rdf:Seq><rdf:li>${W.autor}</rdf:li></rdf:Seq></dc:creator><pdf:Producer>${W.pdfProducer}</pdf:Producer><xmp:CreatorTool>${W.pdfXmpMarker}</xmp:CreatorTool>`);
  const stream = doc.context.stream(xmp, { Type: "Metadata", Subtype: "XML" });
  doc.catalog.set(PDFName.of("Metadata"), doc.context.register(stream));
  // Kommentar (Anmerkung) und Formularfeld – bleiben erhalten
  const anm = doc.context.obj({ Type: "Annot", Subtype: "Text", Rect: [72, 600, 92, 620], Contents: PDFHexString.fromText("Notiz im PDF"), T: PDFHexString.fromText(W.pdfAnmerkungAutor) });
  seite.node.addAnnot(doc.context.register(anm));
  // XMP und Programmdaten an der Seite (nicht im Katalog)
  const seitenXmp = doc.context.stream(xmpPaket(`<xmp:CreatorTool>${W.pdfSeitenXmp}</xmp:CreatorTool>`), { Type: "Metadata", Subtype: "XML" });
  seite.node.set(PDFName.of("Metadata"), doc.context.register(seitenXmp));
  seite.node.set(PDFName.of("PieceInfo"), doc.context.obj({ Illustrator: { LastModified: PDFHexString.fromText("D:20210201120000Z"), Private: { Notiz: PDFHexString.fromText(W.pdfPiece) } } }));
  const feld = doc.getForm().createTextField("Name");
  feld.addToPage(seite, { x: 72, y: 500, width: 200, height: 24 });
  const erst = Buffer.from(await doc.save({ useObjectStreams: false }));

  // Zweiter Speichervorgang (inkrementell, von Hand): neue Dokumentinfo mit W.autor. Die alte
  // Fassung mit W.pdfAlterAutor bleibt als totes Objekt in der Datei – wie bei echten PDFs.
  const s = erst.toString("latin1");
  const prev = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(s)[1]);
  const trailer = s.slice(s.lastIndexOf("trailer"));
  const size = Number(/\/Size (\d+)/.exec(trailer)[1]);
  const root = /\/Root (\d+ \d+ R)/.exec(trailer)[1];
  const id = /\/ID (\[[^\]]*\])/.exec(trailer)?.[1] ?? "";
  const neuInfo = `<<\n/Title (${W.titel})\n/Author (${W.autor})\n/Subject (${W.betreff})\n/Keywords (${W.stichwoerter})\n/Creator (${W.pdfCreator})\n/Producer (${W.pdfProducer})\n/CreationDate (D:20190314150926Z)\n/ModDate (D:20200721083000Z)\n/Projektnummer (${W.eigeneEig})\n>>`;
  const objOffset = erst.length + 1;
  const obj = `\n${size} 0 obj\n${neuInfo}\nendobj\n`;
  const xrefOffset = erst.length + Buffer.byteLength(obj, "latin1");
  const xref = `xref\n0 1\n0000000000 65535 f \n${size} 1\n${String(objOffset).padStart(10, "0")} 00000 n \ntrailer\n<<\n/Size ${size + 1}\n/Root ${root}\n/Info ${size} 0 R\n/Prev ${prev}\n${id ? `/ID ${id}\n` : ""}>>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.concat([erst, Buffer.from(obj + xref, "latin1")]);
}

// ---------- Bildpunkte aus Edge ----------

async function basisBilder() {
  const b = await browserStarten();
  try {
    const p = await b.newPage();
    await p.setContent("<canvas id=c width=320 height=240></canvas>");
    return await p.evaluate(async () => {
      const c = document.getElementById("c"), x = c.getContext("2d");
      const v = x.createLinearGradient(0, 0, 320, 240);
      v.addColorStop(0, "#d0302a"); v.addColorStop(1, "#2050d0");
      x.fillStyle = v; x.fillRect(0, 0, 320, 240);
      x.fillStyle = "#fff"; x.fillRect(20, 20, 60, 40); // Markierung oben links (für die Ausrichtung)
      for (let k = 0; k < 200; k++) { x.fillStyle = `hsl(${k % 360} 70% 50%)`; x.fillRect((k * 37) % 320, (k * 53) % 240, 7, 7); }
      const blob = (typ, q) => new Promise((r) => c.toBlob(async (bl) => r([...new Uint8Array(await bl.arrayBuffer())]), typ, q));
      const klein = document.createElement("canvas");
      klein.width = 64; klein.height = 48;
      klein.getContext("2d").drawImage(c, 0, 0, 64, 48);
      const thumb = await new Promise((r) => klein.toBlob(async (bl) => r([...new Uint8Array(await bl.arrayBuffer())]), "image/jpeg", 0.7));
      return { jpeg: await blob("image/jpeg", 0.9), png: await blob("image/png"), webp: await blob("image/webp", 0.8), thumb };
    });
  } finally {
    await b.close();
  }
}

/** Erzeugt alle Testdateien (einmal je Testlauf) und liefert ihre Pfade. */
export async function fixturesErzeugen() {
  mkdirSync(FIX, { recursive: true });
  const pfade = {
    docx: join(FIX, "Bericht.docx"), dotx: join(FIX, "Briefvorlage.dotx"), xlsx: join(FIX, "Tabelle.xlsx"), xlsm: join(FIX, "Makrotabelle.xlsm"),
    pptx: join(FIX, "Vortrag.pptx"), potx: join(FIX, "Folienvorlage.potx"), jpeg: join(FIX, "Urlaubsfoto.jpg"), jpegLeer: join(FIX, "Ohne-Metadaten.jpg"),
    png: join(FIX, "Grafik.png"), webp: join(FIX, "Bild.webp"), pdf: join(FIX, "Dokument.pdf"),
    doc: join(FIX, "Altes-Dokument.doc"), heic: join(FIX, "Handyfoto.heic"), txt: join(FIX, "Notiz.txt"),
  };
  if (Object.values(pfade).every(existsSync)) return pfade;
  const basis = await basisBilder();
  const jpg = Buffer.from(basis.jpeg), thumb = Buffer.from(basis.thumb);
  writeFileSync(pfade.docx, docx(thumb));
  writeFileSync(pfade.dotx, docx(thumb, { vorlage: true }));
  writeFileSync(pfade.xlsx, xlsx(thumb));
  writeFileSync(pfade.xlsm, xlsx(thumb, { makros: true }));
  writeFileSync(pfade.pptx, pptx(thumb));
  writeFileSync(pfade.potx, pptx(thumb, { vorlage: true }));
  writeFileSync(pfade.jpeg, jpegMitAllem(jpg, thumb));
  writeFileSync(pfade.jpegLeer, jpg);
  writeFileSync(pfade.png, pngMitAllem(Buffer.from(basis.png)));
  writeFileSync(pfade.webp, webpMitAllem(Buffer.from(basis.webp), 320, 240));
  writeFileSync(pfade.pdf, await pdfMitAllem());
  writeFileSync(pfade.doc, Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(504)]));
  writeFileSync(pfade.heic, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic", "latin1"), Buffer.alloc(16)]));
  writeFileSync(pfade.txt, "Nur Text");
  return pfade;
}

/** Werte, die nach dem vollständigen Entfernen in KEINEM Byte mehr vorkommen dürfen – je Format. */
export function gesuchteWerte(art) {
  const eig = [W.autor, W.zuletzt, W.firma, W.manager, W.vorlage, W.titel, W.betreff, W.stichwoerter, W.beschreibung, W.kategorie, W.eigeneEig, W.officeSoftware, "2019-03-14T15:09:26Z", W.geaendert, W.gedruckt, "4711", "Projektnummer"];
  const word = [...eig, W.kommentarAutor, W.kommentarAutor2, W.aenderungsAutor, W.email, W.email2, W.vorlagenpfad, "testnutzer-gnu"];
  const excel = [...eig, W.kommentarAutor, W.kommentarAutor2, W.email2, W.pfad, "testnutzer-gnu"];
  const foto = [W.hersteller, W.modell, W.bildSoftware, W.urheber, W.copyright, W.besitzer, W.seriennummer, W.objektiv, W.objektivHersteller, W.objektivSerie, W.bildkennung, W.zeitzone, W.computer, W.aufnahme, W.exifGeaendert, W.bildBeschreibung, W.makernote, W.gpsDatum, W.xmpMarker, W.iptcStadt, W.jpegKommentar, W.ducky, W.anhang, W.autor];
  return {
    docx: word, dotx: word, xlsx: excel, xlsm: excel,
    pptx: [...eig, W.kommentarAutor, W.email], potx: [...eig, W.kommentarAutor2, W.email2],
    jpeg: foto,
    png: [W.autor, W.erstellt, W.copyright, "Hühnerstall", W.pngKommentar, W.xmpMarker, W.hersteller, W.aufnahme, W.gpsDatum, W.pngPrivat],
    webp: [W.hersteller, W.modell, W.gpsDatum, W.autor],
    pdf: [W.titel, W.autor, W.pdfAlterAutor, W.betreff, W.stichwoerter, W.pdfCreator, W.pdfProducer, W.pdfXmpMarker, W.pdfSeitenXmp, W.pdfPiece, "Illustrator", W.eigeneEig, "Projektnummer", "D:2019", "D:2020", "D:2021"],
  }[art];
}

export { readFileSync };
