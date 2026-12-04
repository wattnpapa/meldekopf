/**
 * Herkunft: neu in der Meldekopf-App. Automatischer Druck: welche Einheiten warten, je Einheit ein Ausdruck, Halt bei
 * Fehler und bei vielen Einheiten auf einmal, Schalter in der Ansicht. Als .tsx wegen localStorage und DOM (jsdom).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OrganisationsTyp, PersonalErfassung, SCHEMA_VERSION, jetztZeitpunkt, type Erfassungsbogen } from "@bos/eeb-format/model";
import { EinsatzArt, MeldeStatus, type Einsatzsammlung, type MeldeEintrag } from "@bos/meldekopf/einsaetze";
import {
  STAPEL_GRENZE,
  autodruckAbgleichen,
  autodruckAusschalten,
  autodruckEinschalten,
  autodruckFuerTest,
  autodruckVerwerfen,
  autodruckWeiter,
} from "./autodruck";
import { AutodruckBlock } from "./autodruck-block";
import { AUTODRUCK_SCHLUESSEL, autodruckLaden } from "./einstellung";
import { alleAuftraege, erledigtBereinigt, wartendeAuftraege } from "./wartend";

function bogen(ort: string): Erfassungsbogen {
  return {
    schemaVersion: SCHEMA_VERSION,
    stand: jetztZeitpunkt(),
    einheit: { organisation: OrganisationsTyp.THW, einheitsTyp: { freitext: "B" }, hierarchie: [{ bezeichnung: { freitext: "Ort" }, name: ort }] },
    einsatz: { zeitraumVon: 0, zeitraumBis: 0, ortAuftrag: "" },
    personalErfassung: PersonalErfassung.NUR_STAERKE,
    staerkeManuell: { fuehrer: 0, unterfuehrer: 2, mannschaft: 7, gesamt: 9 },
    personal: [],
    fahrzeuge: [],
    sofortbedarf: { ruhezeitErforderlich: false, unterbringung: false, verpflegungPersonen: 0, dieselLiter: 0, benzinLiter: 0, gemischLiter: 0 },
  } as Erfassungsbogen;
}

function eintrag(id: string, einheit: string, empfangenAm: number, mehr: Partial<MeldeEintrag> = {}): MeldeEintrag {
  return { id, einheitSchluessel: einheit, empfangenAm, quelle: "scan", status: MeldeStatus.ANWESEND, bogen: bogen(einheit), ...mehr };
}

function sammlung(id: string, eintraege: MeldeEintrag[], mehr: Partial<Einsatzsammlung> = {}): Einsatzsammlung {
  return { id, name: id, art: EinsatzArt.EINSATZ, angelegt: 1, geaendert: 1, eintraege, ...mehr };
}

/** Lässt die Schlange bis zum nächsten Halt durchlaufen. */
const durchlaufen = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });

describe("wartende Aufträge", () => {
  it("nennt je Einheit einen Auftrag mit der jüngsten Fassung, in der Reihenfolge des Eintreffens", () => {
    const s = sammlung("s1", [eintrag("b1", "Bremen", 20), eintrag("a1", "Aurich", 10), eintrag("a2", "Aurich", 30)]);
    const alle = alleAuftraege([s]);
    expect(alle.map((a) => a.schluessel)).toEqual(["s1|Aurich", "s1|Bremen"]);
    expect(alle[0]?.eintrag.id).toBe("a2");
  });

  it("lässt abgeteilte und zusammengeführte Teile, erledigte Einheiten und Sammlungen im Papierkorb aus", () => {
    const s = sammlung("s1", [
      eintrag("a1", "Aurich", 10),
      eintrag("t1", "Teil", 20, { quelle: "aufteilung", stammtVon: { einheitSchluessel: "Aurich", abgeteiltAm: 20 } }),
      eintrag("z1", "Zusammen", 30, { quelle: "zusammenfuehrung" }),
      eintrag("b1", "Bremen", 40),
    ]);
    const weg = sammlung("s2", [eintrag("c1", "Celle", 5)], { geloeschtAm: 99 });
    expect(wartendeAuftraege([s, weg], ["s1|Aurich"]).map((a) => a.schluessel)).toEqual(["s1|Bremen"]);
  });

  it("räumt Kennungen gelöschter Sammlungen aus der Erledigt-Liste", () => {
    expect(erledigtBereinigt(["s1|a", "s2|b", "s1|c"], ["s1"])).toEqual(["s1|a", "s1|c"]);
  });
});

