import { defineConfig, type Plugin } from "vite";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { icon, type IconName } from "./src/icons.ts";
// Gemeinsame Kopfleiste (Kopie aus dusberger-com, nicht von Hand ändern – siehe src/gemeinsam/kopf/LIESMICH.md)
import { kopfHtml, quellcodeLinkHtml } from "./src/gemeinsam/kopf/kopf.ts";

const WURZEL = import.meta.dirname;

/** Ausgelieferte Bibliotheken (pdf-lib samt Abhängigkeiten, fflate) und Schriften mit Lizenztext. */
export const LIZENZEN = [
  { name: "fflate", paket: "fflate", datei: "LICENSE", zweck: "ZIP lesen und schreiben" },
  { name: "pdf-lib", paket: "pdf-lib", datei: "LICENSE.md", zweck: "PDF lesen und schreiben" },
  { name: "pako", paket: "pako", datei: "LICENSE", zweck: "Kompression (über pdf-lib)" },
  { name: "@pdf-lib/standard-fonts", paket: "@pdf-lib/standard-fonts", datei: "LICENSE.md", zweck: "Schriftdaten (über pdf-lib)" },
  { name: "@pdf-lib/upng", paket: "@pdf-lib/upng", datei: "LICENSE", zweck: "PNG-Verarbeitung (über pdf-lib)" },
  { name: "tslib", paket: "tslib", datei: "LICENSE.txt", zweck: "Hilfsfunktionen (über pdf-lib)" },
] as const;
const SCHRIFTEN = [
  { name: "Inter", datei: "src/fonts/OFL-Inter.txt" },
  { name: "Source Serif 4", datei: "src/fonts/OFL-Source-Serif-4.txt" },
  { name: "Outfit", datei: "src/fonts/OFL-Outfit.txt" },
];

const esc = (s: string) => s.replace(/[&<>"]/g, (z) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[z]!);

function lizenzenHtml(): string {
  const eintraege = LIZENZEN.map((l) => {
    const pkg = JSON.parse(readFileSync(join(WURZEL, "node_modules", l.paket, "package.json"), "utf8"));
    const text = readFileSync(join(WURZEL, "node_modules", l.paket, l.datei), "utf8").trim();
    return `<li><b>${esc(l.name)}</b> ${esc(pkg.version)} – ${esc(l.zweck)}, Lizenz: ${esc(pkg.license)}<pre class="lizenztext">${esc(text)}</pre></li>`;
  });
  const schriften = SCHRIFTEN.map((s) => `<li><b>${esc(s.name)}</b> (Schrift, lokal mitgeliefert) – SIL Open Font License 1.1<pre class="lizenztext">${esc(readFileSync(join(WURZEL, s.datei), "utf8").trim())}</pre></li>`);
  return `<ul class="lizenzliste">${[...eintraege, ...schriften].join("")}</ul>`;
}

/** Ersetzt {{kopf}}, {{jahr}}, {{icon:name}} und {{lizenzen}} in index.html; unbekannte Platzhalter = Build-Fehler. */
function platzhalter(): Plugin {
  return {
    name: "platzhalter",
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html.replace(/\{\{([\w:]+)\}\}/g, (m, k: string) => {
          if (k === "lizenzen") return lizenzenHtml();
          if (k === "kopf") return kopfHtml({ sprache: "de", aktuell: "metadaten" });
          if (k === "jahr") return String(new Date().getFullYear());
          if (k === "quellcode") return quellcodeLinkHtml("metadaten");
          if (k.startsWith("icon:")) return icon(k.slice(5) as IconName);
          throw new Error(`Unbekannter Platzhalter ${m} in index.html`);
        }),
    },
  };
}

export default defineConfig({
  base: "/",
  plugins: [platzhalter()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    // Nichts als data:-URL einbetten – die CSP erlaubt nur Dateien vom eigenen Server.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1000,
  },
  root: resolve(WURZEL),
});
