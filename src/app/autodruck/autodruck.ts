/**
 * Herkunft: neu in der Meldekopf-App.
 *
 * Automatischer Druck: Sobald eine Einheit neu in einer Sammlung steht, geht ihr Erfassungsbogen auf den Drucker,
 * ein Bogen nach dem anderen. Der Zustand liegt außerhalb der Komponenten (wie tor/tor-zustand.ts), weil gedruckt
 * wird, wo immer die App gerade steht (Startseite, Schnellerfassung, Einsatzansicht), der Schalter aber nur in der
 * Einsatzansicht sitzt. Geladen wird das Modul erst bei Bedarf (anschluss.ts).
 *
 * Drei Sicherungen gegen falsches Papier:
 *   - Je Einheit ein Ausdruck. Was gedruckt, verworfen oder beim Einschalten schon da war, steht als erledigt im
 *     Gerät (einstellung.ts) und überlebt ein Neuladen. Ein Bogen, dessen Druck scheitert, bleibt offen.
 *   - Scheitert ein Druck, hält die Schlange an und sagt es, statt still weiterzuversuchen.
 *   - Kommen auf einen Schlag mehr als {@link STAPEL_GRENZE} Einheiten dazu (eingelesene Einsatz-Datei, Abgleich mit
 *     einem zweiten Gerät), wird gefragt statt gedruckt.
 * Sind mehrere Fenster der App offen, druckt genau eines (Web Locks); die anderen zeigen den Stand.
 */
import { useSyncExternalStore } from "react";
import type { Einsatzsammlung, MeldeEintrag } from "@bos/meldekopf/einsaetze";
import { einsaetzePapierkorb } from "../einsaetze-lesen";
import { einheitAnzeigename } from "../hilfen";
import { fehlerText } from "../nachladen";
import { AUTODRUCK_SCHLUESSEL, autodruckLaden, autodruckSpeichern, type AutodruckEinstellung } from "./einstellung";
import { autodruckAnschliessen } from "./anschluss";
import { druckWeg, pdfDrucken, type DruckWeg } from "./drucker";
import { alleAuftraege, erledigtBereinigt, wartendeAuftraege, type DruckAuftrag } from "./wartend";

/** Mehr neue Einheiten auf einmal druckt die App nicht ungefragt. */
export const STAPEL_GRENZE = 10;

export interface AutodruckStand {
  weg: DruckWeg;
  an: boolean;
  drucker: string | undefined;
  lauf: "ruht" | "druckt" | "angehalten";
  /** Warum die Schlange steht: ein gescheiterter Druck (mit Text) oder zu viele Einheiten auf einmal. */
  halt: { art: "fehler"; text: string } | { art: "viele" } | null;
  /** Wie viele Bögen warten (der gerade laufende zählt mit). */
  wartend: number;
  /** Einheit, deren Bogen gerade gedruckt wird. */
  aktuell: string | null;
  zuletzt: { name: string; um: number } | null;
  /** false = ein anderes Fenster dieser App druckt. */
  druckstelle: boolean;
}

interface Wege {
  pdf: (m: MeldeEintrag) => Promise<Blob>;
  drucken: (pdf: Blob, drucker: string | undefined) => Promise<void>;
  weg: () => DruckWeg;
}

const ECHTE_WEGE: Wege = {
  // Erst beim ersten Bogen geladen: pdfmake samt Schriften gehört nicht ins Startbündel.
  pdf: async (m) => (await import("../weitergabe/pdf")).meldungPdfBlob(m),
  drucken: pdfDrucken,
  weg: druckWeg,
};

let wege = ECHTE_WEGE;
let einstellung: AutodruckEinstellung = autodruckLaden();
let einsaetze: readonly Einsatzsammlung[] = [];
/** Erledigt, aber (noch) nicht im Speicher: Ein voller Speicher darf keinen Bogen zweimal drucken. */
let nurHier = new Set<string>();
let laeuft = false;
// Ohne Web Locks (ältere Browser) gibt es keine Absprache zwischen Fenstern; dann druckt jedes.
let druckstelle = typeof navigator === "undefined" || !navigator.locks;
let lauf: AutodruckStand["lauf"] = "ruht";
let halt: AutodruckStand["halt"] = null;
let aktuell: string | null = null;
let zuletzt: AutodruckStand["zuletzt"] = null;
let wartend: DruckAuftrag[] = [];
let stand: AutodruckStand = bild();
const horcher = new Set<() => void>();

function bild(): AutodruckStand {
  return { weg: wege.weg(), an: einstellung.an, drucker: einstellung.drucker, lauf, halt, wartend: wartend.length, aktuell, zuletzt, druckstelle };
}

function melden(): void {
  stand = bild();
  for (const h of horcher) h();
}

function erledigt(): string[] {
  return [...einstellung.erledigt, ...nurHier];
}

function erledigtMerken(schluessel: readonly string[]): void {
  const frisch = autodruckLaden();
  const vorhanden = [...einsaetze, ...einsaetzePapierkorb()].map((s) => s.id);
  const liste = erledigtBereinigt([...new Set([...frisch.erledigt, ...nurHier, ...schluessel])], vorhanden);
  einstellung = { ...frisch, erledigt: liste };
  if (autodruckSpeichern(einstellung)) nurHier = new Set();
  else for (const k of schluessel) nurHier.add(k);
}

function neuRechnen(): void {
  wartend = einstellung.an ? wartendeAuftraege(einsaetze, erledigt()) : [];
  if (lauf === "angehalten" && wartend.length === 0) {
    lauf = "ruht";
    halt = null;
  }
  if (lauf === "ruht" && wartend.length > 0 && druckstelle) {
    if (wartend.length > STAPEL_GRENZE) {
      lauf = "angehalten";
      halt = { art: "viele" };
    } else void laufen();
  }
  melden();
}

