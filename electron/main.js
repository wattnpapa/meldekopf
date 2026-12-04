/**
 * Electron-Hauptprozess: lädt die gebaute Web-App (dist/) als Offline-Desktop-App.
 *
 * Herkunft: Erfassungsbogen `electron/main.js` (Commit f2b77f1), unverändert;
 * der Lagemonitor-Fensterweg ist seit Phase 2 aktiv (das Lagemonitor-Fenster
 * der App kommt mit der Sammlung).
 *
 * Der Renderer ist die unveränderte Web-App ohne Node-Zugriff. Einziges Preload
 * ist die Druckbrücke (preload.cjs, neu im Meldekopf): Sie reicht zwei Aufrufe
 * für den automatischen Druck durch, die unten geprüft werden.
 * Capacitor meldet hier istNativ() = false, daher greifen automatisch die
 * Web-Pfade (Download-Links statt Share-Sheet).
 */

import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
// electron-updater ist CommonJS — Default-Import und destrukturieren.
import electronUpdater from "electron-updater";

const { autoUpdater } = electronUpdater;

const hier = path.dirname(fileURLToPath(import.meta.url));

// Im Dev-Modus (npm run electron:dev) läuft der Vite-Server; sonst dist/.
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

/** Externe Links (GitHub, mailto …) im System öffnen statt im App-Fenster. */
function istExtern(url) {
  return !url.startsWith("file:") && !(devServerUrl && url.startsWith(devServerUrl));
}

function fensterErstellen() {
  const fenster = new BrowserWindow({
    width: 1100,
    height: 800,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(hier, "preload.cjs"),
    },
  });

  // Nur die tatsächlich benötigten Berechtigungen erteilen: Kamera („media")
  // für den QR-Scan und die Zwischenablage beim Link-Kopieren. Alles andere
  // (Standort, Mikrofon-Aufnahme über MIDI/USB, Benachrichtigungen …) wird
  // abgelehnt — im Fenster läuft zwar ausschließlich die eigene, lokal geladene
  // App, aber ein pauschales „ja zu allem" ist unnötig weit.
  const ERLAUBTE_RECHTE = new Set(["media", "clipboard-read", "clipboard-sanitized-write"]);
  const sitzung = fenster.webContents.session;
  sitzung.setPermissionRequestHandler((_inhalt, recht, antwort) => antwort(ERLAUBTE_RECHTE.has(recht)));
  sitzung.setPermissionCheckHandler((_inhalt, recht) => ERLAUBTE_RECHTE.has(recht));

  fenster.webContents.setWindowOpenHandler(({ url }) => {
    if (istExtern(url)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    // Lagemonitor: zweites App-Fenster für den Fernseher, mit denselben Härtungen.
    if (url.includes("?lagemonitor=")) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
        },
      };
    }
    return { action: "deny" };
  });
  fenster.webContents.on("will-navigate", (ereignis, url) => {
    if (istExtern(url)) {
      ereignis.preventDefault();
      shell.openExternal(url);
    }
  });

  if (devServerUrl) {
    fenster.loadURL(devServerUrl);
  } else {
    fenster.loadFile(path.join(hier, "../dist/index.html"));
  }
}

/**
 * Automatischer Druck (src/app/autodruck/): Der Renderer schickt ein fertiges
 * PDF, der Hauptprozess druckt es ohne Rückfrage. Angenommen wird nur, was aus
 * der eigenen App kommt (file:// bzw. der Dev-Server) und wie ein PDF beginnt.
 *
 * Gedruckt wird über ein unsichtbares Fenster mit der PDF-Anzeige von Chromium;
 * dazu liegt das PDF kurz im Temp-Ordner des Systems und wird danach gelöscht
 * (es enthält Namen der gemeldeten Kräfte).
 */
const DRUCK_MAX_BYTES = 40 * 1024 * 1024;
/** Die PDF-Anzeige baut sich nach dem Laden erst auf; sofort gedruckt käme ein leeres Blatt. */
const DRUCK_AUFBAU_MS = 1200;

