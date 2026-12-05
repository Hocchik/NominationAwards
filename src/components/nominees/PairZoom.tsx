"use client";

import { type ReactNode, useRef } from "react";
import { initials } from "@/lib/initials";

// Pareja en grande (decisión del usuario, 2026-12-05): en la tarjeta de
// Nominados las dos fotos van partidas al medio; con un toque se ven completas,
// lado a lado, con sus nombres. Solo para mirar.

export interface PairHalf {
  name: string;
  photoUrl: string | null | undefined;
}

export function PairZoom({
  title,
  nickname,
  halves,
  jointPhotoUrl = null,
  children,
}: {
  title: string;
  nickname: string | null;
  halves: [PairHalf, PairHalf];
  /** Foto conjunta que subió el organizador: se muestra entera en vez de las dos. */
  jointPhotoUrl?: string | null;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
        aria-label={`Ver en grande: ${title}`}
        className="group relative block w-full cursor-zoom-in text-left"
      >
        {children}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 bottom-2.5 grid size-8 place-items-center rounded-full bg-black/70 text-white transition-transform group-hover:scale-110 lg:right-4 lg:bottom-4 lg:size-10"
        >
          <svg viewBox="0 0 20 20" className="size-4 lg:size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="M12.6 12.6 17 17M8.5 6v5M6 8.5h5" />
          </svg>
        </span>
      </button>

      <dialog
        ref={dialog}
        aria-label={title}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[92svh] w-[min(94vw,960px)] max-w-none bg-transparent p-0 text-ink backdrop:bg-black/85 backdrop:backdrop-blur-sm"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Cerrar"
            className="absolute -top-1 right-0 z-10 grid size-11 place-items-center rounded-full bg-white/10 text-2xl text-white hover:bg-white/20"
          >
            ×
          </button>
          <div className="pt-12 text-center">
            <p className="font-display text-[clamp(22px,4vw,40px)] leading-tight font-extrabold tracking-[-0.02em] text-white">{title}</p>
            {nickname && <p className="mt-1 text-[15px] text-(--accent) italic lg:text-lg">«{nickname}»</p>}
          </div>
          {jointPhotoUrl ? (
            <div className="mx-auto mt-5 w-fit bg-(--accent) p-px chamfer-14 lg:mt-7 lg:chamfer-22">
              {/* eslint-disable-next-line @next/next/no-img-element -- foto guardada como data URL */}
              <img src={jointPhotoUrl} alt={`Foto de ${title}`} className="block max-h-[68svh] w-auto max-w-full object-contain [clip-path:inherit]" />
            </div>
          ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 lg:mt-7 lg:gap-6">
            {halves.map((half) => (
              <figure key={half.name} className="min-w-0">
                <div className="aspect-[4/5] max-h-[62svh] w-full overflow-hidden bg-(--accent) p-px chamfer-14 lg:chamfer-22">
                  <div className="size-full overflow-hidden [clip-path:inherit]">
                    {half.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- foto pequeña guardada como data URL
                      <img src={half.photoUrl} alt={`Foto de ${half.name}`} className="size-full object-cover" />
                    ) : (
                      <span className="grid size-full place-items-center bg-sand font-display text-[clamp(32px,7vw,80px)] font-extrabold text-(--accent)">
                        {initials(half.name)}
                      </span>
                    )}
                  </div>
                </div>
                <figcaption className="mt-2.5 text-center font-display text-[clamp(15px,2.2vw,24px)] leading-tight font-bold text-white">
                  {half.name}
                </figcaption>
              </figure>
            ))}
          </div>
          )}
        </div>
      </dialog>
    </>
  );
}
