import type { EventPhase } from "@/generated/prisma/enums";

// Apertura y cierre de nominaciones y de la votación por horario (CLAUDE.md
// §3). No hay un proceso en segundo plano: cada vez que alguien abre la sala o
// el panel se revisa la hora y, si toca, el evento avanza de fase.

export interface ScheduleInput {
  phase: EventPhase;
  now: Date;
  nominationsOpenAt: Date | null;
  nominationsCloseAt: Date | null;
  votingOpensAt: Date | null;
  votingClosesAt: Date | null;
  /** Hay categorías, invitados y llaves del notario: sin eso no abre sola. */
  readyToNominate: boolean;
  /** Hay categorías activas y llave de votación: sin eso no se abre sola. */
  readyToOpen: boolean;
}

/** La fase que corresponde por horario, o null si no hay que cambiar nada. */
export function scheduledPhase(input: ScheduleInput): EventPhase | null {
  let phase = input.phase;
  const reached = (date: Date | null) => date !== null && input.now >= date;
  // Abrir la sala sola. Si ya pasó también la hora de cierre, no se abre: unas
  // nominaciones que nacen cerradas no le sirven a nadie (el admin ve el aviso).
  if (phase === "SETUP" && input.readyToNominate && reached(input.nominationsOpenAt) && !reached(input.nominationsCloseAt)) {
    phase = "NOMINATIONS";
  }
  // Cerrar nominaciones solo deja de recibir papeletas; abrirlas sigue siendo
  // tarea del notario, así que de aquí no se avanza más sin él.
  if (phase === "NOMINATIONS" && reached(input.nominationsCloseAt)) {
    phase = "NOMINATIONS_CLOSED";
  }
  if (phase === "FINALISTS_READY" && input.readyToOpen && reached(input.votingOpensAt)) {
    phase = "VOTING";
  }
  if (phase === "VOTING" && reached(input.votingClosesAt)) {
    phase = "VOTING_CLOSED";
  }
  return phase === input.phase ? null : phase;
}
