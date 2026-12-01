// Gültigkeit der Office-Ausgaben: Word, Excel und PowerPoint öffnen die Dateien per COM
// (tests/office.ps1, unsichtbar, schreibgeschützt, Makros aus). Geprüft werden außerdem Inhalt
// und Kommentare – eine stille Reparatur, die Teile verwirft, fällt so auf.
// Gegenprobe: absichtlich beschädigte Dateien müssen als Fehler erkannt werden.
// Ohne Microsoft Office schlägt die Gruppe fehl (außer mit METADATEN_OHNE_OFFICE=1 → übersprungen).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { strToU8, unzipSync, zipSync } from "fflate";
import { gruppe, PROJEKT, TMP } from "./hilfen.mjs";
import { fixturesErzeugen } from "./fixtures.mjs";
import { AUSGABE } from "./oberflaeche.test.mjs";

const { ooxml } = await import("../src/formate/ooxml.ts");

function kaputt(pfad, teil, inhalt) {
  const z = unzipSync(new Uint8Array(readFileSync(pfad)));
  z[teil] = strToU8(inhalt);
  return zipSync(z);
}

export async function ausfuehren() {
  const g = gruppe("Office per COM: Word, Excel, PowerPoint öffnen die Ausgaben");
  if (process.env.METADATEN_OHNE_OFFICE === "1") {
    console.log("  – übersprungen (METADATEN_OHNE_OFFICE=1)");
    return g;
  }
  const p = await fixturesErzeugen();
  const ordner = join(TMP, "office");
  rmSync(ordner, { recursive: true, force: true });
  mkdirSync(ordner, { recursive: true });

  // Erwartung je Datei: Kommentare, Revisionen (nur Word), Autoren (sortiert), Textprobe
  const faelle = [];
  const fall = (pfad, erwartung) => faelle.push({ pfad, ...erwartung });
  const TEXT = { Word: "Sichtbarer Text im Dokument.", Excel: "Sichtbarer Zellinhalt", PowerPoint: "Sichtbarer Folientext" };
  fall(p.docx, { app: "Word", kommentare: 2, revisionen: 2, autoren: ["Anna Zweitkommentar", "Hugo Kommentator", "Lisa Revisorin"] });
  fall(p.dotx, { app: "Word", kommentare: 2, revisionen: 2, autoren: ["Anna Zweitkommentar", "Hugo Kommentator", "Lisa Revisorin"] });
  fall(p.xlsx, { app: "Excel", kommentare: 2, autoren: ["Anna Zweitkommentar", "Hugo Kommentator"] });
  fall(p.xlsm, { app: "Excel", kommentare: 2, autoren: ["Anna Zweitkommentar", "Hugo Kommentator"] });
  fall(p.pptx, { app: "PowerPoint", kommentare: 1, autoren: ["Hugo Kommentator"] });
  fall(p.potx, { app: "PowerPoint", kommentare: 1, autoren: ["Anna Zweitkommentar"] });
  // Ausgaben der Oberfläche (oberflaeche.test.mjs)
  const ui = (n) => join(AUSGABE, n);
  fall(ui("Bericht-bereinigt.docx"), { app: "Word", kommentare: 2, revisionen: 2, autoren: ["Autor"] });
  fall(ui("Ein-Klick-Bericht-bereinigt.docx"), { app: "Word", kommentare: 2, revisionen: 2, autoren: ["Autor"] });
  fall(ui("Tabelle-bereinigt.xlsx"), { app: "Excel", kommentare: 2, autoren: ["Autor"] });
  fall(ui("Vortrag-bereinigt.pptx"), { app: "PowerPoint", kommentare: 0, autoren: [] });
  // Alle Varianten in beiden Modi (Kommentare behalten / entfernen), plus Namen geändert
  for (const [art, app, k, rev] of [["docx", "Word", 2, 2], ["dotx", "Word", 2, 2], ["xlsx", "Excel", 2], ["xlsm", "Excel", 2], ["pptx", "PowerPoint", 1], ["potx", "PowerPoint", 1]]) {
    const ein = new Uint8Array(readFileSync(p[art]));
    for (const [modus, auswahl, erw] of [
      ["behalten", { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: false }, { kommentare: k, autoren: ["Autor"] }],
      ["entfernt", { entscheidungen: {}, gesetzt: {}, kommentareEntfernen: true }, { kommentare: 0, autoren: rev ? ["Autor"] : [] }],
      ["geaendert", { entscheidungen: { "ooxml:kommentarAutoren": { art: "aendern", wert: "Team Redaktion" }, "core:creator": { art: "aendern", wert: "Neue Autorin" } }, gesetzt: { firma: "X" }, kommentareEntfernen: false }, { kommentare: k, autoren: ["Team Redaktion"] }],
    ]) {
      const ziel = join(ordner, `${art}-${modus}.${art}`);
      writeFileSync(ziel, await ooxml.bereinigen(ein, auswahl));
      fall(ziel, { app, ...erw, revisionen: rev });
    }
  }
  // Gegenproben
  const kaputtDocx = join(ordner, "kaputt.docx"), kaputtPptx = join(ordner, "kaputt.pptx"), kaputtXlsx = join(ordner, "kaputt.xlsx"), kaputtXlsx2 = join(ordner, "kaputt2.xlsx");
  writeFileSync(kaputtDocx, kaputt(p.docx, "word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>'));
  writeFileSync(kaputtPptx, kaputt(p.pptx, "ppt/slides/slide1.xml", '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld>'));
  writeFileSync(kaputtXlsx, kaputt(p.xlsx, "xl/worksheets/sheet1.xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"'));
  // schemawidrig statt kaputt: Excel repariert still – muss über Inhalt/Kommentare auffallen
  writeFileSync(kaputtXlsx2, kaputt(p.xlsx, "xl/worksheets/sheet1.xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="zz"><v>1</v></c></row></sheetData><gibtsnicht/></worksheet>'));
  const gegen = [kaputtDocx, kaputtPptx, kaputtXlsx, kaputtXlsx2];

  const fehlend = faelle.filter((f) => !existsSync(f.pfad)).map((f) => f.pfad);
  g.pruefe("Alle Ausgaben vorhanden (Oberflächentest lief vorher)", !fehlend.length, fehlend.join(", "));
  const liste = join(ordner, "liste.txt");
  writeFileSync(liste, [...faelle.map((f) => f.pfad), ...gegen].join("\r\n"), "utf8");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(PROJEKT, "tests", "office.ps1"), "-Liste", liste], { encoding: "utf8", timeout: 480000, windowsHide: true });
  const zeilen = (r.stdout ?? "").split(/\r?\n/).filter((z) => z.startsWith("{")).map((z) => JSON.parse(z));
  g.pruefe(`COM-Prüfung lief (${zeilen.length} Dateien)`, r.status === 0 && zeilen.length === faelle.length + gegen.length, (r.stderr || r.error?.message || "").slice(0, 300));
  const nach = new Map(zeilen.map((z) => [z.datei, z]));
  const name = (pfad) => pfad.split(/[\\/]/).pop();
  for (const f of faelle) {
    const z = nach.get(name(f.pfad));
    if (!z) { g.pruefe(`${name(f.pfad)}: Ergebnis vorhanden`, false); continue; }
    const autoren = [...z.autoren].sort().join(", ");
    const ok = z.ok && z.app === f.app && z.kommentare === f.kommentare && (f.revisionen === undefined || z.revisionen === f.revisionen) &&
      autoren === [...f.autoren].sort().join(", ") && String(z.text).includes(TEXT[f.app]);
    g.pruefe(`${f.app} öffnet ${name(f.pfad)}: ${f.kommentare} Kommentar(e)${f.revisionen ? `, ${f.revisionen} Änderungen` : ""}, Autoren [${f.autoren.join(", ")}], Text erhalten`, ok,
      ok ? "" : JSON.stringify(z));
  }
  const kd = nach.get("kaputt.docx"), kp = nach.get("kaputt.pptx"), kx = nach.get("kaputt.xlsx"), kx2 = nach.get("kaputt2.xlsx");
  g.pruefe("Gegenprobe: beschädigte Word-/PowerPoint-/Excel-Datei wird als Fehler erkannt", kd && !kd.ok && kp && !kp.ok && kx && !kx.ok, JSON.stringify([kd?.fehler, kp?.fehler, kx?.fehler]));
  g.pruefe("Gegenprobe: still reparierte Excel-Datei fällt über Inhalt/Kommentare auf", kx2 && (!kx2.ok || kx2.kommentare !== 2 || !String(kx2.text).includes(TEXT.Excel)), JSON.stringify(kx2));
  return g;
}
