// Oberfläche: ein Fenster mit drei Zuständen – leer, Befund, Ergebnis.
// Alles läuft lokal; Dateien werden nur gelesen, Ergebnisse als Blob-Download angeboten.
import "./style.css";
import { kopfStarten } from "./gemeinsam/kopf/kopf-verhalten.ts";
import { zipSync } from "fflate";
import { bereinigterName, erkennen } from "./formate/index.ts";
import { ART_ICON, GRUPPEN_ICON, icon } from "./icons.ts";
import { angabeKurz, ERSATZ_AUTOR, FELD_NAMEN, GRUPPEN, NichtUnterstuetzt } from "./modell.ts";
import type { Auswahl, Befund, Entscheidung, Feld, FormatModul, Fund, Gruppe } from "./modell.ts";
import { zusammenfassen, zusammenfassungText, type Zusammenfassung } from "./zusammenfassung.ts";

type Status = "pruefe" | "bereit" | "nicht" | "fehler";

interface Ergebnis {
  bytes: Uint8Array;
  name: string;
  url: string;
  zus: Zusammenfassung;
}

interface Eintrag {
  id: number;
  datei: File;
  status: Status;
  meldung: string;
  modul?: FormatModul;
  bytes?: Uint8Array;
  befund?: Befund;
  auswahl: Auswahl;
  offen: boolean;
  ergebnis?: Ergebnis;
  ergebnisFehler?: string;
  /** Kurze Bestätigung nach „Für alle Dateien übernehmen“ (je Fund-ID). */
  bestaetigt: Record<string, string>;
  /** Fund-IDs, deren vollständige Angabenliste aufgeklappt ist. */
  ausgeklappt: Set<string>;
}

/** So viele Einzelangaben zeigt die Übersicht einer Zeile, der Rest steht hinter „+ N weitere“. */
const KURZLISTE = 6;

/** Ab dieser Anzahl Dateien sind die Karten zunächst zugeklappt. */
const VIELE = 4;
const MAX_GROESSE = 500 * 1024 * 1024;

let eintraege: Eintrag[] = [];
let phase: "leer" | "befund" | "ergebnis" = "leer";
let laeuft = false;
let naechsteId = 1;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  leer: $("leer"), arbeit: $("arbeit"), ablage: $("ablage"), dateiwahl: $<HTMLInputElement>("dateiwahl"),
  auswaehlen: $("auswaehlen"), titel: $("arbeit-titel"), chips: $("chips"), hinweis: $("hinweis-inhalt"), karten: $("karten"),
  weitere: $("weitere"), zurueck: $("zurueck"), neu: $("neu"), leiste: $("aktionsleiste"), leistentext: $("leistentext"),
  haupt: $<HTMLButtonElement>("hauptaktion"), ansage: $("ansage"),
};

// ---------- kleine DOM-Hilfe (ohne innerHTML für Nutzerdaten) ----------

type Kinder = (Node | string | null | undefined | false)[];
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...kinder: Kinder): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === "class") e.className = String(v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kinder) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
/** Symbol (fest einkodiertes SVG aus icons.ts, keine Nutzerdaten). */
function sym(name: Parameters<typeof icon>[0], klasse = "icon"): Node {
  const t = document.createElement("template");
  t.innerHTML = icon(name, klasse);
  return t.content.firstChild!;
}

function ansagen(text: string) {
  el.ansage.textContent = "";
  window.setTimeout(() => (el.ansage.textContent = text), 50);
}

