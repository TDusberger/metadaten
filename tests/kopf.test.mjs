// Gemeinsame Kopfleiste (src/gemeinsam/kopf, Kopie aus dusberger-com – nicht von Hand ändern):
//  - Prüfsumme der Kopie (PRUEFSUMME.txt) und Gegenprobe mit einer geänderten Kopie
//  - Kopfleiste ab 1000 px: Logo, „Werkzeuge ▾“ mit Aufklappmenü aller Kategorien, dieses Werkzeug
//    als aktuell markiert, „Über mich“/„Kontakt“ als Links auf www.dusberger.com, keine Sprachwahl,
//    Escape und Klick außerhalb schließen
//  - unter 1000 px nur Logo und „Menü“; Vollbild-Menü mit Hell/Dunkel, Fokusfalle, Escape
//  - keine CSP-Verstöße, keine externen Anfragen (Links auf dusberger.com werden nur verlinkt)
// Vorbild: dusberger-com/tests/startseite.test.mjs.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { browserStarten, gruppe, PROJEKT, tmpOrdner } from "./hilfen.mjs";
import { serverStarten } from "./vercel-server.mjs";
import { pruefsummePruefen } from "../src/gemeinsam/kopf/pruefsumme.mjs";
import { KATEGORIEN, liveApps } from "../src/gemeinsam/kopf/apps.ts";

const APP_ID = "metadaten";
const APP_URL = "https://metadaten.dusberger.com";
const START = "https://www.dusberger.com/";
const KOPF = join(PROJEKT, "src", "gemeinsam", "kopf");

async function ueberwachterKontext(browser, basis, optionen) {
  const ctx = await browser.newContext(optionen);
  await ctx.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const b = { extern: [], konsole: [], fehler: [] };
  ctx.on("request", (r) => { const url = r.url(); if (/^https?:/.test(url) && !url.startsWith(basis)) b.extern.push(url); });
  ctx.on("page", (p) => {
    p.on("console", (m) => { if (["error", "warning"].includes(m.type())) b.konsole.push(`${m.type()}: ${m.text()}`); });
    p.on("pageerror", (e) => b.fehler.push(e.message));
  });
  b.probleme = async (p) => [...(await p.evaluate(() => window.__csp ?? []).catch(() => [])), ...b.konsole, ...b.fehler, ...b.extern];
  return { ctx, b };
}

