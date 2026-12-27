// Prüft dist/ nach dem Build (npm run build):
//  1) keine externen Ressourcen – erlaubt sind nur Navigationslinks (<a>) auf www.dusberger.com
//     (Kopfleiste, Impressum, Datenschutz) und auf die fertigen Werkzeuge (gemeinsame Kopfleiste)
//  2) CSP-tauglich: kein Inline-Skript, kein <style>, keine style-Attribute, keine data:-URLs,
//     kein eval / new Function (CSP ohne 'unsafe-inline' / 'unsafe-eval')
//  3) keine offenen Platzhalter ({{…}}), Lizenzen eingesetzt
//  4) pdf-lib als eigene, erst bei Bedarf geladene Datei
//  5) nur helles Erscheinungsbild: kein data-farbschema, kein prefers-color-scheme, kein farbschema.js
//  6) gemeinsame Kopfleiste eingesetzt (src/gemeinsam/kopf), Kopie passt zur Prüfsumme
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { liveApps } from "../src/gemeinsam/kopf/apps.ts";
import { STARTSEITE_URL } from "../src/gemeinsam/kopf/texte.ts";
import { pruefsummePruefen } from "../src/gemeinsam/kopf/pruefsumme.mjs";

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
// Nur Links (Navigation, nichts wird geladen): Startseite, Impressum, Datenschutz, fertige Werkzeuge
const ERLAUBTE_LINKS = [
  ...["/", "/#werkzeuge", "/#ueber", "/#kontakt", "/impressum/", "/datenschutz/"].map((p) => STARTSEITE_URL + p),
  ...liveApps().map((a) => a.url),
  ...liveApps().flatMap((a) => (a.quellcode ? [a.quellcode] : [])),
];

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
for (const name of ["fflate", "pdf-lib", "pako", "Inter", "Outfit"]) if (!html.includes(`<b>${name}</b>`)) fehler(`index.html: Lizenz für ${name} fehlt`);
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
for (const d of ["favicon.svg", "favicon.ico", "apple-touch-icon.png"]) if (!dateien.includes(d)) fehler(`Pflichtdatei fehlt: ${d}`);
for (const d of dateien) if (d.split("/").pop() === ".htaccess") fehler(`${d}: .htaccess gehört nicht in dist (Hosting auf Vercel)`);
// Schriften wie auf www.dusberger.com: Inter und Outfit (300/500), kein Source Serif 4 und kein Space Grotesk mehr
for (const d of dateien) if (/space-?grotesk|source-serif/i.test(d)) fehler(`${d}: Space-Grotesk- oder Source-Serif-Datei in dist`);
if (/Source Serif|#0f3b3d|#9a5414|#e8b98a/i.test(dateien.filter((d) => /\.css$/.test(d)).map(text).join("\n"))) fehler("CSS: Reste von Source Serif 4 oder Petrol/Kupfer (Auftrag 10: Palette der Startseite)");
for (const d of dateien.filter((d) => /\.(html|css|js)$/.test(d))) if (/space.?grotesk/i.test(text(d))) fehler(`${d}: Verweis auf Space Grotesk`);
for (const s of ["outfit-latin-300-normal", "outfit-latin-500-normal"]) if (!dateien.some((d) => d.startsWith(`assets/${s}`) && d.endsWith(".woff2"))) fehler(`Schrift fehlt in dist/assets: ${s}.woff2`);
// Nur ein helles Erscheinungsbild (Auftrag 09): keine Dunkel-Regeln, kein prefers-color-scheme,
// kein farbschema.js; Browserleiste im Seitengrund der Kopfleiste
const css = dateien.filter((d) => /\.css$/.test(d)).map(text).join("\n");
if (!/color-scheme:\s*light\s*[;}]/.test(css)) fehler("CSS: color-scheme: light fehlt");
if (/color-scheme:\s*dark/.test(css)) fehler("CSS: color-scheme: dark – es gibt keinen Dunkelmodus mehr");
if (/prefers-color-scheme/.test(css)) fehler("CSS: prefers-color-scheme – es gibt keinen Dunkelmodus mehr");
if (/data-farbschema/.test(css + html)) fehler("data-farbschema in CSS oder HTML – Hell/Dunkel gibt es nicht mehr");
if (!/--dk-blau:\s*#1f3a5f/i.test(css)) fehler("CSS: Farben der gemeinsamen Kopfleiste (src/gemeinsam/kopf/kopf.css) fehlen");
if (!/<meta name="color-scheme" content="light">/.test(html)) fehler("index.html: <meta name=\"color-scheme\" content=\"light\"> fehlt");
if (dateien.includes("farbschema.js") || /farbschema\.js/.test(html)) fehler("farbschema.js gibt es nicht mehr (public/ und index.html bereinigen)");
if ((html.match(/<meta name="theme-color"/g) ?? []).length !== 1 || !/<meta name="theme-color" content="#f2f3f2">/i.test(html)) fehler("index.html: genau ein <meta name=\"theme-color\" content=\"#f2f3f2\"> erwartet");
if (!dateien.some((d) => d.startsWith("assets/outfit-latin-500-normal") && d.endsWith(".woff2"))) fehler("Schrift fehlt in dist/assets: outfit-latin-500-normal.woff2 (Marke der Kopfleiste)");
// Gemeinsame Kopfleiste: eingesetzt, aktuelles Werkzeug markiert, keine Sprachwahl, Kopie unverändert
if (!/<header class="dk-kopf"/.test(html) || !/id="werkzeuge-knopf"/.test(html) || !/id="vollmenue"/.test(html)) fehler("index.html: gemeinsame Kopfleiste (src/gemeinsam/kopf) fehlt");
if (!/<a class="dk-menue__link" href="https:\/\/metadaten\.dusberger\.com" aria-current="page"/.test(html)) fehler("index.html: Metadaten ist im Menü nicht als aktuelles Werkzeug markiert");
if (/dk-segment|dk-sprachwahl/.test(html)) fehler("index.html: Sprachwahl in der Kopfleiste (Werkzeuge sind nur deutsch)");
if (!html.includes('href="https://github.com/TDusberger/metadaten" rel="noopener">Quellcode</a>')) fehler("index.html: „Quellcode“ in der Kopfleiste zeigt nicht auf das eigene Repository");
if (/class="leiste"|id="farbschema"/.test(html)) fehler("index.html: alte eigene Kopfleiste bzw. eigener Hell/Dunkel-Schalter noch vorhanden");
for (const f of pruefsummePruefen("src/gemeinsam/kopf")) fehler(`src/gemeinsam/kopf: ${f} (Kopie nicht von Hand ändern – in dusberger-com „npm run kopf-verteilen“)`);

const kb = Math.round(dateien.reduce((s, d) => s + statSync(join(OUT, d)).size, 0) / 1024);
if (probleme.length) {
  console.error(`✗ ${OUT}/ (${dateien.length} Dateien, ${kb} KB) – Prüfung fehlgeschlagen:\n  ` + probleme.join("\n  "));
  process.exit(1);
}
console.log(`✓ ${OUT}/ (${dateien.length} Dateien, ${kb} KB): keine externen Ressourcen, CSP-tauglich, Lizenzen eingesetzt, pdf-lib nachgeladen (${pdfChunk[0]}).`);
