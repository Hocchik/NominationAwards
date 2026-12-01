import "server-only";

import type { BallotPhase } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { categoryTitle } from "@/lib/event/categoryKinds";

// Envío atómico de una papeleta (CLAUDE.md §4, regla 4). Antes de tocar este
// archivo, releer la sección 4.
//
// Todo pasa en UNA transacción: la fase sigue abierta → se marca al
// participante (solo si no había enviado) → se guarda la papeleta. Si dos
// dispositivos envían a la vez, Postgres bloquea la fila del participante: el
// segundo vuelve a evaluar "hasNominated = false", ya no coincide, y su
// transacción se deshace sin guardar nada.
//
// La papeleta lleva el id de quien la envió SOLO mientras la urna está abierta
// («nombre por fuera del sobre», regla 2), para poder botarla si votó otra
// persona en su nombre. Al cerrar la fase se borra (lib/event/transition.ts).

const PHASE_OPEN = { NOMINATION: "NOMINATIONS", VOTE: "VOTING" } as const;
const NOT_SENT = { NOMINATION: { hasNominated: false }, VOTE: { hasVoted: false } } as const;
const SENT = { NOMINATION: { hasNominated: true }, VOTE: { hasVoted: true } } as const;

export type RecordResult = { ok: true } | { ok: false; reason: "closed" | "already-sent" };

class Rejected<R extends string> extends Error {
  constructor(readonly reason: R) {
    super(reason);
  }
}

