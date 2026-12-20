// Prüfsumme des Moduls gemeinsam/kopf: SHA-256 je Datei und über alle Dateien. Zeilenenden werden
// vorher auf LF vereinheitlicht (git kann sie unter Windows umstellen). Die Datei PRUEFSUMME.txt
// selbst zählt nicht mit. Wird von `npm run kopf-verteilen` (dusberger-com) geschrieben und von den
// Tests aller Repos nachgerechnet. Teil des Moduls (siehe LIESMICH.md).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const PRUEFSUMMEN_DATEI = "PRUEFSUMME.txt";

/** Dateien des Moduls (sortiert), ohne die Prüfsummen-Datei. */
export function moduldateien(ordner) {
  return readdirSync(ordner, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name !== PRUEFSUMMEN_DATEI)
    .map((e) => e.name)
    .sort();
}

function inhalt(ordner, name) {
  return readFileSync(join(ordner, name), "utf8").replace(/\r\n/g, "\n");
}

/** { dateien: {name: hash}, gesamt: hash } für den Ordner. */
export function pruefsummeBerechnen(ordner) {
  const dateien = {};
  const gesamt = createHash("sha256");
  for (const name of moduldateien(ordner)) {
    const text = inhalt(ordner, name);
    dateien[name] = createHash("sha256").update(text).digest("hex");
    gesamt.update(name + "\n" + dateien[name] + "\n");
  }
  return { dateien, gesamt: gesamt.digest("hex") };
}

/** Inhalt von PRUEFSUMME.txt. */
export function pruefsummeText(ordner) {
  const p = pruefsummeBerechnen(ordner);
  return [
    "# Prüfsumme des Moduls gemeinsam/kopf (Quelle: dusberger-com, `npm run kopf-verteilen`).",
    "# Nicht von Hand ändern. SHA-256 über den Inhalt mit LF-Zeilenenden.",
    ...Object.entries(p.dateien).map(([n, h]) => `${h}  ${n}`),
    `${p.gesamt}  GESAMT`,
    "",
  ].join("\n");
}

/** Vergleicht den Ordner mit seiner PRUEFSUMME.txt. Gibt eine Liste der Abweichungen zurück (leer = in Ordnung). */
export function pruefsummePruefen(ordner) {
  let gespeichert;
  try {
    gespeichert = inhalt(ordner, PRUEFSUMMEN_DATEI);
  } catch {
    return [`${PRUEFSUMMEN_DATEI} fehlt`];
  }
  const soll = new Map(gespeichert.split("\n").filter((z) => z && !z.startsWith("#")).map((z) => { const [h, n] = z.split(/\s+/); return [n, h]; }));
  const ist = pruefsummeBerechnen(ordner);
  const fehler = [];
  for (const [n, h] of Object.entries(ist.dateien)) if (soll.get(n) !== h) fehler.push(soll.has(n) ? `${n} geändert` : `${n} nicht in der Prüfsumme`);
  for (const n of soll.keys()) if (n !== "GESAMT" && !(n in ist.dateien)) fehler.push(`${n} fehlt`);
  if (soll.get("GESAMT") !== ist.gesamt) fehler.push("Gesamt-Prüfsumme weicht ab");
  return fehler;
}
