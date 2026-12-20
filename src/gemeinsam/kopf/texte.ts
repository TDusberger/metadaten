// Texte der gemeinsamen Kopfleiste (Startseite und Werkzeuge), Deutsch und Englisch.
// Teil des Moduls gemeinsam/kopf (siehe LIESMICH.md). Die Werkzeuge nutzen nur Deutsch.

export type Sprache = "de" | "en";
export const SPRACHEN: readonly Sprache[] = ["de", "en"];

/** Öffentliche Adresse der Startseite (ohne Schrägstrich am Ende). */
export const STARTSEITE_URL = "https://www.dusberger.com";

export const KOPF_TEXTE = {
  de: {
    /** Schriftzug in der Kopfleiste neben dem Logo. */
    marke: "Dusberger · Werkzeuge",
    logo: "Logo: Schlüsselloch",
    hauptnavigation: "Hauptnavigation",
    sprache: "Sprache",
    darstellung: "Darstellung",
    dunkel: "Dunkel",
    hell: "Hell",
    menue: "Menü",
    schliessen: "Schließen",
    start: "Start",
    werkzeuge: "Werkzeuge",
    ueber: "Über mich",
    kontaktKurz: "Kontakt",
    bald: "Bald",
    nachOben: "Nach oben",
    /** Link in der Fußzeile der Werkzeuge auf ihr öffentliches Repository. */
    quellcode: "Quellcode (MIT)",
    /** Kennzeichnung des gerade geöffneten Werkzeugs im Menü. */
    aktuell: "geöffnet",
    /** Etikett an jedem Werkzeug (nur englische Fassung). */
    nurDeutsch: "",
    andereSprache: "English",
    lokal: "Alle Werkzeuge laufen lokal im Browser.",
  },
  en: {
    marke: "Dusberger · Tools",
    logo: "Logo: keyhole",
    hauptnavigation: "Main navigation",
    sprache: "Language",
    darstellung: "Appearance",
    dunkel: "Dark",
    hell: "Light",
    menue: "Menu",
    schliessen: "Close",
    start: "Home",
    werkzeuge: "Tools",
    ueber: "About me",
    kontaktKurz: "Contact",
    bald: "Coming soon",
    nachOben: "Back to top",
    quellcode: "Source code (MIT)",
    aktuell: "open",
    nurDeutsch: "German only",
    andereSprache: "Deutsch",
    lokal: "All tools run locally in your browser.",
  },
} as const;

export type KopfTexte = (typeof KOPF_TEXTE)[Sprache];
