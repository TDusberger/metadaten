// Texte der gemeinsamen Kopfleiste (Startseite und Werkzeuge), Deutsch und Englisch.
// Teil des Moduls gemeinsam/kopf (siehe LIESMICH.md). Die Werkzeuge nutzen nur Deutsch.

export type Sprache = "de" | "en";
export const SPRACHEN: readonly Sprache[] = ["de", "en"];

/** Öffentliche Adresse der Startseite (ohne Schrägstrich am Ende). */
export const STARTSEITE_URL = "https://www.dusberger.com";

/** Konto mit allen öffentlichen Repositories – Ziel von „Quellcode“ in der Kopfleiste der Startseite. */
export const GITHUB_KONTO = "https://github.com/TDusberger";

export const KOPF_TEXTE = {
  de: {
    /** Schriftzug in der Kopfleiste neben dem Logo (DE und EN gleich). */
    marke: "Dusberger · Tools",
    logo: "Logo: Schlüsselloch",
    hauptnavigation: "Hauptnavigation",
    sprache: "Sprache",
    menue: "Menü",
    schliessen: "Schließen",
    start: "Start",
    werkzeuge: "Werkzeuge",
    /** Menüpunkt „Quellcode“ (Startseite: GitHub-Konto; Werkzeug: eigenes Repository). */
    quellcodeKurz: "Quellcode",
    ueber: "Über mich",
    kontaktKurz: "Kontakt",
    /** Angekündigte Werkzeuge (Menü und Startseite). */
    bald: "In Arbeit",
    nachOben: "Nach oben",
    /** Link in der Fußzeile der Werkzeuge auf ihr öffentliches Repository. */
    quellcode: "Quellcode (MIT)",
    /** Kennzeichnung des gerade geöffneten Werkzeugs im Menü. */
    aktuell: "geöffnet",
    /** Etikett an jedem Werkzeug (nur englische Fassung). */
    nurDeutsch: "",
    lokal: "Alle Werkzeuge laufen lokal im Browser.",
    /** Fußzeile der Werkzeuge (nur Deutsch). */
    fussHinweis: "Verarbeitung lokal im Browser – keine Übertragung, kein Tracking.",
    inhaber: "Thorsten Dusberger",
    rechtliches: "Rechtliches",
    impressum: "Impressum",
    datenschutz: "Datenschutz",
    lizenzen: "Lizenzen",
  },
  en: {
    marke: "Dusberger · Tools",
    logo: "Logo: keyhole",
    hauptnavigation: "Main navigation",
    sprache: "Language",
    menue: "Menu",
    schliessen: "Close",
    start: "Home",
    werkzeuge: "Tools",
    quellcodeKurz: "Source code",
    ueber: "About me",
    kontaktKurz: "Contact",
    bald: "In progress",
    nachOben: "Back to top",
    quellcode: "Source code (MIT)",
    aktuell: "open",
    nurDeutsch: "German only",
    lokal: "All tools run locally in your browser.",
    fussHinweis: "Processed locally in your browser – no transfer, no tracking.",
    inhaber: "Thorsten Dusberger",
    rechtliches: "Legal",
    impressum: "Legal notice",
    datenschutz: "Privacy",
    lizenzen: "Licences",
  },
} as const;

export type KopfTexte = (typeof KOPF_TEXTE)[Sprache];