export async function ausfuehren() {
  const g = gruppe("Gemeinsame Kopfleiste (src/gemeinsam/kopf)");

  // ---------- Prüfsumme der Kopie ----------
  g.abschnitt("Prüfsumme der Kopie");
  const abw = pruefsummePruefen(KOPF);
  g.pruefe("src/gemeinsam/kopf passt zu PRUEFSUMME.txt (Kopie unverändert)", !abw.length, abw.join(", "));
  {
    const kopie = tmpOrdner("kopf-kopie");
    cpSync(KOPF, kopie, { recursive: true });
    writeFileSync(join(kopie, "kopf.css"), readFileSync(join(kopie, "kopf.css"), "utf8") + "\n/* geändert */\n");
    const f = pruefsummePruefen(kopie);
    g.pruefe("Gegenprobe: eine geänderte Datei fällt auf", f.includes("kopf.css geändert") && f.includes("Gesamt-Prüfsumme weicht ab"), f.join(", "));
  }
  const fs = readFileSync(join(PROJEKT, "public", "farbschema.js"), "utf8").replace(/\r\n/g, "\n");
  g.pruefe("public/farbschema.js ist die Datei aus dem Modul (byte-gleich bis auf Zeilenenden)", fs === readFileSync(join(KOPF, "farbschema.js"), "utf8").replace(/\r\n/g, "\n"));

  const server = await serverStarten();
  const basis = server.url + "/";
  const browser = await browserStarten();
  try {
    // ---------- Kopfleiste ab 1000 px ----------
    g.abschnitt("Kopfleiste und Aufklappmenü „Werkzeuge ▾“ (1280 px)");
    const { ctx, b } = await ueberwachterKontext(browser, basis, { viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(basis);
    const k = await p.evaluate(() => {
      const kopf = document.querySelector("header.dk-kopf");
      const sichtbar = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
      const marke = kopf.querySelector(".dk-marke");
      return {
        vorHeader: document.body.firstElementChild?.className,
        marke: marke.textContent.replace(/\s+/g, " ").trim(), markeHref: marke.getAttribute("href"),
        logo: !!marke.querySelector("svg circle") && !!marke.querySelector("svg path"),
        nav: [...kopf.querySelectorAll(".dk-kopf__nav > a, .dk-kopf__nav > button")].filter(sichtbar).map((e) => [e.textContent.trim(), e.getAttribute("href")]),
        sprache: document.querySelectorAll(".dk-sprachwahl, .dk-vollmenue__sprache, [hreflang]").length,
        schalter: [...kopf.querySelectorAll("[data-farbschema-wahl]")].filter(sichtbar).map((e) => e.getAttribute("aria-label")),
        menueKnopf: sichtbar(document.getElementById("menue-knopf")),
        h1: document.querySelector("main h1")?.textContent.trim(),
      };
    });
    g.pruefe("Sprung-Link vor der Kopfleiste; Logo „Schlüsselloch“ mit „Dusberger · Werkzeuge“, Link auf https://www.dusberger.com/",
      k.vorHeader === "springen" && k.marke === "Dusberger · Werkzeuge" && k.markeHref === START && k.logo, JSON.stringify(k));
    g.pruefe("Navigation: „Werkzeuge“ (Knopf), „Über mich“ → https://www.dusberger.com/#ueber, „Kontakt“ → …/#kontakt; Hell/Dunkel; kein „Menü“-Knopf",
      JSON.stringify(k.nav) === JSON.stringify([["Werkzeuge", null], ["Über mich", START + "#ueber"], ["Kontakt", START + "#kontakt"]]) &&
        JSON.stringify(k.schalter) === JSON.stringify(["Dunkel", "Hell"]) && !k.menueKnopf, JSON.stringify(k));
    g.pruefe("Keine Sprachwahl (Werkzeuge sind nur deutsch); Werkzeugname als Überschrift im Inhalt", k.sprache === 0 && !!k.h1, JSON.stringify(k));

    const auf = () => p.evaluate(() => ({ expanded: document.getElementById("werkzeuge-knopf").getAttribute("aria-expanded"), hidden: document.getElementById("werkzeuge-menue").hidden,
      fokus: document.activeElement?.id || document.activeElement?.textContent?.trim().slice(0, 30) }));
    let z = await auf();
    g.pruefe("Anfangs zu: aria-expanded=false, Menü verborgen", z.expanded === "false" && z.hidden, JSON.stringify(z));
    await p.click("#werkzeuge-knopf");
    z = await auf();
    const menue = await p.evaluate(() => {
      const m = document.getElementById("werkzeuge-menue");
      const r = m.getBoundingClientRect();
      return {
        kategorien: [...m.querySelectorAll(".dk-menue__kategoriename")].map((e) => e.textContent.trim()),
        links: [...m.querySelectorAll("a.dk-menue__link")].map((a) => a.getAttribute("href")),
        aktuell: [...m.querySelectorAll('[aria-current="page"]')].map((a) => [a.getAttribute("href"), a.querySelector(".dk-menue__aktuell")?.textContent]),
        sichtbar: r.width > 0 && r.height > 0 && r.top >= 0,
      };
    });
    g.pruefe("Klick auf „Werkzeuge“ öffnet das Aufklappmenü mit allen 6 Kategorien", z.expanded === "true" && !z.hidden && menue.sichtbar &&
      JSON.stringify(menue.kategorien) === JSON.stringify(KATEGORIEN.map((x) => x.name.de)), JSON.stringify({ z, menue }));
    g.pruefe("Im Menü alle fertigen Werkzeuge verlinkt", JSON.stringify([...menue.links].sort()) === JSON.stringify(liveApps().map((a) => a.url).sort()), JSON.stringify(menue.links));
    g.pruefe(`Dieses Werkzeug (${APP_ID}) ist als aktuell markiert (aria-current="page", Etikett „geöffnet“)`,
      JSON.stringify(menue.aktuell) === JSON.stringify([[APP_URL, "geöffnet"]]), JSON.stringify(menue.aktuell));
    await p.keyboard.press("Escape");
    z = await auf();
    g.pruefe("Escape schließt und gibt den Fokus an den Knopf zurück", z.expanded === "false" && z.hidden && z.fokus === "werkzeuge-knopf", JSON.stringify(z));
    await p.focus("#werkzeuge-knopf");
    await p.keyboard.press("Enter");
    await p.keyboard.press("Tab");
    const ersterLink = await p.evaluate(() => (document.activeElement?.closest("#werkzeuge-menue") ? document.activeElement.getAttribute("href") : null));
    g.pruefe("Tastatur: Enter öffnet, Tab führt in das Menü", ersterLink === liveApps()[0].url, String(ersterLink));
    await p.mouse.click(5, 880);
    z = await auf();
    g.pruefe("Klick außerhalb schließt das Menü", z.expanded === "false" && z.hidden, JSON.stringify(z));

    // ---------- Unter 1000 px ----------
    g.abschnitt("Unter 1000 px: nur Logo und „Menü“, Vollbild-Menü");
    for (const breite of [999, 600, 390]) {
      await p.setViewportSize({ width: breite, height: 844 });
      const r = await p.evaluate(() => {
        const sichtbar = [...document.querySelectorAll(".dk-kopf__innen > *")].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== "none");
        return { sichtbar: sichtbar.map((e) => e.id || e.className.split(" ")[0]), mitten: sichtbar.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)),
          hoehe: document.getElementById("menue-knopf").getBoundingClientRect().height, ueberlauf: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      g.pruefe(`${breite} px: Kopfleiste nur Logo und „Menü“ in einer Zeile, Knopf ≥ 44 px, kein waagerechter Überlauf`,
        JSON.stringify(r.sichtbar) === JSON.stringify(["dk-marke", "menue-knopf"]) && Math.abs(r.mitten[0] - r.mitten[1]) < 4 && r.hoehe >= 44 && r.ueberlauf <= 0, JSON.stringify(r));
    }
    const v = () => p.evaluate(() => ({ expanded: document.getElementById("menue-knopf").getAttribute("aria-expanded"), hidden: document.getElementById("vollmenue").hidden,
      fokus: document.activeElement?.id || document.activeElement?.textContent?.trim().slice(0, 30), scroll: getComputedStyle(document.documentElement).overflow }));
    await p.focus("#menue-knopf");
    await p.keyboard.press("Enter");
    let m = await v();
    const dialog = await p.$eval("#vollmenue", (d) => ({ rolle: d.getAttribute("role"), modal: d.getAttribute("aria-modal"),
      voll: Math.round(d.getBoundingClientRect().width) === innerWidth && Math.round(d.getBoundingClientRect().height) === innerHeight,
      haupt: [...d.querySelectorAll(".dk-vollmenue__haupt a")].map((a) => [a.textContent, a.getAttribute("href")]),
      kategorien: d.querySelectorAll(".dk-menue__kategorie").length,
      aktuell: [...d.querySelectorAll('[aria-current="page"]')].map((a) => a.getAttribute("href")),
      schema: [...d.querySelectorAll("[data-farbschema-wahl]")].filter((x) => x.getClientRects().length).map((x) => x.dataset.farbschemaWahl),
      sprache: d.querySelectorAll(".dk-vollmenue__sprache").length }));
    g.pruefe("„Menü“ öffnet das Vollbild-Menü (role=dialog, aria-modal), Fokus auf „Schließen“, Seite scrollt nicht mit",
      m.expanded === "true" && !m.hidden && m.fokus === "Schließen" && m.scroll === "hidden" && dialog.rolle === "dialog" && dialog.modal === "true" && dialog.voll, JSON.stringify({ m, dialog }));
    g.pruefe("Vollbild-Menü: Start, Werkzeuge, Über mich, Kontakt auf www.dusberger.com, 6 Kategorien, dieses Werkzeug aktuell, Hell/Dunkel, keine Sprachwahl",
      JSON.stringify(dialog.haupt) === JSON.stringify([["Start", START], ["Werkzeuge", START + "#werkzeuge"], ["Über mich", START + "#ueber"], ["Kontakt", START + "#kontakt"]]) &&
        dialog.kategorien === 6 && JSON.stringify(dialog.aktuell) === JSON.stringify([APP_URL]) && JSON.stringify(dialog.schema) === JSON.stringify(["dunkel", "hell"]) && dialog.sprache === 0,
      JSON.stringify(dialog));
    await p.click('#vollmenue [data-farbschema-wahl="hell"]');
    const imMenue = await p.evaluate(() => [document.documentElement.dataset.farbschema, localStorage.getItem("farbschema"), document.querySelector('#vollmenue [data-farbschema-wahl="hell"]').getAttribute("aria-pressed")]);
    g.pruefe("Hell/Dunkel im Vollbild-Menü schaltet und speichert", JSON.stringify(imMenue) === JSON.stringify(["hell", "hell", "true"]), JSON.stringify(imMenue));
    await p.click('#vollmenue [data-farbschema-wahl="dunkel"]');
    await p.evaluate(() => localStorage.removeItem("farbschema"));
    await p.focus("#vollmenue [data-menue-zu]");
    const folge = [];
    for (let i = 0; i < 40; i++) { await p.keyboard.press("Tab"); folge.push(await p.evaluate(() => !!document.activeElement?.closest("#vollmenue"))); }
    g.pruefe("Fokus bleibt beim Tabben im Menü (Fokusfalle, 40 × Tab)", folge.every(Boolean));
    await p.keyboard.press("Escape");
    m = await v();
    g.pruefe("Escape schließt, Fokus zurück auf „Menü“, Seite scrollt wieder", m.expanded === "false" && m.hidden && m.fokus === "menue-knopf" && m.scroll !== "hidden", JSON.stringify(m));

    // ---------- Sicherheit ----------
    g.abschnitt("Sicherheit");
    const probleme = await b.probleme(p);
    g.pruefe("Keine CSP-Verstöße, Konsolenfehler oder externen Anfragen (Links auf dusberger.com werden nicht geladen)", !probleme.length, probleme.join(" | "));
    g.pruefe("Server sah nur GET auf /, /farbschema.js, /assets/… und /favicon.svg",
      server.protokoll.every((a) => a.methode === "GET" && a.status === 200 && (a.pfad === "/" || a.pfad === "/farbschema.js" || a.pfad.startsWith("/assets/") || a.pfad === "/favicon.svg")),
      JSON.stringify(server.protokoll.filter((a) => a.status !== 200)));
    await ctx.close();
  } finally {
    await browser.close();
    await server.schliessen();
  }
  return g;
}
