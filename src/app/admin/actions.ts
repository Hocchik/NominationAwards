"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import {
  checkAdminPassword,
  endAdminSession,
  requireAdmin,
  startAdminSession,
} from "@/lib/auth/admin";
import { prisma } from "@/lib/db";
import { ADVANCE_MODE, PHASES, PHASE_LABELS, getAdvanceBlockers, nextPhase } from "@/lib/event/phases";
import { PRESET_CATEGORIES } from "@/lib/event/presetCategories";
import { getBaseUrl, getCategories, getCurrentEvent, getPhaseContext } from "@/lib/event/queries";
import { generateRoomCode } from "@/lib/event/roomCode";
import { movePhase } from "@/lib/event/transition";
import { createSetupToken } from "@/lib/notary";
import {
  canEditCategoryText,
  canEditFinalistsCount,
  canEditMaxPrize,
  canEditNominationsClose,
  canEditSchedule,
  canEditStructure,
  canEditWinnerPercent,
} from "@/lib/event/rules";
import {
  categorySchema,
  eventNameSchema,
  eventSettingsSchema,
  durationHoursSchema,
  scheduleSchema,
} from "@/lib/event/schemas";
import type { FormState } from "@/lib/forms";

// Todas las acciones de admin empiezan con requireAdmin(): una Server Action es
// un endpoint público y se puede llamar sin pasar por la página.

const NO_EVENT: FormState = { ok: false, message: "Primero crea el evento." };

/** Lo que se escribió, para volver a llenar el formulario si hay errores. */
function formValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    // Los campos "$ACTION…" los agrega Next.js; no son del formulario.
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  }
  return values;
}

function fieldErrors(error: z.ZodError, formData: FormData): FormState {
  return { ok: false, errors: z.flattenError(error).fieldErrors, values: formValues(formData) };
}

// --- Sesión ----------------------------------------------------------------

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  if (!password) {
    return { ok: false, message: "Escribe la contraseña." };
  }
  if (!checkAdminPassword(password)) {
    // Frena los intentos por fuerza bruta; la defensa real es una contraseña larga.
    await new Promise((resolve) => setTimeout(resolve, 800));
    return { ok: false, message: "Contraseña incorrecta." };
  }
  await startAdminSession();
  redirect("/admin/evento");
}

export async function logoutAction(): Promise<void> {
  await endAdminSession();
  redirect("/admin");
}

// --- Evento ----------------------------------------------------------------

export async function createEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = eventNameSchema.safeParse(formData.get("name"));
  if (!parsed.success) {
    return { ok: false, errors: { name: parsed.error.issues.map((i) => i.message) } };
  }
  if ((await prisma.event.count()) > 0) {
    return { ok: false, message: "Ya existe un evento." };
  }
  // El código de sala es único: si justo sale uno repetido, se prueba otro.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await prisma.event.create({ data: { name: parsed.data, roomCode: generateRoomCode() } });
      refresh();
      return { ok: true };
    } catch (error) {
      const duplicated =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!duplicated) throw error;
    }
  }
  return { ok: false, message: "No se pudo generar el código de la sala. Intenta de nuevo." };
}

export async function updateEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event) return NO_EVENT;
  const { phase } = event;

  // Los campos bloqueados en esta fase llegan deshabilitados (el navegador no
  // los envía): se conserva el valor guardado aunque alguien fuerce el envío.
  const parsed = eventSettingsSchema.safeParse({
    name: formData.get("name"),
    capacity: formData.get("capacity"),
    maxPrizeCategories: canEditMaxPrize(phase)
      ? formData.get("maxPrizeCategories")
      : event.maxPrizeCategories,
    showWinnerPercent: canEditWinnerPercent(phase)
      ? formData.get("showWinnerPercent") === "on"
      : event.showWinnerPercent,
    allowNominationSkip: canEditStructure(phase)
      ? formData.get("allowNominationSkip") === "on"
      : event.allowNominationSkip,
  });
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const registered = await prisma.participant.count({ where: { eventId: event.id } });
  if (parsed.data.capacity < registered) {
    return {
      ok: false,
      errors: { capacity: [`Ya hay ${registered} registros: la capacidad no puede ser menor.`] },
    };
  }

  await prisma.event.update({ where: { id: event.id }, data: parsed.data });
  refresh();
  return { ok: true, message: "Cambios guardados." };
}

