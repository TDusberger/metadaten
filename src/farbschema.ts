// Schalter Hell/Dunkel in der Kopfleiste. Ohne gespeicherte Wahl folgt die Seite dem System
// (prefers-color-scheme); ein Klick speichert die Wahl im localStorage (Schlüssel „farbschema“,
// keine Cookies). Das Attribut data-farbschema am <html> setzt beim Laden schon /farbschema.js.

type Schema = "hell" | "dunkel";

export function farbschemaEinrichten(): void {
  const gruppe = document.getElementById("farbschema");
  if (!gruppe) return;
  const wurzel = document.documentElement;
  const knoepfe = [...gruppe.querySelectorAll<HTMLButtonElement>("button[data-wahl]")];
  const dunklesSystem = matchMedia("(prefers-color-scheme: dark)");
  const wirksam = (): Schema => {
    const a = wurzel.getAttribute("data-farbschema");
    if (a === "hell" || a === "dunkel") return a;
    return dunklesSystem.matches ? "dunkel" : "hell";
  };
  const anzeigen = () => {
    const w = wirksam();
    for (const k of knoepfe) k.setAttribute("aria-pressed", String(k.dataset.wahl === w));
  };
  for (const k of knoepfe) {
    k.addEventListener("click", () => {
      const wahl: Schema = k.dataset.wahl === "dunkel" ? "dunkel" : "hell";
      wurzel.setAttribute("data-farbschema", wahl);
      try { localStorage.setItem("farbschema", wahl); } catch { /* Speicher gesperrt: Wahl gilt nur bis zum Neuladen */ }
      anzeigen();
    });
  }
  dunklesSystem.addEventListener("change", anzeigen);
  anzeigen();
  gruppe.hidden = false;
}
