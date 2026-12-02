/**
 * Kopplungsdialog (ADR-009): Verbirgt der Browser die Adresse des ersten Geräts, bietet der Dialog die Freigabe an und
 * baut den Code danach neu auf (Gerätetest 2026-12-02, Mac mit Chrome, iPhone mit Safari).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { kopplungsZustandSetzen, kopplungsZustandZuruecksetzen } from "./zustand";

const starten = vi.hoisted(() => vi.fn(async (_id: string) => undefined));
vi.mock("./kopplung", () => ({
  kopplungStarten: starten,
  kopplungAntwortAnnehmen: vi.fn(),
  kopplungDialogSchliessen: vi.fn(),
}));

const { default: KopplungDialog } = await import("./kopplung-dialog");

const VERBORGEN = "1b463874-85a3-4f11-80f7-01dbfac4b11e.local";

function angebot(eigene: string[], klopfer = 0) {
  act(() =>
    kopplungsZustandSetzen({
      phase: "verbindet",
      rolle: "zentrale",
      einsatzId: "e1",
      dialog: { art: "angebot", code: "MKK1.ABC", selbst: true, netz: { eigene, klopfer } },
    }),
  );
}

function mediaDevicesSetzen(getUserMedia: unknown) {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: getUserMedia ? { getUserMedia } : undefined });
}

describe("Kopplungsdialog: Adresse freigeben", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
    starten.mockClear();
  });
  afterEach(() => {
    act(() => kopplungsZustandZuruecksetzen());
    mediaDevicesSetzen(undefined);
  });

  it("bietet die Freigabe an, wenn der Browser die Adresse verbirgt", async () => {
    mediaDevicesSetzen(vi.fn());
    render(<KopplungDialog />);
    angebot([VERBORGEN]);
    expect(await screen.findByRole("button", { name: "Adresse freigeben…" })).toBeTruthy();
  });

  it("bietet nichts an, wenn die Adresse sichtbar ist oder das zweite Gerät schon anklopft", async () => {
    mediaDevicesSetzen(vi.fn());
    render(<KopplungDialog />);
    angebot(["192.168.1.20"]);
    await screen.findByAltText("Kopplungs-Code dieses Geräts");
    expect(screen.queryByRole("button", { name: "Adresse freigeben…" })).toBeNull();
    angebot([VERBORGEN], 3);
    expect(screen.queryByRole("button", { name: "Adresse freigeben…" })).toBeNull();
  });

  it("baut den Code neu auf, solange die Kamera läuft, und schließt sie danach", async () => {
    const spur = { stop: vi.fn() };
    mediaDevicesSetzen(vi.fn(async () => ({ getTracks: () => [spur] })));
    starten.mockImplementationOnce(async () => {
      expect(spur.stop).not.toHaveBeenCalled();
    });
    render(<KopplungDialog />);
    angebot([VERBORGEN]);
    fireEvent.click(await screen.findByRole("button", { name: "Adresse freigeben…" }));
    await waitFor(() => expect(spur.stop).toHaveBeenCalledOnce());
    expect(starten).toHaveBeenCalledWith("e1");
    // Verbirgt der Browser die Adresse trotzdem, bleibt der Antwort-Code als Weg.
    expect(await screen.findByText(/trotz Freigabe/)).toBeTruthy();
  });

  it("sagt bei abgelehnter Freigabe, wo sie sich erteilen lässt, und lässt den alten Code stehen", async () => {
    const e = new Error("nein");
    e.name = "NotAllowedError";
    mediaDevicesSetzen(vi.fn(async () => { throw e; }));
    render(<KopplungDialog />);
    angebot([VERBORGEN]);
    fireEvent.click(await screen.findByRole("button", { name: "Adresse freigeben…" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Einstellungen der Seite/);
    expect(starten).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Adresse freigeben…" })).toBeTruthy();
  });

  it("sagt am zweiten Gerät, was zu tun ist, wenn das erste seine Adresse verbirgt", async () => {
    render(<KopplungDialog />);
    act(() =>
      kopplungsZustandSetzen({
        phase: "verbindet",
        rolle: "sammler",
        einsatzId: "e1",
        dialog: { art: "antwort", code: "MKK1.XYZ", selbst: false, netz: { eigene: [VERBORGEN], andere: [VERBORGEN], erreichbar: false } },
      }),
    );
    expect((await screen.findByText(/Am ersten Gerät „Adresse freigeben…“ tippen/)).textContent).toMatch(/verbirgt seine Adresse/);
  });
});
