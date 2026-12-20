// Auftrag 08 im Werkzeug: Fußzeile am unteren Fensterrand, mitlaufende Kopfleiste und Knopf „Nach oben“
// (gemeinsames Modul src/gemeinsam/kopf), deckendes Aufklappmenü, Name auf dem Handy ohne Abschneiden,
// geplante Werkzeuge in neutralem Grau. Vorlage: dusberger-com/tests/feinheiten.test.mjs.
// Besonders hier: Die feste Aktionsleiste (data-kopf-unten) – der Knopf „Nach oben“ sitzt darüber, die Leiste
// (z-index 4) liegt nicht über der Kopfleiste (15), das Vollbild-Menü (20) über beidem.
// Langer Inhalt kommt aus frisch erzeugten Testdateien (tests/fixtures.mjs, ausgedachte Namen),
// nie aus einem Platzhalter in der Seite. Screenshots nach tests/.tmp/screenshots/a08-*.png
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { browserStarten, gruppe, TMP } from "./hilfen.mjs";
import { fixturesErzeugen } from "./fixtures.mjs";
import { serverStarten } from "./vercel-server.mjs";
import { kontrast } from "./oberflaeche.test.mjs";
import { baldApps } from "../src/gemeinsam/kopf/apps.ts";

const BILDER = join(TMP, "screenshots");

async function kontext(browser, basis, schema, opt = {}) {
  const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce", deviceScaleFactor: 1, ...opt });
  await ctx.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  if (schema === "hell") await ctx.addInitScript(() => { try { localStorage.setItem("farbschema", "hell"); } catch { /* about:blank */ } });
  const b = { extern: [], konsole: [], fehler: [] };
  ctx.on("request", (r) => { const url = r.url(); if (/^https?:/.test(url) && !url.startsWith(basis)) b.extern.push(url); });
  ctx.on("page", (p) => {
    p.on("console", (m) => { if (["error", "warning"].includes(m.type())) b.konsole.push(`${m.type()}: ${m.text()}`); });
    p.on("pageerror", (e) => b.fehler.push(e.message));
  });
  b.probleme = async (p) => [...(await p.evaluate(() => window.__csp ?? []).catch(() => [])), ...b.konsole, ...b.fehler, ...b.extern];
  return { ctx, b };
}

/** rgb(a)-Text → [r, g, b, a] */
const rgba = (s) => { const z = s.match(/[\d.]+/g).map(Number); return [z[0], z[1], z[2], z[3] ?? 1]; };
const hex = ([r, g, b]) => "#" + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
const grauNeutral = (s) => { const [r, g, b] = rgba(s); return Math.max(r, g, b) - Math.min(r, g, b) <= 6; };

/** Zwei Animationsbilder warten (Scroll-Ereignisse sind dann verarbeitet). */
const bilder = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function scrollen(p, y) {
  await p.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
  await bilder(p);
}
const kopfZustand = (p) => p.evaluate(() => {
  const k = document.querySelector(".dk-kopf"), r = k.getBoundingClientRect(), cs = getComputedStyle(k);
  const knopf = document.getElementById("nach-oben"), kr = knopf?.getBoundingClientRect();
  return { oben: r.top, unten: r.bottom, hg: cs.backgroundColor, linie: cs.boxShadow, position: cs.position, versteckt: k.classList.contains("dk-kopf--versteckt"),
    scrollY, vh: innerHeight, knopf: knopf && !knopf.hidden && getComputedStyle(knopf).display !== "none" ? { b: kr.width, h: kr.height, oben: kr.top, unten: kr.bottom, links: kr.left, rechts: kr.right } : null,
    leiste: (() => { const l = document.getElementById("aktionsleiste"), lr = l.getBoundingClientRect(); return l.hidden ? null : { oben: lr.top, unten: lr.bottom, attr: l.hasAttribute("data-kopf-unten") }; })(),
    // Was liegt in der Mitte des Knopfs ganz oben? (Knopf selbst = nichts verdeckt ihn, er verdeckt die Leiste nicht)
    mitteKnopf: knopf && !knopf.hidden ? document.elementFromPoint((kr.left + kr.right) / 2, (kr.top + kr.bottom) / 2)?.closest("#nach-oben, #aktionsleiste")?.id ?? null : null };
});