export async function recordBallot(input: {
  eventId: string;
  participantId: string;
  phase: BallotPhase;
  ciphertext: string;
}): Promise<RecordResult> {
  try {
    await prisma.$transaction(async (tx) => {
      const open = await tx.event.count({
        where: { id: input.eventId, phase: PHASE_OPEN[input.phase] },
      });
      if (open !== 1) throw new Rejected("closed");

      const marked = await tx.participant.updateMany({
        where: { id: input.participantId, eventId: input.eventId, ...NOT_SENT[input.phase] },
        data: SENT[input.phase],
      });
      if (marked.count !== 1) throw new Rejected("already-sent");

      // Si un reseteo le dejó un sobre apartado, con esta papeleta nueva ya no
      // se puede deshacer: se bota sin abrirlo (nunca hay dos papeletas suyas).
      await tx.ballot.deleteMany({
        where: { eventId: input.eventId, phase: input.phase, participantId: input.participantId, setAside: true },
      });

      await tx.ballot.create({
        data: {
          eventId: input.eventId,
          phase: input.phase,
          ciphertext: input.ciphertext,
          participantId: input.participantId,
        },
      });
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof Rejected) return { ok: false, reason: error.reason as "closed" | "already-sent" };
    throw error;
  }
}

export type DiscardResult = { ok: true } | { ok: false; reason: "closed" | "not-found" };

/**
 * Aparta el sobre de una persona mientras la urna sigue abierta (el admin lo
 * usa si alguien votó en nombre de otro). En la misma transacción la deja
 * volver a enviar y cierra las sesiones abiertas con su nombre, para que la
 * persona real entre de nuevo y vote.
 *
 * El sobre apartado no se abre ni se cuenta. Si fue un error, «Deshacer
 * reseteo» lo devuelve (restoreBallot) mientras la persona no haya enviado
 * otro; si envía otro, o cierra la urna, se borra (decisión del usuario,
 * 2026-11-28). El admin nunca ve el contenido del sobre.
 */
export async function discardBallot(input: {
  eventId: string;
  participantId: string;
  phase: BallotPhase;
}): Promise<DiscardResult> {
  try {
    await prisma.$transaction(async (tx) => {
      const open = await tx.event.count({
        where: { id: input.eventId, phase: PHASE_OPEN[input.phase] },
      });
      if (open !== 1) throw new Rejected("closed");

      const removed = await tx.ballot.updateMany({
        where: { eventId: input.eventId, phase: input.phase, participantId: input.participantId, setAside: false },
        data: { setAside: true },
      });
      // Sin su sobre no se puede devolver el envío: quedarían dos papeletas suyas.
      if (removed.count !== 1) throw new Rejected("not-found");

      await tx.participant.updateMany({
        where: { id: input.participantId, eventId: input.eventId },
        data: { ...NOT_SENT[input.phase], sessionVersion: { increment: 1 } },
      });
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof Rejected) return { ok: false, reason: error.reason as "closed" | "not-found" };
    throw error;
  }
}

export type RestoreResult = { ok: true } | { ok: false; reason: "closed" | "already-sent" | "not-found" };

/**
 * «Deshacer reseteo»: devuelve a la urna, tal cual y sin abrirlo, el sobre que
 * un reseteo apartó, y la persona vuelve a quedar como que ya envió. Solo
 * mientras la urna sigue abierta y la persona no haya enviado otro.
 */
export async function restoreBallot(input: {
  eventId: string;
  participantId: string;
  phase: BallotPhase;
}): Promise<RestoreResult> {
  try {
    await prisma.$transaction(async (tx) => {
      const open = await tx.event.count({
        where: { id: input.eventId, phase: PHASE_OPEN[input.phase] },
      });
      if (open !== 1) throw new Rejected("closed");

      // Mismo candado que el envío: si a la vez la persona está enviando otra
      // papeleta, solo una de las dos operaciones pasa.
      const marked = await tx.participant.updateMany({
        where: { id: input.participantId, eventId: input.eventId, ...NOT_SENT[input.phase] },
        data: SENT[input.phase],
      });
      if (marked.count !== 1) throw new Rejected("already-sent");

      const restored = await tx.ballot.updateMany({
        where: { eventId: input.eventId, phase: input.phase, participantId: input.participantId, setAside: true },
        data: { setAside: false },
      });
      if (restored.count !== 1) throw new Rejected("not-found");
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof Rejected) {
      return { ok: false, reason: error.reason as "closed" | "already-sent" | "not-found" };
    }
    throw error;
  }
}

export type RemoveGuestResult =
  | { ok: true; droppedFrom: string[] }
  | { ok: false; reason: "finalist-voting"; categories: string[] };

/**
 * Quita un nombre de la lista de invitados. Si ya envió su sobre en la urna
 * que está abierta, ese sobre también se bota; los de urnas ya cerradas no se
 * pueden identificar (ya no llevan nombre) y siguen contando.
 *
 * Si ya es finalista (decisión del usuario, 2026-12-01): antes de que abra la
 * votación sale de esos finalistas (solo o en pareja); con la votación abierta
 * no se puede quitar, porque ya hay votos con esas opciones. Si es el autor de
 * una frase finalista, la frase se queda y su autor pasa a «de fuera».
 */
export async function removeGuest(input: { eventId: string; participantId: string }): Promise<RemoveGuestResult> {
  return prisma.$transaction(async (tx) => {
    const event = await tx.event.findUniqueOrThrow({ where: { id: input.eventId }, select: { phase: true } });
    const finalists = await tx.finalist.findMany({
      where: {
        category: { eventId: input.eventId },
        OR: [{ participantId: input.participantId }, { partnerParticipantId: input.participantId }],
      },
      select: { id: true, authorName: true, category: { select: { name: true, framing: true } } },
    });
    const asNominee = finalists.filter((f) => !f.authorName);
    const asAuthor = finalists.filter((f) => f.authorName);
    const titles = (list: typeof finalists) => [...new Set(list.map((f) => categoryTitle(f.category)))];
    if (asNominee.length > 0 && event.phase === "VOTING") {
      return { ok: false, reason: "finalist-voting", categories: titles(asNominee) };
    }
    await tx.finalist.deleteMany({ where: { id: { in: asNominee.map((f) => f.id) } } });
    await tx.finalist.updateMany({ where: { id: { in: asAuthor.map((f) => f.id) } }, data: { participantId: null } });
    await tx.ballot.deleteMany({ where: { eventId: input.eventId, participantId: input.participantId } });
    await tx.participant.deleteMany({ where: { id: input.participantId, eventId: input.eventId } });
    return { ok: true, droppedFrom: titles(asNominee) };
  });
}
