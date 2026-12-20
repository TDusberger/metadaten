// Oberfläche in Edge (headless) über den Vercel-nahen Testserver (Header aus vercel.json).
// Ablauf leer → Befund → Ergebnis mit echten Klicks, Downloads je Datei und als ZIP; danach werden
// die heruntergeladenen Dateien Byte für Byte geprüft. Außerdem: CSP-Verstöße, externe Anfragen,
// Konsolenfehler, Kontrast, kein Dunkelmodus (dunkles System ändert keine Farbe), Zielgrößen ≥ 44 px, kein waagerechter Überlauf,
// Screenshots 375/1280 px hell und dunkel nach tests/.tmp/screenshots.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { browserStarten, finden, gruppe, TMP } from "./hilfen.mjs";
import { fixturesErzeugen, gesuchteWerte, GPS_BREITE, W } from "./fixtures.mjs";
import { serverStarten } from "./vercel-server.mjs";

export const AUSGABE = join(TMP, "ausgabe");
const BILDER = join(TMP, "screenshots");
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; worker-src 'none'; manifest-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
const NEU_AUTOR = "Neue Autorin Kiwi";
const NEU_URHEBER = "Fotostudio Möwe";

// ---------- Messungen im Browser ----------

/** Kontrast (WCAG 2.x) aller sichtbaren Texte (≥ 4,5:1) und Symbole (≥ 3:1). Vorbild: dusberger-com. */
function farbenMessen() {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; };
  const ueber = (o, u) => [0, 1, 2].map((i) => o[i] * o[3] + u[i] * (1 - o[3])).concat(1);
  const hintergrund = (el) => {
    const s = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      // Ausgewählte Umschalter-Option: Hintergrund liegt am Label selbst
      const f = parse(cs.backgroundColor);
      if (f[3] > 0) s.push(f);
      if (f[3] === 1) break;
    }
    let farbe = [255, 255, 255, 1];
    for (const x of s.reverse()) farbe = ueber(x, farbe);
    return farbe;
  };
  const sichtbar = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return el.getClientRects().length > 0 && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && r.width > 1 && r.height > 1; };
  const hex = (f) => "#" + f.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const name = (el) => (typeof el.className === "string" && el.className ? "." + el.className.split(" ")[0] : el.tagName.toLowerCase());
  const out = [];
  const els = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && n.parentElement && !n.parentElement.closest(".sr-only, .springen, pre")) els.add(n.parentElement);
  for (const el of els) {
    if (!sichtbar(el)) continue;
    const bg = hintergrund(el);
    out.push({ art: "text", wo: name(el), text: el.textContent.trim().slice(0, 40), fg: hex(ueber(parse(getComputedStyle(el).color), bg)), bg: hex(bg) });
  }
  for (const svg of document.querySelectorAll("body svg")) {
    if (!sichtbar(svg)) continue;
    const bg = hintergrund(svg);
    out.push({ art: "symbol", wo: name(svg.parentElement), text: "", fg: hex(ueber(parse(getComputedStyle(svg).color), bg)), bg: hex(bg) });
  }
  return out;
}
function leuchtdichte(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Läuft im Browser: berechnete Farben aller Elemente (Vergleich helles/dunkles System, wie dusberger-com). */
function alleFarben() {
  return [...document.querySelectorAll("body, body *")].map((e) => {
    const cs = getComputedStyle(e);
    return `${cs.color}|${cs.backgroundColor}|${cs.borderTopColor}|${cs.outlineColor}`;
  });
}
export function kontrast(a, b) { const [h, d] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x); return (h + 0.05) / (d + 0.05); }

