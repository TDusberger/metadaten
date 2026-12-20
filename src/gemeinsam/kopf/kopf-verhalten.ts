// Verhalten der gemeinsamen Kopfleiste im Browser. Das HTML steht fertig in der Seite (kopf.ts);
// hier wird nur Verhalten ergänzt – kein innerHTML, keine Anfragen, keine Cookies.
//  - Hell/Dunkel: Standard ist dunkel; der Schalter speichert die Wahl in localStorage („farbschema“)
//  - „Werkzeuge ▾“: Aufklappmenü (Escape und Klick außerhalb schließen, Fokus zurück zum Auslöser)
//  - „Menü“ (unter 1000 px): Vollbild-Menü als modaler Dialog mit Fokusfalle
// Teil des Moduls gemeinsam/kopf (siehe LIESMICH.md). Nur löschbare TypeScript-Syntax (Typen),
// damit die Datei auch ohne Übersetzer eingebettet werden kann.

export type Schema = "hell" | "dunkel";
const SCHLUESSEL = "farbschema";
/** Farbe der Browserleiste je Schema. */
export const THEMA_FARBE = { hell: "#dfe9e6", dunkel: "#030c0d" } as const;

function gespeichert(): Schema | null {
  try {
    const w = localStorage.getItem(SCHLUESSEL);
    return w === "hell" || w === "dunkel" ? w : null;
  } catch {
    return null;
  }
}

/** Wirksames Schema: gespeicherte Wahl, sonst dunkel (unabhängig von der Systemeinstellung). */
export function wirksamesSchema(): Schema {
  return gespeichert() ?? "dunkel";
}

function schalterAktualisieren(): void {
  const schema = wirksamesSchema();
  for (const k of document.querySelectorAll<HTMLButtonElement>("[data-farbschema-wahl]")) {
    k.setAttribute("aria-pressed", String(k.dataset.farbschemaWahl === schema));
  }
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = THEMA_FARBE[schema];
}

function schemaSetzen(schema: Schema): void {
  document.documentElement.setAttribute("data-farbschema", schema);
  try {
    localStorage.setItem(SCHLUESSEL, schema);
  } catch {
    /* nicht speicherbar: gilt nur für diesen Seitenaufruf */
  }
  schalterAktualisieren();
}

let gestartet = false;

/** Einmal nach dem Laden aufrufen (Modul-Skript oder am Ende des <body>). */
export function kopfStarten(): void {
  if (gestartet) return;
  gestartet = true;
  const html = document.documentElement;
  html.classList.add("js");

  for (const k of document.querySelectorAll<HTMLButtonElement>("[data-farbschema-wahl]")) {
    k.addEventListener("click", () => schemaSetzen(k.dataset.farbschemaWahl === "hell" ? "hell" : "dunkel"));
  }
  schalterAktualisieren();

  // ---------- Aufklappmenü „Werkzeuge“ ----------
  const werkzeugeKnopf = document.getElementById("werkzeuge-knopf") as HTMLButtonElement | null;
  const werkzeugeMenue = document.getElementById("werkzeuge-menue");

  const aufklappSetzen = (offen: boolean, fokusZurueck = false): void => {
    if (!werkzeugeKnopf || !werkzeugeMenue) return;
    werkzeugeKnopf.setAttribute("aria-expanded", String(offen));
    werkzeugeMenue.hidden = !offen;
    if (!offen && fokusZurueck) werkzeugeKnopf.focus();
  };

  if (werkzeugeKnopf && werkzeugeMenue) {
    werkzeugeKnopf.addEventListener("click", () => aufklappSetzen(werkzeugeMenue.hidden === true));
    document.addEventListener("click", (e) => {
      const ziel = e.target as Node;
      if (!werkzeugeMenue.hidden && !werkzeugeMenue.contains(ziel) && !werkzeugeKnopf.contains(ziel)) aufklappSetzen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !werkzeugeMenue.hidden) {
        e.preventDefault();
        aufklappSetzen(false, true);
      }
    });
    // Fokus verlässt Knopf und Menü (Tab weiter) → schließen
    for (const el of [werkzeugeKnopf, werkzeugeMenue]) {
      el.addEventListener("focusout", (e) => {
        const neu = e.relatedTarget as Node | null;
        if (neu && !werkzeugeMenue.contains(neu) && !werkzeugeKnopf.contains(neu)) aufklappSetzen(false);
      });
    }
    for (const a of werkzeugeMenue.querySelectorAll("a")) a.addEventListener("click", () => aufklappSetzen(false));
  }

  // ---------- Vollbild-Menü (schmale Bildschirme) ----------
  const menueKnopf = document.getElementById("menue-knopf") as HTMLButtonElement | null;
  const vollmenue = document.getElementById("vollmenue");

  const fokussierbare = (wurzel: HTMLElement): HTMLElement[] =>
    [...wurzel.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].filter((el) => el.offsetParent !== null);

  const vollmenueSetzen = (offen: boolean, fokusZurueck = true): void => {
    if (!menueKnopf || !vollmenue) return;
    menueKnopf.setAttribute("aria-expanded", String(offen));
    vollmenue.hidden = !offen;
    html.classList.toggle("dk-menue-offen", offen);
    if (offen) aufklappSetzen(false);
    if (offen) vollmenue.querySelector<HTMLElement>("[data-menue-zu]")?.focus();
    else if (fokusZurueck) menueKnopf.focus();
  };

  if (menueKnopf && vollmenue) {
    menueKnopf.addEventListener("click", () => vollmenueSetzen(true));
    for (const z of vollmenue.querySelectorAll("[data-menue-zu]")) z.addEventListener("click", () => vollmenueSetzen(false));
    // Ein Link schließt das Menü; der Fokus folgt dem Link (Sprungziel), nicht dem Menüknopf
    for (const a of vollmenue.querySelectorAll("[data-menue-link]")) a.addEventListener("click", () => vollmenueSetzen(false, false));
    vollmenue.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        vollmenueSetzen(false);
      } else if (e.key === "Tab") {
        const liste = fokussierbare(vollmenue);
        if (!liste.length) return;
        const erstes = liste[0]!, letztes = liste[liste.length - 1]!;
        if (e.shiftKey && document.activeElement === erstes) {
          e.preventDefault();
          letztes.focus();
        } else if (!e.shiftKey && document.activeElement === letztes) {
          e.preventDefault();
          erstes.focus();
        }
      }
    });
    // Breiter geworden (z. B. Gerät gedreht): Vollbild-Menü gibt es dort nicht
    window.matchMedia("(min-width: 1000px)").addEventListener("change", (e) => {
      if (e.matches && !vollmenue.hidden) vollmenueSetzen(false, false);
    });
  }
}
