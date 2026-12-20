// Farbschema vor dem ersten Zeichnen setzen (kein Aufblitzen). Läuft synchron im <head> vor dem CSS
// und liest nur die gespeicherte Wahl („hell“ oder „dunkel“); ohne Wahl folgt die Seite dem System.
// Eigene Datei statt Inline-Skript, weil die CSP nur script-src 'self' erlaubt.
try { var s = localStorage.getItem("farbschema"); if (s === "hell" || s === "dunkel") document.documentElement.setAttribute("data-farbschema", s); } catch (e) {}
