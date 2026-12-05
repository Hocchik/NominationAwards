"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { cn } from "@/lib/cn";

/**
 * «← Volver»: si se llegó desde la sala (Nominar, Votar, la entrada), regresa
 * ahí mismo con el historial, así la papeleta y el scroll quedan como estaban.
 * Si se abrió el link suelto, va a la portada.
 */
function cameFromTheApp(): boolean {
  // Navegación interna de Next: la carga real fue otra página de la app.
  const load = performance.getEntriesByType("navigation")[0];
  if (load && load.name !== window.location.href) return true;
  // Carga completa (o recarga) viniendo de una página de este mismo sitio.
  try {
    return !!document.referrer && new URL(document.referrer).origin === window.location.origin;
  } catch {
    return false;
  }
}

export function BackLink({ className }: { className?: string }) {
  const router = useRouter();

  function goBack(e: MouseEvent<HTMLAnchorElement>) {
    if (cameFromTheApp() && window.history.length > 1) {
      e.preventDefault();
      router.back();
    }
  }

  return (
    <Link
      href="/"
      onClick={goBack}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-ink-soft hover:text-ink",
        className,
      )}
    >
      <span aria-hidden="true">←</span> Volver
    </Link>
  );
}