function groesse(n: number): string {
  if (n < 1024) return `${n} Byte`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024).toLocaleString("de-DE")} KB`;
  return `${(n / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}

const plural = (n: number, ein: string, mehr: string) => `${n.toLocaleString("de-DE")} ${n === 1 ? ein : mehr}`;

// ---------- Dateien aufnehmen ----------

async function hinzufuegen(dateien: FileList | File[]) {
  const liste = [...dateien];
  if (!liste.length) return;
  const neu: Eintrag[] = liste.map((datei) => ({
    id: naechsteId++, datei, status: "pruefe", meldung: "", auswahl: { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: false }, offen: false, bestaetigt: {}, ausgeklappt: new Set(),
  }));
  if (phase === "ergebnis") zurUeberarbeitung();
  eintraege.push(...neu);
  phase = "befund";
  zeigen();
  for (const e of neu) await pruefen(e);
  // Wenige Dateien: Karten mit Fundstellen aufgeklappt. Viele Dateien: alle zugeklappt, oben die Zusammenfassung.
  if (eintraege.length >= VIELE) for (const e of eintraege) e.offen = false;
  else for (const e of neu) e.offen = e.status === "bereit" && !!e.befund?.funde.length;
  zeigen();
  const mit = eintraege.filter((e) => e.befund?.funde.length).length;
  ansagen(`${plural(eintraege.length, "Datei", "Dateien")} geprüft, ${mit} mit Metadaten.`);
}

async function pruefen(e: Eintrag) {
  try {
    if (e.datei.size > MAX_GROESSE) throw new NichtUnterstuetzt(`Datei zu groß (mehr als ${groesse(MAX_GROESSE)}).`);
    const bytes = new Uint8Array(await e.datei.arrayBuffer());
    const erkannt = erkennen(e.datei.name, bytes);
    if ("nicht" in erkannt) {
      e.status = "nicht";
      e.meldung = erkannt.nicht;
      return;
    }
    e.modul = erkannt.modul;
    e.bytes = bytes;
    e.befund = await erkannt.modul.analysieren(bytes);
    e.status = "bereit";
  } catch (err) {
    e.status = err instanceof NichtUnterstuetzt ? "nicht" : "fehler";
    e.meldung = err instanceof NichtUnterstuetzt ? err.message : "Die Datei konnte nicht gelesen werden. Sie ist möglicherweise beschädigt.";
    if (!(err instanceof NichtUnterstuetzt)) console.warn(err);
  } finally {
    karteAktualisieren(e);
  }
}

// ---------- Auswahl ----------

function entscheidungVon(e: Eintrag, f: Fund): Entscheidung {
  return e.auswahl.entscheidungen[f.id] ?? { art: "entfernen" };
}

/** Auswahl für die Bereinigung: leeres „Ändern“ gilt als „Entfernen“. */
function auswahlFuerBereinigung(a: Auswahl): Auswahl {
  const ent: Record<string, Entscheidung> = {};
  for (const [id, d] of Object.entries(a.entscheidungen)) ent[id] = d.art === "aendern" && !d.wert.trim() ? { art: "entfernen" } : d.art === "aendern" ? { art: "aendern", wert: d.wert.trim() } : d;
  const gesetzt: Auswahl["gesetzt"] = {};
  for (const [k, v] of Object.entries(a.gesetzt) as [Feld, string][]) if (v.trim()) gesetzt[k] = v.trim();
  return { entscheidungen: ent, gesetzt, kommentareEntfernen: a.kommentareEntfernen };
}

/** „Für alle Dateien übernehmen“: gleiches Feld in allen Dateien, die es haben oder haben können. */
function fuerAlle(quelle: Eintrag, feld: Feld, wert: string): number {
  let n = 0;
  for (const e of eintraege) {
    if (e === quelle || e.status !== "bereit" || !e.befund) continue;
    const f = e.befund.funde.find((x) => x.feld === feld);
    if (f) e.auswahl.entscheidungen[f.id] = { art: "aendern", wert };
    else if (e.befund.setzbar.includes(feld)) e.auswahl.gesetzt[feld] = wert;
    else continue;
    n++;
    karteAktualisieren(e);
  }
  return n;
}

// ---------- Darstellung ----------

function zeigen() {
  el.leer.hidden = phase !== "leer";
  el.arbeit.hidden = phase === "leer";
  el.leiste.hidden = phase === "leer";
  document.body.classList.toggle("mit-leiste", phase !== "leer");
  el.weitere.hidden = phase !== "befund";
  el.zurueck.hidden = phase !== "ergebnis";
  el.hinweis.hidden = phase !== "befund";
  uebersichtZeigen();
  el.karten.replaceChildren(...eintraege.map(karte));
  leisteZeigen();
}

function uebersichtZeigen() {
  const n = eintraege.length;
  const bereit = eintraege.filter((e) => e.status === "bereit");
  const chips: HTMLElement[] = [];
  const chip = (text: string, klasse = "", ic?: Parameters<typeof icon>[0]) => chips.push(h("li", { class: `chip ${klasse}`.trim() }, ic ? sym(ic) : null, text));
  if (phase === "ergebnis") {
    const ok = eintraege.filter((e) => e.ergebnis).length;
    el.titel.textContent = `${plural(ok, "Datei", "Dateien")} bereinigt`;
    const probleme = eintraege.filter((e) => e.ergebnis?.zus.probleme.length || e.ergebnisFehler).length;
    chip(`${plural(ok, "Datei", "Dateien")} bereit zum Herunterladen`, "chip--ok", "haken");
    if (probleme) chip(`${plural(probleme, "Datei", "Dateien")} bitte prüfen`, "chip--warn", "warnung");
  } else {
    const pruefe = eintraege.filter((e) => e.status === "pruefe").length;
    const mit = bereit.filter((e) => e.befund!.funde.length).length;
    el.titel.textContent = pruefe ? `${plural(n, "Datei", "Dateien")} – wird geprüft …` : `${plural(n, "Datei", "Dateien")} · ${mit} mit Metadaten`;
    const fotosOrt = bereit.filter((e) => e.befund!.art === "foto" && e.befund!.funde.some((f) => f.ort)).length;
    const andereOrt = bereit.filter((e) => e.befund!.art !== "foto" && e.befund!.funde.some((f) => f.ort)).length;
    const personen = bereit.filter((e) => e.befund!.art !== "foto" && e.befund!.funde.some((f) => f.gruppe === "personen")).length;
    const fotoPersonen = bereit.filter((e) => e.befund!.art === "foto" && e.befund!.funde.some((f) => f.gruppe === "personen")).length;
    const kommentare = bereit.filter((e) => e.befund!.inhalte.kommentare).length;
    const aenderungen = bereit.filter((e) => e.befund!.inhalte.aenderungen).length;
    const nicht = eintraege.filter((e) => e.status === "nicht" || e.status === "fehler").length;
    if (fotosOrt) chip(`${plural(fotosOrt, "Foto", "Fotos")} mit Aufnahmeort`, "chip--ort", "ort");
    if (andereOrt) chip(`${plural(andereOrt, "Datei", "Dateien")} mit Ortsangaben`, "chip--ort", "ort");
    if (personen) chip(`${plural(personen, "Dokument", "Dokumente")} mit Personennamen`, "", "personen");
    if (fotoPersonen) chip(`${plural(fotoPersonen, "Foto", "Fotos")} mit Urheber- oder Personenangaben`, "", "personen");
    if (kommentare) chip(`${plural(kommentare, "Datei", "Dateien")} mit Kommentaren`, "chip--warn", "kommentar");
    if (aenderungen) chip(`${plural(aenderungen, "Datei", "Dateien")} mit nachverfolgten Änderungen`, "chip--warn", "warnung");
    if (nicht) chip(`${plural(nicht, "Datei", "Dateien")} nicht unterstützt`);
  }
  el.chips.replaceChildren(...chips);
  el.chips.hidden = !chips.length;
}

function leisteZeigen() {
  const bereit = eintraege.filter((e) => e.status === "bereit").length;
  const pruefe = eintraege.some((e) => e.status === "pruefe");
  if (phase === "ergebnis") {
    const fertig = eintraege.filter((e) => e.ergebnis).length;
    el.haupt.replaceChildren(sym("herunterladen"), h("span", {}, fertig > 1 ? `Alle als ZIP herunterladen (${plural(fertig, "Datei", "Dateien")})` : "Herunterladen"));
    el.haupt.disabled = !fertig;
    el.leistentext.textContent = "Die Originale bleiben unverändert.";
  } else {
    el.haupt.replaceChildren(laeuft ? "Wird bereinigt …" : `Alle bereinigen (${plural(bereit, "Datei", "Dateien")})`);
    el.haupt.disabled = laeuft || pruefe || !bereit;
    el.leistentext.textContent = pruefe ? "Dateien werden geprüft …" : bereit ? "Ein Klick genügt – ohne weitere Auswahl wird alles entfernt." : "Keine unterstützte Datei ausgewählt.";
  }
}

function statusChip(e: Eintrag): HTMLElement {
  if (phase === "ergebnis" && e.ergebnis) {
    const probleme = e.ergebnis.zus.probleme.length;
    return h("span", { class: `status ${probleme ? "status--orange" : "status--gruen"}` }, sym(probleme ? "warnung" : "haken"), probleme ? "Bereinigt – bitte prüfen" : "Bereinigt");
  }
  if (phase === "ergebnis" && e.ergebnisFehler) return h("span", { class: "status status--orange" }, sym("warnung"), "Fehlgeschlagen");
  switch (e.status) {
    case "pruefe": return h("span", { class: "status status--grau" }, "Wird geprüft …");
    case "nicht": return h("span", { class: "status status--grau" }, "Format nicht unterstützt");
    case "fehler": return h("span", { class: "status status--grau" }, "Nicht lesbar");
    default: {
      const n = e.befund!.funde.length;
      const neu = Object.keys(e.auswahl.gesetzt).length;
      if (n) return h("span", { class: "status status--orange" }, `${n} ${n === 1 ? "Angabe" : "Angaben"} gefunden`);
      return h("span", { class: "status status--gruen" }, sym("haken"), neu ? `Keine Metadaten gefunden · ${neu} wird gesetzt` : "Keine Metadaten gefunden");
    }
  }
}

function karte(e: Eintrag): HTMLElement {
  const b = e.befund;
  const art = b ? ART_ICON[b.art] : "unbekannt";
  const meta = [b?.formatName, groesse(e.datei.size)].filter(Boolean).join(" · ");
  // Aufklappbar, wenn es Fundstellen gibt oder hier Felder neu gesetzt werden („Für alle Dateien übernehmen“)
  const klappbar = phase === "befund" && e.status === "bereit" && !!b && (b.funde.length > 0 || Object.keys(e.auswahl.gesetzt).length > 0);
  const inhaltId = `inhalt-${e.id}`;
  const kopf = h("button", { type: "button", class: "karte__kopf", "aria-expanded": klappbar ? String(e.offen) : undefined, "aria-controls": klappbar ? inhaltId : undefined, disabled: !klappbar, id: `kopf-${e.id}` },
    h("span", { class: "karte__typ" }, sym(art)),
    h("span", { class: "karte__titel" }, h("span", { class: "karte__name" }, e.datei.name), h("span", { class: "karte__meta" }, meta)),
    h("span", { class: "karte__status" }, statusChip(e), klappbar ? sym("pfeil", "icon pfeil") : null),
  );
  kopf.addEventListener("click", () => {
    e.offen = !e.offen;
    karteAktualisieren(e, `kopf-${e.id}`);
  });
  const kopfzeile = h("div", { class: "karte__kopfzeile" }, kopf);
  if (phase === "befund" && e.status !== "pruefe") {
    const weg = h("button", { type: "button", class: "karte__weg", "aria-label": `${e.datei.name} aus der Liste nehmen`, title: "Aus der Liste nehmen" }, sym("schliessen"));
    weg.addEventListener("click", () => {
      eintraege = eintraege.filter((x) => x !== e);
      if (!eintraege.length) neuBeginnen();
      else zeigen();
      ansagen(`${e.datei.name} aus der Liste genommen.`);
    });
    kopfzeile.append(weg);
  }
  const fertig = phase === "ergebnis" && !!e.ergebnis;
  const li = h("li", { class: `karte${fertig || (e.status === "bereit" && b && !b.funde.length) ? " karte--ok" : ""}${e.status === "nicht" || e.status === "fehler" ? " karte--grau" : ""}`, id: `karte-${e.id}`, "data-datei": e.datei.name }, kopfzeile);
  let inhalt: HTMLElement | null = null;
  if (phase === "ergebnis") inhalt = ergebnisInhalt(e);
  else if (e.status === "nicht" || e.status === "fehler") inhalt = h("div", { class: "karte__inhalt" }, h("p", { class: "meldung" }, e.meldung, " Die Datei wird nicht bearbeitet."));
  else if (e.status === "bereit" && b && (klappbar ? e.offen : false)) inhalt = befundInhalt(e, b);
  else if (e.status === "bereit" && b && !b.funde.length && b.hinweise.length) inhalt = h("div", { class: "karte__inhalt" }, ...b.hinweise.map((t) => h("p", { class: "meldung" }, t)));
  if (inhalt) {
    inhalt.id = inhaltId;
    li.append(inhalt);
  }
  return li;
}

/** Ersetzt eine Karte im DOM und stellt den Fokus wieder her. */
function karteAktualisieren(e: Eintrag, fokusId?: string) {
  const alt = document.getElementById(`karte-${e.id}`);
  const aktiv = fokusId ?? (document.activeElement && alt?.contains(document.activeElement) ? document.activeElement.id : "");
  if (alt) alt.replaceWith(karte(e));
  if (aktiv) document.getElementById(aktiv)?.focus();
  uebersichtZeigen();
  leisteZeigen();
}

function inhalteFeld(e: Eintrag, b: Befund): HTMLElement | null {
  const teile: HTMLElement[] = [];
  const k = b.inhalte.kommentare;
  if (k) {
    teile.push(h("p", { class: "inhalte__zeile" }, sym("kommentar"), h("span", {},
      h("b", {}, plural(k.anzahl, "Kommentar", "Kommentare")), k.autoren.length ? ` von ${k.autoren.join(", ")}.` : ".",
      " Die Namen werden ersetzt (siehe „Personen“).")));
    const id = `kommentare-${e.id}`;
    const cb = h("input", { type: "checkbox", role: "switch", id, checked: e.auswahl.kommentareEntfernen }) as HTMLInputElement;
    cb.addEventListener("change", () => {
      e.auswahl.kommentareEntfernen = cb.checked;
      karteAktualisieren(e, id);
      ansagen(cb.checked ? "Kommentare werden entfernt." : "Kommentare bleiben erhalten.");
    });
    teile.push(h("label", { class: "schalter", for: id }, cb, "Kommentare entfernen"));
  }
  const a = b.inhalte.aenderungen;
  if (a) {
    teile.push(h("p", { class: "inhalte__zeile" }, sym("warnung"), h("span", {},
      h("b", {}, plural(a.anzahl, "nachverfolgte Änderung", "nachverfolgte Änderungen")), a.autoren.length ? ` von ${a.autoren.join(", ")}` : "",
      ". In Word annehmen oder ablehnen, bevor Sie die Datei weitergeben. Gelöschter Text steht sonst weiter in der Datei. Die Namen werden ersetzt.")));
  }
  const p = b.inhalte.pdf;
  if (b.art === "pdf") {
    const details = p ? [p.anmerkungen ? plural(p.anmerkungen, "Kommentar", "Kommentare") + (p.autoren.length ? ` (von ${p.autoren.join(", ")})` : "") : "", p.formularfelder ? plural(p.formularfelder, "Formularfeld", "Formularfelder") : ""].filter(Boolean).join(" und ") : "";
    teile.push(h("p", { class: "inhalte__zeile" }, sym("info"), h("span", {}, "Kommentare und Formularfelder im PDF bleiben erhalten", details ? `: ${details}.` : ".")));
  }
  for (const t of b.hinweise.filter((x) => !/Kommentare und Formularfelder/.test(x))) teile.push(h("p", { class: "inhalte__zeile" }, sym("info"), h("span", {}, t)));
  return teile.length ? h("div", { class: "inhalte", role: "note" }, ...teile) : null;
}

const FELD_GRUPPE: Record<Feld, Gruppe> = { autor: "personen", zuletztVon: "personen", firma: "organisation", titel: "weitere", betreff: "weitere", stichwoerter: "weitere", kommentarAutoren: "personen", urheber: "personen", copyright: "weitere" };

function befundInhalt(e: Eintrag, b: Befund): HTMLElement {
  const box = h("div", { class: "karte__inhalt" });
  const inh = inhalteFeld(e, b);
  if (inh) box.append(inh);
  const gesetzt = (Object.entries(e.auswahl.gesetzt) as [Feld, string][]).filter(([feld]) => !b.funde.some((f) => f.feld === feld));
  const ortQuellen = b.funde.filter((f) => f.ort);
  GRUPPEN.forEach((g) => {
    const funde = b.funde.map((f, i) => ({ f, i })).filter(({ f }) => f.gruppe === g.id);
    const neue = gesetzt.filter(([feld]) => FELD_GRUPPE[feld] === g.id);
    const ortWarnung = g.id === "ort" && ortQuellen.length ? ortHinweis(e, ortQuellen) : null;
    if (!funde.length && !neue.length && !ortWarnung) return;
    const titelId = `gruppe-${e.id}-${g.id}`;
    box.append(h("section", { class: "gruppe", "aria-labelledby": titelId },
      h("h3", { class: "gruppe__titel", id: titelId }, sym(GRUPPEN_ICON[g.id]), g.titel),
      ortWarnung,
      funde.length || neue.length ? h("ul", { class: "zeilen" }, ...funde.map(({ f, i }) => zeile(e, f, i)), ...neue.map(([feld, wert]) => neueZeile(e, feld, wert))) : null,
    ));
  });
  return box;
}

/**
 * Die eine Ortswarnung einer Datei – für alle Ortsquellen zusammen (EXIF-GPS, XMP, IPTC …).
 * Hervorgehoben, solange mindestens eine Quelle behalten wird; stehen alle auf „Entfernen“,
 * bleibt nur ein ruhiger Hinweis.
 */
function ortHinweis(e: Eintrag, quellen: Fund[]): HTMLElement {
  const behalten = quellen.filter((f) => entscheidungVon(e, f).art !== "entfernen");
  const warnt = behalten.length > 0;
  return h("div", { class: `ort-warnung${warnt ? " ort-warnung--aktiv" : ""}`, "data-ort": warnt ? "behalten" : "entfernt" },
    sym("ort"),
    h("span", {}, h("b", {}, "Aufnahmeort ist in der Datei gespeichert"),
      warnt ? ` – wird behalten: ${behalten.map((f) => f.titel).join(", ")}.` : " – wird beim Bereinigen entfernt."));
}

function zeile(e: Eintrag, f: Fund, i: number): HTMLElement {
  const d = entscheidungVon(e, f);
  const basis = `f-${e.id}-${i}`;
  const optionen: [Entscheidung["art"], string][] = f.behaltbar ? [["entfernen", "Entfernen"], ["behalten", "Behalten"]] : [["entfernen", "Ersetzen"]];
  if (f.feld) optionen.push(["aendern", "Ändern"]);
  const gruppe = h("div", { class: "umschalter", role: "radiogroup", "aria-label": `${f.titel}: Was soll passieren?` });
  for (const [art, text] of optionen) {
    const id = `${basis}-${art}`;
    const r = h("input", { type: "radio", name: basis, id, value: art, checked: d.art === art }) as HTMLInputElement;
    r.addEventListener("change", () => {
      if (!r.checked) return;
      e.auswahl.entscheidungen[f.id] = art === "aendern" ? { art, wert: d.art === "aendern" ? d.wert : "" } : { art } as Entscheidung;
      delete e.bestaetigt[f.id];
      karteAktualisieren(e, art === "aendern" ? `${basis}-wert` : id);
    });
    gruppe.append(r, h("label", { for: id }, text));
  }
  const hinweis = f.feld === "kommentarAutoren"
    ? `Werden durch „${d.art === "aendern" && d.wert.trim() ? d.wert.trim() : ERSATZ_AUTOR}“ ersetzt – über „Ändern“ anpassbar.`
    : f.hinweis;
  const info = h("div", { class: "zeile__info" },
    h("span", { class: "zeile__titel" }, f.titel),
    f.ort && f.gruppe !== "ort" ? h("span", { class: "ort-marke" }, sym("ort"), "enthält Ortsangaben") : null,
    wertAnzeige(e, f, basis),
    f.warnung ? h("span", { class: "geraet-warnung" }, sym("warnung"), f.warnung) : null,
    hinweis ? h("span", { class: "zeile__hinweis" }, hinweis) : null,
  );
  const li = h("li", { class: `zeile${f.warnung ? " zeile--warnung" : ""}`, "data-fund": f.id }, info, gruppe);
  if (d.art === "aendern" && f.feld) li.append(aendernFeld(e, f, basis, d.wert));
  return li;
}

/**
 * Wert einer Zeile. Sammelposten nennen ihre Inhalte: die ersten Kurzformen in einer Zeile, bei
 * mehr als KURZLISTE Angaben „+ N weitere“ zum Aufklappen – dann alle mit Klartextnamen.
 */
function wertAnzeige(e: Eintrag, f: Fund, basis: string): HTMLElement {
  const liste = f.angaben ?? [];
  if (liste.length <= 1 && !e.ausgeklappt.has(f.id)) return h("span", { class: "zeile__wert" }, f.wert);
  const offen = e.ausgeklappt.has(f.id);
  const listeId = `${basis}-angaben`;
  const box = h("div", { class: "angaben" });
  if (!offen) box.append(h("span", { class: "zeile__wert" }, liste.slice(0, KURZLISTE).map(angabeKurz).join(" · ")));
  else box.append(h("dl", { class: "angaben__liste", id: listeId }, ...liste.flatMap((a) => [h("dt", {}, a.name || f.titel), h("dd", {}, a.wert)])));
  if (liste.length > KURZLISTE || offen) {
    const rest = liste.length - KURZLISTE;
    const knopf = h("button", { type: "button", class: "knopf-text", id: `${basis}-mehr`, "aria-expanded": String(offen), "aria-controls": offen ? listeId : undefined },
      offen ? "Weniger anzeigen" : `+ ${rest} weitere`);
    knopf.addEventListener("click", () => {
      if (offen) e.ausgeklappt.delete(f.id);
      else e.ausgeklappt.add(f.id);
      karteAktualisieren(e, knopf.id);
    });
    box.append(knopf);
  }
  return box;
}

function aendernFeld(e: Eintrag, f: Fund, basis: string, wert: string): HTMLElement {
  const feld = f.feld!;
  const eingabe = h("input", { type: "text", id: `${basis}-wert`, value: wert, autocomplete: "off", placeholder: f.feld === "kommentarAutoren" ? ERSATZ_AUTOR : "Neuer Wert", spellcheck: "false" }) as HTMLInputElement;
  const andere = eintraege.some((x) => x !== e && x.status === "bereit" && x.befund && (x.befund.funde.some((y) => y.feld === feld) || x.befund.setzbar.includes(feld)));
  const knopf = h("button", { type: "button", class: "knopf knopf--zweit knopf--klein", id: `${basis}-alle`, disabled: !wert.trim() }, "Für alle Dateien übernehmen") as HTMLButtonElement;
  knopf.hidden = !andere;
  const bestaetigung = e.bestaetigt[f.id] ? h("p", { class: "bestaetigung", role: "status" }, e.bestaetigt[f.id]) : null;
  eingabe.addEventListener("input", () => {
    e.auswahl.entscheidungen[f.id] = { art: "aendern", wert: eingabe.value };
    knopf.disabled = !eingabe.value.trim();
  });
  knopf.addEventListener("click", () => {
    const w = eingabe.value.trim();
    if (!w) return;
    const n = fuerAlle(e, feld, w);
    const text = n ? `${FELD_NAMEN[feld]} „${w}“ in ${plural(n, "weiterer Datei", "weiteren Dateien")} übernommen.` : "Keine weitere Datei hat dieses Feld.";
    e.bestaetigt[f.id] = text;
    karteAktualisieren(e, knopf.id);
    ansagen(text);
  });
  return h("div", { class: "zeile__aendern" },
    h("label", { class: "feld", for: eingabe.id }, h("span", { class: "feld__label" }, f.feld === "kommentarAutoren" ? "Ersetzen durch" : `Neuer Wert für „${FELD_NAMEN[feld]}“`), eingabe),
    knopf, bestaetigung);
}

/** Feld, das in dieser Datei fehlt, aber über „Für alle Dateien übernehmen“ gesetzt wird. */
function neueZeile(e: Eintrag, feld: Feld, wert: string): HTMLElement {
  const id = `neu-${e.id}-${feld}`;
  const knopf = h("button", { type: "button", class: "knopf knopf--zweit knopf--klein", id }, "Nicht setzen");
  knopf.addEventListener("click", () => {
    delete e.auswahl.gesetzt[feld];
    karteAktualisieren(e);
    ansagen(`${FELD_NAMEN[feld]} wird nicht gesetzt.`);
  });
  return h("li", { class: "zeile", "data-neu": feld },
    h("div", { class: "zeile__info" }, h("span", { class: "zeile__titel" }, FELD_NAMEN[feld]), h("span", { class: "zeile__wert" }, `Wird neu gesetzt: „${wert}“`), h("span", { class: "zeile__hinweis" }, "Fehlte bisher in dieser Datei.")),
    knopf);
}

function ergebnisInhalt(e: Eintrag): HTMLElement {
  const box = h("div", { class: "karte__inhalt" });
  if (e.ergebnisFehler) {
    box.append(h("p", { class: "meldung" }, e.ergebnisFehler));
    return box;
  }
  if (!e.ergebnis) {
    box.append(h("p", { class: "meldung" }, e.meldung || "Nicht bearbeitet.", " Die Datei wird nicht bearbeitet."));
    return box;
  }
  const z = e.ergebnis.zus;
  const link = h("a", { class: "knopf knopf--haupt", href: e.ergebnis.url, download: e.ergebnis.name, "data-download": e.ergebnis.name }, sym("herunterladen"), h("span", {}, "Herunterladen"));
  box.append(h("div", { class: "ergebnis" }, h("p", { class: "ergebnis__text" }, zusammenfassungText(z)), link));
  if (z.probleme.length) box.append(h("div", { class: "probleme", role: "note" }, h("b", {}, "Bitte prüfen:"), h("ul", {}, ...z.probleme.map((p) => h("li", {}, p)))));
  const b = e.befund;
  const ortBehalten = b?.funde.filter((f) => f.ort && entscheidungVon(e, f).art !== "entfernen") ?? [];
  if (ortBehalten.length) box.append(h("p", { class: "ergebnis-hinweis" }, sym("ort"), h("span", {}, `Aufnahmeort ist weiterhin gespeichert (behalten: ${ortBehalten.map((f) => f.titel).join(", ")}).`)));
  if (b?.inhalte.aenderungen) box.append(h("p", { class: "ergebnis-hinweis" }, sym("warnung"), h("span", {}, "Enthält weiterhin nachverfolgte Änderungen – in Word annehmen oder ablehnen, bevor Sie die Datei weitergeben.")));
  if (b?.inhalte.kommentare && !e.auswahl.kommentareEntfernen) box.append(h("p", { class: "ergebnis-hinweis" }, sym("kommentar"), h("span", {}, "Kommentare sind erhalten geblieben (Namen ersetzt).")));
  if (b?.art === "pdf" && b.inhalte.pdf) box.append(h("p", { class: "ergebnis-hinweis" }, sym("info"), h("span", {}, "Kommentare und Formularfelder im PDF sind erhalten geblieben.")));
  return box;
}

// ---------- Bereinigen und Herunterladen ----------

async function alleBereinigen() {
  if (laeuft) return;
  laeuft = true;
  leisteZeigen();
  ansagen("Dateien werden bereinigt …");
  for (const e of eintraege) {
    if (e.status !== "bereit" || !e.modul || !e.bytes || !e.befund) continue;
    try {
      const a = auswahlFuerBereinigung(e.auswahl);
      const bytes = await e.modul.bereinigen(e.bytes, a);
      // Ergebnis erneut einlesen – die Zusammenfassung beruht auf der fertigen Datei
      const nachher = await e.modul.analysieren(bytes);
      const name = bereinigterName(e.datei.name);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: e.datei.type || "application/octet-stream" }));
      e.ergebnis = { bytes, name, url, zus: zusammenfassen(e.befund, nachher, a) };
      e.ergebnisFehler = undefined;
    } catch (err) {
      console.warn(err);
      e.ergebnis = undefined;
      e.ergebnisFehler = "Die Bereinigung ist fehlgeschlagen. Die Datei wurde nicht verändert.";
    }
  }
  laeuft = false;
  phase = "ergebnis";
  zeigen();
  el.titel.focus();
  const n = eintraege.filter((e) => e.ergebnis).length;
  ansagen(`${plural(n, "Datei", "Dateien")} bereinigt. Downloads stehen bereit.`);
}

