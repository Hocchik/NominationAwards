import { describe, expect, it } from "vitest";
import { OFFLINE_DATA_ID, type OfflineCeremonyData, buildOfflineHtml, jsonForScript, offlineFileName, scriptSafe } from "./offlineFile";

const data: OfflineCeremonyData = {
  eventName: "Premios del Grupo",
  publicKey: "pk",
  showWinnerPercent: false,
  ciphertexts: ["c2VsbGFkbw=="],
  categories: [
    {
      id: "cat",
      name: "La mejor frase",
      description: "</script><script>alert(1)</script>",
      type: "PRIZE",
      finalists: [{ id: "f", name: "Ya estoy <llegando>", photoUrl: null, nickname: null, external: false }],
    },
  ],
};

describe("archivo de la ceremonia sin internet", () => {
  it("los datos no pueden cerrar su <script> y se leen igual", () => {
    const json = jsonForScript(data);
    expect(json).not.toContain("</script");
    expect(JSON.parse(json)).toEqual(data);
  });

  it("el código tampoco corta su <script>", () => {
    expect(scriptSafe('a="</script>";b="<!--"')).toBe('a="<\\/script>";b="<\\!--"');
  });

  it("solo hay un cierre de script por cada script del archivo", () => {
    const html = buildOfflineHtml({ css: "a{}</style>", js: "x='</script>'", data, htmlClass: 'f "x"', bodyClass: "b" });
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html.match(/<\/style>/g)).toHaveLength(1);
    expect(html).toContain(`id="${OFFLINE_DATA_ID}"`);
    expect(html).toContain('class="f &quot;x&quot;"');
    // Lleva los votos sellados, tal cual: nada abierto ni contado.
    expect(html).toContain("c2VsbGFkbw==");
  });

  it("nombre del archivo sin tildes ni espacios", () => {
    expect(offlineFileName("Premios del Grupo")).toBe("ceremonia-premios-del-grupo.html");
    expect(offlineFileName("¡Ñandú 2026!")).toBe("ceremonia-nandu-2026.html");
  });
});
