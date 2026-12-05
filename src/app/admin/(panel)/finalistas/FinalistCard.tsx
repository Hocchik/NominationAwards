"use client";

import { type ChangeEvent, useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { initials } from "@/lib/initials";
import { setFinalistPhotoAction, updateFinalistBlurbAction, updateFinalistTextAction } from "../../finalist-actions";

// La foto se reduce en el navegador (máx. 720 px, JPEG) antes de enviarla:
// así pesa poco y cabe en la base sin servicios extra, y una foto conjunta de
// pareja todavía se ve bien en grande.
const MAX_SIDE = 720;

async function resizeToJpeg(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

export interface FinalistCardData {
  id: string;
  displayName: string;
  external: boolean;
  /** Opción del organizador (profe, evento, frase). */
  option?: boolean;
  photoUrl: string | null;
  blurb: string | null;
  /** Quién dijo la frase (La mejor frase). */
  author?: string | null;
  /** Texto libre (frase o profe): su texto se puede corregir. */
  text?: boolean;
}

export function FinalistCard({ finalist, editable }: { finalist: FinalistCardData; editable: boolean }) {
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoPending, startPhoto] = useTransition();
  const [state, formAction, pending] = useActionState(updateFinalistBlurbAction, { ok: false });
  const [fixing, setFixing] = useState(false);
  const [textState, textAction, textPending] = useActionState(
    async (prev: { ok: boolean; message?: string }, formData: FormData) => {
      const result = await updateFinalistTextAction(prev, formData);
      if (result.ok) setFixing(false);
      return result;
    },
    { ok: false },
  );

  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoError(null);
    startPhoto(async () => {
      try {
        const result = await setFinalistPhotoAction(finalist.id, await resizeToJpeg(file));
        if (!result.ok) setPhotoError(result.message ?? "No se pudo guardar la foto.");
      } catch {
        setPhotoError("No se pudo leer esa imagen.");
      }
    });
  }

  return (
    <li className="border border-line bg-sheet space-y-3 p-4">
      <div className="flex items-center gap-3">
        {finalist.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL pequeña, sin optimización que hacer
          <img src={finalist.photoUrl} alt={`Foto de ${finalist.displayName}`} className="size-16 shrink-0 object-cover" />
        ) : (
          <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center bg-sand font-display text-xl">
            {initials(finalist.displayName)}
          </span>
        )}
        <div className="min-w-0">
          <p className="font-semibold">{finalist.displayName}</p>
          <p className="text-xs text-ink-soft">
            {finalist.author
              ? `La dijo ${finalist.author}${finalist.external ? " (de fuera)" : ""}`
              : finalist.external ? "De fuera del grupo" : finalist.option ? "Opción" : "Del grupo"}
          </p>
        </div>
      </div>

      {editable && finalist.text && (
        fixing ? (
          <form action={textAction} className="space-y-2 border border-line-strong p-3">
            <input type="hidden" name="id" value={finalist.id} />
            <label htmlFor={`texto-${finalist.id}`} className="block text-sm font-semibold">
              Corregir texto
            </label>
            <textarea
              id={`texto-${finalist.id}`}
              name="displayName"
              defaultValue={finalist.displayName}
              maxLength={140}
              rows={3}
              className="w-full border border-line bg-sheet px-3 py-2 text-sm text-ink"
            />
            {finalist.author && finalist.external && (
              <>
                <label htmlFor={`autor-${finalist.id}`} className="block text-sm text-ink-soft">
                  La dijo (de fuera)
                </label>
                <input
                  id={`autor-${finalist.id}`}
                  name="authorName"
                  defaultValue={finalist.author}
                  maxLength={40}
                  className="min-h-11 w-full border border-line bg-sheet px-3 text-sm text-ink"
                />
              </>
            )}
            <p className="text-xs text-ink-soft">Así se verá al votar y en la ceremonia. Los votos no cambian.</p>
            <div className="flex gap-2">
              <Button type="submit" variant="secondary" disabled={textPending}>
                {textPending ? "Guardando…" : "Guardar texto"}
              </Button>
              <Button variant="ghost" onClick={() => setFixing(false)} disabled={textPending}>
                Cancelar
              </Button>
            </div>
            {textState.message && !textState.ok && <p role="alert" className="text-xs text-danger">{textState.message}</p>}
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => setFixing(true)}>
              Corregir texto
            </Button>
            {textState.ok && textState.message && <span role="status" className="text-xs text-success">{textState.message}</span>}
          </div>
        )
      )}

      {editable && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center border border-line px-3 text-sm">
              {photoPending ? "Subiendo…" : finalist.photoUrl ? "Cambiar foto" : "Subir foto"}
              <input type="file" accept="image/*" onChange={pickPhoto} disabled={photoPending} className="sr-only" />
            </label>
            {finalist.photoUrl && (
              <Button
                variant="ghost"
                onClick={() => startPhoto(async () => void (await setFinalistPhotoAction(finalist.id, null)))}
                disabled={photoPending}
              >
                Quitar foto
              </Button>
            )}
          </div>
          {photoError && <p className="text-sm text-danger">{photoError}</p>}

          <form action={formAction} className="space-y-2">
            <input type="hidden" name="id" value={finalist.id} />
            <label htmlFor={`frase-${finalist.id}`} className="block text-sm text-ink-soft">
              Frase corta (opcional)
            </label>
            <div className="flex gap-2">
              <input
                id={`frase-${finalist.id}`}
                name="blurb"
                defaultValue={finalist.blurb ?? ""}
                maxLength={120}
                placeholder="«Llega con parlante propio.»"
                className="border border-line bg-sheet min-h-11 min-w-0 flex-1 px-3 text-sm text-ink"
              />
              <Button type="submit" variant="secondary" disabled={pending}>
                {pending ? "…" : "Guardar"}
              </Button>
            </div>
            {state.message && (
              <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-xs text-success" : "text-xs text-danger"}>
                {state.message}
              </p>
            )}
          </form>
        </>
      )}
      {!editable && finalist.blurb && <p className="text-sm text-ink-soft italic">«{finalist.blurb}»</p>}
    </li>
  );
}
