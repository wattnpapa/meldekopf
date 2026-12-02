/**
 * Adresse freigeben: den Browser dazu bringen, die echte IP-Adresse dieses Geräts in den Kopplungs-Code zu schreiben
 * (neu im Meldekopf, ADR-009).
 *
 * Ohne Kamera- oder Mikrofonfreigabe nennt der Browser statt der IP-Adresse einen Zufallsnamen auf `.local`. Den muss
 * das andere Gerät per Multicast im WLAN erfragen (mDNS). Viele WLANs filtern das, dann findet das zweite Gerät das
 * erste nicht: Gerätetest 2026-12-02, Mac mit Chrome und iPhone mit Safari im selben WLAN, kein einziger Klopfer kam
 * an. Hat die Seite eine Freigabe für Kamera oder Mikrofon, schreibt Chromium die IP-Adresse hinein, auch ohne Neuladen.
 * Safari nennt sie nur, solange eine Aufnahme läuft. Der Strom bleibt darum offen, bis der neue Code fertig ist, und
 * wird danach sofort geschlossen. Es wird nichts aufgezeichnet.
 */

/** Ist eine Adresse nur der Zufallsname, den der Browser statt der IP-Adresse nennt? */
export function istVerborgen(adresse: string): boolean {
  return adresse.endsWith(".local");
}

/** Nennt der Browser von diesem Gerät nur Zufallsnamen (und mindestens einen)? */
export function adressenVerborgen(adressen: readonly string[]): boolean {
  return adressen.length > 0 && adressen.every(istVerborgen);
}

/** Lässt sich hier überhaupt eine Freigabe einholen? */
export function freigabeMoeglich(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

const VERWEIGERT_SATZ =
  "Ohne Freigabe für Kamera oder Mikrofon verbirgt der Browser die Adresse dieses Geräts. Die Freigabe lässt sich in den Einstellungen der Seite (Schloss neben der Adresse) erteilen.";
const KEIN_GERAET_SATZ =
  "Dieses Gerät hat weder Kamera noch Mikrofon, die der Browser freigeben könnte. Bitte am zweiten Gerät „Antwort scannen…“ nutzen oder das andere Gerät die Kopplung beginnen lassen.";

function verweigert(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name;
  return name === "NotAllowedError" || name === "SecurityError";
}

/**
 * Kamera, ersatzweise Mikrofon, anfordern und `arbeit` ausführen, solange die Aufnahme läuft. Danach wird sie in jedem
 * Fall beendet. Wirft mit einem Satz für den Dialog, wenn keine Freigabe zu bekommen ist.
 */
export async function mitFreigabe<T>(arbeit: () => Promise<T>): Promise<T> {
  let strom: MediaStream | null = null;
  let letzter: unknown = null;
  for (const wunsch of [{ video: true, audio: false }, { video: false, audio: true }] as const) {
    try {
      strom = await navigator.mediaDevices.getUserMedia(wunsch);
      break;
    } catch (e) {
      letzter = e;
      if (verweigert(e)) break;
    }
  }
  if (!strom) throw new Error(verweigert(letzter) ? VERWEIGERT_SATZ : KEIN_GERAET_SATZ);
  try {
    return await arbeit();
  } finally {
    strom.getTracks().forEach((t) => t.stop());
  }
}