describe("Druckschlange", () => {
  let gedruckt: string[];
  let scheitert: string | null;

  beforeEach(() => {
    localStorage.clear();
    gedruckt = [];
    scheitert = null;
    autodruckFuerTest({
      weg: () => "still",
      pdf: async (m) => new Blob([m.id]),
      drucken: async (pdf) => {
        const id = await pdf.text();
        if (scheitert === id) throw new Error("Kein Papier.");
        gedruckt.push(id);
      },
    });
  });
  afterEach(cleanup);

  it("druckt nichts, solange ausgeschaltet", async () => {
    autodruckAbgleichen([sammlung("s1", [eintrag("a1", "Aurich", 10)])]);
    await durchlaufen();
    expect(gedruckt).toEqual([]);
  });

  it("druckt nach dem Einschalten nur, was neu eintrifft, und je Einheit einmal", async () => {
    autodruckAbgleichen([sammlung("s1", [eintrag("a1", "Aurich", 10)])]);
    expect(autodruckEinschalten()).toBe(true);
    await durchlaufen();
    expect(gedruckt).toEqual([]); // die vorhandene Einheit gilt als erledigt

    autodruckAbgleichen([sammlung("s1", [eintrag("a1", "Aurich", 10), eintrag("b1", "Bremen", 20)])]);
    await durchlaufen();
    expect(gedruckt).toEqual(["b1"]);

    // Folgemeldung derselben Einheit und ein erneutes Laden: kein zweiter Ausdruck
    autodruckAbgleichen([sammlung("s1", [eintrag("a1", "Aurich", 10), eintrag("b1", "Bremen", 20), eintrag("b2", "Bremen", 30)])]);
    await durchlaufen();
    expect(gedruckt).toEqual(["b1"]);
    expect(autodruckLaden().erledigt).toEqual(["s1|Aurich", "s1|Bremen"]);
  });

  it("merkt Erledigtes über ein Neuladen hinweg", async () => {
    autodruckEinschalten();
    const liste = [sammlung("s1", [eintrag("b1", "Bremen", 20)])];
    autodruckAbgleichen(liste);
    await durchlaufen();
    autodruckFuerTest({ weg: () => "still", pdf: async (m) => new Blob([m.id]), drucken: async () => void gedruckt.push("nochmal") });
    autodruckAbgleichen(liste);
    await durchlaufen();
    expect(gedruckt).toEqual(["b1"]);
  });

  it("hält bei einem gescheiterten Druck an, lässt den Bogen offen und druckt auf „Erneut drucken“ weiter", async () => {
    autodruckEinschalten();
    scheitert = "b1";
    render(<AutodruckBlock />);
    autodruckAbgleichen([sammlung("s1", [eintrag("b1", "Bremen", 20), eintrag("c1", "Celle", 30)])]);
    await durchlaufen();
    expect(gedruckt).toEqual([]);
    expect(screen.getByRole("alert").textContent).toContain("Automatischer Druck angehalten: Kein Papier. 2 Bögen warten.");

    scheitert = null;
    fireEvent.click(screen.getByRole("button", { name: "Erneut drucken" }));
    await durchlaufen();
    expect(gedruckt).toEqual(["b1", "c1"]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Zuletzt gedruckt:");
  });

  it("fragt, statt zu drucken, wenn sehr viele Einheiten auf einmal dazukommen; „Nicht drucken“ erledigt sie", async () => {
    autodruckEinschalten();
    const viele = Array.from({ length: STAPEL_GRENZE + 1 }, (_, i) => eintrag(`e${i}`, `Einheit${i}`, i));
    render(<AutodruckBlock />);
    autodruckAbgleichen([sammlung("s1", viele)]);
    await durchlaufen();
    expect(gedruckt).toEqual([]);
    expect(screen.getByRole("button", { name: `Alle ${STAPEL_GRENZE + 1} drucken` })).toBeTruthy();

    act(() => autodruckVerwerfen());
    await durchlaufen();
    expect(gedruckt).toEqual([]);
    expect(autodruckLaden().erledigt).toHaveLength(STAPEL_GRENZE + 1);

    autodruckAbgleichen([sammlung("s1", [...viele, eintrag("neu", "Nachzügler", 99)])]);
    await durchlaufen();
    expect(gedruckt).toEqual(["neu"]);
  });

  it("druckt nach „Alle drucken“ den ganzen Stapel", async () => {
    autodruckEinschalten();
    autodruckAbgleichen([sammlung("s1", Array.from({ length: STAPEL_GRENZE + 2 }, (_, i) => eintrag(`e${i}`, `Einheit${i}`, i)))]);
    await durchlaufen();
    act(() => autodruckWeiter());
    await act(async () => { for (let i = 0; i < 200; i++) await Promise.resolve(); });
    expect(gedruckt).toHaveLength(STAPEL_GRENZE + 2);
  });

  it("ausschalten verwirft, was wartet", async () => {
    autodruckEinschalten();
    scheitert = "b1";
    autodruckAbgleichen([sammlung("s1", [eintrag("b1", "Bremen", 20)])]);
    await durchlaufen();
    autodruckAusschalten();
    scheitert = null;
    autodruckAbgleichen([sammlung("s1", [eintrag("b1", "Bremen", 20), eintrag("c1", "Celle", 30)])]);
    await durchlaufen();
    expect(gedruckt).toEqual([]);
    expect(autodruckLaden()).toEqual({ an: false, erledigt: [] });
  });

  it("druckt einen Bogen nicht zweimal, wenn sich „erledigt“ nicht speichern lässt", async () => {
    autodruckEinschalten();
    const liste = [sammlung("s1", [eintrag("b1", "Bremen", 20)])];
    const voll = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("voll");
    });
    autodruckAbgleichen(liste);
    await durchlaufen();
    autodruckAbgleichen([...liste]);
    await durchlaufen();
    voll.mockRestore();
    expect(gedruckt).toEqual(["b1"]);
  });

  it("der Schalter schaltet ein und aus und sagt, wenn er sich nicht speichern lässt", () => {
    render(<AutodruckBlock />);
    const schalter = screen.getByRole("checkbox", { name: "Neue Einheiten automatisch drucken" }) as HTMLInputElement;
    expect(schalter.checked).toBe(false);
    fireEvent.click(schalter);
    expect(autodruckLaden().an).toBe(true);
    expect(screen.getByRole("combobox", { name: /Drucker/ })).toBeTruthy();
    fireEvent.click(schalter);
    expect(autodruckLaden().an).toBe(false);

    const voll = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("voll");
    });
    fireEvent.click(schalter);
    voll.mockRestore();
    expect(schalter.checked).toBe(false);
    expect(screen.getByRole("alert").textContent).toContain("ließ sich nicht speichern");
  });

  it("zeigt auf Geräten ohne Druckweg nichts und liest eine unlesbare Einstellung als „aus“", () => {
    autodruckFuerTest({ weg: () => "keiner" });
    const { container } = render(<AutodruckBlock />);
    expect(container.innerHTML).toBe("");
    localStorage.setItem(AUTODRUCK_SCHLUESSEL, "{kaputt");
    expect(autodruckLaden()).toEqual({ an: false, erledigt: [] });
  });
});
