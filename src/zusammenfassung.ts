// Ehrliche Zusammenfassung nach dem Bereinigen: Die bereinigte Datei wird erneut eingelesen und
// mit dem ursprünglichen Befund verglichen. Was noch drinsteht, wird auch so gemeldet.
import type { Auswahl, Befund, Feld } from "./modell.ts";
import { ersatzAutor, FELD_NAMEN, ziel } from "./modell.ts";

export interface Zusammenfassung {
  entfernt: number;
  /** Ohne eigene Eingabe ersetzt (Namen in Kommentaren/Änderungen → „Autor“). */
  ersetzt: string[];
  gesetzt: string[];
  behalten: string[];
  /** Sollte entfernt werden, steht aber noch in der Datei (oder neu hinzugekommen). */
  probleme: string[];
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

export function zusammenfassen(vorher: Befund, nachher: Befund, a: Auswahl): Zusammenfassung {
  const z: Zusammenfassung = { entfernt: 0, ersetzt: [], gesetzt: [], behalten: [], probleme: [] };
  const nach = new Map(nachher.funde.map((f) => [f.id, f]));
  const erklaert = new Set<string>();
  for (const f of vorher.funde) {
    const n = nach.get(f.id);
    if (f.feld === "kommentarAutoren") {
      const ersatz = ersatzAutor(a, f);
      if (!n) z.entfernt++;
      else if (norm(n.wert) === norm(ersatz)) {
        if (ziel(a, f).aktion === "setzen") z.gesetzt.push(`Namen in Kommentaren/Änderungen „${ersatz}“`);
        else z.ersetzt.push(`Namen in Kommentaren/Änderungen durch „${ersatz}“`);
      }
      else z.probleme.push(`${f.titel}: ${n.wert}`);
      erklaert.add(f.id);
      continue;
    }
    const zz = ziel(a, f);
    if (zz.aktion === "behalten") {
      if (n) z.behalten.push(f.titel);
      else z.entfernt++;
    } else if (zz.aktion === "setzen") {
      const feld = f.feld!;
      const treffer = n ?? nachher.funde.find((x) => x.feld === feld);
      if (treffer && norm(treffer.wert) === norm(zz.wert)) z.gesetzt.push(`${f.titel} „${zz.wert}“`);
      else z.probleme.push(`${f.titel} konnte nicht gesetzt werden`);
      if (treffer) erklaert.add(treffer.id);
    } else if (n) {
      z.probleme.push(`${f.titel} steht noch in der Datei`);
    } else {
      z.entfernt++;
    }
    erklaert.add(f.id);
  }
  for (const [feld, wert] of Object.entries(a.gesetzt) as [Feld, string][]) {
    if (vorher.funde.some((f) => f.feld === feld)) continue;
    const n = nachher.funde.find((x) => x.feld === feld);
    if (n && norm(n.wert) === norm(wert)) {
      z.gesetzt.push(`${FELD_NAMEN[feld]} „${wert}“`);
      erklaert.add(n.id);
    }
  }
  for (const n of nachher.funde) if (!erklaert.has(n.id)) z.probleme.push(`Neu in der Datei: ${n.titel}`);
  return z;
}

export function zusammenfassungText(z: Zusammenfassung): string {
  const teile = [`Entfernt: ${z.entfernt}`];
  if (z.ersetzt.length) teile.push(`Ersetzt: ${z.ersetzt.join(", ")}`);
  if (z.gesetzt.length) teile.push(`Von Ihnen gesetzt: ${z.gesetzt.join(", ")}`);
  if (z.behalten.length) teile.push(`Behalten: ${z.behalten.join(", ")}`);
  return teile.join(" · ");
}
