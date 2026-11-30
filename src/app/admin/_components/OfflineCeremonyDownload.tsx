"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { getOfflineCeremonyAction } from "@/app/ceremonia/actions";
import { OFFLINE_SCRIPT_PATH, type OfflineCeremonyData, buildOfflineHtml, offlineFileName } from "@/lib/ceremony/offlineFile";
// Para que los estilos de la revelación estén en esta página y se copien al archivo.
import "@/components/ceremony/reveal.css";

// Descarga la ceremonia sin internet (lib/ceremony/offlineFile.ts): un .html
// con la presentación, los estilos, las fuentes y las fotos adentro, y los
// votos todavía sellados. Se arma aquí, en el navegador del organizador.

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const fetched = new Map<string, Promise<string | null>>();
function fetchAsDataUrl(url: string): Promise<string | null> {
  if (url.startsWith("data:")) return Promise.resolve(url);
  let pending = fetched.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then(toDataUrl)
      .catch(() => null);
    fetched.set(url, pending);
  }
  return pending;
}

/** Cambia cada url(...) del CSS (las fuentes) por su contenido, para que funcione sin internet. */
async function inlineCssUrls(css: string, base: string): Promise<string> {
  const pattern = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  const urls = new Set<string>();
  for (const match of css.matchAll(pattern)) {
    const raw = match[2]!;
    if (!raw.startsWith("data:") && !raw.startsWith("#")) urls.add(raw);
  }
  const inlined = new Map<string, string>();
  await Promise.all(
    [...urls].map(async (raw) => {
      const data = await fetchAsDataUrl(new URL(raw, base).href);
      if (data) inlined.set(raw, data);
    }),
  );
  return css.replace(pattern, (whole, _quote: string, raw: string) => {
    const data = inlined.get(raw);
    return data ? `url("${data}")` : whole;
  });
}

/** Todo el CSS de esta página (Tailwind, fuentes, reveal.css). */
async function collectPageCss(): Promise<string> {
  const parts = await Promise.all(
    Array.from(document.styleSheets).map(async (sheet) => {
      let text = "";
      try {
        text = Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
      } catch {
        // Hoja de otro origen: se pide el archivo.
        if (sheet.href) text = await fetch(sheet.href).then((r) => (r.ok ? r.text() : ""));
      }
      return inlineCssUrls(text, sheet.href ?? location.href);
    }),
  );
  return parts.join("\n");
}

/** Las fotos de los finalistas, adentro del archivo. */
async function inlinePhotos(data: OfflineCeremonyData): Promise<OfflineCeremonyData> {
  const photo = async (url: string | null | undefined) => (url ? await fetchAsDataUrl(url) : (url ?? null));
  const categories = await Promise.all(
    data.categories.map(async (c) => ({
      ...c,
      finalists: await Promise.all(
        c.finalists.map(async (f) => ({
          ...f,
          photoUrl: await photo(f.photoUrl),
          ...(f.partnerPhotoUrl !== undefined && { partnerPhotoUrl: await photo(f.partnerPhotoUrl) }),
        })),
      ),
    })),
  );
  return { ...data, categories };
}

export function OfflineCeremonyDownload({ available }: { available: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function download() {
    setMessage(null);
    startTransition(async () => {
      try {
        const response = await getOfflineCeremonyAction();
        if (!response.ok) throw new Error(response.message);
        const script = await fetch(OFFLINE_SCRIPT_PATH, { cache: "no-store" });
        if (!script.ok) throw new Error("Falta el programa de la ceremonia en el sitio. Vuelve a publicar (npm run build lo arma).");
        const [js, css, data] = await Promise.all([script.text(), collectPageCss(), inlinePhotos(response.data)]);
        const html = buildOfflineHtml({
          js,
          css,
          data,
          htmlClass: document.documentElement.className,
          bodyClass: document.body.className,
        });
        const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = offlineFileName(response.data.eventName);
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        const n = response.data.ciphertexts.length;
        setMessage({ ok: true, text: `Listo: ${n} ${n === 1 ? "voto sellado" : "votos sellados"} y ${response.data.categories.length} categorías.` });
      } catch (e) {
        setMessage({ ok: false, text: e instanceof Error ? e.message : "No se pudo armar el archivo." });
      }
    });
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-ink-soft">
        Un solo archivo .html con la presentación y los votos <strong className="text-ink">todavía sellados</strong>. Ábrelo
        con doble clic en la laptop del proyector (Chrome o Edge) y carga tu archivo de llaves: funciona sin internet, no
        tiene miniaturas y no muestra ningún resultado hasta que avances la presentación, ni siquiera a ti.
      </p>
      <p className="text-ink-soft">
        Descárgalo cuando hayas terminado con las fotos y los finalistas: lo que cambies después no entra.
      </p>
      <Button onClick={download} disabled={!available || pending}>
        {pending ? "Armando el archivo…" : "Descargar ceremonia (.html)"}
      </Button>
      {!available && <p className="text-ink-soft">Se activa cuando cierre la votación.</p>}
      {message && (
        <p role="status" className={message.ok ? "font-semibold text-success" : "font-semibold text-danger"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
