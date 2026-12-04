/**
 * Herkunft: neu in der Meldekopf-App.
 *
 * Einstellung des automatischen Drucks: an oder aus, der gewählte Drucker (nur Desktop-App) und die Einheiten, die
 * schon erledigt sind (gedruckt, verworfen oder beim Einschalten bereits in der Sammlung). Gerätewert unter
 * `eeb.autodruck.v1`: Er beschreibt den Drucker an DIESEM Gerät und bleibt beim Einspielen einer Datensicherung
 * beim Gerät (sicherung.ts, BEIM_GERAET); „Alle Daten löschen" nimmt ihn mit. Kein Personenbezug: Kennungen von
 * Sammlung und Einheit, keine Namen.
 */

export const AUTODRUCK_SCHLUESSEL = "eeb.autodruck.v1";

export interface AutodruckEinstellung {
  an: boolean;
  /** Name des Druckers, wie ihn das System führt; fehlt = Standarddrucker. Nur die Desktop-App wertet ihn aus. */
  drucker?: string;
  /** Erledigte Einheiten als `<Sammlung>|<Einheit>`: für sie wird nichts mehr von selbst gedruckt. */
  erledigt: string[];
}

export const AUTODRUCK_AUS: AutodruckEinstellung = { an: false, erledigt: [] };

export function autodruckLaden(): AutodruckEinstellung {
  try {
    const roh = localStorage.getItem(AUTODRUCK_SCHLUESSEL);
    if (!roh) return AUTODRUCK_AUS;
    const w = JSON.parse(roh) as Partial<AutodruckEinstellung> | null;
    if (!w || typeof w !== "object") return AUTODRUCK_AUS;
    return {
      an: w.an === true,
      ...(typeof w.drucker === "string" && w.drucker ? { drucker: w.drucker } : {}),
      erledigt: Array.isArray(w.erledigt) ? w.erledigt.filter((k): k is string => typeof k === "string") : [],
    };
  } catch {
    return AUTODRUCK_AUS; // unlesbar oder Speicher gesperrt: aus, nichts druckt ungefragt
  }
}

/** false = nicht geschrieben (Speicher voll oder gesperrt). */
export function autodruckSpeichern(e: AutodruckEinstellung): boolean {
  try {
    localStorage.setItem(AUTODRUCK_SCHLUESSEL, JSON.stringify(e));
    return true;
  } catch {
    return false;
  }
}

/** Kennung einer Einheit in einer Sammlung, wie sie unter `erledigt` steht. */
export function druckSchluessel(einsatzId: string, einheitSchluessel: string): string {
  return `${einsatzId}|${einheitSchluessel}`;
}