export async function updateScheduleAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event) return NO_EVENT;
  if (!canEditSchedule(event.phase)) {
    return { ok: false, message: "La votación ya cerró: el horario no se puede cambiar." };
  }
  // Ya cerradas las nominaciones, su hora no cambia ni se usa para validar: si
  // se cerraron antes con el botón, la hora programada (aún futura) no debe
  // impedir abrir la votación antes de esa hora.
  const closeEditable = canEditNominationsClose(event.phase);
  // La apertura solo se programa en Preparación; después queda la hora real.
  const openEditable = event.phase === "SETUP";
  const fail = (field: string, message: string): FormState => ({
    ok: false,
    errors: { [field]: [message] },
    values: formValues(formData),
  });

  // Las nominaciones se programan como «abren a tal hora y duran tanto»: el
  // cierre se calcula aquí, desde la apertura.
  const openInput = openEditable ? String(formData.get("nominationsOpenAt") ?? "") : (event.nominationsOpenAt?.toISOString() ?? "");
  const hours = closeEditable ? durationHoursSchema.safeParse(formData.get("nominationsHours") ?? "") : null;
  if (hours && !hours.success) return fail("nominationsHours", hours.error.issues[0]?.message ?? "Duración no válida.");
  const openDate = openInput ? new Date(openInput) : null;
  if (hours?.data && !openDate) return fail("nominationsOpenAt", "Pon primero cuándo abren las nominaciones.");
  const closeInput =
    hours?.data && openDate && !Number.isNaN(openDate.getTime())
      ? new Date(openDate.getTime() + hours.data * 3_600_000).toISOString()
      : "";

  const parsed = scheduleSchema.safeParse({
    nominationsOpenAt: openInput,
    nominationsCloseAt: closeInput,
    votingOpensAt: formData.get("votingOpensAt") ?? "",
    votingClosesAt: formData.get("votingClosesAt") ?? "",
  });
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const { nominationsOpenAt, nominationsCloseAt, ...voting } = parsed.data;
  const now = new Date();
  // Una hora ya pasada abriría o cerraría las nominaciones al instante.
  if (openEditable && nominationsOpenAt && nominationsOpenAt <= now) {
    return fail("nominationsOpenAt", "Elige una hora futura. Para abrir ahora, usa el botón de fases.");
  }
  if (closeEditable && nominationsCloseAt && nominationsCloseAt <= now) {
    return fail("nominationsHours", "Con esa duración ya habrían cerrado. Para cerrar ahora, usa el botón de fases.");
  }

  await prisma.event.update({
    where: { id: event.id },
    data: {
      ...voting,
      ...(closeEditable && { nominationsCloseAt }),
      ...(openEditable && { nominationsOpenAt }),
    },
  });
  refresh();
  return { ok: true, message: "Horario guardado." };
}

export async function advancePhaseAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event) return NO_EVENT;

  const from = z.enum(PHASES).safeParse(formData.get("from"));
  if (!from.success || from.data !== event.phase) {
    return { ok: false, message: "La fase cambió mientras tanto. Recarga la página." };
  }
  const to = nextPhase(from.data);
  if (!to || ADVANCE_MODE[from.data] !== "button") {
    return { ok: false, message: "Esta fase no se avanza con el botón." };
  }
  const blockers = getAdvanceBlockers(await getPhaseContext(event));
  if (blockers.length > 0) {
    return { ok: false, message: blockers.join(" ") };
  }

  // Solo avanza si la fase sigue siendo la misma: si dos pestañas confirman a
  // la vez, una sola gana y la otra no salta dos fases. Al cerrar una urna,
  // sus sobres pierden el nombre en la misma transacción (regla 2).
  if (!(await movePhase(event.id, from.data, to))) {
    return { ok: false, message: "La fase cambió mientras tanto. Recarga la página." };
  }
  // Abiertas a mano antes de la hora programada: queda la hora real de apertura
  // (la de cierre no cambia).
  if (to === "NOMINATIONS") {
    const now = new Date();
    if (!event.nominationsOpenAt || event.nominationsOpenAt > now) {
      await prisma.event.update({ where: { id: event.id }, data: { nominationsOpenAt: now } });
    }
  }
  refresh();
  return { ok: true, message: `Ahora: ${PHASE_LABELS[to]}.` };
}

// --- Notario ---------------------------------------------------------------

/**
 * Genera el link de configuración del notario. Se muestra UNA vez: en la base
 * queda solo su hash. Generar otro invalida el anterior.
 */
export async function createNotaryLinkAction(): Promise<FormState & { link?: string }> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event) return NO_EVENT;
  if (event.phase !== "SETUP") {
    return { ok: false, message: "El link del notario solo se genera durante la preparación." };
  }
  if (event.nominationPublicKey || event.votePublicKey) {
    return { ok: false, message: "El notario ya configuró sus llaves." };
  }
  const { token, hash } = createSetupToken();
  await prisma.event.update({ where: { id: event.id }, data: { notarySetupTokenHash: hash } });
  refresh();
  return { ok: true, link: `${await getBaseUrl()}/notario/${token}` };
}

// --- Categorías ------------------------------------------------------------

