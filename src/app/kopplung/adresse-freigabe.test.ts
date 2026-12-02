/** Adresse freigeben (ADR-009): Aufnahme nur so lange wie nötig, verständliche Sätze, wenn es nicht geht. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { adressenVerborgen, freigabeMoeglich, mitFreigabe } from "./adresse-freigabe";

function fehler(name: string): Error {
  const e = new Error(name);
  e.name = name;
  return e;
}

function strom() {
  const spur = { stop: vi.fn() };
  return { spur, strom: { getTracks: () => [spur] } as unknown as MediaStream };
}

function mediaDevicesSetzen(getUserMedia: unknown) {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: getUserMedia ? { getUserMedia } : undefined });
}

describe("Adresse freigeben", () => {
  afterEach(() => mediaDevicesSetzen(undefined));

  it("erkennt verborgene Adressen nur, wenn alle Zufallsnamen sind", () => {
    expect(adressenVerborgen(["1b463874-85a3-4f11-80f7-01dbfac4b11e.local"])).toBe(true);
    expect(adressenVerborgen(["1b463874-85a3-4f11-80f7-01dbfac4b11e.local", "192.168.1.20"])).toBe(false);
    expect(adressenVerborgen([])).toBe(false);
  });

  it("weiß, ob der Browser überhaupt fragen kann", () => {
    mediaDevicesSetzen(undefined);
    expect(freigabeMoeglich()).toBe(false);
    mediaDevicesSetzen(vi.fn());
    expect(freigabeMoeglich()).toBe(true);
  });

  it("hält die Kamera offen, bis die Arbeit fertig ist, und schließt sie danach", async () => {
    const { spur, strom: s } = strom();
    const getUserMedia = vi.fn(async () => s);
    mediaDevicesSetzen(getUserMedia);
    const arbeit = vi.fn(async () => {
      expect(spur.stop).not.toHaveBeenCalled();
      return 7;
    });
    await expect(mitFreigabe(arbeit)).resolves.toBe(7);
    expect(getUserMedia).toHaveBeenCalledWith({ video: true, audio: false });
    expect(spur.stop).toHaveBeenCalledOnce();
  });

  it("schließt die Kamera auch, wenn die Arbeit scheitert", async () => {
    const { spur, strom: s } = strom();
    mediaDevicesSetzen(vi.fn(async () => s));
    await expect(mitFreigabe(async () => { throw new Error("kaputt"); })).rejects.toThrow("kaputt");
    expect(spur.stop).toHaveBeenCalledOnce();
  });

  it("nimmt das Mikrofon, wenn es keine Kamera gibt", async () => {
    const { strom: s } = strom();
    const getUserMedia = vi.fn().mockRejectedValueOnce(fehler("NotFoundError")).mockResolvedValueOnce(s);
    mediaDevicesSetzen(getUserMedia);
    await mitFreigabe(async () => undefined);
    expect(getUserMedia).toHaveBeenLastCalledWith({ video: false, audio: true });
  });

  it("fragt nach einer Ablehnung nicht noch nach dem Mikrofon und sagt, wo die Freigabe zu erteilen ist", async () => {
    const getUserMedia = vi.fn().mockRejectedValue(fehler("NotAllowedError"));
    mediaDevicesSetzen(getUserMedia);
    const arbeit = vi.fn();
    await expect(mitFreigabe(arbeit)).rejects.toThrow(/Einstellungen der Seite/);
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(arbeit).not.toHaveBeenCalled();
  });

  it("verweist ohne Kamera und Mikrofon auf den Antwort-Code", async () => {
    mediaDevicesSetzen(vi.fn().mockRejectedValue(fehler("NotFoundError")));
    await expect(mitFreigabe(async () => undefined)).rejects.toThrow(/Antwort scannen/);
  });
});