/** Alle sichtbaren Bedienelemente kleiner als 44 × 44 px. */
function kleineZiele() {
  const ziele = document.querySelectorAll("button, a[href], summary, .umschalter label, .schalter, input[type=text]");
  const zuKlein = [];
  for (const z of ziele) {
    if (z.closest("[hidden]") || z.classList.contains("springen")) continue;
    const r = z.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.height < 44 - 0.5 || r.width < 44 - 0.5) zuKlein.push(`${z.tagName.toLowerCase()}${z.className ? "." + String(z.className).split(" ")[0] : ""} „${z.textContent.trim().slice(0, 30)}“ ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return zuKlein;
}

// ---------- Hilfen für die Bedienung ----------

const karte = (page, name) => page.locator(`li.karte[data-datei="${name}"]`);
async function aufklappen(page, name) {
  const kopf = karte(page, name).locator(".karte__kopf");
  if ((await kopf.getAttribute("aria-expanded")) === "false") await kopf.click();
}
const zeile = (page, name, fund) => karte(page, name).locator(`li.zeile[data-fund="${fund}"]`);
async function optionen(page, name, fund) {
  return zeile(page, name, fund).locator(".umschalter label").allTextContents();
}
async function waehlen(page, name, fund, art) {
  await zeile(page, name, fund).locator(`label[for$="-${art}"]`).click();
}
async function geprueft(page, anzahl) {
  await page.waitForFunction((n) => document.querySelectorAll("li.karte").length === n && ![...document.querySelectorAll(".status")].some((s) => s.textContent.includes("geprüft")), anzahl, { timeout: 30000 });
}

async function ueberwachen(ctx, page, basis) {
  await ctx.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const u = { extern: [], konsole: [], fehler: [] };
  ctx.on("request", (r) => { const url = r.url(); if (/^https?:/.test(url) && !url.startsWith(basis)) u.extern.push(url); });
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) u.konsole.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => u.fehler.push(e.message));
  u.csp = async () => [...(await page.evaluate(() => window.__csp ?? []).catch(() => [])), ...u.konsole.filter((t) => /content.security.policy|refused to/i.test(t))];
  return u;
}

export async function ausfuehren() {
  const g = gruppe("Oberfläche in Edge (Header aus vercel.json, Downloads geprüft)");
  const p = await fixturesErzeugen();
  rmSync(AUSGABE, { recursive: true, force: true });
  mkdirSync(AUSGABE, { recursive: true });
  mkdirSync(BILDER, { recursive: true });
  const server = await serverStarten();
  const basis = server.url + "/";
  const browser = await browserStarten();
  try {
    // ================= Hauptablauf (1280 px, hell) =================
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 }, colorScheme: "light" });
    const page = await ctx.newPage();
    const u = await ueberwachen(ctx, page, basis);
    const antwort = await page.goto(basis);
    const h = antwort.headers();
    g.abschnitt("Laden und Zustand „leer“");
    g.pruefe("Seite lädt mit CSP, HSTS, X-Frame-Options, nosniff, no-referrer, COOP, no-cache",
      antwort.status() === 200 && h["content-security-policy"] === CSP && h["strict-transport-security"] === "max-age=31536000" && h["x-frame-options"] === "DENY" &&
        h["x-content-type-options"] === "nosniff" && h["referrer-policy"] === "no-referrer" && h["cross-origin-opener-policy"] === "same-origin" && h["cache-control"] === "no-cache");
    g.pruefe("Kopfleiste „TD Dusberger · Werkzeuge“ mit Link auf https://www.dusberger.com",
      (await page.textContent(".marke")).replace(/\s+/g, " ").trim() === "TD Dusberger · Werkzeuge" && (await page.getAttribute(".marke", "href")) === "https://www.dusberger.com");
    g.pruefe("Ablagefläche „Dateien hierher ziehen oder auswählen“, Format-Etiketten, „Ihre Dateien verlassen den Rechner nicht.“",
      (await page.textContent(".ablage__titel")) === "Dateien hierher ziehen oder auswählen" && (await page.locator(".formate .etikett").allTextContents()).join() === "Word,Excel,PowerPoint,JPEG,PNG,WebP,PDF" &&
        (await page.textContent(".lokal")).trim() === "Ihre Dateien verlassen den Rechner nicht.");
    g.pruefe("Dateiauswahl erlaubt mehrere Dateien; Aktionsleiste im leeren Zustand verborgen", (await page.getAttribute("#dateiwahl", "multiple")) !== null && await page.locator("#aktionsleiste").isHidden());
    const fuss = (await page.textContent(".fuss")).replace(/\s+/g, " ");
    const links = await page.$$eval(".fuss__nav a", (l) => l.map((a) => ({ href: a.getAttribute("href"), text: a.textContent.trim(), target: a.target, rel: a.rel })));
    g.pruefe("Fußzeile: Schloss-Symbol + Hinweis lokal, darunter Link „Lizenzen“", (await page.textContent(".fuss__text")).trim() === "Verarbeitung lokal im Browser – keine Übertragung, kein Tracking." &&
      (await page.locator(".fuss__text svg").count()) === 1 && (await page.textContent("#lizenzen > summary")).trim() === "Lizenzen" && fuss.includes("Lizenzen") && !fuss.includes("Lizenzen der verwendeten"));
    g.pruefe("Fußzeile: „Impressum“ und „Datenschutz“ absolut auf www.dusberger.com, neuer Tab (noopener)",
      links.map((l) => `${l.text}=${l.href}`).join() === "Impressum=https://www.dusberger.com/impressum/,Datenschutz=https://www.dusberger.com/datenschutz/" && links.every((l) => l.target === "_blank" && l.rel.includes("noopener")), JSON.stringify(links));
    {
      const band = await page.evaluate(() => {
        const f = document.querySelector(".fuss"), r = f.getBoundingClientRect(), b = document.body.getBoundingClientRect();
        return { hg: getComputedStyle(f).backgroundColor, breite: r.width, seite: document.documentElement.clientWidth, innen: document.querySelector(".fuss__innen").getBoundingClientRect().width, haupt: document.querySelector(".haupt").getBoundingClientRect().width };
      });
      g.pruefe("Fußzeile: Petrol-Band (#0F3B3D) über die volle Breite, Inhalt in Seitenbreite", band.hg === "rgb(15, 59, 61)" && Math.abs(band.breite - band.seite) < 1 && Math.abs(band.innen - band.haupt) < 1, JSON.stringify(band));
      await page.locator("#lizenzen > summary").focus();
      await page.keyboard.press("Tab");
      const fokus = await page.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); const m = s.outlineColor.match(/\d+/g).map(Number); return { text: a.textContent.trim(), stil: s.outlineStyle, breite: parseFloat(s.outlineWidth), farbe: "#" + m.slice(0, 3).map((x) => x.toString(16).padStart(2, "0")).join("") }; });
      g.pruefe("Fußzeile: Links mit sichtbarem Fokus (Rahmen ≥ 2 px, Kontrast zum Petrol ≥ 3:1)", fokus.text === "Impressum" && fokus.stil !== "none" && fokus.breite >= 2 && kontrast(fokus.farbe, "#0f3b3d") >= 3, JSON.stringify(fokus));
    }
    const schriften = await page.evaluate(async () => {
      await document.fonts.ready;
      const stil = (e) => getComputedStyle(e);
      const familie = (e) => stil(e).fontFamily.split(",")[0].replaceAll('"', "").trim();
      const titel = [...document.querySelectorAll("h1, h2, h3, h4, .marke__name, .marke__zeichen")];
      return {
        titel: [...new Set(titel.map((e) => `${familie(e)} ${stil(e).fontWeight}`))],
        text: familie(document.body),
        geladen: [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family.replaceAll('"', "")} ${f.weight}`),
      };
    });
    g.pruefe("Schriften wie www.dusberger.com: Überschriften und Marke in Source Serif 4 (nur 400/600), Text in Inter, kein Space Grotesk",
      schriften.titel.length > 0 && schriften.titel.every((s) => /^Source Serif 4 (400|600)$/.test(s)) && schriften.text === "Inter" &&
        schriften.geladen.includes("Source Serif 4 600") && !schriften.geladen.some((s) => /Space Grotesk/.test(s)), JSON.stringify(schriften));
    await page.click("#lizenzen > summary");
    const liz = await page.textContent("#lizenzen");
    g.pruefe("Lizenzen: fflate, pdf-lib (samt pako, standard-fonts, upng, tslib), Inter, Source Serif 4 mit Lizenztext",
      ["fflate", "pdf-lib", "pako", "@pdf-lib/standard-fonts", "@pdf-lib/upng", "tslib", "Inter", "Source Serif 4"].every((n) => liz.includes(n)) && /Permission is hereby granted/.test(liz) && /SIL OPEN FONT LICENSE/i.test(liz));
    await page.click("#lizenzen > summary");

    g.abschnitt("Zustand „Befund“ mit vielen Dateien");
    const alle = [p.docx, p.xlsx, p.pptx, p.jpeg, p.png, p.webp, p.pdf, p.jpegLeer, p.doc, p.heic];
    await page.setInputFiles("#dateiwahl", alle);
    await geprueft(page, alle.length);
    g.pruefe("Übersicht: „10 Dateien · 7 mit Metadaten“", (await page.textContent("#arbeit-titel")) === "10 Dateien · 7 mit Metadaten", await page.textContent("#arbeit-titel"));
    const chips = await page.locator("#chips .chip").allTextContents();
    g.pruefe("Zusammenfassung oben: „3 Fotos mit Aufnahmeort“ (hervorgehoben), Kommentare, Änderungen, nicht unterstützt",
      chips.includes("3 Fotos mit Aufnahmeort") && (await page.locator("#chips .chip--ort").count()) >= 1 && chips.includes("3 Dateien mit Kommentaren") && chips.includes("1 Datei mit nachverfolgten Änderungen") && chips.includes("2 Dateien nicht unterstützt"), chips.join(" | "));
    const zu = await page.$$eval(".karte__kopf[aria-expanded]", (k) => k.map((x) => x.getAttribute("aria-expanded")));
    g.pruefe("Viele Dateien: Karten zugeklappt", zu.length === 7 && zu.every((x) => x === "false"), zu.join());
    const status = async (n) => (await karte(page, n).locator(".status").textContent()).trim();
    g.pruefe("Status: orange „N Angaben gefunden“, grün „Keine Metadaten gefunden“, grau „Format nicht unterstützt“",
      /^\d+ Angaben gefunden$/.test(await status("Bericht.docx")) && (await karte(page, "Bericht.docx").locator(".status--orange").count()) === 1 &&
        (await status("Ohne-Metadaten.jpg")) === "Keine Metadaten gefunden" && (await karte(page, "Ohne-Metadaten.jpg").locator(".status--gruen").count()) === 1 &&
        (await status("Altes-Dokument.doc")) === "Format nicht unterstützt" && (await karte(page, "Handyfoto.heic").locator(".status--grau").count()) === 1);
    g.pruefe("Nicht unterstützt: klare Meldung, keine Bearbeitung (.doc, HEIC)", /\.doc, \.xls, \.ppt/.test(await karte(page, "Altes-Dokument.doc").textContent()) && /HEIC/.test(await karte(page, "Handyfoto.heic").textContent()));
    g.pruefe("Feste Leiste unten: „Alle bereinigen (8 Dateien)“", (await page.textContent("#hauptaktion")) === "Alle bereinigen (8 Dateien)" && (await page.$eval("#aktionsleiste", (e) => getComputedStyle(e).position)) === "fixed");
    g.pruefe("Hinweis „Sichtbarer Inhalt (z. B. Namen im Text) bleibt unverändert.“", (await page.textContent("#hinweis-inhalt")).includes("Sichtbarer Inhalt (z. B. Namen im Text) bleibt unverändert."));

    g.abschnitt("Fundstellen nach Bedeutung, Umschalter");
    await aufklappen(page, "Urlaubsfoto.jpg");
    const gruppen = await karte(page, "Urlaubsfoto.jpg").locator(".gruppe__titel").allTextContents();
    g.pruefe("Foto: Gruppen Personen, Ort, Zeit und Gerät, Weitere eingebettete Angaben – verständliche Namen", gruppen.join() === "Personen,Ort,Zeit und Gerät,Weitere eingebettete Angaben" && (await zeile(page, "Urlaubsfoto.jpg", "exif:kamera").textContent()).includes("Kamera"), gruppen.join());
    {
      const k = karte(page, "Urlaubsfoto.jpg");
      const warnung = k.locator(".ort-warnung");
      const ortGruppe = k.locator("section.gruppe", { has: page.locator(".gruppe__titel", { hasText: /^Ort$/ }) });
      const weitere = k.locator("section.gruppe", { has: page.locator(".gruppe__titel", { hasText: "Weitere eingebettete Angaben" }) });
      const text = (await k.textContent()).replace(/\s+/g, " ");
      g.pruefe("GPS + XMP + IPTC mit Ortsangaben: genau EINE Ortswarnung „Aufnahmeort ist in der Datei gespeichert“, in der Gruppe „Ort“",
        (await warnung.count()) === 1 && (await ortGruppe.locator(".ort-warnung").count()) === 1 && (text.match(/Aufnahmeort ist in der Datei gespeichert/g) ?? []).length === 1,
        `${await warnung.count()} Warnungen, ${(text.match(/Aufnahmeort ist in der Datei gespeichert/g) ?? []).length}× Text`);
      g.pruefe("Gruppe „Ort“: darunter nur die GPS-Zeile, ohne wiederholte Warnüberschrift",
        (await ortGruppe.locator("li.zeile").evaluateAll((l) => l.map((x) => x.dataset.fund))).join() === "exif:gps" && !(await zeile(page, "Urlaubsfoto.jpg", "exif:gps").textContent()).includes("Aufnahmeort ist in der Datei gespeichert"));
      const xmp = zeile(page, "Urlaubsfoto.jpg", "xmp"), iptc = zeile(page, "Urlaubsfoto.jpg", "iptc");
      g.pruefe("XMP und IPTC als „Zusatzangaben (XMP)“ / „Zusatzangaben (IPTC)“ unter „Weitere eingebettete Angaben“, mit Inhaltsliste",
        (await weitere.locator('li.zeile[data-fund="xmp"]').count()) === 1 && (await weitere.locator('li.zeile[data-fund="iptc"]').count()) === 1 &&
          (await xmp.locator(".zeile__titel").textContent()) === "Zusatzangaben (XMP)" && (await iptc.locator(".zeile__titel").textContent()) === "Zusatzangaben (IPTC)" &&
          (await xmp.locator(".zeile__wert").textContent()).includes("XMP-Ort Lummerland") && (await iptc.locator(".zeile__wert").textContent()).includes("IPTC-Stadt Kummerland"));
      g.pruefe("XMP/IPTC-Zeile: kleines Ort-Symbol und „enthält Ortsangaben“",
        (await xmp.locator(".ort-marke").textContent()) === "enthält Ortsangaben" && (await iptc.locator(".ort-marke").textContent()) === "enthält Ortsangaben" && (await xmp.locator(".ort-marke svg").count()) === 1);
      g.pruefe("Text „Diese Angaben lassen sich nur gemeinsam entfernen oder behalten.“ (alter Text weg)",
        (await xmp.locator(".zeile__hinweis").textContent()) === "Diese Angaben lassen sich nur gemeinsam entfernen oder behalten." &&
          (await iptc.locator(".zeile__hinweis").textContent()) === "Diese Angaben lassen sich nur gemeinsam entfernen oder behalten." && !text.includes("als Ganzes"));
      const zustand = async () => ({ ort: await warnung.getAttribute("data-ort"), aktiv: (await warnung.getAttribute("class")).includes("ort-warnung--aktiv"), text: (await warnung.textContent()).replace(/\s+/g, " ").trim(), n: await warnung.count() });
      const z0 = await zustand();
      g.pruefe("Alle Ortsquellen auf „Entfernen“: Warnung nicht hervorgehoben, „wird beim Bereinigen entfernt“", z0.ort === "entfernt" && !z0.aktiv && z0.text.endsWith("wird beim Bereinigen entfernt."), JSON.stringify(z0));
      await waehlen(page, "Urlaubsfoto.jpg", "iptc", "behalten");
      const z1 = await zustand();
      g.pruefe("IPTC auf „Behalten“: Warnung hervorgehoben „wird behalten: Zusatzangaben (IPTC)“ – weiterhin genau eine",
        z1.n === 1 && z1.aktiv && z1.text.includes("Aufnahmeort ist in der Datei gespeichert – wird behalten: Zusatzangaben (IPTC)."), JSON.stringify(z1));
      await waehlen(page, "Urlaubsfoto.jpg", "exif:gps", "behalten");
      await waehlen(page, "Urlaubsfoto.jpg", "iptc", "entfernen");
      const z2 = await zustand();
      g.pruefe("IPTC zurück auf „Entfernen“, GPS auf „Behalten“: Warnung bleibt („wird behalten: Aufnahmeort (GPS)“)", z2.n === 1 && z2.aktiv && z2.text.includes("wird behalten: Aufnahmeort (GPS)."), JSON.stringify(z2));
      await waehlen(page, "Urlaubsfoto.jpg", "exif:gps", "entfernen");
      const z3 = await zustand();
      g.pruefe("Erst wenn ALLE Ortsquellen auf „Entfernen“ stehen, verschwindet die Hervorhebung", z3.n === 1 && !z3.aktiv && z3.ort === "entfernt", JSON.stringify(z3));
    }
    const ohneAendern = ["exif:gps", "exif:aufnahme", "exif:geaendert", "exif:kamera", "exif:software", "xmp", "iptc"];
    const opts = await Promise.all(ohneAendern.map((f) => optionen(page, "Urlaubsfoto.jpg", f)));
    g.pruefe("GPS, Aufnahme-/Änderungsdatum, Kamera, Software: nur „Entfernen · Behalten“ (kein „Ändern“)", opts.every((o) => o.join() === "Entfernen,Behalten"), opts.map((o) => o.join("/")).join(" | "));
    g.pruefe("Foto: „Ändern“ nur bei Urheber und Copyright",
      (await optionen(page, "Urlaubsfoto.jpg", "exif:urheber")).join() === "Entfernen,Behalten,Ändern" && (await optionen(page, "Urlaubsfoto.jpg", "exif:copyright")).join() === "Entfernen,Behalten,Ändern" &&
        (await karte(page, "Urlaubsfoto.jpg").locator("label[for$='-aendern']").count()) === 2);
    const vorgaben = await karte(page, "Urlaubsfoto.jpg").locator(".umschalter input:checked").evaluateAll((l) => l.map((x) => x.value));
    g.pruefe("Vorausgewählt ist überall „Entfernen“", vorgaben.length === 24 && vorgaben.every((v) => v === "entfernen"), `${vorgaben.length}`);
    g.pruefe("Ausrichtung wird nicht angezeigt", !/ausrichtung|orientation/i.test(await karte(page, "Urlaubsfoto.jpg").textContent()));
    {
      const k = karte(page, "Urlaubsfoto.jpg");
      const inGruppe = async (titel) => k.locator("section.gruppe", { has: page.locator(".gruppe__titel", { hasText: new RegExp(`^${titel}$`) }) }).locator("li.zeile").evaluateAll((l) => l.map((x) => x.dataset.fund));
      const personen = await inGruppe("Personen"), geraet = await inGruppe("Zeit und Gerät");
      g.pruefe("Besitzername und Urheber einzeln unter „Personen“", personen.includes("exif:besitzer") && personen.includes("exif:urheber"), personen.join());
      g.pruefe("Seriennummern, Objektiv, Bildkennung, Zeitzone, Computername einzeln unter „Zeit und Gerät“",
        ["exif:seriennummer-kamera", "exif:seriennummer-objektiv", "exif:objektiv", "exif:bildkennung", "exif:zeitzone", "exif:computer"].every((id) => geraet.includes(id)), geraet.join());
      const serie = zeile(page, "Urlaubsfoto.jpg", "exif:seriennummer-kamera");
      g.pruefe("Seriennummern deutlich hervorgehoben: „Ordnet das Foto eindeutig einem Gerät zu.“",
        (await serie.getAttribute("class")).includes("zeile--warnung") && (await serie.locator(".geraet-warnung").textContent()) === "Ordnet das Foto eindeutig einem Gerät zu." &&
          (await zeile(page, "Urlaubsfoto.jpg", "exif:seriennummer-objektiv").locator(".geraet-warnung").count()) === 1 && (await k.locator(".geraet-warnung").count()) === 2);
      g.pruefe("Zeitzone mit Hinweis „Lässt auf die Region schließen.“", (await zeile(page, "Urlaubsfoto.jpg", "exif:zeitzone").textContent()).includes("UTC+05:45") && (await zeile(page, "Urlaubsfoto.jpg", "exif:zeitzone").locator(".zeile__hinweis").textContent()) === "Lässt auf die Region schließen.");
      const e = zeile(page, "Urlaubsfoto.jpg", "exif:einstellungen");
      const mehr = e.locator("button.knopf-text");
      g.pruefe("Aufnahmeeinstellungen: Werte statt Anzahl – „1/120 s · f/1,8 · ISO 100 · 4,3 mm · Blitz aus · Weißabgleich automatisch“, dann „+ 6 weitere“",
        (await e.locator(".zeile__wert").textContent()) === "1/120 s · f/1,8 · ISO 100 · 4,3 mm · Blitz aus · Weißabgleich automatisch" && (await mehr.textContent()) === "+ 6 weitere" && (await mehr.getAttribute("aria-expanded")) === "false",
        await e.textContent());
      await mehr.click();
      const dt = await e.locator(".angaben__liste dt").allTextContents(), dd = await e.locator(".angaben__liste dd").allTextContents();
      const mehr2 = e.locator("button.knopf-text");
      g.pruefe("„+ 6 weitere“ klappt alle 12 Angaben mit Klartextnamen auf (Belichtungszeit 1/120 s … EXIF-Version 2.32), Fokus bleibt auf dem Knopf",
        dt.length === 12 && dt[0] === "Belichtungszeit" && dd[0] === "1/120 s" && dt.includes("Belichtungsmessung") && dd[dt.indexOf("EXIF-Version")] === "2.32" &&
          (await mehr2.getAttribute("aria-expanded")) === "true" && (await mehr2.textContent()) === "Weniger anzeigen" && (await page.evaluate(() => document.activeElement?.classList.contains("knopf-text"))),
        dt.map((x, i) => `${x}=${dd[i]}`).join(" | "));
      await mehr2.click();
      g.pruefe("„Weniger anzeigen“ klappt wieder zu", (await e.locator(".angaben__liste").count()) === 0 && (await e.locator("button.knopf-text").textContent()) === "+ 6 weitere");
      const text = await k.textContent();
      g.pruefe("Keine Zeile zeigt nur eine Anzahl („N Angaben“)", !/\d+ Angaben(?! gefunden)/.test(text.replace(/\d+ Angaben gefunden/, "")), (text.match(/\d+ Angaben/g) ?? []).join());
    }

    await aufklappen(page, "Bericht.docx");
    const d = karte(page, "Bericht.docx");
    const inhalte = (await d.locator(".inhalte").textContent()).replace(/\s+/g, " ");
    g.pruefe("Word: gelbes Feld mit 2 Kommentaren und Autoren, Schalter „Kommentare entfernen“ aus",
      inhalte.includes("2 Kommentare von Hugo Kommentator, Anna Zweitkommentar") && (await d.locator("input[role=switch]").isChecked()) === false && (await d.locator(".schalter").textContent()).trim() === "Kommentare entfernen");
    g.pruefe("Word: Warnung zu nachverfolgten Änderungen („In Word annehmen oder ablehnen, bevor Sie die Datei weitergeben“)", inhalte.includes("2 nachverfolgte Änderungen von Lisa Revisorin") && inhalte.includes("In Word annehmen oder ablehnen, bevor Sie die Datei weitergeben"));
    g.pruefe("Word: Gruppen Personen, Organisation, Zeit und Gerät, Weitere eingebettete Angaben – keine Ortswarnung", (await d.locator(".gruppe__titel").allTextContents()).join() === "Personen,Organisation,Zeit und Gerät,Weitere eingebettete Angaben" && (await d.locator(".ort-warnung").count()) === 0);
    g.pruefe("Word: „Ändern“ bei Autor, zuletzt bearbeitet von, Firma, Titel, Betreff, Stichwörter, Kommentar-Namen",
      (await Promise.all(["core:creator", "core:lastModifiedBy", "app:Company", "core:title", "core:subject", "core:keywords"].map((f) => optionen(page, "Bericht.docx", f)))).every((o) => o.join() === "Entfernen,Behalten,Ändern") &&
        (await optionen(page, "Bericht.docx", "ooxml:kommentarAutoren")).join() === "Ersetzen,Ändern");
    g.pruefe("Word: Datum, Bearbeitungszeit, Software, Vorlage ohne „Ändern“",
      (await Promise.all(["core:created", "core:modified", "app:TotalTime", "app:software", "app:Template"].map((f) => optionen(page, "Bericht.docx", f)))).every((o) => o.join() === "Entfernen,Behalten"));

    g.abschnitt("Ändern und „Für alle Dateien übernehmen“");
    await waehlen(page, "Bericht.docx", "core:creator", "aendern");
    const eingabe = zeile(page, "Bericht.docx", "core:creator").locator("input[type=text]");
    g.pruefe("„Ändern“ öffnet ein Eingabefeld in der Zeile (mit Fokus)", (await eingabe.count()) === 1 && await eingabe.evaluate((e) => e === document.activeElement));
    await eingabe.fill(NEU_AUTOR);
    await zeile(page, "Bericht.docx", "core:creator").getByRole("button", { name: "Für alle Dateien übernehmen" }).click();
    const best = await zeile(page, "Bericht.docx", "core:creator").locator(".bestaetigung").textContent();
    g.pruefe("Bestätigung: Autor in 3 weiteren Dateien übernommen (Excel, PowerPoint, PDF)", best === `Autor „${NEU_AUTOR}“ in 3 weiteren Dateien übernommen.`, best);
    await aufklappen(page, "Tabelle.xlsx");
    await aufklappen(page, "Dokument.pdf");
    const wertIn = (n) => zeile(page, n, n.endsWith(".pdf") ? "pdf:Author" : "core:creator").locator("input[type=text]").inputValue();
    g.pruefe("„Für alle“: Excel und PDF haben „Ändern“ mit dem neuen Autor", (await wertIn("Tabelle.xlsx")) === NEU_AUTOR && (await wertIn("Dokument.pdf")) === NEU_AUTOR);
    // Urheber im Foto → auch im Foto ohne Metadaten (Feld fehlt dort, kann aber gesetzt werden)
    await waehlen(page, "Urlaubsfoto.jpg", "exif:urheber", "aendern");
    await zeile(page, "Urlaubsfoto.jpg", "exif:urheber").locator("input[type=text]").fill(NEU_URHEBER);
    await zeile(page, "Urlaubsfoto.jpg", "exif:urheber").getByRole("button", { name: "Für alle Dateien übernehmen" }).click();
    const bestF = await zeile(page, "Urlaubsfoto.jpg", "exif:urheber").locator(".bestaetigung").textContent();
    g.pruefe("„Für alle“ beim Urheber: wirkt auf das JPEG ohne Metadaten (PNG/WebP haben kein Urheberfeld)", bestF === `Urheber „${NEU_URHEBER}“ in 1 weiterer Datei übernommen.`, bestF);
    const leerKarte = karte(page, "Ohne-Metadaten.jpg");
    await aufklappen(page, "Ohne-Metadaten.jpg");
    g.pruefe("JPEG ohne Metadaten: Status „… · 1 wird gesetzt“, aufgeklappt „Wird neu gesetzt“ mit „Nicht setzen“",
      (await leerKarte.locator(".status").textContent()).includes("1 wird gesetzt") && (await leerKarte.locator("[data-neu=urheber]").textContent()).includes(`Wird neu gesetzt: „${NEU_URHEBER}“`) &&
        (await leerKarte.getByRole("button", { name: "Nicht setzen" }).count()) === 1, (await leerKarte.textContent()).slice(0, 200));

    g.abschnitt("Behalten, Kommentare entfernen");
    await waehlen(page, "Tabelle.xlsx", "app:Company", "behalten");
    await waehlen(page, "Urlaubsfoto.jpg", "exif:kamera", "behalten");
    g.pruefe("Behalten gewählt (Firma in Excel, Kamera im Foto)", (await zeile(page, "Tabelle.xlsx", "app:Company").locator("input[value=behalten]").isChecked()) && (await zeile(page, "Urlaubsfoto.jpg", "exif:kamera").locator("input[value=behalten]").isChecked()));
    await aufklappen(page, "Vortrag.pptx");
    await karte(page, "Vortrag.pptx").locator(".schalter").click();
    g.pruefe("Schalter „Kommentare entfernen“ in PowerPoint eingeschaltet", await karte(page, "Vortrag.pptx").locator("input[role=switch]").isChecked());

    // Screenshots Befund
    await page.screenshot({ path: join(BILDER, "befund-1280-hell.png"), fullPage: true });

    g.abschnitt("Bereinigen → Ergebnis");
    await page.click("#hauptaktion");
    await page.waitForSelector("a[data-download]", { timeout: 60000 });
    g.pruefe("Übersicht „8 Dateien bereinigt“, Leiste „Alle als ZIP herunterladen (8 Dateien)“",
      (await page.textContent("#arbeit-titel")) === "8 Dateien bereinigt" && (await page.textContent("#hauptaktion")).trim() === "Alle als ZIP herunterladen (8 Dateien)");
    const zusText = async (n) => (await karte(page, n).locator(".ergebnis__text").textContent()).trim();
    const zd = await zusText("Bericht.docx"), zx = await zusText("Tabelle.xlsx"), zj = await zusText("Urlaubsfoto.jpg"), zl = await zusText("Ohne-Metadaten.jpg");
    g.pruefe("Word: „Entfernt: 18 · Ersetzt: Namen … · Von Ihnen gesetzt: Autor „…““", zd === `Entfernt: 18 · Ersetzt: Namen in Kommentaren/Änderungen durch „Autor“ · Von Ihnen gesetzt: Autor „${NEU_AUTOR}“`, zd);
    g.pruefe("Excel: „… · Behalten: Firma“", zx.endsWith("· Behalten: Firma") && zx.includes(`Von Ihnen gesetzt: Autor „${NEU_AUTOR}“`), zx);
    g.pruefe("Foto: „Von Ihnen gesetzt: Urheber (Fotograf) „…“ · Behalten: Kamera“", zj === `Entfernt: 22 · Von Ihnen gesetzt: Urheber (Fotograf) „${NEU_URHEBER}“ · Behalten: Kamera`, zj);
    g.pruefe("Foto ohne Metadaten: „Von Ihnen gesetzt: Urheber „…““", zl === `Entfernt: 0 · Von Ihnen gesetzt: Urheber „${NEU_URHEBER}“`, zl);
    g.pruefe("Karten grün, keine „bitte prüfen“-Meldungen", (await page.locator("li.karte.karte--ok").count()) === 8 && (await page.locator(".probleme").count()) === 0);
    g.pruefe("Hinweise im Ergebnis: Änderungen weiterhin in Word, PDF-Kommentare erhalten",
      (await karte(page, "Bericht.docx").textContent()).includes("Enthält weiterhin nachverfolgte Änderungen") && (await karte(page, "Dokument.pdf").textContent()).includes("Kommentare und Formularfelder im PDF sind erhalten geblieben."));
    await page.screenshot({ path: join(BILDER, "ergebnis-1280-hell.png"), fullPage: true });

    g.abschnitt("Downloads je Datei");
    const namen = await page.$$eval("a[data-download]", (l) => l.map((a) => a.getAttribute("download")));
    g.pruefe("Dateinamen mit „-bereinigt“", namen.join() === "Bericht-bereinigt.docx,Tabelle-bereinigt.xlsx,Vortrag-bereinigt.pptx,Urlaubsfoto-bereinigt.jpg,Grafik-bereinigt.png,Bild-bereinigt.webp,Dokument-bereinigt.pdf,Ohne-Metadaten-bereinigt.jpg", namen.join());
    const geladen = {};
    for (const n of namen) {
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click(`a[data-download="${n}"]`)]);
      const ziel = join(AUSGABE, dl.suggestedFilename());
      await dl.saveAs(ziel);
      geladen[n] = readFileSync(ziel);
    }
    g.pruefe("8 Downloads gespeichert (tests/.tmp/ausgabe)", Object.keys(geladen).length === 8 && Object.values(geladen).every((b) => b.length > 0));

    g.abschnitt("Heruntergeladene Dateien: Bytes prüfen");
    const ohne = (liste, ...weg) => liste.filter((w) => !weg.includes(w));
    const reste = (buf, liste) => liste.filter((w) => finden(buf, w).length);
    const docx = geladen["Bericht-bereinigt.docx"];
    g.pruefe("Word: kein Testwert mehr (Namen ersetzt, Kommentare erhalten), neuer Autor drin", !reste(docx, gesuchteWerte("docx")).length && finden(docx, NEU_AUTOR).length > 0, reste(docx, gesuchteWerte("docx")).join());
    const xlsx = geladen["Tabelle-bereinigt.xlsx"];
    g.pruefe("Excel: Firma unverändert drin (Behalten), sonst kein Testwert, neuer Autor drin",
      finden(xlsx, W.firma).length > 0 && !reste(xlsx, ohne(gesuchteWerte("xlsx"), W.firma)).length && finden(xlsx, NEU_AUTOR).length > 0, reste(xlsx, ohne(gesuchteWerte("xlsx"), W.firma)).join());
    const pptx = geladen["Vortrag-bereinigt.pptx"];
    const pptTeile = Object.keys(unzipSync(new Uint8Array(pptx)));
    g.pruefe("PowerPoint: Kommentare entfernt, kein Testwert, neuer Autor", !pptTeile.some((t) => /comment|authors/i.test(t)) && !reste(pptx, gesuchteWerte("pptx")).length && finden(pptx, NEU_AUTOR).length > 0);
    const jpg = geladen["Urlaubsfoto-bereinigt.jpg"];
    g.pruefe("Foto: Kamera behalten, Urheber geändert (alter Wert nirgends), GPS weg",
      finden(jpg, W.hersteller).length > 0 && finden(jpg, NEU_URHEBER).length > 0 && !finden(jpg, W.urheber).length && !jpg.includes(GPS_BREITE) && !reste(jpg, ohne(gesuchteWerte("jpeg"), W.hersteller, W.modell)).length,
      reste(jpg, ohne(gesuchteWerte("jpeg"), W.hersteller, W.modell)).join());
    for (const [n, art] of [["Grafik-bereinigt.png", "png"], ["Bild-bereinigt.webp", "webp"]]) {
      g.pruefe(`${art.toUpperCase()}: kein Testwert in irgendeinem Byte`, !reste(geladen[n], gesuchteWerte(art)).length, reste(geladen[n], gesuchteWerte(art)).join());
    }
    const pdf = geladen["Dokument-bereinigt.pdf"];
    g.pruefe("PDF: neuer Autor, alter und früherer Autor nirgends, sonst kein Testwert",
      finden(pdf, NEU_AUTOR).length > 0 && !reste(pdf, gesuchteWerte("pdf")).length, reste(pdf, gesuchteWerte("pdf")).join());
    g.pruefe("JPEG ohne Metadaten: Urheber neu gesetzt", finden(geladen["Ohne-Metadaten-bereinigt.jpg"], NEU_URHEBER).length > 0);
    g.pruefe("Originale unverändert", readFileSync(p.jpeg).equals(readFileSync(p.jpeg)) && !finden(readFileSync(p.jpeg), NEU_URHEBER).length && finden(readFileSync(p.jpeg), W.urheber).length > 0);

    g.abschnitt("Ausrichtung im Browser");
    const darstellung = await browser.newPage();
    const masse = async (buf) => darstellung.evaluate(async (bytes) => {
      const img = new Image();
      img.src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, [...buf]);
    const vorher = await masse(readFileSync(p.jpeg)), nachher = await masse(jpg);
    g.pruefe("Bereinigtes Foto wird wie das Original gedreht dargestellt (240 × 320 statt 320 × 240)", vorher.join() === "240,320" && nachher.join() === "240,320", `${vorher} → ${nachher}`);
    await darstellung.close();

    g.abschnitt("Alle als ZIP");
    const [zipDl] = await Promise.all([page.waitForEvent("download"), page.click("#hauptaktion")]);
    const zipPfad = join(AUSGABE, zipDl.suggestedFilename());
    await zipDl.saveAs(zipPfad);
    const zip = unzipSync(new Uint8Array(readFileSync(zipPfad)));
    g.pruefe("ZIP „bereinigt.zip“ mit allen 8 Dateien, Inhalt identisch zu den Einzel-Downloads",
      zipDl.suggestedFilename() === "bereinigt.zip" && Object.keys(zip).length === 8 && Object.entries(zip).every(([n, b]) => geladen[n] && Buffer.from(b).equals(geladen[n])), Object.keys(zip).join());

    g.abschnitt("Zurück, Neu beginnen");
    await page.click("#zurueck");
    g.pruefe("„Auswahl ändern“ führt zurück zum Befund, Auswahl bleibt erhalten", (await page.textContent("#hauptaktion")) === "Alle bereinigen (8 Dateien)" && (await zeile(page, "Tabelle.xlsx", "app:Company").locator("input[value=behalten]").isChecked()));
    await page.click("#neu");
    g.pruefe("„Neu beginnen“ → leerer Zustand", await page.locator("#leer").isVisible() && await page.locator("#arbeit").isHidden() && await page.locator("#aktionsleiste").isHidden());

    g.abschnitt("Ohne jede Eingabe: ein Klick genügt (Ablegen per Ziehen)");
    const dt = await page.evaluateHandle(async (dateien) => {
      const d = new DataTransfer();
      for (const [name, bytes] of dateien) d.items.add(new File([new Uint8Array(bytes)], name));
      return d;
    }, [["Urlaubsfoto.jpg", [...readFileSync(p.jpeg)]], ["Bericht.docx", [...readFileSync(p.docx)]]]);
    await page.dispatchEvent("#ablage", "dragenter", { dataTransfer: dt });
    await page.dispatchEvent("#ablage", "drop", { dataTransfer: dt });
    await geprueft(page, 2);
    g.pruefe("Wenige Dateien: Karten mit Fundstellen aufgeklappt", (await page.$$eval(".karte__kopf[aria-expanded]", (k) => k.map((x) => x.getAttribute("aria-expanded")))).join() === "true,true");
    await page.click("#hauptaktion");
    await page.waitForSelector("a[data-download]");
    const [zip2] = await Promise.all([page.waitForEvent("download"), page.click("#hauptaktion")]);
    const zip2Pfad = join(AUSGABE, "ein-klick.zip");
    await zip2.saveAs(zip2Pfad);
    const z2 = unzipSync(new Uint8Array(readFileSync(zip2Pfad)));
    const r2 = [...reste(Buffer.from(z2["Urlaubsfoto-bereinigt.jpg"]), gesuchteWerte("jpeg")), ...reste(Buffer.from(z2["Bericht-bereinigt.docx"]), gesuchteWerte("docx"))];
    g.pruefe("Ein Klick „Alle bereinigen“: alle Testwerte in Foto und Word-Datei weg", Object.keys(z2).length === 2 && !r2.length, r2.join());
    writeFileSync(join(AUSGABE, "Ein-Klick-Bericht-bereinigt.docx"), z2["Bericht-bereinigt.docx"]);

    g.abschnitt("Sicherheit: CSP, Netzwerk, Konsole");
    const verstoesse = await u.csp();
    g.pruefe("Keine CSP-Verstöße", !verstoesse.length, verstoesse.join(" | "));
    g.pruefe("Keine externen Anfragen (nur der eigene Server)", !u.extern.length, u.extern.join(", "));
    g.pruefe("Keine Konsolenfehler oder -warnungen, keine Skriptfehler", !u.konsole.length && !u.fehler.length, [...u.konsole, ...u.fehler].join(" | "));
    const anfragen = server.protokoll;
    g.pruefe("Server sah nur GET auf /, /assets/… und /favicon.svg – kein Upload, keine 404",
      anfragen.every((a) => a.methode === "GET" && a.status === 200 && (a.pfad === "/" || a.pfad.startsWith("/assets/") || a.pfad === "/favicon.svg")), JSON.stringify(anfragen.filter((a) => !(a.methode === "GET" && a.status === 200))));
    g.pruefe("pdf-lib erst bei Bedarf geladen (eigene Datei)", anfragen.filter((a) => a.pfad.endsWith(".js")).length === 2);
    await ctx.close();

    // ================= Darstellung 375/1280, hell/dunkel =================
    g.abschnitt("Darstellung, Kontrast, Zielgrößen (375 und 1280 px); dunkel eingestelltes System ändert nichts");
    const hellFarben = {};
    for (const breite of [375, 1280]) {
      for (const schema of ["light", "dark"]) {
        const c = await browser.newContext({ viewport: { width: breite, height: 860 }, colorScheme: schema, acceptDownloads: true });
        const pg = await c.newPage();
        const uu = await ueberwachen(c, pg, basis);
        await pg.goto(basis);
        const tag = `${breite}-${schema === "light" ? "hell" : "dunkel"}`;
        const pruefeZustand = async (zustand) => {
          const farbenAlle = await pg.evaluate(alleFarben);
          if (schema === "light") hellFarben[`${breite}-${zustand}`] = farbenAlle;
          else {
            const hell = hellFarben[`${breite}-${zustand}`] ?? [];
            const aktiv = await pg.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
            const farbschema = await pg.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
            const abweichend = farbenAlle.filter((f, i) => f !== hell[i]).length;
            g.pruefe(`${tag} ${zustand}: System dunkel (prefers-color-scheme: dark aktiv), Seite bleibt hell – alle ${farbenAlle.length} Elemente mit denselben Farben, color-scheme „light“`,
              aktiv && farbschema === "light" && farbenAlle.length === hell.length && abweichend === 0, `${abweichend} abweichend, ${farbenAlle.length}/${hell.length} Elemente, color-scheme ${farbschema}`);
          }
          const ueberlauf = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          const klein = await pg.evaluate(kleineZiele);
          const farben = await pg.evaluate(farbenMessen);
          const schlecht = farben.filter((f) => kontrast(f.fg, f.bg) < (f.art === "text" ? 4.5 : 3)).map((f) => `${f.wo} „${f.text}“ ${f.fg}/${f.bg} ${kontrast(f.fg, f.bg).toFixed(2)}`);
          const min = Math.min(...farben.filter((f) => f.art === "text").map((f) => kontrast(f.fg, f.bg)));
          g.pruefe(`${tag} ${zustand}: kein waagerechter Überlauf, Ziele ≥ 44 px, Kontrast Text ≥ 4,5:1 / Symbole ≥ 3:1 (schwächster Text ${min.toFixed(2)}:1, ${farben.length} Elemente)`,
            ueberlauf <= 0 && !klein.length && !schlecht.length, [ueberlauf > 0 ? `Überlauf ${ueberlauf}px` : "", ...klein, ...schlecht.slice(0, 6)].filter(Boolean).join(" | "));
          await pg.screenshot({ path: join(BILDER, `${zustand}-${tag}.png`), fullPage: false });
          // Seitenende: Fußzeile vollständig sichtbar ÜBER der festen Leiste, kein Streifen darunter
          await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await pg.waitForTimeout(50);
          const ende = await pg.evaluate(() => {
            const innen = document.querySelector(".fuss__innen").getBoundingClientRect(), fuss = document.querySelector(".fuss").getBoundingClientRect();
            const leiste = document.querySelector("#aktionsleiste"), lr = leiste.getBoundingClientRect();
            const sichtbar = !leiste.hidden && lr.height > 0;
            const nav = [...document.querySelectorAll(".fuss__nav a")].map((a) => a.getBoundingClientRect());
            const text = document.querySelector(".fuss__text").getBoundingClientRect();
            return { oben: innen.top, unten: innen.bottom, leisteOben: sichtbar ? lr.top : innerHeight, fussUnten: fuss.bottom, fenster: innerHeight, sichtbar,
              navNebenText: nav.every((r) => Math.abs(r.top - text.top) < 1), navUntereinander: nav.every((r) => r.top >= text.bottom - 1) };
          });
          g.pruefe(`${tag} ${zustand}: am Seitenende Fußzeile vollständig sichtbar über der festen Leiste, Band bis zum Rand`,
            ende.oben >= 0 && ende.unten <= ende.leisteOben + 0.5 && Math.abs(ende.fussUnten - ende.fenster) < 1 && (breite >= 600 ? ende.navNebenText : ende.navUntereinander), JSON.stringify(ende));
          await pg.screenshot({ path: join(BILDER, `${zustand}-ende-${tag}.png`), fullPage: false });
          await pg.evaluate(() => window.scrollTo(0, 0));
        };
        await pruefeZustand("leer");
        await pg.setInputFiles("#dateiwahl", [p.jpeg, p.docx, p.pdf]);
        await geprueft(pg, 3);
        await waehlen(pg, "Bericht.docx", "core:creator", "aendern");
        await zeile(pg, "Bericht.docx", "core:creator").locator("input[type=text]").fill(NEU_AUTOR);
        await waehlen(pg, "Urlaubsfoto.jpg", "exif:kamera", "behalten");
        await waehlen(pg, "Urlaubsfoto.jpg", "iptc", "behalten"); // hervorgehobene Ortswarnung im Bild (und in der Kontrastprüfung)
        await zeile(pg, "Urlaubsfoto.jpg", "exif:einstellungen").locator("button.knopf-text").click(); // aufgeklappte Liste mitprüfen
        await pruefeZustand("befund");
        for (const [sel, bild] of [[".ort-warnung", "befund-ort"], ['li.zeile[data-fund="exif:seriennummer-kamera"]', "befund-geraet"], ['li.zeile[data-fund="exif:einstellungen"]', "befund-einstellungen"]]) {
          await pg.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
          await pg.screenshot({ path: join(BILDER, `${bild}-${tag}.png`) });
        }
        await pg.click("#hauptaktion");
        await pg.waitForSelector("a[data-download]");
        await pruefeZustand("ergebnis");
        const v = await uu.csp();
        g.pruefe(`${tag}: keine CSP-Verstöße, keine Konsolenfehler, keine externen Anfragen`, !v.length && !uu.konsole.length && !uu.fehler.length && !uu.extern.length, [...v, ...uu.konsole, ...uu.fehler, ...uu.extern].join(" | "));
        await c.close();
      }
    }
  } finally {
    await browser.close();
    await server.schliessen();
  }
  return g;
}