export async function ausfuehren() {
  const g = gruppe("Auftrag 08: Fußzeile, mitlaufende Kopfleiste, „Nach oben“, Menü deckend, Name, Bald-Grau");
  const f = await fixturesErzeugen();
  mkdirSync(BILDER, { recursive: true });
  const server = await serverStarten();
  const basis = server.url + "/";
  const browser = await browserStarten();
  // Langer Inhalt: alle 14 Testdateien (frisch erzeugt, ausgedachte Namen, drei davon nicht unterstützt),
  // danach „Alle bereinigen“ → Ergebnis
  const DATEIEN = [f.docx, f.dotx, f.xlsx, f.xlsm, f.pptx, f.potx, f.jpeg, f.jpegLeer, f.png, f.webp, f.pdf, f.doc, f.heic, f.txt];
  const befundLaden = async (p) => {
    await p.setInputFiles("#dateiwahl", DATEIEN);
    await p.waitForFunction((n) => document.querySelectorAll("li.karte").length === n && ![...document.querySelectorAll(".status")].some((s) => s.textContent.includes("geprüft")), DATEIEN.length, { timeout: 30000 });
    await p.evaluate(() => document.fonts.ready);
    await bilder(p);
  };
  const ergebnisLaden = async (p) => {
    await befundLaden(p);
    await p.click("#hauptaktion");
    await p.waitForSelector("a[data-download]");
    await bilder(p);
  };
  try {
    // ---------- 1. Aufklappmenü deckend ----------
    g.abschnitt("Aufklappmenü „Werkzeuge ▾“ vollständig deckend");
    for (const schema of ["dunkel", "hell"]) {
      const { ctx } = await kontext(browser, basis, schema, { viewport: { width: 1920, height: 950 } });
      const p = await ctx.newPage();
      await p.goto(basis);
      await p.click("#werkzeuge-knopf");
      const m = await p.evaluate(() => { const cs = getComputedStyle(document.getElementById("werkzeuge-menue")); return { hg: cs.backgroundColor, filter: cs.backdropFilter, deckkraft: cs.opacity }; });
      g.pruefe(`${schema}: Hintergrund des Aufklappmenüs mit Alpha = 1 (${m.hg})`, rgba(m.hg)[3] === 1 && m.deckkraft === "1", JSON.stringify(m));
      await ctx.close();
    }

    // ---------- 2. Fußzeile am unteren Fensterrand ----------
    g.abschnitt("Fußzeile: bei kurzem Inhalt am unteren Fensterrand, bei langem Inhalt am Seitenende");
    {
      const { ctx, b } = await kontext(browser, basis, "dunkel", { viewport: { width: 1920, height: 950 } });
      const p = await ctx.newPage();
      const fussMessen = () => p.evaluate(async () => {
        await document.fonts.ready;
        const fu = document.querySelector("footer").getBoundingClientRect(), doc = document.documentElement;
        return { fussUnten: Math.round(fu.bottom + scrollY), seite: doc.scrollHeight, vh: innerHeight, inhaltKurz: doc.scrollHeight <= innerHeight + 1 };
      });
      const kurz = [], lang = [];
      // 1920×950 und 390×844 wie im Auftrag; 1920×1440 als zusätzlicher sicherer Kurz-Fall
      for (const [w, h] of [[1920, 950], [390, 844], [1920, 1440]]) {
        await p.setViewportSize({ width: w, height: h });
        await p.goto(basis);
        const m = await fussMessen();
        (m.inhaltKurz ? kurz : lang).push(`leer ${w}×${h}`);
        g.pruefe(`ohne Dateien ${w}×${h}: Unterkante der Fußzeile ${m.fussUnten} = ${m.inhaltKurz ? "Fensterhöhe" : "Seitenende"} ${Math.max(m.vh, m.seite)}`,
          Math.abs(m.fussUnten - Math.max(m.vh, m.seite)) <= 1 && (m.inhaltKurz ? Math.abs(m.fussUnten - m.vh) <= 1 : m.fussUnten > m.vh), JSON.stringify(m));
        if (w === 1920 && h === 950) await p.screenshot({ path: join(BILDER, "a08-leer-1920x950.png") });
        if (w === 390) await p.screenshot({ path: join(BILDER, "a08-metadaten-390x844.png") });
        await ergebnisLaden(p);
        const e = await fussMessen();
        (e.inhaltKurz ? kurz : lang).push(`Ergebnis ${w}×${h}`);
        g.pruefe(`mit Ergebnis (${DATEIEN.length} Dateien) ${w}×${h}: Fußzeile unter dem Inhalt am Seitenende ${e.seite} (länger als das Fenster)`,
          !e.inhaltKurz && Math.abs(e.fussUnten - e.seite) <= 1 && e.fussUnten > e.vh, JSON.stringify(e));
      }
      g.pruefe("Mindestens ein echter Kurz- und ein echter Lang-Fall geprüft", kurz.length > 0 && lang.length > 0, `kurz: ${kurz.join(", ")} · lang: ${lang.join(", ")}`);
      const pr = await b.probleme(p);
      g.pruefe("Fußzeile: keine Konsolenfehler, CSP-Verstöße oder externen Anfragen", !pr.length, pr.join(" | "));
      await ctx.close();
    }

    // ---------- 3. Name auf dem Handy ----------
    g.abschnitt("Name in der Kopfleiste: unter 430 px nur „Dusberger“, nichts abgeschnitten, eine Zeile mit „Menü“");
    {
      const { ctx } = await kontext(browser, basis, "dunkel", { viewport: { width: 390, height: 844 } });
      const p = await ctx.newPage();
      await p.goto(basis);
      await p.evaluate(() => document.fonts.ready);
      for (const w of [320, 360, 390, 429, 430]) {
        await p.setViewportSize({ width: w, height: 844 });
        const m = await p.evaluate(() => {
          const name = document.querySelector(".dk-kopf .dk-marke__name"), zusatz = name.querySelector(".dk-marke__zusatz");
          const marke = document.querySelector(".dk-kopf .dk-marke").getBoundingClientRect(), knopf = document.getElementById("menue-knopf").getBoundingClientRect();
          const zr = zusatz.getBoundingClientRect(), cs = getComputedStyle(name), zs = getComputedStyle(zusatz);
          return { text: name.textContent, linkname: document.querySelector(".dk-kopf .dk-marke").textContent.replace(/\s+/g, " ").trim(), abgeschnitten: name.scrollWidth > name.clientWidth + 1,
            punkte: cs.textOverflow, zusatzSichtbar: zr.width > 2, zusatzAnzeige: zs.display, zusatzVis: zs.visibility,
            eineZeile: Math.abs((marke.top + marke.bottom) / 2 - (knopf.top + knopf.bottom) / 2) < 4 && marke.right <= knopf.left, rechts: knopf.right, vw: document.documentElement.clientWidth };
        });
        const zusatzSoll = w >= 430;
        g.pruefe(`${w} px: ${zusatzSoll ? "ganzer Name" : "nur „Dusberger“"} sichtbar, kein Abschneiden, keine Auslassungspunkte, eine Zeile mit „Menü“; Linkname „Dusberger · Werkzeuge“`,
          !m.abgeschnitten && m.punkte !== "ellipsis" && m.zusatzSichtbar === zusatzSoll && m.zusatzAnzeige !== "none" && m.zusatzVis !== "hidden" &&
            m.eineZeile && m.rechts <= m.vw && m.linkname === "Dusberger · Werkzeuge", JSON.stringify(m));
      }
      await ctx.close();
    }

    // ---------- 5. Geplante Werkzeuge neutral grau ----------
    g.abschnitt("Geplante Werkzeuge in den Menüs: neutrales Grau, kleiner als fertige, „Bald“ als Etikett, kein Link, kein Hover");
    const baldAnzahl = baldApps().length;
    for (const schema of ["dunkel", "hell"]) {
      const { ctx } = await kontext(browser, basis, schema, { viewport: { width: 1920, height: 950 } });
      const p = await ctx.newPage();
      for (const [art, breite, oeffnen, wurzel] of [["Aufklappmenü", 1920, "#werkzeuge-knopf", "#werkzeuge-menue"], ["Vollbild-Menü", 390, "#menue-knopf", "#vollmenue"]]) {
        await p.setViewportSize({ width: breite, height: 950 });
        await p.goto(basis);
        await p.evaluate(() => document.fonts.ready);
        await p.click(oeffnen);
        const m = await p.evaluate((wurzel) => {
          const w = document.querySelector(wurzel);
          const bald = [...w.querySelectorAll(".dk-menue__bald")].map((b) => {
            const cs = getComputedStyle(b), et = b.querySelector(".dk-menue__baldetikett");
            return { text: b.textContent, farbe: cs.color, schrift: parseFloat(cs.fontSize), gewicht: cs.fontWeight, links: b.querySelectorAll("a").length + (b.closest("a") ? 1 : 0),
              etikett: et?.textContent, etikettFarbe: et && getComputedStyle(et).color, etikettRahmen: et && getComputedStyle(et).borderTopStyle };
          });
          const live = [...w.querySelectorAll(".dk-menue__name")].map((n) => parseFloat(getComputedStyle(n).fontSize));
          return { bald, live, hg: getComputedStyle(w).backgroundColor };
        }, wurzel);
        const b0 = m.bald[0];
        g.pruefe(`${schema} ${art}: ${m.bald.length} geplante Einträge neutral grau (max − min ≤ 6), normales Gewicht, kleiner (${b0?.schrift} px) als fertige (${Math.min(...m.live)} px)`,
          m.bald.length === baldAnzahl && m.bald.every((b) => grauNeutral(b.farbe) && Number(b.gewicht) === 400 && b.schrift < Math.min(...m.live)), JSON.stringify(b0));
        g.pruefe(`${schema} ${art}: „Bald“ als kleines graues Etikett hinter dem Namen (statt „· Bald“), kein Pfeil, kein Link`,
          m.bald.every((b) => b.etikett === "Bald" && grauNeutral(b.etikettFarbe) && b.etikettRahmen === "solid" && !b.text.includes("·") && !b.text.includes("→") && b.links === 0), JSON.stringify(b0));
        g.pruefe(`${schema} ${art}: Hintergrund deckend, Kontrast der geplanten Einträge ≥ 4,5:1 auf ${m.hg}`,
          rgba(m.hg)[3] === 1 && m.bald.every((b) => kontrast(hex(rgba(b.farbe)), hex(rgba(m.hg))) >= 4.5), b0 ? kontrast(hex(rgba(b0.farbe)), hex(rgba(m.hg))).toFixed(2) : "");
        const eintrag = p.locator(`${wurzel} .dk-menue__bald`).first();
        const stil = (e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor, getComputedStyle(e).textDecorationLine, getComputedStyle(e).cursor].join();
        const vorher = await eintrag.evaluate(stil);
        await eintrag.hover();
        const nachher = await eintrag.evaluate(stil);
        g.pruefe(`${schema} ${art}: kein Hover-Effekt an geplanten Einträgen`, vorher === nachher, `${vorher} → ${nachher}`);
      }
      await ctx.close();
    }

    // ---------- 6. Mitlaufende Kopfleiste und „Nach oben“ ----------
    g.abschnitt("Mitlaufende Kopfleiste und Knopf „Nach oben“ über der Aktionsleiste (mit Ergebnis aus Testdateien)");
    for (const schema of ["dunkel", "hell"]) {
      for (const [w, h] of [[1920, 950], [390, 844]]) {
        const { ctx, b } = await kontext(browser, basis, schema, { viewport: { width: w, height: h } });
        const p = await ctx.newPage();
        await p.goto(basis);
        await p.evaluate(() => document.fonts.ready);
        const wo = `${w}×${h} ${schema}`;
        const start = await kopfZustand(p);
        g.pruefe(`${wo}: ganz oben sichtbar, mitlaufend (sticky), deckend, kein Knopf „Nach oben“`,
          start.oben === 0 && !start.versteckt && start.position === "sticky" && rgba(start.hg)[3] === 1 && start.knopf === null, JSON.stringify(start));
        await ergebnisLaden(p);
        // sticky wirkt nur, wenn kein Vorfahr overflow ≠ visible hat und kein Element darüber liegt
        const umfeld = await p.evaluate(() => {
          const k = document.querySelector(".dk-kopf"), vorfahren = [];
          for (let e = k.parentElement; e && e !== document.documentElement; e = e.parentElement) {
            const cs = getComputedStyle(e);
            if (cs.overflowX !== "visible" || cs.overflowY !== "visible") vorfahren.push(`${e.tagName} ${cs.overflowX}/${cs.overflowY}`);
          }
          const z = Number(getComputedStyle(k).zIndex);
          const hoeher = [...document.querySelectorAll("body *")].filter((e) => !e.closest(".dk-kopf, .dk-vollmenue, .dk-nach-oben, .springen") && getComputedStyle(e).position !== "static" && Number(getComputedStyle(e).zIndex) >= z)
            .map((e) => e.id || e.className);
          return { vorfahren, z, hoeher, eltern: k.parentElement.tagName };
        });
        g.pruefe(`${wo}: kein Vorfahr der Kopfleiste mit overflow ≠ visible, kein Seitenelement mit z-index ≥ ${umfeld.z} (außer Vollbild-Menü, Knopf, Sprung-Link)`,
          !umfeld.vorfahren.length && !umfeld.hoeher.length && umfeld.eltern === "BODY", JSON.stringify(umfeld));
        const inhaltLage = () => p.evaluate(() => Math.round(document.getElementById("haupt").getBoundingClientRect().top + scrollY));
        const lage0 = await inhaltLage();
        const hoehe = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        const mitte = Math.min(hoehe, Math.round(h * 1.6));
        if (mitte <= h + 150) { g.pruefe(`${wo}: Seite mit Ergebnis lang genug für den Test`, false, `scrollbar ${hoehe}`); await ctx.close(); continue; }
        await scrollen(p, Math.round(mitte / 2));
        await scrollen(p, mitte);
        const runter = await kopfZustand(p);
        g.pruefe(`${wo}: nach Herunterscrollen ausgeblendet (Unterkante ${Math.round(runter.unten)} ≤ 0)`, runter.versteckt && runter.unten <= 0.5, JSON.stringify(runter));
        g.pruefe(`${wo}: kein Layout-Sprung (Inhalt bleibt bei ${lage0} px)`, (await inhaltLage()) === lage0);
        g.pruefe(`${wo}: Knopf „Nach oben“ nach mehr als einer Fensterhöhe sichtbar, ≥ 44 × 44 px, mit Abstand zum Rand`,
          runter.knopf && runter.knopf.b >= 44 && runter.knopf.h >= 44 && runter.knopf.unten <= h - 12 && runter.knopf.rechts <= w - 12, JSON.stringify(runter.knopf));
        g.pruefe(`${wo}: Knopf über der Aktionsleiste (data-kopf-unten): Unterkante ${Math.round(runter.knopf?.unten)} ≤ Oberkante der Leiste ${Math.round(runter.leiste?.oben)}, nicht verdeckt`,
          runter.knopf && runter.leiste?.attr && runter.knopf.unten <= runter.leiste.oben + 0.5 && runter.mitteKnopf === "nach-oben", JSON.stringify([runter.knopf, runter.leiste, runter.mitteKnopf]));
        await scrollen(p, mitte - 5);
        const hoch = await kopfZustand(p);
        g.pruefe(`${wo}: nach 5 px Hochscrollen sofort oben sichtbar, deckend (${hoch.hg}), feine Trennlinie`,
          !hoch.versteckt && Math.abs(hoch.oben) < 0.5 && rgba(hoch.hg)[3] === 1 && hoch.linie !== "none", JSON.stringify(hoch));
        g.pruefe(`${wo}: nach dem Hochscrollen kein Layout-Sprung`, (await inhaltLage()) === lage0);
        g.pruefe(`${wo}: nach dem Hochscrollen Knopf weiter über der Aktionsleiste, Kopfleiste und Leiste überlappen nicht`,
          hoch.knopf && hoch.leiste && hoch.knopf.unten <= hoch.leiste.oben + 0.5 && hoch.unten <= hoch.leiste.oben && hoch.mitteKnopf === "nach-oben", JSON.stringify([hoch.knopf, hoch.leiste, hoch.unten]));
        if (w === 1920 && schema === "dunkel") {
          // Bild: Kopfleiste (nach Hochscrollen), Aktionsleiste und darüber der Knopf – ohne Fußzeile im Bild
          const fussOben = await p.evaluate(() => Math.round(document.querySelector("footer").getBoundingClientRect().top + scrollY));
          const ziel = Math.min(mitte, fussOben - h - 40);
          await scrollen(p, ziel + 200);
          await scrollen(p, ziel);
          const bild = await kopfZustand(p);
          g.pruefe("Bild 1920×950: Kopfleiste, Aktionsleiste und Knopf sichtbar, Fußzeile nicht im Bild",
            !bild.versteckt && bild.knopf && bild.leiste && bild.knopf.unten <= bild.leiste.oben && fussOben > ziel + h, JSON.stringify({ ziel, fussOben, knopf: bild.knopf, leiste: bild.leiste }));
          await p.screenshot({ path: join(BILDER, "a08-metadaten-1920x950-ergebnis.png") });
        }
        const k = await p.evaluate(() => {
          const knopf = document.getElementById("nach-oben"), cs = getComputedStyle(knopf);
          return { fg: cs.color, hg: cs.backgroundColor, seite: getComputedStyle(document.body).backgroundColor, name: knopf.getAttribute("aria-label") };
        });
        const kSymbol = kontrast(hex(rgba(k.fg)), hex(rgba(k.hg))), kFlaeche = kontrast(hex(rgba(k.hg)), hex(rgba(k.seite)));
        g.pruefe(`${wo}: Knopf „${k.name}“: Symbol ${kSymbol.toFixed(2)}:1, Fläche zur Seite ${kFlaeche.toFixed(2)}:1 (je ≥ 3:1)`,
          kSymbol >= 3 && kFlaeche >= 3 && k.name === "Nach oben", JSON.stringify(k));
        // Menü offen → Kopfleiste bleibt; Vollbild-Menü verdeckt den Knopf (Knopf nicht über dem Menü)
        if (w >= 1000) {
          await scrollen(p, mitte - 100);
          await p.click("#werkzeuge-knopf");
          await scrollen(p, mitte);
          const offen = await kopfZustand(p);
          g.pruefe(`${wo}: bei offenem Aufklappmenü bleibt die Kopfleiste beim Herunterscrollen sichtbar`, !offen.versteckt && Math.abs(offen.oben) < 0.5, JSON.stringify(offen));
          await p.keyboard.press("Escape");
        } else {
          await scrollen(p, mitte - 100);
          await p.click("#menue-knopf");
          const voll = await p.evaluate(() => {
            const k = document.getElementById("nach-oben");
            return { menue: !document.getElementById("vollmenue").hidden, knopfAnzeige: getComputedStyle(k).display, oben: (document.elementFromPoint(innerWidth - 40, innerHeight - 40)?.closest("#vollmenue") ?? null) !== null };
          });
          g.pruefe(`${wo}: bei offenem Vollbild-Menü kein Knopf „Nach oben“ darüber`, voll.menue && voll.knopfAnzeige === "none" && voll.oben, JSON.stringify(voll));
          await p.keyboard.press("Escape");
          await bilder(p);
        }
        // Fokus im Kopf → sichtbar
        await p.evaluate(() => document.activeElement?.blur());
        await scrollen(p, mitte - 100);
        await scrollen(p, mitte);
        const weg = await kopfZustand(p);
        await p.focus(".dk-kopf .dk-marke");
        await bilder(p);
        const fokus = await kopfZustand(p);
        g.pruefe(`${wo}: ausgeblendete Kopfleiste erscheint, sobald ein Element darin den Fokus hat`, weg.versteckt && !fokus.versteckt && Math.abs(fokus.oben) < 0.5, JSON.stringify([weg.versteckt, fokus]));
        // Knopf: nach oben, Fokus am Seitenanfang
        await p.evaluate(() => document.activeElement?.blur());
        await scrollen(p, mitte - 100);
        await scrollen(p, mitte);
        await p.click("#nach-oben");
        await p.waitForFunction(() => scrollY === 0, null, { timeout: 3000 }).catch(() => {});
        await bilder(p);
        const ende = await p.evaluate(() => ({ y: scrollY, fokus: document.activeElement?.className ?? "", knopf: !document.getElementById("nach-oben").hidden }));
        g.pruefe(`${wo}: „Nach oben“ scrollt an den Anfang und setzt den Fokus auf den Logo-Link; Knopf verschwindet wieder`,
          ende.y === 0 && ende.fokus.includes("dk-marke") && !ende.knopf, JSON.stringify(ende));
        // Seitenende: Knopf verdeckt keine Bedienelemente (Fußzeile, Aktionsleiste)
        await scrollen(p, hoehe);
        const unten = await p.evaluate(() => {
          const k = document.getElementById("nach-oben").getBoundingClientRect();
          const treffer = [...document.querySelectorAll("a[href], button, summary, input")].filter((e) => e.id !== "nach-oben" && !e.closest(".dk-kopf, .dk-vollmenue")).filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.left < k.right && k.left < r.right && r.top < k.bottom && k.top < r.bottom;
          }).map((e) => e.textContent.trim().slice(0, 30));
          return { treffer, sichtbar: !document.getElementById("nach-oben").hidden };
        });
        g.pruefe(`${wo}: am Seitenende verdeckt der Knopf keine Links oder Knöpfe`, unten.sichtbar && !unten.treffer.length, JSON.stringify(unten));
        const pr = await b.probleme(p);
        g.pruefe(`${wo}: keine Konsolenfehler, CSP-Verstöße oder externen Anfragen`, !pr.length, pr.join(" | "));
        await ctx.close();
      }
    }
    g.abschnitt("Aktionsleiste: Stapelreihenfolge zu Kopfleiste, Knopf und Vollbild-Menü");
    {
      const { ctx, b } = await kontext(browser, basis, "dunkel", { viewport: { width: 1280, height: 900 } });
      const p = await ctx.newPage();
      await p.goto(basis);
      await befundLaden(p);
      const z = await p.evaluate(() => {
        const zi = (s) => getComputedStyle(document.querySelector(s)).zIndex;
        return { leiste: zi("#aktionsleiste"), kopf: zi(".dk-kopf"), knopf: zi("#nach-oben"), vollmenue: zi("#vollmenue"), attr: document.getElementById("aktionsleiste").hasAttribute("data-kopf-unten") };
      });
      g.pruefe(`z-index: Aktionsleiste ${z.leiste} < Knopf ${z.knopf} < Kopfleiste ${z.kopf} < Vollbild-Menü ${z.vollmenue}; Leiste trägt data-kopf-unten`,
        z.attr && Number(z.leiste) === 4 && Number(z.leiste) < Number(z.knopf) && Number(z.knopf) < Number(z.kopf) && Number(z.kopf) < Number(z.vollmenue), JSON.stringify(z));
      // Sehr niedriges Fenster: Kopfleiste und Aktionsleiste überschneiden sich – die Kopfleiste liegt oben
      await p.setViewportSize({ width: 1280, height: 160 });
      await bilder(p);
      const eng = await p.evaluate(() => {
        const k = document.querySelector(".dk-kopf").getBoundingClientRect(), l = document.getElementById("aktionsleiste").getBoundingClientRect();
        const y = (Math.max(k.top, l.top) + Math.min(k.bottom, l.bottom)) / 2;
        const oben = document.elementFromPoint(innerWidth / 2, y);
        return { kopfUnten: k.bottom, leisteOben: l.top, y, kopfOben: !!oben?.closest(".dk-kopf"), leisteOben2: !!oben?.closest("#aktionsleiste") };
      });
      g.pruefe("Fenster 1280×160: wo sich Kopfleiste und Aktionsleiste überschneiden, liegt die Kopfleiste oben",
        eng.kopfUnten > eng.leisteOben && eng.kopfOben && !eng.leisteOben2, JSON.stringify(eng));
      // Vollbild-Menü (390 px) über Aktionsleiste und Knopf
      await p.setViewportSize({ width: 390, height: 844 });
      await scrollen(p, 1200);
      await scrollen(p, 1100);
      const vorher = await kopfZustand(p);
      await p.click("#menue-knopf");
      const voll = await p.evaluate(() => {
        const unten = document.elementFromPoint(innerWidth / 2, innerHeight - 10), rechts = document.elementFromPoint(innerWidth - 40, innerHeight - 100);
        return { offen: !document.getElementById("vollmenue").hidden, untenMenue: !!unten?.closest("#vollmenue"), rechtsMenue: !!rechts?.closest("#vollmenue"),
          knopf: getComputedStyle(document.getElementById("nach-oben")).display };
      });
      g.pruefe("390×844: Vollbild-Menü liegt über Aktionsleiste und Knopf (Knopf ausgeblendet)",
        vorher.knopf && vorher.leiste && voll.offen && voll.untenMenue && voll.rechtsMenue && voll.knopf === "none", JSON.stringify({ vorher: [vorher.knopf, vorher.leiste], voll }));
      await p.keyboard.press("Escape");
      await bilder(p);
      // Wechsel Befund → Ergebnis: Die Leiste wird anders hoch; der Knopf sitzt danach über der neuen Leiste
      await scrollen(p, 1200);
      await p.click("#hauptaktion");
      await p.waitForSelector("a[data-download]");
      await bilder(p);
        await scrollen(p, 1300);
      await scrollen(p, 1200);
      const nach = await kopfZustand(p);
      g.pruefe(`390×844: nach „Alle bereinigen“ (Leiste ${Math.round(vorher.leiste.unten - vorher.leiste.oben)} → ${Math.round(nach.leiste?.unten - nach.leiste?.oben)} px hoch) Knopf über der neuen Leiste`,
        nach.knopf && nach.leiste && nach.knopf.unten <= nach.leiste.oben + 0.5 && nach.mitteKnopf === "nach-oben", JSON.stringify([nach.scrollY, nach.knopf, nach.leiste]));
      const pr = await b.probleme(p);
      g.pruefe("Aktionsleiste: keine Konsolenfehler, CSP-Verstöße oder externen Anfragen", !pr.length, pr.join(" | "));
      await ctx.close();
    }
    {
      // Schwellwert: genau eine Fensterhöhe → noch kein Knopf, ein Pixel mehr → Knopf
      const { ctx } = await kontext(browser, basis, "dunkel", { viewport: { width: 1280, height: 800 } });
      const p = await ctx.newPage();
      await p.goto(basis);
      await ergebnisLaden(p);
      await scrollen(p, 800);
      const a = (await kopfZustand(p)).knopf;
      await scrollen(p, 801);
      const z = await kopfZustand(p);
      g.pruefe("Knopf „Nach oben“: bei genau einer Fensterhöhe Scrollweg noch nicht, darüber sichtbar", a === null && z.knopf !== null && z.scrollY === 801, JSON.stringify([a, z.knopf, z.scrollY]));
      await scrollen(p, 400);
      g.pruefe("Knopf „Nach oben“: verschwindet unterhalb des Schwellwerts wieder", (await kopfZustand(p)).knopf === null);
      const t = await p.evaluate(() => getComputedStyle(document.querySelector(".dk-kopf")).transitionDuration);
      g.pruefe("prefers-reduced-motion: reduce → Kopfleiste ohne Gleit-Animation", /^0s(, 0s)*$/.test(t), t);
      await ctx.close();
    }
    {
      const { ctx } = await kontext(browser, basis, "dunkel", { viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" });
      const p = await ctx.newPage();
      await p.goto(basis);
      const t = await p.evaluate(() => getComputedStyle(document.querySelector(".dk-kopf")).transitionDuration);
      g.pruefe("Mit Bewegung: Kopfleiste gleitet (Übergang > 0 s)", !/^0s(, 0s)*$/.test(t), t);
      await ctx.close();
    }
    {
      const { ctx } = await kontext(browser, basis, "dunkel", { viewport: { width: 1280, height: 500 }, javaScriptEnabled: false });
      const p = await ctx.newPage();
      await p.goto(basis);
      await p.evaluate(() => window.scrollTo(0, 2000));
      const m = await p.evaluate(() => ({ position: getComputedStyle(document.querySelector(".dk-kopf")).position, knopf: getComputedStyle(document.getElementById("nach-oben")).display,
        oben: document.querySelector(".dk-kopf").getBoundingClientRect().top, y: scrollY }));
      g.pruefe("Ohne JavaScript: Kopfleiste normal oben (nicht fixiert, scrollt mit weg), kein Knopf „Nach oben“",
        !["fixed", "sticky"].includes(m.position) && m.y > 100 && m.oben < -50 && m.knopf === "none", JSON.stringify(m));
      await ctx.close();
    }
  } finally {
    await browser.close();
    await server.schliessen();
  }
  return g;
}