function eigenerAbsender(ereignis) {
  const url = ereignis.senderFrame?.url ?? "";
  return url !== "" && !istExtern(url);
}

function druckEinrichten() {
  ipcMain.handle("autodruck:drucker", async (ereignis) => {
    if (!eigenerAbsender(ereignis)) return [];
    const liste = await ereignis.sender.getPrintersAsync();
    return liste.map((d) => ({ name: d.name, anzeige: d.displayName || d.name, standard: d.isDefault === true }));
  });

  ipcMain.handle("autodruck:drucken", async (ereignis, daten, drucker) => {
    if (!eigenerAbsender(ereignis)) return { ok: false, grund: "fremder Absender" };
    if (!(daten instanceof Uint8Array) || daten.length < 5 || daten.length > DRUCK_MAX_BYTES) return { ok: false, grund: "kein druckbares PDF" };
    if (Buffer.from(daten.subarray(0, 5)).toString("latin1") !== "%PDF-") return { ok: false, grund: "kein druckbares PDF" };
    const geraet = typeof drucker === "string" && drucker ? drucker : undefined;

    const datei = path.join(app.getPath("temp"), `meldekopf-druck-${randomUUID()}.pdf`);
    let fenster = null;
    try {
      await fs.writeFile(datei, daten, { mode: 0o600 });
      fenster = new BrowserWindow({
        show: false,
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
      });
      await fenster.loadFile(datei);
      await new Promise((weiter) => setTimeout(weiter, DRUCK_AUFBAU_MS));
      const inhalt = fenster.webContents;
      return await new Promise((antwort) => {
        inhalt.print({ silent: true, ...(geraet ? { deviceName: geraet } : {}), margins: { marginType: "none" } }, (ok, grund) =>
          antwort(ok ? { ok: true } : { ok: false, grund: grund || "" }),
        );
      });
    } catch (fehler) {
      return { ok: false, grund: fehler instanceof Error ? fehler.message : String(fehler) };
    } finally {
      fenster?.destroy();
      await fs.rm(datei, { force: true }).catch(() => {});
    }
  });
}

/**
 * Auto-Update (wie S1-Control): beim Start gegen das neueste GitHub-Release
 * prüfen, Update im Hintergrund laden, dann Neustart anbieten. Wer "Später"
 * wählt, bekommt das Update beim nächsten Beenden automatisch installiert.
 */
function updatesEinrichten() {
  if (!app.isPackaged) return; // im Dev-Modus gibt es nichts zu aktualisieren

  // Die App ist für Offline-Betrieb gedacht: Fehler (kein Netz, kein
  // Release, unsignierter Build) still ignorieren, nie den Start stören.
  autoUpdater.on("error", () => {});

  // Windows on ARM (Snapdragon & Co.) hat eigene Update-Metadaten: Der
  // ARM64-Build darf sich nicht durch das x64-Paket ersetzen — emuliert kommt
  // die App auf diesen Geräten nicht an die Kamera, der QR-Scan wäre wieder
  // tot. Für Windows kennt electron-updater von Haus aus nur „latest.yml",
  // deshalb hier ein eigener Kanal (siehe scripts/ensure-update-metadata.cjs).
  if (process.platform === "win32" && process.arch === "arm64") {
    autoUpdater.channel = "latest-arm64";
  }

  autoUpdater.on("update-downloaded", async (info) => {
    const { response } = await dialog.showMessageBox({
      type: "info",
      message: `Update auf Version ${info.version} ist bereit.`,
      detail: "Jetzt neu starten, um das Update zu installieren? Bei „Später“ wird es beim nächsten Beenden installiert.",
      buttons: ["Jetzt neu starten", "Später"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });

  autoUpdater.checkForUpdates().catch(() => {});
}

app.whenReady().then(() => {
  druckEinrichten();
  fensterErstellen();
  updatesEinrichten();
  // macOS: Klick aufs Dock-Icon öffnet ein neues Fenster, wenn keins offen ist.
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) fensterErstellen();
  });
});

// Windows/Linux: App beenden, wenn das letzte Fenster geschlossen wird.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
