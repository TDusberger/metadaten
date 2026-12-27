// vercel.json und dist/: Build-Einstellungen, Sicherheits-Header, Cache-Regeln – über
// @vercel/routing-utils übersetzt, so wie Vercel die Datei liest.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gruppe, PROJEKT } from "./hilfen.mjs";
import { DIST, routenAnwenden, routenAusVercelJson, VERCEL_JSON } from "./vercel-server.mjs";

export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; worker-src 'none'; " +
  "manifest-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

function alleDateien(o, liste = []) {
  for (const e of readdirSync(o, { withFileTypes: true })) {
    const p = join(o, e.name);
    if (e.isDirectory()) alleDateien(p, liste); else liste.push(p);
  }
  return liste;
}

export async function ausfuehren() {
  const g = gruppe("vercel.json – Build, Header, Cache");
  const paket = JSON.parse(readFileSync(join(PROJEKT, "package.json"), "utf8"));
  g.pruefe("framework null, regions [fra1], buildCommand „npm run build“, outputDirectory „dist“, engines.node 24.x",
    VERCEL_JSON.framework === null && JSON.stringify(VERCEL_JSON.regions) === '["fra1"]' && VERCEL_JSON.buildCommand === "npm run build" && VERCEL_JSON.outputDirectory === "dist" && paket.engines?.node === "24.x");
  g.pruefe("Rein statisch: keine Middleware, keine Funktionen, keine Weiterleitungen/Rewrites",
    !["middleware.ts", "middleware.js", "api"].some((d) => existsSync(join(PROJEKT, d))) && !VERCEL_JSON.redirects && !VERCEL_JSON.rewrites && !VERCEL_JSON.functions && !VERCEL_JSON.routes);
  const routen = routenAusVercelJson();
  const h = routenAnwenden(routen, "/").header;
  const csp = h["content-security-policy"] ?? "";
  g.pruefe("CSP genau wie festgelegt: nur 'self', Netzwerk (connect-src), Worker und Manifest ganz gesperrt", csp === CSP, csp);
  g.pruefe("CSP ohne 'unsafe-*', data:, blob:, fremde Quellen oder Platzhalter", !/unsafe|https?:|\*|data:|blob:/.test(csp));
  const pp = (h["permissions-policy"] ?? "").split(", ");
  g.pruefe("Permissions-Policy restriktiv (Kamera, Mikrofon, Standort, Zahlung, USB, Zwischenablage … aus)",
    ["camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()", "clipboard-read=()", "clipboard-write=()", "display-capture=()", "fullscreen=()"].every((f) => pp.includes(f)) && pp.every((f) => /=\(\)$/.test(f)), pp.join(", "));
  g.pruefe("nosniff, no-referrer, X-Frame-Options DENY, COOP same-origin, HSTS 1 Jahr",
    h["x-content-type-options"] === "nosniff" && h["referrer-policy"] === "no-referrer" && h["x-frame-options"] === "DENY" && h["cross-origin-opener-policy"] === "same-origin" && h["strict-transport-security"] === "max-age=31536000");
  const dateien = alleDateien(DIST).map((d) => "/" + relative(DIST, d).replaceAll("\\", "/"));
  const pfade = ["/", ...dateien];
  const ohne = pfade.filter((p) => routenAnwenden(routen, p).header["content-security-policy"] !== CSP);
  g.pruefe(`Alle ${pfade.length} Adressen (/ und jede Datei in dist) bekommen die Sicherheits-Header`, !ohne.length, ohne.join(", "));
  const cache = (p) => routenAnwenden(routen, p).header["cache-control"];
  g.pruefe("Cache: / und /index.html no-cache", cache("/") === "no-cache" && cache("/index.html") === "no-cache");
  const assets = dateien.filter((p) => p.startsWith("/assets/"));
  g.pruefe(`Cache: ${assets.length} Dateien in /assets (mit Inhalts-Hash) 1 Jahr immutable`, assets.length >= 8 && assets.every((p) => /-[\w-]{8}\.\w+$/.test(p) && cache(p) === "public, max-age=31536000, immutable"), assets.join(", "));
  g.pruefe("Kein /farbschema.js mehr (weder Datei noch Cache-Regel)", !dateien.includes("/farbschema.js") && !JSON.stringify(VERCEL_JSON).includes("farbschema"));
  {
    // Eigenes Icon (Auftrag 11, erzeugt in dusberger-com mit npm run werkzeug-icons): Favicon vereinfacht –
    // Werkzeugzeichen „radierer“ weiß auf Schieferblau; Apple-Touch-Icon mit Schlüsselloch und Abzeichen
    const svg = readFileSync(join(PROJEKT, "public", "favicon.svg"), "utf8"), ico = readFileSync(join(PROJEKT, "public", "favicon.ico"));
    const apple = readFileSync(join(PROJEKT, "public", "apple-touch-icon.png"));
    const icoBilder = [0, 1].map((i) => { const e = 6 + 16 * i, n = ico.readUInt32LE(e + 8), o = ico.readUInt32LE(e + 12); return { kante: ico[e], png: ico.subarray(o, o + n) }; });
    const pngMasse = (b) => b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)].join("×") : null;
    g.pruefe("Favicon: eigenes Werkzeugzeichen „radierer“ weiß auf Schieferblau (#1F3A5F), kein Petrol/Kupfer",
      svg.includes('data-zeichen="radierer"') && svg.includes('fill="#1f3a5f"') && svg.includes("#ffffff") && !/#0f3b3d|#e8b98a/i.test(svg), svg.slice(0, 120));
    g.pruefe("favicon.ico enthält 16×16 und 32×32 (PNG)", ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) === 2 &&
      icoBilder.map((b) => `${b.kante}:${pngMasse(b.png)}`).join() === "16:16×16,32:32×32", icoBilder.map((b) => `${b.kante}:${pngMasse(b.png)}`).join());
    g.pruefe("apple-touch-icon.png: PNG 180×180", pngMasse(apple) === "180×180", pngMasse(apple));
  }
  g.pruefe("Cache: Favicons und Apple-Touch-Icon 1 Woche", ["/favicon.svg", "/favicon.ico", "/apple-touch-icon.png"].every((p) => cache(p) === "public, max-age=604800"));
  const ohneCache = pfade.filter((p) => !cache(p));
  g.pruefe("Jede ausgelieferte Datei hat eine Cache-Regel", !ohneCache.length, ohneCache.join(", "));
  g.pruefe("Kein Content-Type in vercel.json (setzt Vercel selbst)", !VERCEL_JSON.headers.flatMap((r) => r.headers).some((x) => /^content-type$/i.test(x.key)));
  // localStorage nur zum Löschen des früheren Hell/Dunkel-Werts (Schlüssel „farbschema“), sonst nichts
  // (die gemeinsame Kopfleiste hält den Schlüssel in einer Konstante – im Bündel z. B. var e=`farbschema`)
  const ohneFarbschema = (t) => t.replace(/localStorage\.removeItem\(\s*(?:["'`]farbschema["'`]|([A-Za-z_$][\w$]*)\s*\))/g, (m, name) =>
    !name || new RegExp(`(?:^|[^\\w$])${name.replace(/\$/g, "\\$")}\\s*=\\s*["'\`]farbschema["'\`]`).test(t) ? "" : m);
  g.pruefe("Keine Cookies, kein Tracking: kein Set-Cookie, kein document.cookie/sessionStorage/indexedDB, localStorage nur zum Löschen von „farbschema“",
    !VERCEL_JSON.headers.flatMap((r) => r.headers).some((x) => /cookie/i.test(x.key)) &&
      // Kommentare in /farbschema.js (unverändert aus dem gemeinsamen Modul, nicht minimiert) zählen nicht
      dateien.filter((d) => d.endsWith(".js")).every((d) => {
        let t = readFileSync(join(DIST, d), "utf8");
        if (d.endsWith("farbschema.js")) t = t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
        return !/document\.cookie|localStorage|sessionStorage|indexedDB/.test(ohneFarbschema(t));
      }));
  return g;
}