function herunterladen(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function alleAlsZip() {
  const fertig = eintraege.filter((e) => e.ergebnis);
  if (fertig.length === 1) {
    const e = fertig[0];
    herunterladen(new Blob([e.ergebnis!.bytes as BlobPart], { type: e.datei.type || "application/octet-stream" }), e.ergebnis!.name);
    return;
  }
  const dateien: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const e of fertig) {
    let name = e.ergebnis!.name;
    for (let k = 2; name in dateien; k++) name = e.ergebnis!.name.replace(/(\.[^.]*)?$/, ` (${k})$1`);
    dateien[name] = [e.ergebnis!.bytes, { level: 0 }];
  }
  herunterladen(new Blob([zipSync(dateien, { mtime: new Date(1980, 0, 1) }) as BlobPart], { type: "application/zip" }), "bereinigt.zip");
}

function urlsFreigeben() {
  for (const e of eintraege) if (e.ergebnis) URL.revokeObjectURL(e.ergebnis.url);
}

function zurUeberarbeitung() {
  urlsFreigeben();
  for (const e of eintraege) { e.ergebnis = undefined; e.ergebnisFehler = undefined; }
  phase = eintraege.length ? "befund" : "leer";
}

function neuBeginnen() {
  urlsFreigeben();
  eintraege = [];
  phase = "leer";
  el.dateiwahl.value = "";
  zeigen();
}

