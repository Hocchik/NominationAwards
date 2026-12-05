import { describe, expect, it } from "vitest";
import { finalistDisplay } from "./finalistDisplay";

const guests = new Map([
  ["a", { displayName: "Ana Torres", aliases: ["Anita"], photoUrl: "data:image/jpeg;base64,QQ==" }],
  ["b", { displayName: "Bruno Díaz", aliases: [], photoUrl: "data:image/jpeg;base64,Qg==" }],
]);
const pair = { displayName: "Ana Torres y Bruno Díaz", participantId: "a", partnerParticipantId: "b", optionId: null, photoUrl: null };

describe("foto de una pareja", () => {
  it("sin foto propia, usa las dos fotos de Participantes (partidas al medio)", () => {
    const shown = finalistDisplay(pair, guests, "PAIR");
    expect(shown).toMatchObject({ kind: "pair", photoUrl: guests.get("a")!.photoUrl, partnerPhotoUrl: guests.get("b")!.photoUrl, jointPhoto: false });
  });

  it("con una foto conjunta subida en Finalistas, usa esa foto entera", () => {
    const shown = finalistDisplay({ ...pair, photoUrl: "data:image/jpeg;base64,Sk9JTlQ=" }, guests, "PAIR");
    expect(shown).toMatchObject({ kind: "pair", photoUrl: "data:image/jpeg;base64,Sk9JTlQ=", partnerPhotoUrl: null, jointPhoto: true });
    expect(shown.nickname).toBe("Anita y Bruno"); // sigue siendo pareja: «¡Felicidades a los dos!»
  });

  it("las fotos siguen el orden del nombre aunque las personas estén guardadas al revés", () => {
    // El nombre va en orden alfabético; aquí la primera persona guardada es Bruno.
    const shown = finalistDisplay({ ...pair, participantId: "b", partnerParticipantId: "a" }, guests, "PAIR");
    expect(shown.photoUrl).toBe(guests.get("a")!.photoUrl); // Ana, la del primer nombre, a la izquierda
    expect(shown.partnerPhotoUrl).toBe(guests.get("b")!.photoUrl);
    expect(shown.nickname).toBe("Anita y Bruno");
  });
});
