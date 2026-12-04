/**
 * Die offene Einsatz-Sammlung: Einsatzansicht samt Ausgabewegen (Sammel-PDF,
 * Lageblatt, Blanko, CSV, Einsatz-Datei) und den Warnungen
 * zu Uhr und Speicher.
 *
 * Herkunft: Erfassungsbogen `src/app/app.tsx` (Commit 441811c, abgeglichen mit 1d7ed5f), der Zweig
 * „Offener Einsatz" mit `dateiAnbieten`, `einsatzDateiname`, `exportVerbuchen`,
 * `exportiereEinsatz*`, `nachtragMarke`, `sammelPdf`, `blankoVordruck`,
 * `lageblatt` und dem Export-Stand je Format (R4-W2, R4-W4, R5-L4, R5-O3,
 * R5-W5, R5-W8). Die Wege sind übernommen, nicht neu gebaut; hier stehen sie in
 * einer eigenen Komponente, weil `app.tsx` im Meldekopf nur noch Startseite und
 * Weiche trägt (Übernahme-Doku, Abschnitt E).
 *
 * Die Eingänge (Scan, Datei, Bilderstapel, Link) kommen aus
 * eingang/aufnahme.tsx (Phase 3); „Einheit manuell erfassen…" öffnet die
 * Schnellerfassung (schnellerfassung/, Phase 4), die app.tsx einhängt.
 */

import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import type { Einsatzsammlung } from "@bos/meldekopf/einsaetze";
import { arbeiten } from "@bos/oberflaeche/arbeitet";
import { DaumenQuittung } from "@bos/oberflaeche/daumen-quittung";
import { EinleseQuittung } from "@bos/oberflaeche/einlese-quittung";
import { EinsatzDetail } from "./einsaetze-ui";
import type { Aufnahme } from "./eingang/aufnahme";
import { LAGE_ABGLEICH_KURZ, teileMerker } from "./eingang/qr-stapel";
import { StapelQuittung } from "./eingang/stapel-quittung";
import { einsaetzeLaden, einsaetzePapierkorb } from "./einsaetze-lesen";
import { meldungsNummern } from "./einheiten-tabelle";
import { artMitMarke, ausgabeDateiname, blobAlsDownload, dateinameTeil } from "./hilfen";
import { LEERER_EINSATZ_TEXT, LEERE_DATEI_TEXT, einsatzLeer } from "./ausgabe-sperre";
import { istNativ, textTeilen } from "./nativ";
import { fehlerText } from "./nachladen";
import { SpeicherWarnung } from "./speicher-warnung";
import { UhrWarnung } from "./uhr-warnung";
import { einsatzDetailCsvInhalt } from "./weitergabe/bogen-csv";
import { einsatzDateiInhalt } from "./weitergabe/einsatz-transport";
import {
  exportSammlung,
  exportStaendeLaden,
  exportStandAusWeitergabe,
  exportVermerken,
  lieferungsMarke,
  vermerkFehltZusatz,
  vermerkNeuBeginnen,
  type ExportStand,
  type ExportUmfang,
  type ExportZiel,
} from "./weitergabe/export-stand";
import { lageAngabenLaden } from "./weitergabe/lage-angaben";
import { kopplungBeginnen } from "./kopplung/zustand";

import { torOeffnen, torSchliessen, useTorOffen } from "./tor/tor-zustand";

// Die Tor-Liste (Tippsuche) lädt erst, wenn jemand sie öffnet: „Kennzeichen tippen…" im Scanner oder „Fahrzeuge am Tor…".
const TorAnsicht = lazy(() => import("./tor/tor-ansicht"));
// Schalter und Stand des automatischen Drucks: nachgeladen, damit das Startbündel sie nicht trägt.
const AutodruckBlock = lazy(() => import("./autodruck/autodruck-block").then((m) => ({ default: m.AutodruckBlock })));

