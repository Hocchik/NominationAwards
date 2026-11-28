import "server-only";

import { headers } from "next/headers";
import { connection } from "next/server";
import type { Event } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getAdvanceBlockers, type PhaseContext } from "./phases";
import { scheduledPhase } from "./schedule";
import { movePhase } from "./transition";

// La app maneja un solo evento a la vez (la premiación del grupo).

export async function getCurrentEvent(): Promise<Event | null> {
  const event = await prisma.event.findFirst();
  return event && applySchedule(event);
}

/**
 * Si el horario de votación ya llegó (o ya pasó), avanza la fase antes de
 * devolver el evento. El cambio es atómico: si dos visitas llegan a la vez,
 * solo una lo aplica y la otra lee el resultado.
 */
export async function applySchedule(event: Event): Promise<Event> {
  const scheduled =
    event.phase === "SETUP"
      ? Boolean(event.nominationsOpenAt)
      : event.phase === "NOMINATIONS"
        ? Boolean(event.nominationsCloseAt)
        : (event.phase === "FINALISTS_READY" || event.phase === "VOTING") &&
          Boolean(event.votingOpensAt || event.votingClosesAt);
  if (!scheduled) return event;

  await connection(); // la hora se lee en cada petición, nunca en el prerender
  const now = new Date();
  // Las mismas condiciones que pide el botón para abrir la sala.
  const readyToNominate =
    event.phase === "SETUP" &&
    event.nominationsOpenAt !== null &&
    now >= event.nominationsOpenAt &&
    getAdvanceBlockers(await getPhaseContext(event)).length === 0;
  const readyToOpen =
    event.phase === "FINALISTS_READY" &&
    Boolean(event.votePublicKey) &&
    (await prisma.category.count({ where: { eventId: event.id, activeForVote: true } })) > 0;
  const next = scheduledPhase({
    phase: event.phase,
    now,
    readyToNominate,
    nominationsOpenAt: event.nominationsOpenAt,
    nominationsCloseAt: event.nominationsCloseAt,
    votingOpensAt: event.votingOpensAt,
    votingClosesAt: event.votingClosesAt,
    readyToOpen,
  });
  if (!next) return event;

  // Al cerrar una urna por horario, sus sobres pierden el nombre en la misma
  // transacción (regla 2), igual que con el botón del panel.
  await movePhase(event.id, event.phase, next);
  return (await prisma.event.findUnique({ where: { id: event.id } })) ?? event;
}

/**
 * Categorías en el orden de la sala: primero las de premio y luego las
 * honoríficas (decisión del usuario, 2026-11-21), cada grupo en su orden.
 * Con sus opciones (profes, eventos, frases) si las tienen.
 */
export async function getCategories(eventId: string) {
  const categories = await prisma.category.findMany({
    where: { eventId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { options: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] } },
  });
  return sortByType(categories);
}

/** Premio antes que honorífica, sin cambiar el orden dentro de cada grupo. */
export function sortByType<T extends { type: "PRIZE" | "HONORARY" }>(categories: T[]): T[] {
  return [...categories.filter((c) => c.type === "PRIZE"), ...categories.filter((c) => c.type === "HONORARY")];
}

export async function getPhaseContext(event: Event): Promise<PhaseContext> {
  await connection(); // usa la hora actual: se calcula en cada petición
  const [categoryCount, guestCount, activePrizeCount, activeHonoraryCount] = await Promise.all([
    prisma.category.count({ where: { eventId: event.id } }),
    prisma.participant.count({ where: { eventId: event.id } }),
    prisma.category.count({ where: { eventId: event.id, activeForVote: true, type: "PRIZE" } }),
    prisma.category.count({ where: { eventId: event.id, activeForVote: true, type: "HONORARY" } }),
  ]);
  return {
    phase: event.phase,
    categoryCount,
    guestCount,
    activePrizeCount,
    activeHonoraryCount,
    maxPrizeCategories: event.maxPrizeCategories,
    hasNominationKey: Boolean(event.nominationPublicKey),
    hasVoteKey: Boolean(event.votePublicKey),
    nominationsOpenAt: event.nominationsOpenAt,
    nominationsCloseAt: event.nominationsCloseAt,
    votingOpensAt: event.votingOpensAt,
    votingClosesAt: event.votingClosesAt,
    now: new Date(),
  };
}

/**
 * Dirección pública de la app. Usa APP_URL si está definida (recomendado en
 * Vercel); si no, el host con el que se abrió el panel.
 */
export async function getBaseUrl(): Promise<string> {
  const base = process.env.APP_URL?.replace(/\/+$/, "");
  if (base) return base;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Link público de la sala: la raíz del sitio, el único que se comparte con el grupo. */
export async function getRoomUrl(): Promise<string> {
  return `${await getBaseUrl()}/`;
}
