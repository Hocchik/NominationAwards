import { describe, expect, it } from "vitest";
import { type ScheduleInput, scheduledPhase } from "./schedule";

const at = (h: number) => new Date(Date.UTC(2026, 10, 20, h));
const base: ScheduleInput = {
  phase: "NOMINATIONS",
  now: at(12),
  nominationsOpenAt: at(8),
  nominationsCloseAt: at(18),
  votingOpensAt: at(20),
  votingClosesAt: at(22),
  readyToNominate: true,
  readyToOpen: true,
};

describe("apertura de nominaciones por horario", () => {
  const setup = { ...base, phase: "SETUP" as const };

  it("abren solas a su hora, y no antes", () => {
    expect(scheduledPhase({ ...setup, now: at(7) })).toBeNull();
    expect(scheduledPhase({ ...setup, now: at(8) })).toBe("NOMINATIONS");
  });

  it("si falta algo (llaves, invitados, categorías), no abren", () => {
    expect(scheduledPhase({ ...setup, readyToNominate: false })).toBeNull();
  });

  it("sin hora de apertura, se abren solo con el botón", () => {
    expect(scheduledPhase({ ...setup, nominationsOpenAt: null })).toBeNull();
  });

  it("si ya pasó también la hora de cierre, no se abren", () => {
    expect(scheduledPhase({ ...setup, now: at(19) })).toBeNull();
  });
});

// El horario de la votación se prueba en ballots/vote.test.ts.
describe("cierre de nominaciones por horario", () => {
  it("las nominaciones cierran solas a su hora, y no antes", () => {
    expect(scheduledPhase(base)).toBeNull();
    expect(scheduledPhase({ ...base, now: at(18) })).toBe("NOMINATIONS_CLOSED");
  });

  it("cerrar nominaciones no salta al notario aunque ya sea hora de votar", () => {
    expect(scheduledPhase({ ...base, now: at(23) })).toBe("NOMINATIONS_CLOSED");
  });

  it("sin hora de cierre, las nominaciones siguen abiertas", () => {
    expect(scheduledPhase({ ...base, now: at(23), nominationsCloseAt: null })).toBeNull();
  });
});