// ---------- Ereignisse ----------

el.auswaehlen.addEventListener("click", (ev) => { ev.stopPropagation(); el.dateiwahl.click(); });
el.ablage.addEventListener("click", () => el.dateiwahl.click());
el.weitere.addEventListener("click", () => el.dateiwahl.click());
el.dateiwahl.addEventListener("change", () => {
  const f = el.dateiwahl.files;
  if (f?.length) void hinzufuegen([...f]);
  el.dateiwahl.value = "";
});
el.neu.addEventListener("click", () => { neuBeginnen(); el.auswaehlen.focus(); ansagen("Neu begonnen. Bitte Dateien auswählen."); });
el.zurueck.addEventListener("click", () => { zurUeberarbeitung(); zeigen(); el.titel.focus(); ansagen("Auswahl kann geändert werden."); });
el.haupt.addEventListener("click", () => (phase === "ergebnis" ? alleAlsZip() : void alleBereinigen()));

// Ziehen und Ablegen – im ganzen Fenster, damit eine verfehlte Ablage den Browser nicht die Datei öffnen lässt
let ziehTiefe = 0;
window.addEventListener("dragenter", (ev) => { if (ev.dataTransfer?.types.includes("Files")) { ziehTiefe++; el.ablage.classList.add("ablage--aktiv"); } });
window.addEventListener("dragleave", () => { ziehTiefe = Math.max(0, ziehTiefe - 1); if (!ziehTiefe) el.ablage.classList.remove("ablage--aktiv"); });
window.addEventListener("dragover", (ev) => { if (ev.dataTransfer?.types.includes("Files")) { ev.preventDefault(); ev.dataTransfer.dropEffect = laeuft ? "none" : "copy"; } });
window.addEventListener("drop", (ev) => {
  if (!ev.dataTransfer?.files.length) return;
  ev.preventDefault();
  ziehTiefe = 0;
  el.ablage.classList.remove("ablage--aktiv");
  if (!laeuft) void hinzufuegen([...ev.dataTransfer.files]);
});

// Höhe der festen Leiste messen: Die Fußzeile bekommt genau so viel Abstand nach unten, dass die
// Leiste sie am Seitenende nie verdeckt (CSSOM, keine Inline-Styles im HTML – CSP-tauglich).
new ResizeObserver(() => document.documentElement.style.setProperty("--leiste-hoehe", `${Math.ceil(el.leiste.getBoundingClientRect().height)}px`)).observe(el.leiste);

zeigen();

// Gemeinsame Kopfleiste: Menüs, mitlaufende Leiste und Knopf „Nach oben“ (nur helles Erscheinungsbild)
kopfStarten();