async function laufen(): Promise<void> {
  if (laeuft) return;
  laeuft = true;
  lauf = "druckt";
  halt = null;
  try {
    for (;;) {
      // Frisch gelesen: Ein anderes Fenster kann inzwischen ausgeschaltet oder den Drucker gewechselt haben.
      einstellung = autodruckLaden();
      wartend = einstellung.an && druckstelle ? wartendeAuftraege(einsaetze, erledigt()) : [];
      const auftrag = wartend[0];
      if (!auftrag) break;
      aktuell = einheitAnzeigename(auftrag.eintrag.bogen.einheit) || "Einheit ohne Namen";
      melden();
      try {
        await wege.drucken(await wege.pdf(auftrag.eintrag), einstellung.drucker);
      } catch (e) {
        lauf = "angehalten";
        halt = { art: "fehler", text: fehlerText(e) };
        aktuell = null;
        return;
      }
      erledigtMerken([auftrag.schluessel]);
      zuletzt = { name: aktuell, um: Date.now() };
    }
    lauf = "ruht";
    aktuell = null;
  } finally {
    laeuft = false;
    wartend = einstellung.an ? wartendeAuftraege(einsaetze, erledigt()) : [];
    melden();
  }
}

/** Die Sammlungen haben sich geändert (app.tsx): prüfen, ob eine Einheit neu ist. */
export function autodruckAbgleichen(liste: readonly Einsatzsammlung[]): void {
  einsaetze = liste;
  neuRechnen();
}

/**
 * Einschalten. Alles, was jetzt schon in den Sammlungen steht, gilt als erledigt: Gedruckt wird, was ab hier
 * eintrifft. false = die Einstellung ließ sich nicht speichern (Speicher voll oder gesperrt); dann bleibt es aus.
 */
export function autodruckEinschalten(): boolean {
  const neu: AutodruckEinstellung = {
    an: true,
    ...(einstellung.drucker ? { drucker: einstellung.drucker } : {}),
    erledigt: alleAuftraege(einsaetze).map((a) => a.schluessel),
  };
  if (!autodruckSpeichern(neu)) return false;
  einstellung = neu;
  nurHier = new Set();
  neuRechnen();
  return true;
}

/** Ausschalten: Was noch wartet, verfällt. Ein laufender Bogen wird noch fertig gedruckt. */
export function autodruckAusschalten(): void {
  einstellung = { an: false, ...(einstellung.drucker ? { drucker: einstellung.drucker } : {}), erledigt: [] };
  autodruckSpeichern(einstellung);
  nurHier = new Set();
  if (!laeuft) {
    lauf = "ruht";
    halt = null;
  }
  neuRechnen();
}

/** Drucker wählen (Desktop-App); `undefined` = Standarddrucker. */
export function autodruckDruckerWaehlen(name: string | undefined): void {
  const frisch = autodruckLaden();
  einstellung = { an: frisch.an, ...(name ? { drucker: name } : {}), erledigt: frisch.erledigt };
  autodruckSpeichern(einstellung);
  melden();
}

/** Nach einem Halt weiterdrucken: der gescheiterte Bogen noch einmal bzw. alle auf einmal eingetroffenen. */
export function autodruckWeiter(): void {
  if (lauf !== "angehalten") return;
  void laufen();
}

/** Was wartet, wird nicht mehr gedruckt. */
export function autodruckVerwerfen(): void {
  erledigtMerken(wartend.map((a) => a.schluessel));
  if (!laeuft) {
    lauf = "ruht";
    halt = null;
  }
  neuRechnen();
}

let gestartet = false;
/** Einmal je Fenster: Druckstelle beanspruchen und auf die Einstellung aus anderen Fenstern hören. */
function starten(): void {
  if (gestartet) return;
  gestartet = true;
  window.addEventListener("storage", (e) => {
    if (e.key !== AUTODRUCK_SCHLUESSEL && e.key !== null) return;
    einstellung = autodruckLaden();
    neuRechnen();
  });
  // Die Sperre hält, solange das Fenster lebt. Schließt das druckende Fenster, rückt das nächste nach.
  void navigator.locks
    ?.request("eeb-autodruck", () => {
      druckstelle = true;
      einstellung = autodruckLaden();
      neuRechnen();
      return new Promise<void>(() => {});
    })
    .catch(() => {
      druckstelle = true; // Sperren verweigert (z. B. unsicherer Kontext): dann druckt dieses Fenster
      neuRechnen();
    });
}

// Mit dem Laden des Moduls beginnt der Druck: Der Anschluss (anschluss.ts, in app.tsx) reicht ab jetzt jeden Stand
// der Sammlungen herein.
if (typeof window !== "undefined") {
  starten();
  autodruckAnschliessen(autodruckAbgleichen);
}

export function useAutodruckStand(): AutodruckStand {
  return useSyncExternalStore(
    (h) => {
      horcher.add(h);
      return () => void horcher.delete(h);
    },
    () => stand,
    () => stand,
  );
}

/** Nur für Tests: Wege ersetzen und den Zustand aus dem Speicher neu aufbauen. */
export function autodruckFuerTest(ersatz?: Partial<Wege>): void {
  wege = { ...ECHTE_WEGE, ...ersatz };
  einstellung = autodruckLaden();
  einsaetze = [];
  nurHier = new Set();
  laeuft = false;
  druckstelle = true;
  lauf = "ruht";
  halt = null;
  aktuell = null;
  zuletzt = null;
  wartend = [];
  melden();
}
