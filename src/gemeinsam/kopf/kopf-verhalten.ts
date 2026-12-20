// Verhalten der gemeinsamen Kopfleiste im Browser. Das HTML steht fertig in der Seite (kopf.ts);
// hier wird nur Verhalten ergänzt – kein innerHTML, keine Anfragen, keine Cookies.
//  - Hell/Dunkel: Standard ist dunkel; der Schalter speichert die Wahl in localStorage („farbschema“)
//  - „Werkzeuge ▾“: Aufklappmenü (Escape und Klick außerhalb schließen, Fokus zurück zum Auslöser)
//  - „Menü“ (unter 1000 px): Vollbild-Menü als modaler Dialog mit Fokusfalle
//  - Mitlaufende Kopfleiste: beim Herunterscrollen ausgeblendet, beim Hochscrollen sofort wieder da
//  - Knopf „Nach oben“ nach mehr als einer Fensterhöhe Scrollweg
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

  // ---------- Mitlaufende Kopfleiste und Knopf „Nach oben“ ----------
  const kopf = document.querySelector<HTMLElement>(".dk-kopf");
  const nachOben = document.getElementById("nach-oben") as HTMLButtonElement | null;
  const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)");
  let letztesY = Math.max(0, window.scrollY);
  let geplant = false;
  let belegtAlt = "";

  const menueOffen = (): boolean =>
    (werkzeugeMenue !== null && !werkzeugeMenue.hidden) || (vollmenue !== null && !vollmenue.hidden);

  // Höhe sichtbarer Leisten am unteren Fensterrand (Attribut data-kopf-unten), damit der Knopf darüber sitzt
  const untenBelegt = (): number => {
    let h = 0;
    for (const el of document.querySelectorAll<HTMLElement>("[data-kopf-unten]")) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top < window.innerHeight && r.bottom > window.innerHeight - 4) {
        h = Math.max(h, Math.ceil(window.innerHeight - r.top));
      }
    }
    return h;
  };

  const aktualisieren = (): void => {
    geplant = false;
    const y = Math.max(0, window.scrollY);
    const delta = y - letztesY;
    letztesY = y;
    if (kopf) {
      kopf.classList.toggle("dk-kopf--abgesetzt", y > 0);
      if (menueOffen() || kopf.contains(document.activeElement) || y <= kopf.offsetHeight) {
        kopf.classList.remove("dk-kopf--versteckt");
      } else if (delta > 0) {
        kopf.classList.add("dk-kopf--versteckt");
      } else if (delta < 0) {
        kopf.classList.remove("dk-kopf--versteckt");
      }
    }
    if (nachOben) {
      nachOben.hidden = y <= window.innerHeight;
      const belegt = `${untenBelegt()}px`;
      if (belegt !== belegtAlt) {
        belegtAlt = belegt;
        html.style.setProperty("--dk-unten-belegt", belegt);
      }
    }
  };
  const planen = (): void => {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(aktualisieren);
  };
  window.addEventListener("scroll", planen, { passive: true });
  window.addEventListener("resize", planen);
  // Höhe der Leisten am unteren Rand ändert sich auch ohne Scrollen (z. B. Ergebnis erscheint)
  if ("ResizeObserver" in window) {
    const beobachter = new ResizeObserver(planen);
    for (const el of document.querySelectorAll("[data-kopf-unten]")) beobachter.observe(el);
  }
  // Fokus in der Kopfleiste (z. B. Tab von „Zum Inhalt springen“): sofort sichtbar
  kopf?.addEventListener("focusin", () => kopf.classList.remove("dk-kopf--versteckt"));
  werkzeugeKnopf?.addEventListener("click", planen);
  aktualisieren();

  nachOben?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: (ruhig.matches ? "instant" : "smooth") as ScrollBehavior });
    // Fokus an den Seitenanfang: Logo-Link der Kopfleiste
    document.querySelector<HTMLElement>(".dk-kopf .dk-marke")?.focus({ preventScroll: true });
  });
}
