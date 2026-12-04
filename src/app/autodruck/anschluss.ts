/**
 * Herkunft: neu in der Meldekopf-App.
 *
 * Anschluss des automatischen Drucks an die App-Wurzel. Bewusst winzig: Er steht im Startbündel, der Druck selbst
 * (autodruck.ts, drucker.ts) lädt erst, wenn er eingeschaltet ist oder jemand den Schalter in der Einsatzansicht
 * zu sehen bekommt. Bis dahin merkt sich der Anschluss nur den letzten Stand der Sammlungen.
 */
import { useEffect } from "react";
import type { Einsatzsammlung } from "@bos/meldekopf/einsaetze";

let letzte: readonly Einsatzsammlung[] = [];
let ziel: ((liste: readonly Einsatzsammlung[]) => void) | null = null;

/** Vom Druckmodul beim Laden aufgerufen: bekommt sofort den letzten Stand und danach jede Änderung. */
export function autodruckAnschliessen(empfaenger: (liste: readonly Einsatzsammlung[]) => void): void {
  ziel = empfaenger;
  empfaenger(letzte);
}

function eingeschaltet(): boolean {
  try {
    // Derselbe Schlüssel wie in einstellung.ts; hier nur roh angesehen, damit das Startbündel klein bleibt.
    return localStorage.getItem("eeb.autodruck.v1")?.includes('"an":true') === true;
  } catch {
    return false;
  }
}

/** In app.tsx: Jede Änderung der Sammlungen läuft hier durch, gleich aus welcher Ansicht oder von welchem Gerät. */
export function useAutodruck(liste: readonly Einsatzsammlung[]): void {
  useEffect(() => {
    if (eingeschaltet()) void import("./autodruck").catch(() => {});
  }, []);
  useEffect(() => {
    letzte = liste;
    ziel?.(liste);
  }, [liste]);
}
