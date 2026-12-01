import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { movePhase } from "@/lib/event/transition";
import { discardBallot, recordBallot, removeGuest, restoreBallot } from "./record";

// Test de integración contra la base real (CLAUDE.md §12): el envío atómico y
// los «sobres con nombre» solo se pueden comprobar de verdad con Postgres.
// Crea un evento temporal y lo borra al terminar. Se corre con `npm run test:db`.

const tag = `__test__${Date.now()}`;
let eventId = "";
const ids: Record<"ana" | "bruno" | "camila", string> = { ana: "", bruno: "", camila: "" };

const send = (participantId: string, phase: "NOMINATION" | "VOTE" = "NOMINATION") =>
  recordBallot({ eventId, participantId, phase, ciphertext: "QUJD" });
const reset = (participantId: string, phase: "NOMINATION" | "VOTE" = "NOMINATION") =>
  discardBallot({ eventId, participantId, phase });
const undo = (participantId: string, phase: "NOMINATION" | "VOTE" = "NOMINATION") =>
  restoreBallot({ eventId, participantId, phase });
const count = (where: { phase?: "NOMINATION" | "VOTE"; setAside?: boolean; participantId?: string } = {}) =>
  prisma.ballot.count({ where: { eventId, ...where } });

beforeAll(async () => {
  const event = await prisma.event.create({
    data: { name: tag, roomCode: `T${Date.now().toString(36).toUpperCase()}`, phase: "NOMINATIONS" },
  });
  eventId = event.id;
  await Promise.all(
    (Object.keys(ids) as (keyof typeof ids)[]).map((key) =>
      prisma.participant
        .create({ data: { eventId, displayName: `${tag}-${key}`, normalizedName: `${tag}-${key}` } })
        .then((p) => (ids[key] = p.id)),
    ),
  );
});

afterAll(async () => {
  if (eventId) {
    await prisma.ballot.deleteMany({ where: { eventId } });
    await prisma.participant.deleteMany({ where: { eventId } });
    await prisma.event.delete({ where: { id: eventId } });
  }
  await prisma.$disconnect();
});

