"use server";

import type { EventPhase } from "@/generated/prisma/enums";
import type { OfflineCeremonyData } from "@/lib/ceremony/offlineFile";
import { requireAdmin } from "@/lib/auth/admin";
import { prisma } from "@/lib/db";
import { ceremonyCategories } from "@/lib/event/ceremony";
import { getCurrentEvent } from "@/lib/event/queries";
import { unlinkClosedUrns } from "@/lib/event/transition";

// Ceremonia (CLAUDE.md §3, paso 7). Antes de tocar este archivo, releer la
// sección 4: el servidor entrega los votos cifrados y nada más; se abren en
// el navegador de la ceremonia con la llave del notario.

/** Los votos sellados, sin nombre y en orden de id (reglas 2 y 9). */
async function sealedVotes(eventId: string, phase: EventPhase): Promise<string[]> {
  // Antes de entregarlos, ningún sobre puede llevar nombre (regla 2): ya se
  // arrancaron al cerrar la votación; esto es una red de seguridad.
  await unlinkClosedUrns(prisma, eventId, phase);
  const ballots = await prisma.ballot.findMany({
    where: { eventId, phase: "VOTE", setAside: false }, // los apartados nunca se abren
    select: { ciphertext: true },
    orderBy: { id: "asc" }, // UUID aleatorio, nunca por orden de llegada (regla 9)
  });
  return ballots.map((b) => b.ciphertext);
}

export async function getVoteBallotsAction(): Promise<
  { ok: true; ciphertexts: string[] } | { ok: false; message: string }
> {
  await requireAdmin();
  const event = await getCurrentEvent();
  // Solo en la fase de ceremonia: abrir los votos antes sería ver resultados
  // antes de tiempo, y avanzar a «Ceremonia» queda a la vista en el panel.
  if (!event || event.phase !== "CEREMONY") {
    return { ok: false, message: "El evento todavía no está en la ceremonia." };
  }
  return { ok: true, ciphertexts: await sealedVotes(event.id, event.phase) };
}

/**
 * Todo lo que necesita el archivo de la ceremonia sin internet (decisión del
 * usuario, 2026-11-29): los votos van SELLADOS, igual que los entrega
 * /ceremonia, y solo se abren con la llave del notario al presentar. Se puede
 * descargar desde que cierra la votación (ya no cambia ningún voto y los
 * sobres ya no tienen nombre).
 */
export async function getOfflineCeremonyAction(): Promise<
  { ok: true; data: OfflineCeremonyData } | { ok: false; message: string }
> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event || (event.phase !== "VOTING_CLOSED" && event.phase !== "CEREMONY")) {
    return { ok: false, message: "Se puede descargar cuando cierre la votación." };
  }
  if (!event.votePublicKey) return { ok: false, message: "Faltan las llaves del notario." };
  const [categories, ciphertexts] = await Promise.all([
    ceremonyCategories(event.id),
    sealedVotes(event.id, event.phase),
  ]);
  return {
    ok: true,
    data: {
      eventName: event.name,
      publicKey: event.votePublicKey,
      showWinnerPercent: event.showWinnerPercent,
      categories,
      ciphertexts,
    },
  };
}
