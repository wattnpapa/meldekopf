/**
 * Herkunft: neu in der Meldekopf-App.
 *
 * Schalter und Stand des automatischen Drucks in der Einsatzansicht, bei den Papier-Ausgaben. Auf Geräten ohne
 * Druckweg (Android-App, Browser ohne PDF-Anzeige) steht hier nichts.
 */
import { useEffect, useState } from "react";
import { exportZeitKurz } from "../weitergabe/export-stand";
import {
  autodruckAusschalten,
  autodruckDruckerWaehlen,
  autodruckEinschalten,
  autodruckVerwerfen,
  autodruckWeiter,
  useAutodruckStand,
} from "./autodruck";
import { druckerListe, type DruckerAngabe } from "./drucker";
import "./autodruck.css";

const boegen = (n: number) => `${n} ${n === 1 ? "Bogen wartet" : "Bögen warten"}`;

export function AutodruckBlock() {
  const s = useAutodruckStand();
  const [drucker, setDrucker] = useState<DruckerAngabe[]>([]);
  const [speicherFehler, setSpeicherFehler] = useState(false);
  useEffect(() => {
    if (s.weg !== "still" || !s.an) return;
    let gilt = true;
    void druckerListe().then((liste) => gilt && setDrucker(liste));
    return () => {
      gilt = false;
    };
  }, [s.weg, s.an]);
  if (s.weg === "keiner") return null;

  // Ein gewählter Drucker, den das System nicht mehr nennt, bleibt in der Auswahl sichtbar: Sonst stünde dort
  // „Standarddrucker", während auf den alten Namen gedruckt wird.
  const fehlt = s.drucker && drucker.length > 0 && !drucker.some((d) => d.name === s.drucker);
  return (
    <div className="autodruck">
      <label className="inline">
        <input
          type="checkbox"
          checked={s.an}
          onChange={(e) => {
            setSpeicherFehler(false);
            if (!e.target.checked) autodruckAusschalten();
            else if (!autodruckEinschalten()) setSpeicherFehler(true);
          }}
        />{" "}
        Neue Einheiten automatisch drucken
      </label>
      {speicherFehler && (
        <p className="fehler" role="alert">Die Einstellung ließ sich nicht speichern (Speicher voll oder gesperrt). Der automatische Druck bleibt aus.</p>
      )}
      {!s.an && (
        <p className="hinweis">
          Für jede Einheit, die ab dem Einschalten neu eintrifft, wird ihr Erfassungsbogen einmal gedruckt
          {s.weg === "still" ? ", ohne Rückfrage." : ". Der Browser fragt bei jedem Bogen nach dem Drucker."}
        </p>
      )}
      {s.an && s.weg === "browser" && (
        <p className="hinweis">
          Der Browser zeigt bei jedem Bogen seinen Druckdialog. Ohne Rückfrage druckt die Desktop-App, oder Chrome und Edge,
          wenn sie mit <code>--kiosk-printing</code> gestartet sind.
        </p>
      )}
      {s.an && s.weg === "still" && (
        <label className="autodruck-drucker">
          Drucker{" "}
          <select value={s.drucker ?? ""} onChange={(e) => autodruckDruckerWaehlen(e.target.value || undefined)}>
            <option value="">Standarddrucker des Systems</option>
            {fehlt && <option value={s.drucker}>{s.drucker} (nicht gefunden)</option>}
            {drucker.map((d) => (
              <option key={d.name} value={d.name}>{d.anzeige}{d.standard ? " (Standard)" : ""}</option>
            ))}
          </select>
        </label>
      )}
      {s.an && !s.druckstelle && (
        <p className="hinweis" role="status">Gedruckt wird in einem anderen Fenster dieser App.</p>
      )}
      {s.an && s.druckstelle && s.halt?.art === "fehler" && (
        <div className="fehler autodruck-halt" role="alert">
          <p>
            Automatischer Druck angehalten: {s.halt.text} {boegen(s.wartend)}.
          </p>
          <div className="aktionen">
            <button type="button" onClick={autodruckWeiter}>Erneut drucken</button>{" "}
            <button type="button" onClick={autodruckVerwerfen}>Nicht mehr drucken</button>
          </div>
        </div>
      )}
      {s.an && s.druckstelle && s.halt?.art === "viele" && (
        <div className="meldung autodruck-halt" role="status">
          <p>{s.wartend} Einheiten sind auf einmal dazugekommen. So viele Bögen druckt die App nicht ungefragt.</p>
          <div className="aktionen">
            <button type="button" onClick={autodruckWeiter}>Alle {s.wartend} drucken</button>{" "}
            <button type="button" onClick={autodruckVerwerfen}>Nicht drucken</button>
          </div>
        </div>
      )}
      {s.an && s.druckstelle && !s.halt && (
        <p className="hinweis autodruck-stand" role="status">
          {s.lauf === "druckt" && s.aktuell
            ? `Druckt: ${s.aktuell}${s.wartend > 1 ? ` · ${boegen(s.wartend - 1)}` : ""}`
            : s.zuletzt
              ? `Zuletzt gedruckt: ${s.zuletzt.name}, ${exportZeitKurz(s.zuletzt.um)}. Ob Papier herauskam, sieht die App nicht.`
              : "Eingeschaltet. Der nächste Bogen wird gedruckt, sobald eine Einheit neu eintrifft."}
        </p>
      )}
    </div>
  );
}
