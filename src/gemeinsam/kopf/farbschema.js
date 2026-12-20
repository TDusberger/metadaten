// Läuft synchron im <head>, vor dem CSS: setzt eine gespeicherte Hell/Dunkel-Wahl, bevor die Seite
// gezeichnet wird (kein Aufblitzen der falschen Farbe). Ohne gespeicherte Wahl gilt das dunkle
// Schema (Standard im CSS, unabhängig von der Systemeinstellung). Markiert außerdem, dass
// JavaScript läuft (Klasse „js“). Gespeichert wird nur „hell“ oder „dunkel“ in localStorage – keine
// Cookies. Teil des Moduls gemeinsam/kopf: als eigene Datei vom eigenen Server laden (CSP
// script-src 'self') oder, wo die CSP mit Hashes arbeitet, unverändert einbetten.
(function () {
  var html = document.documentElement;
  html.classList.add("js");
  try {
    var wahl = localStorage.getItem("farbschema");
    if (wahl === "hell" || wahl === "dunkel") html.setAttribute("data-farbschema", wahl);
  } catch (e) {
    /* localStorage gesperrt: dunkles Standardschema gilt */
  }
})();
