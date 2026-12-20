// Prüft dist/ nach dem Build (npm run build):
//  1) keine externen Ressourcen – erlaubt sind nur die drei Navigationslinks (<a>) auf www.dusberger.com
//  2) CSP-tauglich: kein Inline-Skript, kein <style>, keine style-Attribute, keine data:-URLs,
//     kein eval / new Function (CSP ohne 'unsafe-inline' / 'unsafe-eval')
//  3) keine offenen Platzhalter ({{…}}), Lizenzen eingesetzt
//  4) pdf-lib als eigene, erst bei Bedarf geladene Datei
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const OUT = "dist";
const probleme = [];
const fehler = (t) => probleme.push(t);
if (!existsSync(join(OUT, "index.html"))) {
  console.error(`✗ ${OUT}/index.html fehlt – bitte „npm run build“ ausführen.`);
  process.exit(1);
}
const dateien = [];
(function sammeln(o) {
  for (const e of readdirSync(o, { withFileTypes: true })) {
    const p = join(o, e.name);
    if (e.isDirectory()) sammeln(p);
    else dateien.push(relative(OUT, p).replaceAll("\\", "/"));
  }
})(OUT);
const text = (d) => readFileSync(join(OUT, d), "utf8");
const ERLAUBTE_LINKS = ["https://www.dusberger.com", "https://www.dusberger.com/impressum/", "https://www.dusberger.com/datenschutz/"];

for (const d of dateien.filter((d) => /\.(html|css)$/.test(d))) {
  const s = text(d);
  for (const m of s.matchAll(/<(\w+)[^>]*?\b(?:src|href)\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)/gi)) {
    if (m[1].toLowerCase() === "a" && ERLAUBTE_LINKS.includes(m[2])) continue;
    // canonical lädt nichts, nennt nur die eigene Adresse
    if (m[1].toLowerCase() === "link" && /rel="canonical"/.test(m[0]) && m[2] === "https://metadaten.dusberger.com/") continue;
    fehler(`${d}: externe Ressource ${m[2]}`);
  }
  for (const m of s.matchAll(/(?:url\(\s*["']?|@import\s+["'])((?:https?:)?\/\/[^"')\s]+)/gi)) fehler(`${d}: externe Ressource ${m[1]}`);
  if (/url\(\s*["']?data:/i.test(s) || /\b(?:src|href)\s*=\s*["']data:/i.test(s)) fehler(`${d}: data:-URL (CSP erlaubt nur 'self')`);
}
const html = text("index.html");
// Inhalte von <pre> (Lizenztexte) ausblenden – dort stehen Adressen nur als Text
const htmlOhneText = html.replace(/<pre\b[\s\S]*?<\/pre>/g, "");
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(htmlOhneText)) fehler("index.html: Inline-Skript (CSP script-src 'self')");
if (/<style\b/i.test(htmlOhneText)) fehler("index.html: <style>-Block (CSP style-src 'self')");
if (/\sstyle\s*=/i.test(htmlOhneText)) fehler("index.html: style-Attribut (CSP style-src 'self')");
if (/\{\{[\w:]+\}\}/.test(html)) fehler("index.html: offener Platzhalter");
for (const name of ["fflate", "pdf-lib", "pako", "Inter", "Source Serif 4"]) if (!html.includes(`<b>${name}</b>`)) fehler(`index.html: Lizenz für ${name} fehlt`);
for (const d of dateien.filter((d) => /\.js$/.test(d))) {
  const s = text(d);
  if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(s)) fehler(`${d}: enthält eval/new Function`);
  for (const cdn of ["cdnjs", "jsdelivr", "unpkg", "googleapis", "gstatic", "googletagmanager", "google-analytics"]) if (s.includes(cdn)) fehler(`${d}: Verweis „${cdn}“`);
  if (/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket\s*\(/.test(s)) fehler(`${d}: Netzwerkzugriff im Code (fetch/XHR/Beacon/WebSocket)`);
}
const js = dateien.filter((d) => /^assets\/.*\.js$/.test(d));
const einstieg = /<script[^>]*src="\/(assets\/[^"]+\.js)"/.exec(html)?.[1];
// Kennzeichen von pdf-lib: die eingebauten Standardschriften
const PDFLIB = "Helvetica-BoldOblique";
const pdfChunk = js.filter((d) => d !== einstieg && text(d).includes(PDFLIB));
if (!einstieg) fehler("index.html: Einstiegsskript nicht gefunden");
else if (text(einstieg).includes(PDFLIB)) fehler("pdf-lib steckt im Einstiegsskript (soll erst bei Bedarf geladen werden)");
if (pdfChunk.length !== 1) fehler(`pdf-lib: ${pdfChunk.length} eigene Dateien gefunden, erwartet 1`);
for (const d of ["favicon.svg", "favicon.ico"]) if (!dateien.includes(d)) fehler(`Pflichtdatei fehlt: ${d}`);
for (const d of dateien) if (d.split("/").pop() === ".htaccess") fehler(`${d}: .htaccess gehört nicht in dist (Hosting auf Vercel)`);
// Schriften wie auf www.dusberger.com: Inter und Source Serif 4 (400/600), kein Space Grotesk mehr
for (const d of dateien) if (/space-?grotesk/i.test(d)) fehler(`${d}: Space-Grotesk-Datei in dist`);
for (const d of dateien.filter((d) => /\.(html|css|js)$/.test(d))) if (/space.?grotesk/i.test(text(d))) fehler(`${d}: Verweis auf Space Grotesk`);
for (const s of ["source-serif-4-latin-400-normal", "source-serif-4-latin-600-normal"]) if (!dateien.some((d) => d.startsWith(`assets/${s}`) && d.endsWith(".woff2"))) fehler(`Schrift fehlt in dist/assets: ${s}.woff2`);
// Farben wie www.dusberger.com: nur helles Schema (kein Dunkelmodus), Petrol als Themenfarbe
for (const d of dateien.filter((d) => /\.css$/.test(d))) {
  const s = text(d);
  if (/prefers-color-scheme/.test(s)) fehler(`${d}: enthält prefers-color-scheme (kein Dunkelmodus vorgesehen)`);
  if (!/color-scheme:\s*light\s*[;}]/.test(s)) fehler(`${d}: color-scheme: light fehlt`);
}
if (!/<meta name="color-scheme" content="light">/.test(html)) fehler("index.html: <meta name=\"color-scheme\" content=\"light\"> fehlt");
if (!/<meta name="theme-color" content="#0f3b3d">/i.test(html)) fehler("index.html: theme-color ist nicht Petrol #0f3b3d");

const kb = Math.round(dateien.reduce((s, d) => s + statSync(join(OUT, d)).size, 0) / 1024);
if (probleme.length) {
  console.error(`✗ ${OUT}/ (${dateien.length} Dateien, ${kb} KB) – Prüfung fehlgeschlagen:\n  ` + probleme.join("\n  "));
  process.exit(1);
}
console.log(`✓ ${OUT}/ (${dateien.length} Dateien, ${kb} KB): keine externen Ressourcen, CSP-tauglich, Lizenzen eingesetzt, pdf-lib nachgeladen (${pdfChunk[0]}).`);
