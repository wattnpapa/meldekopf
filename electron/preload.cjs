/**
 * Preload der Desktop-App: die Druckbrücke für den automatischen Druck (src/app/autodruck/drucker.ts).
 *
 * Herkunft: neu in der Meldekopf-App. Der Renderer bleibt ohne Node-Zugriff (Sandbox, Kontextisolation); er
 * bekommt genau zwei Aufrufe, die der Hauptprozess prüft (electron/main.js): Drucker nennen und ein PDF drucken.
 * CommonJS, weil ein Preload in der Sandbox kein ES-Modul sein kann.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("meldekopfDruck", {
  drucker: () => ipcRenderer.invoke("autodruck:drucker"),
  drucken: (daten, drucker) => ipcRenderer.invoke("autodruck:drucken", daten, drucker),
});
