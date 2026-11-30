import type { StageCategory } from "@/components/ceremony/Stage";

// Archivo de la ceremonia sin internet (decisión del usuario, 2026-11-29): un
// solo .html con la presentación, las fuentes, las fotos y los votos TODAVÍA
// SELLADOS. Se abre con doble clic y pide la llave de votación del notario,
// igual que /ceremonia. Nada de resultados adentro: ni miniaturas que
// espoileen, ni nada que leer sin la llave (reglas 7 y 8).

export const OFFLINE_DATA_ID = "ceremonia-datos";
export const OFFLINE_SCRIPT_PATH = "/offline/ceremonia.js";

export interface OfflineCeremonyData {
  eventName: string;
  publicKey: string;
  showWinnerPercent: boolean;
  categories: StageCategory[];
  ciphertexts: string[];
}

/** JSON que se puede pegar dentro de un <script> sin cerrarlo antes de tiempo. */
export function jsonForScript(value: unknown): string {
  // Se lee con JSON.parse, no como código: basta con que no aparezca «</script>».
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** Código que se puede pegar dentro de un <script> (no lo corta un «</script>» de adentro). */
export function scriptSafe(js: string): string {
  return js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
}

/** Texto para un atributo HTML entre comillas dobles. */
function attr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function buildOfflineHtml({
  css,
  js,
  data,
  htmlClass,
  bodyClass,
}: {
  css: string;
  js: string;
  data: OfflineCeremonyData;
  htmlClass: string;
  bodyClass: string;
}): string {
  // Título neutro: la pestaña no dice nada de los resultados.
  const title = `Ceremonia · ${data.eventName}`.replace(/</g, "&lt;");
  return [
    "<!doctype html>",
    `<html lang="es" data-theme="dark" class="${attr(htmlClass)}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<title>${title}</title>`,
    `<style>${css.replace(/<\/(style)/gi, "<\\/$1")}</style>`,
    "</head>",
    `<body class="${attr(bodyClass)}">`,
    '<div id="root" class="relative z-10 flex flex-1 flex-col"></div>',
    `<script type="application/json" id="${OFFLINE_DATA_ID}">${jsonForScript(data)}</script>`,
    `<script>${scriptSafe(js)}</script>`,
    "</body>",
    "</html>",
  ].join("\n");
}

/** Nombre del archivo: «ceremonia-premios-del-grupo.html». */
export function offlineFileName(eventName: string): string {
  const slug = eventName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `ceremonia-${slug || "evento"}.html`;
}
