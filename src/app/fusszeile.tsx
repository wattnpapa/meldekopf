/**
 * Seiten-Fußzeile: Pflichtangaben (Impressum, Datenschutz als Dialoge),
 * Projektlinks, Anzeigemodus, Version und die Werkzeugzeile.
 *
 * Herkunft: Erfassungsbogen `src/app/fusszeile.tsx` (Commit f2b77f1), in
 * Phase 0 auf das gekürzt, was die leere App braucht. Die Gruppe „Daten"
 * (Datensicherung, Geräteschlüssel, Alle Daten löschen) steht seit Phase 2 in
 * daten-gruppe.tsx (Stand 441811c); der Blanko-Vordruck liegt in der
 * Einsatzansicht; die
 * Beispielbögen bleiben beim Erfassungsbogen (Übernahme-Doku, Abschnitt F).
 * Aufbau der Dialoge und der Gruppen wie dort (Audit Runde 2, R2-G3:
 * Zielmaß der Zeilen; R2-L6/R4-L2: Zweitschrift in gerechneten Tönen).
 * „Was ist neu" (useAenderungen) wie im Erfassungsbogen über die
 * Versionsnummer, die Liste in aenderungen.ts.
 */

import { Fragment, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from "react";
import { ERFASSUNGSBOGEN_URL, KAFFEE_URL, REPO_URL } from "./adressen";
import { AnzeigeSchalter } from "@bos/oberflaeche/anzeige-schalter";
import { nutzungsKanal, statistikAbgewaehlt, statistikAbwaehlen } from "./statistik";
import { WERKZEUGE, WERKZEUGE_TITEL } from "./werkzeuge";
import { DatenGruppe } from "./daten-gruppe";
import { fehlerText } from "./nachladen";
import type { Aenderung } from "./aenderungen";

const KONTAKT = "johannes.rudolph@thw-oldenburg.de";

function Dialog({ titel, dialogRef, klasse, onSchliessen, children }: {
  titel: string;
  dialogRef: RefObject<HTMLDialogElement | null>;
  klasse?: string;
  /** Feuert auch bei Esc und Backdrop-Schluss, nicht nur beim Knopf. */
  onSchliessen?: () => void;
  children: ReactNode;
}) {
  return (
    <dialog ref={dialogRef} aria-label={titel} className={klasse} onClose={onSchliessen}>
      <div className="kopfzeile">
        <h2>{titel}</h2>
        <button type="button" onClick={() => dialogRef.current?.close()}>Schließen</button>
      </div>
      {children}
    </dialog>
  );
}

/**
 * Impressum und Datenschutz stehen als eigene Bausteine, weil sie die einzigen
 * Teile der Fußzeile sind, die auf jeder Seite erreichbar bleiben müssen — auch
 * in einer schmalen Fußzeile, die den Rest weglässt.
 */
function Impressumsdialog({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  return (
    <Dialog titel="Impressum" dialogRef={dialogRef}>
      <p><strong>Angaben gemäß § 5 DDG</strong></p>
      <p>
        Johannes Rudolph<br />
        Kniphauser Straße 16<br />
        26419 Schortens<br />
        Deutschland
      </p>
      <p><strong>Kontakt</strong></p>
      <p>E-Mail: <a href={`mailto:${KONTAKT}`}>{KONTAKT}</a></p>
      <p><strong>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</strong></p>
      <p>Johannes Rudolph</p>
      <p><strong>Zum Angebot</strong></p>
      <p>
        Der Meldekopf ist ein unabhängiges Open-Source-Projekt von Johannes Rudolph
        und steht unter der EUPL-1.2 kostenfrei zur Verfügung. Gewerbliche{" "}
        <a href="./dienstleistungen.html">Dienstleistungen</a> rund um die Anwendung
        werden gesondert vereinbart; die Nutzung der freien Software setzt keinen
        Vertrag voraus.
      </p>
    </Dialog>
  );
}

function Datenschutzdialog({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  const [statistikAus, setStatistikAus] = useState(() => statistikAbgewaehlt());

  function statistikUmschalten(ereignis: ChangeEvent<HTMLInputElement>) {
    const aus = ereignis.target.checked;
    setStatistikAus(aus);
    statistikAbwaehlen(aus);
  }

  return (
    <Dialog titel="Datenschutz" dialogRef={dialogRef}>
      <h3>1. Verantwortlicher</h3>
      <p>
        Johannes Rudolph<br />
        E-Mail: <a href={`mailto:${KONTAKT}`}>{KONTAKT}</a>
      </p>
      <h3>2. Verarbeitung beim Aufruf der Website</h3>
      <p>
        Die Website wird über GitHub Pages (GitHub Inc.) ausgeliefert. Dabei verarbeitet
        GitHub technisch notwendige Verbindungsdaten (z.&nbsp;B. IP-Adresse) in
        Server-Logs zur Bereitstellung und Absicherung des Dienstes. Details:{" "}
        <a href="https://docs.github.com/site-policy/privacy-policies/github-privacy-statement"
          target="_blank" rel="noopener noreferrer">GitHub Privacy Statement</a>.
      </p>
      <h3>3. Daten in der App</h3>
      <p>
        Alles, was in der App erfasst oder aufgenommen wird, verarbeitet sie
        ausschließlich lokal auf dem eigenen Gerät. Es findet keine Übertragung an
        einen Server statt. Eine Weitergabe erfolgt nur, wenn Nutzende selbst eine
        Datei, ein PDF oder einen QR-Code erzeugen und teilen.
      </p>
      <h3>4. Speicherung im Endgerät und Reichweitenmessung</h3>
      <p>
        Es werden keine Cookies gesetzt. Die App speichert ihre Einstellungen im
        lokalen Speicher (localStorage) des Geräts: die gewählte Anzeige
        (Standard, Feld, Dunkel, Nacht) und einen Widerspruch gegen die
        Reichweitenmessung. Dort liegen auch die Einsatz-Sammlungen mit den
        Bögen der gemeldeten Einheiten, darin Namen, Funktionen und Kontaktdaten
        von Einsatzkräften, dazu ein Signaturschlüssel dieses Geräts.
      </p>
      <p>
        Fristen: 90 Tage nach der letzten Änderung eines Bogens werden die
        Personenangaben darin anonymisiert überschrieben (Übungsbögen
        ausgenommen); eine
        Sammlung, die 90 Tage nicht geändert wurde, wird gelöscht; gelöschte
        Sammlungen liegen 30 Tage im Papierkorb. Maßgeblich ist die geprüfte
        Uhr des Geräts. Sofort löschen lässt sich alles über „Alle Daten löschen"
        in der Fußzeile.
      </p>
      <p>
        Diese Einträge sind für den ausdrücklich gewünschten Dienst technisch
        erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG); eine Einwilligung ist dafür
        nicht nötig. Sie verlassen das Gerät nicht: es gibt keine Übertragung
        an einen Server, keinen Zugriff durch Dritte und keine Kennung zur
        Wiedererkennung. Gelöscht werden sie durch Löschen der Websitedaten im
        Browser.
      </p>
      <p>
        Zur Reichweitenmessung wird{" "}
        <a href="https://www.goatcounter.com/" target="_blank" rel="noopener noreferrer">
          GoatCounter
        </a>{" "}
        eingesetzt: beim Start wird einmalig ein Zählimpuls gesendet. Übertragen
        werden nur Zeitpunkt und Nutzungsart ({nutzungsKanal().titel}) sowie – im
        Browser – die verweisende Seite. Die IP-Adresse wird nicht gespeichert, es
        entsteht keine geräteübergreifende Kennung. Inhalte der App werden nicht
        übertragen. Ohne Internetverbindung unterbleibt der Impuls.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.
      </p>
      <label className="inline">
        <input type="checkbox" checked={statistikAus} onChange={statistikUmschalten} />
        Nicht mitzählen (gilt ab dem nächsten Start)
      </label>
      <h3>5. Betroffenenrechte</h3>
      <p>
        Nach Art. 15–21 DSGVO bestehen Rechte auf Auskunft, Berichtigung, Löschung,
        Einschränkung der Verarbeitung und Widerspruch. Anfragen bitte an die oben
        genannte E-Mail-Adresse. Der Reichweitenmessung wird über das Kästchen in
        Abschnitt 4 widersprochen.
      </p>
    </Dialog>
  );
}

export function Fusszeile() {
  const impressum = useRef<HTMLDialogElement>(null);
  const datenschutz = useRef<HTMLDialogElement>(null);
  const aenderungen = useAenderungen();

  return (
    <footer className="seite">
      {/* Nach Zweck gruppiert statt als eine Reihe gleich gewichteter Links:
          „was tut der Eintrag" ist die einzige Ordnung, die hier etwas
          Wahres über den Inhalt aussagt. Der Anzeige-Umschalter ist ein
          Bedienelement und kein Link — er bekommt eine eigene, benannte
          Spalte statt zwischen den Links zu stehen. */}
      <div className="fuss-gruppen">
        <DatenGruppe Dialog={Dialog} />
        <nav className="fuss-gruppe" aria-label="Rechtliches">
          <span className="fuss-titel">Rechtliches</span>
          <button type="button" className="link" onClick={() => impressum.current?.showModal()}>Impressum</button>
          <button type="button" className="link" onClick={() => datenschutz.current?.showModal()}>Datenschutz</button>
        </nav>
        <nav className="fuss-gruppe" aria-label="Projekt">
          <span className="fuss-titel">Projekt</span>
          <a href={ERFASSUNGSBOGEN_URL} target="_blank" rel="noopener noreferrer">Erfassungsbogen</a>
          <a href={`mailto:${KONTAKT}`}>Kontakt</a>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">Open Source auf GitHub</a>
          {/* Eigene Seite statt Dialog: Sie braucht eine Adresse, und in der
              App steht davon nur dieser eine Verweis. */}
          <a href="./dienstleistungen.html">Dienstleistungen</a>
          {/* Badge in reinem CSS statt Bild von shields.io: kein Fremd-Host in
              der CSP, und offline steht er genauso da. */}
          <a className="kaffee-badge" href={KAFFEE_URL} target="_blank" rel="noopener noreferrer">
            <span aria-hidden="true">☕</span> Buy Me a Coffee
          </a>
        </nav>
        <div className="fuss-gruppe">
          <span className="fuss-titel">Ansicht</span>
          <AnzeigeSchalter />
        </div>
      </div>
      <p className="fuss-marke">
        Meldekopf ·{" "}
        <button type="button" className="link fuss-version" title="Was ist neu" onClick={() => void aenderungen.oeffnen()}>
          Version {__APP_VERSION__} · Was ist neu
        </button>{" "}
        · EUPL-1.2
      </p>
      {aenderungen.dialog}

      <Impressumsdialog dialogRef={impressum} />
      <Datenschutzdialog dialogRef={datenschutz} />

      <Werkzeugzeile />
    </footer>
  );
}

/**
 * „Was ist neu" — der Änderungsverlauf (aenderungen.ts). Die Liste kommt erst
 * beim Öffnen nach (eigener Baustein im Offline-Vorrat), das Startpaket trägt
 * nur den Knopf. Herkunft: Erfassungsbogen `src/app/fusszeile.tsx`,
 * `useAenderungen`.
 */
function useAenderungen() {
  const ref = useRef<HTMLDialogElement>(null);
  const [daten, setDaten] = useState<{ liste: readonly Aenderung[]; monate: Readonly<Record<string, string>> } | null>(null);
  // Blättern je Monat, 0 = neuester: Als eine Liste wird der Verlauf schnell viele Bildschirme lang.
  const [seite, setSeite] = useState(0);
  const [fehler, setFehler] = useState("");
  const kopf = useRef<HTMLHeadingElement>(null);
  const oeffnen = async () => {
    setFehler("");
    setSeite(0);
    try {
      const m = await import("./aenderungen");
      setDaten({ liste: m.AENDERUNGEN, monate: m.MONATE });
    } catch (err) {
      setFehler(`Der Änderungsverlauf ließ sich nicht laden: ${fehlerText(err)}`);
    }
    ref.current?.showModal();
  };
  const monate = daten ? [...new Set(daten.liste.map((a) => a.datum.slice(0, 7)))] : [];
  const monat = monate[seite];
  const blaettern = (neu: number) => {
    setSeite(neu);
    // Nach dem Blättern beginnt der neue Monat oben, nicht dort, wo man im alten gerollt hatte.
    requestAnimationFrame(() => kopf.current?.scrollIntoView?.({ block: "start" }));
  };
  const leiste = monate.length > 1 && (
    <nav className="aenderungen-blaettern" aria-label="Monate blättern">
      <button type="button" disabled={seite === 0} onClick={() => blaettern(seite - 1)}>← Neuer</button>
      <span>
        {seite + 1} von {monate.length}
      </span>
      <button type="button" disabled={seite >= monate.length - 1} onClick={() => blaettern(seite + 1)}>Älter →</button>
    </nav>
  );
  const dialog = (
    <Dialog titel="Was ist neu" dialogRef={ref} klasse="rollhinweis aenderungen">
      <p className="hinweis">Installierte Fassung: Version {__APP_VERSION__}.</p>
      {fehler && <p className="fehler" role="alert">{fehler}</p>}
      {daten && monat && (
        <>
          <h3 className="aenderungen-monat" ref={kopf}>{monatsName(monat)}</h3>
          {daten.monate[monat] && <p className="aenderungen-kurz">{daten.monate[monat]}</p>}
          {daten.liste
            .filter((a) => a.datum.startsWith(monat))
            .map((a) => (
              <section key={a.datum} className="aenderung">
                <h4>{aenderungsDatumText(a.datum)}</h4>
                <ul>
                  {a.punkte.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </section>
            ))}
          {leiste}
        </>
      )}
    </Dialog>
  );
  return { oeffnen, dialog };
}

const MONATSNAMEN = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** „November 2026" aus „2026-11". */
function monatsName(jjjjmm: string): string {
  const [j, m] = jjjjmm.split("-");
  return `${MONATSNAMEN[Number(m) - 1] ?? m} ${j}`;
}

/** „08.11.2026" aus „2026-11-08" — hier statt aus aenderungen.ts, damit das Startpaket die Liste nicht mitlädt. */
function aenderungsDatumText(iso: string): string {
  const [j, m, t] = iso.split("-");
  return `${t}.${m}.${j}`;
}

/**
 * Letzte Zeile jeder Fußzeile: die Werkzeuge desselben Autors (werkzeuge.ts).
 * Der Mittelpunkt steht als eigenes, verborgenes Element zwischen den Links —
 * nicht unterstrichen, nicht angetippt, nicht vorgelesen.
 */
function Werkzeugzeile() {
  return (
    <nav className="fuss-werkzeuge" aria-label={WERKZEUGE_TITEL}>
      {WERKZEUGE.map((w, i) => (
        <Fragment key={w.href}>
          {i > 0 && <span aria-hidden="true">·</span>}
          <a href={w.href} target="_blank" rel="noopener noreferrer">{w.label}</a>
        </Fragment>
      ))}
    </nav>
  );
}
