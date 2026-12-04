/**
 * Herkunft: neu in der Meldekopf-App.
 *
 * Welche Einheiten warten auf ihren automatischen Ausdruck? Rein gerechnet aus den Sammlungen und der Liste der
 * erledigten Einheiten, ohne Uhr: Eine Einheit ist neu, wenn ihre Kennung noch nicht erledigt ist. Beim Einschalten
 * gilt alles Vorhandene als erledigt (autodruck.ts), danach jede Einheit, sobald ihr Bogen gedruckt ist.
 *
 * Gedruckt wird je Einheit einmal, und zwar ihre jüngste eingetroffene Fassung. Eine Folgemeldung derselben Einheit
 * löst keinen zweiten Ausdruck aus, ebenso wenig ein Truppteil, der vor Ort abgeteilt oder zusammengeführt wurde:
 * Er ist nicht eingetroffen, er ist hier entstanden.
 */
import type { Einsatzsammlung, MeldeEintrag } from "@bos/meldekopf/einsaetze";
import { druckSchluessel } from "./einstellung";

export interface DruckAuftrag {
  schluessel: string;
  einsatzId: string;
  eintrag: MeldeEintrag;
}

/** Eingetroffen (Scan, von Hand, Datei) und nicht vor Ort aus einer anderen Meldung entstanden. */
function eingetroffen(e: MeldeEintrag): boolean {
  return e.quelle !== "aufteilung" && e.quelle !== "zusammenfuehrung" && !e.stammtVon;
}

/** Alle Einheiten der aktiven Sammlungen als Druckauftrag, in der Reihenfolge ihres ersten Eintreffens. */
export function alleAuftraege(einsaetze: readonly Einsatzsammlung[]): DruckAuftrag[] {
  const liste: { erst: number; auftrag: DruckAuftrag }[] = [];
  for (const s of einsaetze) {
    if (s.geloeschtAm != null) continue;
    const jeEinheit = new Map<string, { erst: number; juengste: MeldeEintrag }>();
    for (const e of s.eintraege) {
      if (!eingetroffen(e)) continue;
      const da = jeEinheit.get(e.einheitSchluessel);
      if (!da) jeEinheit.set(e.einheitSchluessel, { erst: e.empfangenAm, juengste: e });
      else {
        da.erst = Math.min(da.erst, e.empfangenAm);
        if (e.empfangenAm >= da.juengste.empfangenAm) da.juengste = e;
      }
    }
    for (const [einheit, { erst, juengste }] of jeEinheit) {
      liste.push({ erst, auftrag: { schluessel: druckSchluessel(s.id, einheit), einsatzId: s.id, eintrag: juengste } });
    }
  }
  return liste.sort((a, b) => a.erst - b.erst).map((x) => x.auftrag);
}

/** Die Einheiten, deren Bogen noch nicht erledigt ist. */
export function wartendeAuftraege(einsaetze: readonly Einsatzsammlung[], erledigt: readonly string[]): DruckAuftrag[] {
  const fertig = new Set(erledigt);
  return alleAuftraege(einsaetze).filter((a) => !fertig.has(a.schluessel));
}

/**
 * Erledigt-Liste ohne Kennungen von Sammlungen, die es nicht mehr gibt (`vorhanden` = aktive und die im Papierkorb):
 * Sie wüchse sonst über Jahre.
 */
export function erledigtBereinigt(erledigt: readonly string[], vorhanden: readonly string[]): string[] {
  const da = new Set(vorhanden);
  return erledigt.filter((k) => da.has(k.slice(0, k.indexOf("|"))));
}