describe("envío atómico y sobres con nombre", () => {
  it("si la misma persona envía varias veces a la vez, solo se guarda una", async () => {
    const results = await Promise.all([send(ids.ana), send(ids.ana), send(ids.ana)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === "already-sent")).toHaveLength(2);
    expect(await prisma.ballot.count({ where: { eventId } })).toBe(1);
    expect((await prisma.participant.findUniqueOrThrow({ where: { id: ids.ana } })).hasNominated).toBe(true);
  });

  it("mientras la urna está abierta, el sobre lleva el nombre de quien lo envió y nada más", async () => {
    const ballot = await prisma.ballot.findFirstOrThrow({ where: { eventId } });
    expect(Object.keys(ballot).sort()).toEqual(["ciphertext", "eventId", "id", "participantId", "phase", "setAside"]);
    expect(ballot.participantId).toBe(ids.ana);
  });

  it("resetear aparta el sobre sin abrirlo, deja volver a enviar y cierra sus sesiones", async () => {
    const before = await prisma.participant.findUniqueOrThrow({ where: { id: ids.ana } });
    expect(await reset(ids.ana)).toEqual({ ok: true });
    const after = await prisma.participant.findUniqueOrThrow({ where: { id: ids.ana } });
    expect(after.hasNominated).toBe(false);
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    expect(await count({ setAside: true })).toBe(1);
    expect(await count({ setAside: false })).toBe(0);
    // Al enviar de nuevo, el apartado se bota: nunca hay dos papeletas suyas.
    expect(await send(ids.ana)).toEqual({ ok: true });
    expect(await count({ participantId: ids.ana })).toBe(1);
    expect(await count({ setAside: true })).toBe(0);
    // Sin sobre que apartar, no se puede devolver el envío (quedarían dos).
    expect(await reset(ids.bruno)).toEqual({ ok: false, reason: "not-found" });
  });

  it("deshacer el reseteo devuelve el mismo sobre y la persona queda como que ya envió", async () => {
    await send(ids.bruno);
    const original = await prisma.ballot.findFirstOrThrow({ where: { eventId, participantId: ids.bruno } });
    expect(await reset(ids.bruno)).toEqual({ ok: true });
    expect(await undo(ids.bruno)).toEqual({ ok: true });
    const back = await prisma.ballot.findFirstOrThrow({ where: { eventId, participantId: ids.bruno } });
    expect(back).toEqual({ ...original, setAside: false }); // el mismo sobre, sin tocar
    expect((await prisma.participant.findUniqueOrThrow({ where: { id: ids.bruno } })).hasNominated).toBe(true);
    // No se deshace dos veces ni se puede volver a enviar.
    expect(await undo(ids.bruno)).toEqual({ ok: false, reason: "already-sent" });
    expect(await send(ids.bruno)).toEqual({ ok: false, reason: "already-sent" });
    expect(await count({ participantId: ids.bruno })).toBe(1);
  });

  it("si la persona ya envió otra papeleta, el reseteo ya no se puede deshacer", async () => {
    expect(await reset(ids.ana)).toEqual({ ok: true });
    expect(await send(ids.ana)).toEqual({ ok: true });
    expect(await undo(ids.ana)).toEqual({ ok: false, reason: "already-sent" });
    expect(await count({ participantId: ids.ana })).toBe(1);
    expect(await count({ setAside: true })).toBe(0);
  });

  it("al cerrar la urna, los apartados se botan, los sobres pierden el nombre y ya no se puede resetear", async () => {
    await send(ids.camila);
    expect(await reset(ids.camila)).toEqual({ ok: true }); // queda apartado al cerrar
    expect(await movePhase(eventId, "NOMINATIONS", "NOMINATIONS_CLOSED")).toBe(true);
    expect(await prisma.ballot.count({ where: { eventId, participantId: { not: null } } })).toBe(0);
    expect(await count({ setAside: true })).toBe(0);
    expect(await count()).toBe(2); // Ana y Bruno: el de Camila nunca se cuenta
    expect(await reset(ids.bruno)).toEqual({ ok: false, reason: "closed" });
    expect(await undo(ids.camila)).toEqual({ ok: false, reason: "closed" });
    expect(await send(ids.camila)).toEqual({ ok: false, reason: "closed" });
    // Si otra pestaña ya cambió la fase, no salta de nuevo.
    expect(await movePhase(eventId, "NOMINATIONS", "NOMINATIONS_CLOSED")).toBe(false);
  });

  it("en la votación, el doble voto simultáneo también deja uno solo", async () => {
    await prisma.event.update({ where: { id: eventId }, data: { phase: "VOTING" } });
    const results = await Promise.all([send(ids.camila, "VOTE"), send(ids.camila, "VOTE")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.ballot.count({ where: { eventId, phase: "VOTE" } })).toBe(1);
    const camila = await prisma.participant.findUniqueOrThrow({ where: { id: ids.camila } });
    expect(camila.hasVoted).toBe(true);
    expect(camila.hasNominated).toBe(false); // votar no toca la marca de nominar
  });

  it("resetear un voto lo bota sin abrirlo, no toca las nominaciones y deja votar de nuevo", async () => {
    const before = await prisma.participant.findUniqueOrThrow({ where: { id: ids.camila } });
    expect(await reset(ids.camila, "VOTE")).toEqual({ ok: true });
    const after = await prisma.participant.findUniqueOrThrow({ where: { id: ids.camila } });
    expect(after.hasVoted).toBe(false);
    expect(after.sessionVersion).toBe(before.sessionVersion + 1); // se cierra la sesión del «chistoso»
    expect(await count({ phase: "VOTE", setAside: false })).toBe(0);
    expect(await count({ phase: "NOMINATION" })).toBe(2);
    expect(await send(ids.camila, "VOTE")).toEqual({ ok: true });
    expect(await count({ phase: "VOTE" })).toBe(1);
  });

  it("si deshacer y volver a votar llegan a la vez, solo pasa uno y queda un voto", async () => {
    expect(await reset(ids.camila, "VOTE")).toEqual({ ok: true });
    const results = await Promise.all([undo(ids.camila, "VOTE"), send(ids.camila, "VOTE")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await count({ phase: "VOTE", participantId: ids.camila })).toBe(1);
    expect(await count({ phase: "VOTE", setAside: false })).toBe(1);
  });

  it("quitar a alguien de la lista bota su sobre de la urna abierta; los ya cerrados siguen", async () => {
    await send(ids.bruno, "VOTE");
    await removeGuest({ eventId, participantId: ids.bruno });
    expect(await prisma.participant.count({ where: { id: ids.bruno } })).toBe(0);
    expect(await prisma.ballot.count({ where: { eventId, phase: "VOTE" } })).toBe(1); // solo el de Camila
    expect(await prisma.ballot.count({ where: { eventId, phase: "NOMINATION" } })).toBe(2);
  });

  it("al cerrar la votación, ningún voto queda con nombre", async () => {
    expect(await movePhase(eventId, "VOTING", "VOTING_CLOSED")).toBe(true);
    expect(await prisma.ballot.count({ where: { eventId, participantId: { not: null } } })).toBe(0);
  });
});

describe("quitar a un finalista de la lista", () => {
  const t = `__test_fin__${Date.now()}`;
  let ev = "";
  const people: Record<"xime" | "yago" | "zoe", string> = { xime: "", yago: "", zoe: "" };
  let phraseId = "";

  beforeAll(async () => {
    const event = await prisma.event.create({
      data: { name: t, roomCode: `F${Date.now().toString(36).toUpperCase()}`, phase: "FINALISTS_READY" },
    });
    ev = event.id;
    for (const key of Object.keys(people) as (keyof typeof people)[]) {
      people[key] = (await prisma.participant.create({ data: { eventId: ev, displayName: `${t}-${key}`, normalizedName: `${t}-${key}` } })).id;
    }
    const cat = (name: string, nomineeKind: "PERSON" | "PAIR" | "TEXT") =>
      prisma.category.create({ data: { eventId: ev, name, description: "", type: "PRIZE", nomineeKind, requireAuthor: nomineeKind === "TEXT" } });
    const person = await cat("El alma", "PERSON");
    const pair = await cat("El dúo", "PAIR");
    const text = await cat("La frase", "TEXT");
    await prisma.finalist.createMany({
      data: [
        { categoryId: person.id, displayName: "Xime", participantId: people.xime },
        { categoryId: person.id, displayName: "Zoe", participantId: people.zoe },
        { categoryId: pair.id, displayName: "Xime y Yago", participantId: people.xime, partnerParticipantId: people.yago },
      ],
    });
    phraseId = (await prisma.finalist.create({ data: { categoryId: text.id, displayName: "Ya fue", participantId: people.xime, authorName: "Xime" } })).id;
  });

  afterAll(async () => {
    if (!ev) return;
    await prisma.finalist.deleteMany({ where: { category: { eventId: ev } } });
    await prisma.category.deleteMany({ where: { eventId: ev } });
    await prisma.participant.deleteMany({ where: { eventId: ev } });
    await prisma.event.delete({ where: { id: ev } });
  });

  it("antes de la votación sale de sus finalistas (solo y en pareja); su frase queda con autor de fuera", async () => {
    const result = await removeGuest({ eventId: ev, participantId: people.xime });
    expect(result).toEqual({ ok: true, droppedFrom: ["El alma", "El dúo"] });
    expect(await prisma.finalist.count({ where: { category: { eventId: ev }, OR: [{ participantId: people.xime }, { partnerParticipantId: people.xime }] } })).toBe(0);
    const phrase = await prisma.finalist.findUniqueOrThrow({ where: { id: phraseId } });
    expect(phrase).toMatchObject({ displayName: "Ya fue", participantId: null, authorName: "Xime" });
    expect(await prisma.participant.count({ where: { id: people.xime } })).toBe(0);
  });

  it("con la votación abierta, a un finalista no se le puede quitar", async () => {
    await prisma.event.update({ where: { id: ev }, data: { phase: "VOTING" } });
    expect(await removeGuest({ eventId: ev, participantId: people.zoe })).toEqual({ ok: false, reason: "finalist-voting", categories: ["El alma"] });
    expect(await prisma.participant.count({ where: { id: people.zoe } })).toBe(1);
    // Quien no es finalista sí se puede quitar.
    expect(await removeGuest({ eventId: ev, participantId: people.yago })).toEqual({ ok: true, droppedFrom: [] });
  });
});
