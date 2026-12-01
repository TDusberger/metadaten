// Lokaler Testserver für dist/ – so nah an Vercel wie lokal möglich (Vorbild: pdf-zu-bild, dusberger-com):
//  1. vercel.json wird mit @vercel/routing-utils – derselben Bibliothek, mit der Vercel die Datei
//     übersetzt – in Routen umgewandelt und auf jede Anfrage angewandt (Header).
//  2. Danach Dateisystem: „/“ → index.html, vorhandene Datei → 200, sonst 404.
// Keine Middleware, keine Funktionen (das Werkzeug ist rein statisch).
// Nicht nachgebildet (nur auf Vercel prüfbar): CDN-Cache, Komprimierung, HTTPS-Weiterleitung,
// Vercels eigene Content-Type-Zuordnung, Vercels 404-Seite.
//
// Direkt starten: npm run preview  (→ http://127.0.0.1:4173/)
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, relative } from "node:path";
import { pathToFileURL } from "node:url";
import routingUtils from "@vercel/routing-utils";
import { PROJEKT } from "./hilfen.mjs";

export const DIST = join(PROJEKT, "dist");
export const VERCEL_JSON = JSON.parse(readFileSync(join(PROJEKT, "vercel.json"), "utf8"));

// Content-Type setzt auf Vercel die Plattform selbst (nicht vercel.json). Hier dieselben Typen.
const TYPEN = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export function routenAusVercelJson(cfg = VERCEL_JSON) {
  const { routes, error } = routingUtils.getTransformedRoutes({
    cleanUrls: cfg.cleanUrls, trailingSlash: cfg.trailingSlash, headers: cfg.headers, redirects: cfg.redirects, rewrites: cfg.rewrites,
  });
  if (error) throw new Error(`vercel.json ungültig: ${error.message}`);
  return routes.map((r) => ({ ...r, regex: new RegExp(r.src) }));
}

/** Wendet die Routen auf einen Pfad an → { weiterleitung?, status?, header } (Header-Namen klein). */
export function routenAnwenden(routen, pfad) {
  const header = {};
  for (const r of routen) {
    if (r.handle) break;
    const m = r.regex.exec(pfad);
    if (!m) continue;
    if (r.status && r.headers?.Location) return { status: r.status, weiterleitung: r.headers.Location, header };
    if (r.headers) for (const [k, v] of Object.entries(r.headers)) header[k.toLowerCase()] = v;
    if (!r.continue) break;
  }
  return { header };
}

/** Startet den Server; protokoll enthält jede Anfrage als { methode, pfad, status }. */
export function serverStarten(port = 0) {
  const routen = routenAusVercelJson();
  const protokoll = [];
  const s = { routen, protokoll, url: "", schliessen: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
  const server = createServer((req, res) => {
    const pfad = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const senden = (status, header, body) => {
      protokoll.push({ methode: req.method, pfad, status });
      res.writeHead(status, header);
      res.end(req.method === "HEAD" ? undefined : body);
    };
    const r = routenAnwenden(routen, pfad);
    if (r.weiterleitung) return senden(r.status, { ...r.header, Location: r.weiterleitung }, "");
    const datei = normalize(join(DIST, pfad.endsWith("/") ? pfad + "index.html" : pfad));
    if (relative(DIST, datei).startsWith("..") || !existsSync(datei) || !statSync(datei).isFile()) {
      return senden(404, { ...r.header, "Content-Type": "text/plain; charset=utf-8" }, "Not Found");
    }
    senden(200, { ...r.header, "Content-Type": TYPEN[extname(datei)] ?? "application/octet-stream" }, readFileSync(datei));
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => { s.url = `http://127.0.0.1:${server.address().port}`; ok(s); }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const s = await serverStarten(4173);
  console.log(`dist/ mit Headern aus vercel.json: ${s.url}/  (Strg+C beendet)`);
}