export async function createCategoryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event) return NO_EVENT;
  if (!canEditStructure(event.phase)) {
    return { ok: false, message: "Las categorías solo se crean durante la preparación." };
  }
  const parsed = categorySchema.safeParse(categoryInput(formData));
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const last = await prisma.category.aggregate({
    where: { eventId: event.id },
    _max: { sortOrder: true, revealOrder: true },
  });
  await prisma.category.create({
    // Una categoría nueva va al final de Nominados y al final de la ceremonia.
    data: { ...parsed.data, eventId: event.id, sortOrder: (last._max.sortOrder ?? -1) + 1, revealOrder: (last._max.revealOrder ?? 0) + 1 },
  });
  refresh();
  return { ok: true, message: `Categoría «${parsed.data.name}» creada.` };
}

export async function updateCategoryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event) return NO_EVENT;
  const category = await prisma.category.findFirst({
    where: { id: String(formData.get("id") ?? ""), eventId: event.id },
  });
  if (!category) return { ok: false, message: "La categoría ya no existe." };
  if (!canEditCategoryText(event.phase)) {
    return { ok: false, message: "En la ceremonia ya no se editan las categorías." };
  }
  // El tipo, qué se nomina y cuántos pone cada persona cambian las reglas (y el
  // tamaño de las papeletas): solo en preparación. Los finalistas, hasta el cierre.
  const structure = canEditStructure(event.phase);
  const input = categoryInput(formData);
  const parsed = categorySchema.safeParse({
    ...input,
    type: structure ? input.type : category.type,
    nomineeKind: structure ? input.nomineeKind : category.nomineeKind,
    maxPicks: structure ? input.maxPicks : category.maxPicks,
    minPicks: structure ? input.minPicks : category.minPicks,
    allowExternal: structure ? input.allowExternal : category.allowExternal,
    requireAuthor: structure ? input.requireAuthor : category.requireAuthor,
    finalistCount: canEditFinalistsCount(event.phase) ? input.finalistCount : category.finalistCount,
  });
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  await prisma.category.update({ where: { id: category.id }, data: parsed.data });
  refresh();
  return { ok: true };
}

/** Lo que llega del formulario de categoría (los campos bloqueados no se envían). */
function categoryInput(formData: FormData) {
  const nomineeKind = formData.get("nomineeKind") ?? "PERSON";
  return {
    name: formData.get("name"),
    description: formData.get("description"),
    type: formData.get("type"),
    framing: formData.get("framing") ?? "NORMAL",
    nomineeKind,
    maxPicks: formData.get("maxPicks") ?? 1,
    // «Obligatoria»: hay que poner al menos uno.
    minPicks: formData.get("required") === "on" ? 1 : 0,
    finalistCount: formData.get("finalistCount") ?? 4,
    // «Otro (fuera del grupo)» solo tiene sentido cuando se nomina a una persona.
    allowExternal: nomineeKind === "PERSON" && formData.get("allowExternal") === "on",
    // «¿Quién la dijo?» solo en texto libre (La mejor frase).
    requireAuthor: nomineeKind === "TEXT" && formData.get("requireAuthor") === "on",
  };
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event || !canEditStructure(event.phase)) return;
  await prisma.category.deleteMany({
    where: { id: String(formData.get("id") ?? ""), eventId: event.id },
  });
  refresh();
}

export async function moveCategoryAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event || !canEditStructure(event.phase)) return;

  const categories = await getCategories(event.id);
  const from = categories.findIndex((c) => c.id === formData.get("id"));
  const to = from + (formData.get("direction") === "up" ? -1 : 1);
  if (from < 0 || to < 0 || to >= categories.length) return;

  // Se reescribe el orden completo (0, 1, 2…): así se corrigen de paso
  // posiciones repetidas en vez de solo intercambiar dos números.
  const ordered = [...categories];
  [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
  await prisma.$transaction(
    ordered
      .map((category, index) => ({ category, index }))
      .filter(({ category, index }) => category.sortOrder !== index)
      .map(({ category, index }) =>
        prisma.category.update({ where: { id: category.id }, data: { sortOrder: index } }),
      ),
  );
  refresh();
}

/**
 * Carga las 25 categorías de Premios del Grupo (con su orden de sala y de
 * ceremonia). Solo en preparación y si todavía no hay ninguna: nunca duplica.
 */
export async function loadPresetCategoriesAction(): Promise<void> {
  await requireAdmin();
  const event = await getCurrentEvent();
  if (!event || !canEditStructure(event.phase)) return;
  if ((await prisma.category.count({ where: { eventId: event.id } })) > 0) return;
  await prisma.category.createMany({
    data: PRESET_CATEGORIES.map((c) => ({ ...c, eventId: event.id, allowExternal: false })),
  });
  refresh();
}
