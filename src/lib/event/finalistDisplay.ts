import type { NomineeKind } from "@/generated/prisma/enums";

// Cómo se muestra un finalista en Nominados, Votar y la ceremonia: su foto (la
// del finalista o, si no tiene, la del invitado), el apodo y, en las parejas,
// las dos fotos y «Gabo y Lu». Puro: el servidor le pasa los invitados.

export type FinalistKind = "person" | "pair" | "option";

export interface GuestInfo {
  displayName: string;
  aliases: string[];
  photoUrl: string | null;
}

export interface FinalistRow {
  displayName: string;
  participantId: string | null;
  partnerParticipantId?: string | null;
  optionId?: string | null;
  photoUrl: string | null;
  blurb?: string | null;
  /** Quién dijo la frase (texto libre con autor); si es del grupo, participantId es el autor. */
  authorName?: string | null;
}

export interface FinalistDisplay {
  kind: FinalistKind;
  photoUrl: string | null;
  /** La foto de la otra mitad (solo parejas). */
  partnerPhotoUrl: string | null;
  /** Apodo para «¡Felicidades, Gabo!»; en parejas, «Gabo y Lu». */
  nickname: string | null;
  /** Referente de fuera del grupo (ni invitado ni opción); en una frase, que el autor es de fuera. */
  external: boolean;
  /** Quién dijo la frase («— Gabriel Mendoza»); null si no es una frase con autor. */
  author: string | null;
  /** Pareja con foto propia (la que subió el organizador): se usa entera, sin partirla. */
  jointPhoto?: boolean;
}

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

export function kindOf(nomineeKind: NomineeKind | undefined): FinalistKind {
  return nomineeKind === "PAIR" ? "pair" : nomineeKind === "OPTION" ? "option" : "person";
}

export function finalistDisplay(f: FinalistRow, guests: Map<string, GuestInfo>, nomineeKind?: NomineeKind): FinalistDisplay {
  const a = f.participantId ? guests.get(f.participantId) : undefined;
  if (f.partnerParticipantId) {
    let first = a;
    let second = guests.get(f.partnerParticipantId);
    // El nombre de la pareja va en orden alfabético («Ana Luna y Andrés Pineda»)
    // y las fotos deben seguir ese mismo orden: la de la izquierda es la del
    // primer nombre. (Los finalistas guardados antes podían tener las personas
    // al revés: se acomodan aquí, sin tocar la base.)
    if (first && second && !f.displayName.startsWith(`${first.displayName} y `) && f.displayName.startsWith(`${second.displayName} y `)) {
      [first, second] = [second, first];
    }
    const b = second;
    const short = (g: GuestInfo | undefined) => (g ? (g.aliases[0] ?? firstName(g.displayName)) : null);
    const both = [short(first), short(b)].filter(Boolean);
    // Sin foto propia, las dos fotos de Participantes partidas al medio; con una
    // foto conjunta subida en Finalistas, esa foto entera (decisión del usuario, 2026-12-05).
    const joint = Boolean(f.photoUrl);
    return {
      kind: "pair",
      photoUrl: f.photoUrl ?? first?.photoUrl ?? null,
      partnerPhotoUrl: joint ? null : (b?.photoUrl ?? null),
      jointPhoto: joint,
      nickname: both.length === 2 ? both.join(" y ") : null,
      external: false,
      author: null,
    };
  }
  // Una frase con autor: la foto es la de quien la dijo (si es del grupo).
  if (nomineeKind === "TEXT" && f.authorName) {
    return {
      kind: "option",
      photoUrl: f.photoUrl ?? a?.photoUrl ?? null,
      partnerPhotoUrl: null,
      nickname: null,
      external: f.participantId === null,
      author: f.authorName,
    };
  }
  // Opciones del organizador y textos libres (frases, profes): sin apodo ni «de fuera».
  if (f.optionId || nomineeKind === "TEXT" || nomineeKind === "DIRECT") {
    return { kind: "option", photoUrl: f.photoUrl, partnerPhotoUrl: null, nickname: null, external: false, author: null };
  }
  return {
    kind: "person",
    photoUrl: f.photoUrl ?? a?.photoUrl ?? null,
    partnerPhotoUrl: null,
    nickname: a?.aliases[0] ?? null,
    external: f.participantId === null,
    author: null,
  };
}

/** Los invitados que aparecen como finalistas (para buscar sus fotos y apodos). */
export function finalistGuestIds(categories: { finalists: FinalistRow[] }[]): string[] {
  return [
    ...new Set(
      categories.flatMap((c) =>
        c.finalists.flatMap((f) => [f.participantId, f.partnerParticipantId].filter((id): id is string => Boolean(id))),
      ),
    ),
  ];
}
