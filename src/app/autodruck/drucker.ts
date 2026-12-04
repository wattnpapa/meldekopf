/**
 * Herkunft: neu in der Meldekopf-App.
 *
 * Der Weg eines PDFs auf den Drucker, je nach Hülle:
 *   - Desktop-App (Electron): Der Hauptprozess druckt ohne Rückfrage auf den gewählten Drucker. Die Brücke dazu
 *     (`window.meldekopfDruck`) legt electron/preload.cjs an; sie kann genau zwei Dinge, Drucker nennen und ein PDF
 *     drucken.
 *   - Browser: Das PDF kommt in einen unsichtbaren Rahmen, dessen Druck die Seite anstößt. Ob ein Druckdialog
 *     erscheint, entscheidet der Browser: Eine Webseite darf nicht ungefragt drucken. Ohne Rückfrage druckt
 *     Chrome oder Edge nur, wenn er mit `--kiosk-printing` gestartet wurde.
 *   - Android-App und Browser ohne eigene PDF-Anzeige: kein Weg.
 */
import { istNativ, pdfEinbettbar } from "../nativ";

export interface DruckerAngabe {
  name: string;
  anzeige: string;
  standard: boolean;
}

interface DruckBruecke {
  drucker(): Promise<DruckerAngabe[]>;
  drucken(daten: Uint8Array, drucker: string | null): Promise<{ ok: boolean; grund?: string }>;
}

declare global {
  interface Window {
    /** Nur in der Desktop-App (electron/preload.cjs). */
    meldekopfDruck?: DruckBruecke;
  }
}

export type DruckWeg = "still" | "browser" | "keiner";

export function druckWeg(): DruckWeg {
  if (typeof window === "undefined") return "keiner";
  if (window.meldekopfDruck) return "still";
  return !istNativ() && pdfEinbettbar() ? "browser" : "keiner";
}

/** Drucker des Systems (nur Desktop-App; sonst leer). */
export async function druckerListe(): Promise<DruckerAngabe[]> {
  try {
    return (await window.meldekopfDruck?.drucker()) ?? [];
  } catch {
    return [];
  }
}

/** Gründe, die der Drucktreiber auf Englisch meldet, in Worten für den Meldekopf. */
function grundText(grund: string | undefined): string {
  const g = (grund ?? "").toLowerCase();
  if (g.includes("cancel")) return "Der Druck wurde abgebrochen.";
  if (g.includes("invalid printer") || g.includes("no valid printers") || g.includes("not found") || g.includes("devicename")) {
    return "Der Drucker ist nicht erreichbar oder nicht mehr eingerichtet.";
  }
  return grund ? `Der Drucker meldet: ${grund}` : "Der Drucker hat den Bogen nicht angenommen.";
}

/** Wie lange der Browser-Weg mindestens wartet, bevor der nächste Bogen folgt. */
const BROWSER_MIN_MS = 3000;
/** So lange bleibt der Rahmen stehen: Der Browser liest das PDF noch, während er es an den Drucker gibt. */
const RAHMEN_BLEIBT_MS = 60_000;

function imBrowserDrucken(pdf: Blob): Promise<void> {
  return new Promise((fertig, fehler) => {
    const url = URL.createObjectURL(pdf);
    const rahmen = document.createElement("iframe");
    rahmen.setAttribute("aria-hidden", "true");
    rahmen.tabIndex = -1;
    // Unsichtbar, aber nicht `display: none`: Einen ausgeblendeten Rahmen druckt Chrome als leeres Blatt.
    rahmen.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    const aufraeumen = () => {
      rahmen.remove();
      URL.revokeObjectURL(url);
    };
    let erledigt = false;
    const ende = () => {
      if (erledigt) return;
      erledigt = true;
      window.removeEventListener("afterprint", ende);
      clearInterval(takt);
      setTimeout(aufraeumen, RAHMEN_BLEIBT_MS);
      fertig();
    };
    // Kein Browser sagt verlässlich, wann der Druck eines PDF-Rahmens durch ist. Darum zwei Zeichen: `afterprint`, wo es
    // kommt, und sonst „das Fenster hat wieder den Fokus", frühestens nach drei Sekunden (ein offener Druckdialog hält ihn).
    let takt: ReturnType<typeof setInterval>;
    const beginn = Date.now();
    rahmen.onload = () => {
      // Die PDF-Anzeige baut sich nach dem Laden erst auf; ein sofortiger Druck ergäbe ein leeres Blatt.
      setTimeout(() => {
        try {
          const w = rahmen.contentWindow;
          if (!w) throw new Error("kein Fenster");
          w.focus();
          w.print();
        } catch {
          erledigt = true;
          aufraeumen();
          fehler(new Error("Der Browser lässt den Druck aus der Seite nicht zu."));
          return;
        }
        window.addEventListener("afterprint", ende);
        takt = setInterval(() => {
          if (Date.now() - beginn >= BROWSER_MIN_MS && document.hasFocus()) ende();
        }, 500);
      }, 500);
    };
    rahmen.onerror = () => {
      erledigt = true;
      aufraeumen();
      fehler(new Error("Der Bogen ließ sich nicht zum Drucken laden."));
    };
    rahmen.src = url;
    document.body.appendChild(rahmen);
  });
}

/**
 * Ein PDF drucken. Kommt zurück, wenn der Auftrag beim Drucker liegt (Desktop-App) bzw. der Browser den Druck
 * angenommen oder der Mensch den Dialog geschlossen hat. Ob Papier herauskam, weiß die App in keinem Fall.
 */
export async function pdfDrucken(pdf: Blob, drucker: string | undefined): Promise<void> {
  const bruecke = window.meldekopfDruck;
  if (bruecke) {
    const antwort = await bruecke.drucken(new Uint8Array(await pdf.arrayBuffer()), drucker ?? null);
    if (!antwort.ok) throw new Error(grundText(antwort.grund));
    return;
  }
  if (druckWeg() !== "browser") throw new Error("Auf diesem Gerät kann die App nicht von selbst drucken.");
  await imBrowserDrucken(pdf);
}
