"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { logoutParticipantAction } from "@/app/(sala)/actions";

// «Estás como X · No soy yo» dentro de la papeleta (decisión del usuario,
// 2026-12-01): si alguien entró con el nombre equivocado, sale sin enviar
// nada, se borra lo que llevaba en esta pestaña y vuelve a la lista de nombres
// para que entre la persona correcta.

export function NotMe({ name, draftKey, next }: { name: string; draftKey: string; next: "nominar" | "votar" }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function leave() {
    startTransition(async () => {
      try {
        sessionStorage.removeItem(draftKey);
      } catch {
        // Sin almacenamiento: no había nada guardado.
      }
      await logoutParticipantAction();
      router.replace(`/entrar?ir=${next}`);
    });
  }

  if (confirming) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 border border-line-strong bg-raised px-3.5 py-2.5 text-sm chamfer-7">
        <span className="min-w-0 flex-1">
          ¿Salir? No se envía nada y lo que llevas en esta papeleta se borra. Después eliges tu nombre.
        </span>
        <span className="flex gap-2">
          <button
            type="button"
            onClick={leave}
            disabled={pending}
            className="min-h-10 bg-ink px-3.5 text-[13px] font-bold text-sheet chamfer-6 disabled:opacity-60"
          >
            {pending ? "Saliendo…" : "Sí, salir"}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={pending}
            className="min-h-10 px-3 text-[13px] font-semibold text-ink-soft hover:text-ink"
          >
            Cancelar
          </button>
        </span>
      </div>
    );
  }

  return (
    <p className="flex flex-wrap items-baseline gap-x-2 px-1 text-[13px] text-ink-soft">
      <span>
        Estás como <strong className="font-semibold text-ink">{name}</strong>
      </span>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="min-h-9 underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-ink"
      >
        ¿No eres tú? Salir
      </button>
    </p>
  );
}