export function EinsatzAnsicht({
  einsatz,
  einsaetze,
  aufnahme,
  meldung,
  fehler: appFehler,
  onZurueck,
  onGeaendert,
  onGeloescht,
  onManuell,
  onBerichtigen,
  angefangeneErfassung,
  exportUmfang,
  setExportUmfang,
  offlineWarnung,
}: {
  einsatz: Einsatzsammlung;
  /** Die Eingänge (eingang/aufnahme.tsx). */
  aufnahme: Aufnahme;
  /** Rückmeldung der letzten Aufnahme oder Handlung (app.tsx). */
  meldung: string;
  fehler: string;
  /** Alle Sammlungen — die Speicherwarnung rechnet neu, sobald sie sich ändern. */
  einsaetze: Einsatzsammlung[];
  onZurueck: () => void;
  onGeaendert: () => void;
  onGeloescht: () => void;
  /** „Einheit manuell erfassen…": die Schnellerfassung für diesen Einsatz (app.tsx). */
  onManuell: () => void;
  /** „Angaben berichtigen…" an der Karte einer von Hand erfassten Einheit. */
  onBerichtigen?: (eintragId: string) => void;
  /** Name einer angefangenen Schnellerfassung dieses Einsatzes — die Löschrückfrage nennt sie. */
  angefangeneErfassung?: string;
  /**
   * Alle Bögen oder nur die neuen. Liegt in app.tsx, weil die Ansicht während
   * der Schnellerfassung nicht eingehängt ist und die Wahl sonst verlöre
   * (im Erfassungsbogen hielt sie app.tsx ebenso).
   */
  exportUmfang: ExportUmfang;
  setExportUmfang: (u: ExportUmfang) => void;
  /**
   * Offline-Vorrat noch nicht vollständig: dieselbe Zeile wie auf der
   * Startseite, auch hier, wo gearbeitet wird — ein Neuladen ohne Netz zeigte
   * sonst die Fehlerseite des Browsers (Audit Phase 6, Offline O1).
   */
  offlineWarnung?: ReactNode;
}) {
  const [fehler, setFehler] = useState("");
  const [ausgabeQuittung, setAusgabeQuittung] = useState<string | null>(null);
  const torOffen = useTorOffen();
  // Die Liste gehört zu dieser Ansicht: Mit ihr geht sie zu.
  useEffect(() => torSchliessen, []);
  // Was beim letzten Export dieses Einsatzes schon in der Sammlung stand
  // (export-stand.ts) — die Ansicht zählt daran ab, was seitdem neu ist.
  const [exportStaende, setExportStaende] = useState<Partial<Record<ExportZiel, ExportStand>>>(() => exportStaendeLaden(einsatz.id));
  const letzterEinsatz = useRef(einsatz.id);
  useEffect(() => {
    if (letzterEinsatz.current === einsatz.id) return;
    letzterEinsatz.current = einsatz.id;
    setExportStaende(exportStaendeLaden(einsatz.id));
  }, [einsatz.id]);

  async function dateiAnbieten(dateiname: string, text: string, mime: string): Promise<boolean> {
    if (istNativ()) return textTeilen(dateiname, text);
    blobAlsDownload(dateiname, new Blob([text], { type: mime }));
    return true;
  }

  function einsatzDateiname(s: Einsatzsammlung): string {
    return dateinameTeil(s.name || "einsatz");
  }

  /**
   * Nach einem gelungenen Export in diesem Format: alles, was jetzt in der
   * Sammlung steht, ist in diesem Format hinausgegangen — beim nächsten „nur
   * neue Bögen" DES FORMATS zählt es nicht mehr mit. Die anderen Formate und die
   * Weitergabe an die Ablösung bleiben unberührt (R4-W2). Ein abgebrochenes
   * Share-Sheet kommt hier nicht an (siehe Aufrufer).
   */
  function exportVerbuchen(s: Einsatzsammlung, ziel: ExportZiel) {
    const vorhanden = [...einsaetzeLaden(), ...einsaetzePapierkorb()].map((x) => x.id);
    const stand = exportVermerken(s, ziel, vorhanden);
    // R20-L3: Konnte der Vermerk nicht geschrieben werden (Speicher voll), zeigt auch die Zeile „zuletzt erzeugt“ ihn nicht;
    // sie sagte sonst „erzeugt 07:50“, während die Übergabe-Liste „noch nicht“ zeigt. Die Quittung nennt den fehlenden Vermerk.
    if (vermerkFehltZusatz() === "") setExportStaende((alt) => ({ ...alt, [ziel]: stand }));
  }

  async function exportiereEinsatz(s: Einsatzsammlung) {
    await dateiAnbieten(`eeb-einsatz-${einsatzDateiname(s)}.json`, einsatzDateiInhalt(s, undefined, lageAngabenLaden(s.id)), "application/json");
  }

  /**
   * Der Namensteil der Lieferung, für alle Formate gleich (R5-W8): ein Nachtrag
   * trägt `nachtrag-seit-<Zeitpunkt>-` im Namen — zwei gleichnamige Dateien
   * überschrieben sich im Download-Ordner (R4-W4) —, „nur neue" ohne Bezugspunkt
   * ist die ganze Lage und heißt `erste-lieferung-`, die Gesamtdatei trägt nichts.
   */
  function nachtragMarke(umfang: ExportUmfang, ziel: ExportZiel): string {
    return lieferungsMarke(umfang, exportStaende[ziel]);
  }

  /**
   * Ein Einsatz ohne Einheit liefert nur leere Dateien. Die Weitergabe meldete dann „Seit dem letzten Sammel-PDF …
   * nichts geändert", als gäbe es ein früheres PDF (R12-E5); jetzt sagen alle Ausgaben, was Sache ist.
   */
  function leererEinsatz(s: Einsatzsammlung, blockieren = false): boolean {
    if (!einsatzLeer(s)) return false;
    // Die Weitergabe hat ohne Einheit nichts zu sichern; die Tabellenformate liefern weiter (leere) Dateien, sagen es aber.
    setAusgabeQuittung(blockieren ? LEERER_EINSATZ_TEXT : LEERE_DATEI_TEXT);
    return blockieren;
  }

  /** Quittung einer Tabellendatei: Name und Ablageort, damit am Telefon klar ist, welche Datei an den Stab geht (R18-A4). */
  function dateiQuittungText(name: string, s: Einsatzsammlung): string {
    return `✓ Gespeichert: ${name} — im Download-Ordner bzw. über das Teilen-Menü abgelegt.${einsatzLeer(s) ? ` ${LEERE_DATEI_TEXT}` : ""}${vermerkFehltZusatz()}`;
  }

  async function exportiereEinsatzCsv(s: Einsatzsammlung, umfang: ExportUmfang) {
    setAusgabeQuittung(null);
    leererEinsatz(s);
    const teil = exportSammlung(s, umfang, exportStaende.csv ?? null);
    const marke = nachtragMarke(umfang, "csv");
    // Erst beim Klick geladen: der CSV-Schreiber gehört nicht ins Startbündel.
    const { einsatzCsvInhalt } = await import("./weitergabe/einsatz-csv");
    const { entfernteNummernText } = await import("./meldungs-papierkorb"); // R19-A2: Lücke in den Nummern benennen
    const name = ausgabeDateiname(artMitMarke("einsatz-uebersicht", marke), einsatzDateiname(s), "csv"); // R20-N8
    const ok = await dateiAnbieten(name, einsatzCsvInhalt(teil, meldungsNummern(s.eintraege), undefined, s.eintraege, undefined, entfernteNummernText(s.id)), "text/csv;charset=utf-8");
    if (ok) {
      exportVerbuchen(s, "csv");
      setAusgabeQuittung(dateiQuittungText(name, s));
    }
  }

  async function exportiereEinsatzCsvDetail(s: Einsatzsammlung, umfang: ExportUmfang) {
    setAusgabeQuittung(null);
    leererEinsatz(s);
    const teil = exportSammlung(s, umfang, exportStaende["csv-detail"] ?? null);
    const name = ausgabeDateiname(artMitMarke("einsatz-alle-daten", nachtragMarke(umfang, "csv-detail")), einsatzDateiname(s), "csv");
    const ok = await dateiAnbieten(name, einsatzDetailCsvInhalt(teil, meldungsNummern(s.eintraege), s.eintraege), "text/csv;charset=utf-8");
    if (ok) {
      exportVerbuchen(s, "csv-detail");
      setAusgabeQuittung(dateiQuittungText(name, s));
    }
  }

  /**
   * Sammel-PDF. Im Gesamtumfang ALLE aktuellen Meldungen — auch abgerückte und
   * Übungen: Die Datei ist die Übergabe der ganzen Sammlung und muss auch am
   * Einsatzende funktionieren, wenn niemand mehr anwesend ist (Audit
   * „Arbeitsablauf", W2; „Analog first", A1). Was zählt und was nicht,
   * unterscheidet das Blatt selbst. Beim Teilexport enthält die PDF (Seiten
   * wie eingebettete Sammlung) nur die neuen Bögen; die Vorfassung einer
   * Folgemeldung für den Diff kommt aus der ganzen Sammlung.
   */
  async function sammelPdf(s: Einsatzsammlung, umfang: ExportUmfang, weitergabe = false) {
    setFehler("");
    setAusgabeQuittung(null);
    vermerkNeuBeginnen();
    if (leererEinsatz(s, true)) return;
    const teil = exportSammlung(s, umfang, exportStaende.pdf ?? null);
    if (teil.eintraege.length === 0) {
      setFehler("Seit dem letzten Sammel-PDF ist kein Bogen neu dazugekommen und nichts geändert.");
      return;
    }
    // Sperre und „wird erzeugt…" für alle PDF-Wege gemeinsam (arbeitet.ts, R5-O3).
    await arbeiten(weitergabe ? "weitergeben" : "sammel-pdf", async () => {
      try {
        // Dynamisch: pdfmake samt eingebetteter Schriften bleibt aus dem
        // Start-Bundle heraus und wird erst beim ersten PDF geladen.
        const { einsatzPdfErzeugen } = await import("./weitergabe/pdf");
        const stand = umfang === "neue" ? exportStaende.pdf : undefined;
        const ok = await einsatzPdfErzeugen(teil, undefined, s.eintraege, stand?.zeitpunkt, weitergabe ? "" : nachtragMarke(umfang, "pdf"));
        if (!ok) return; // Share-Sheet abgebrochen — nichts übergeben
        // „Einsatz übergeben (PDF mit Daten)" geht an die Ablösung oder ins Archiv,
        // nicht an den Stab: Es hat seinen eigenen Stand (pdf.ts) und verbraucht
        // den Nachtrag-Bezugspunkt nicht (R4-W2).
        if (!weitergabe) exportVerbuchen(s, "pdf");
        // Die Bestätigung steht direkt unter den Knöpfen (R5-L4), nicht am Seitenende.
        setAusgabeQuittung(
          (umfang === "neue"
            ? `✓ Neue Bögen aus „${s.name}" als PDF gespeichert (Download-Ordner bzw. Teilen-Menü). Ob sie angekommen ist, weiß das Gerät nicht.`
            : // Die Übergabe-PDF ist Druckstück und Datenträger zugleich; „sichern" meinte daneben auch die
              // Datensicherung des Geräts (Audit Meldekopf R1, Arbeitsablauf P2-1). Die Quittung sagt beides.
              `✓ Übergabe-PDF „${s.name}" erzeugt: zum Drucken und mit allen Meldungen, Zeiten und Historie zum Einlesen — auf dem neuen Gerät über „Einsatz importieren…“. ` +
              "Sie ersetzt dort nichts, sie fügt diese Sammlung hinzu; die Datensicherung des ganzen Geräts ist ein anderer Weg (Fußzeile). " +
              "Liegt im Download-Ordner bzw. wurde über das Teilen-Menü abgelegt; übergeben ist sie erst, wenn sie bei der Ablösung oder im Archiv angekommen ist.") + vermerkFehltZusatz(),
        );
      } catch (e) {
        setFehler(`Einsatz übergeben: ${fehlerText(e)}`);
      }
    });
  }

  /** Blanko-Vordruck aus der Einsatzansicht (R3-A7). */
  async function blankoVordruck() {
    setFehler("");
    setAusgabeQuittung(null);
    await arbeiten("blanko", async () => {
      try {
        const { blankoPdfErzeugen } = await import("./weitergabe/pdf");
        if (await blankoPdfErzeugen()) {
          // Direkt unter dem Knopf (Audit Runde 6, R6-N10).
          setAusgabeQuittung("✓ Blanko-Vordruck erzeugt (2 Seiten A4, zum Ausfüllen mit der Hand).");
        }
      } catch (e) {
        setFehler(`Blanko-Vordruck: ${fehlerText(e)}`);
      }
    });
  }

  /** Einseitiges Lageblatt (nur Übersicht) — für Wand, Ablösung und Klemmbrett (A3/A4). */
  async function lageblatt(s: Einsatzsammlung) {
    setFehler("");
    setAusgabeQuittung(null);
    const leer = einsatzLeer(s);
    vermerkNeuBeginnen();
    await arbeiten("lageblatt", async () => {
      try {
        const { einsatzLageblattErzeugen } = await import("./weitergabe/pdf");
        if (await einsatzLageblattErzeugen(s)) {
          setAusgabeQuittung(
            `✓ Lageblatt erzeugt (A4 quer) — liegt im Download-Ordner bzw. wurde über das Teilen-Menü abgelegt.${leer ? ` ${LEERE_DATEI_TEXT}` : ""}${vermerkFehltZusatz()}`,
          );
        }
      } catch (e) {
        setFehler(`Lageblatt: ${fehlerText(e)}`);
      }
    });
  }

  return (
    <>
      <SpeicherWarnung stand={einsaetze} />
      {offlineWarnung}
      <UhrWarnung />
      <EinsatzDetail
        einsatz={einsatz}
        onZurueck={onZurueck}
        onGeaendert={onGeaendert}
        onScannen={() => aufnahme.scanneInEinsatz(einsatz.id)}
        onManuell={onManuell}
        onBerichtigen={onBerichtigen}
        onKoppeln={() => kopplungBeginnen(einsatz.id)}
        onTor={torOeffnen}
        angefangeneErfassung={angefangeneErfassung}
        onDateiImport={(dateien) => void aufnahme.importiereStapel(einsatz.id, dateien, [])}
        onBilderImport={(dateien) => void aufnahme.importiereStapel(einsatz.id, [], dateien)}
        onEinlesen={(daten, bilder) => void aufnahme.importiereStapel(einsatz.id, daten, bilder)}
        abgleichAnstoss={aufnahme.abgleichAnstoss}
        onKenntnisGenommen={() => {
          // R19-N6: Die Aufnahme-Meldung ist gelesen; sie bleibt nicht bis zum nächsten Einlesen stehen.
          aufnahme.setEinlese(null);
          aufnahme.setStapelBericht([]);
        }}
        abgleichKnopfImBericht={aufnahme.stapelBericht.includes(LAGE_ABGLEICH_KURZ)}
        einleseQuittung={
          <>
            <EinleseQuittung fehler={aufnahme.einlese?.fehler ?? ""} meldung={aufnahme.einlese?.meldung ?? ""} einzelheiten={aufnahme.einlese?.einzelheiten} zurueck={aufnahme.einlese?.zurueck} />
            {/* Stapel-Fortschritt und -Bericht holen sich selbst ins Bild (R2-A2). */}
            <StapelQuittung
              stand={aufnahme.stapelStand}
              onAbbrechen={aufnahme.stapelAbbrechen}
              bericht={aufnahme.stapelBericht}
              onSchliessen={() => aufnahme.setStapelBericht([])}
              onAbgleich={() => aufnahme.setAbgleichAnstoss((n) => n + 1)}
              merker={teileMerker(einsatz.id)}
            />
          </>
        }
        eingang={aufnahme.eingang}
        zusammenlegungEintragId={aufnahme.zusammenlegung?.einsatzId === einsatz.id ? aufnahme.zusammenlegung.eintragId : null}
        onExport={() => void exportiereEinsatz(einsatz)}
        onCsvExport={(umfang) => void exportiereEinsatzCsv(einsatz, umfang)}
        onCsvDetailExport={(umfang) => void exportiereEinsatzCsvDetail(einsatz, umfang)}
        onSammelPdf={(umfang) => void sammelPdf(einsatz, umfang)}
        exportStaende={exportStaende}
        onStandAusWeitergabe={(ziel) => {
          const stand = exportStandAusWeitergabe(einsatz.id, ziel, [...einsaetzeLaden(), ...einsaetzePapierkorb()].map((x) => x.id));
          if (stand) setExportStaende((alt) => ({ ...alt, [ziel]: stand }));
        }}
        exportUmfang={exportUmfang}
        onExportUmfang={setExportUmfang}
        onWeitergeben={() => void sammelPdf(einsatz, "alle", true)}
        onLageblatt={() => void lageblatt(einsatz)}
        onBlanko={() => void blankoVordruck()}
        ausgabeQuittung={ausgabeQuittung}
        autodruck={<Suspense fallback={null}><AutodruckBlock /></Suspense>}
        onGeloescht={onGeloescht}
      />
      {torOffen && (
        <Suspense fallback={null}>
          <TorAnsicht
            einsatz={einsatz}
            onGeaendert={onGeaendert}
            onSchliessen={torSchliessen}
            // In der Android-App scannt der native Scanner; den kombinierten gibt es nur im Web.
            onKamera={istNativ() ? undefined : () => { torSchliessen(); aufnahme.scanneInEinsatz(einsatz.id); }}
          />
        </Suspense>
      )}
      {(meldung || fehler || appFehler) && (
        <p className={fehler || appFehler ? "fehler" : "meldung"} role="status" style={{ textAlign: "center" }}>
          {fehler || appFehler || meldung}
        </p>
      )}
      {aufnahme.zusammenlegung && aufnahme.zusammenlegung.einsatzId === einsatz.id && (
        <DaumenQuittung
          onRueckgaengig={aufnahme.zusammenlegungZuruecknehmen}
          rueckgaengigName="Rückgängig — Meldung als eigene Einheit führen"
          onSchliessen={() => aufnahme.setZusammenlegung(null)}
        >
          {/* Handlung und Rückweg vorn, Namen hinten (R5-E4); ein einziges „Rückgängig" (R5-E3). */}
          <strong>Zusammengelegt:</strong> „{aufnahme.zusammenlegung.neu}" als Fassung von „{aufnahme.zusammenlegung.alt}" — „Rückgängig" führt sie als eigene Einheit.
        </DaumenQuittung>
      )}
    </>
  );
}
