"use client";

import { useRef } from "react";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/initials";

// «Ver a todo el grupo» (decisión del usuario, 2026-12-01): una hoja para
// recordar quiénes participan mientras se nomina. Solo para mirar: nombre,
// foto y primer apodo (los otros nombres de búsqueda nunca se muestran).

export interface GroupMember {
  id: string;
  name: string;
  /** Primer apodo, si tiene. */
  nickname: string | null;
  photoUrl: string | null;
}

export function GroupList({ members, selfId }: { members: GroupMember[]; selfId?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sorted = [...members].sort((a, b) => a.name.localeCompare(b.name, "es"));

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
        className="inline-flex min-h-9 items-center gap-2 border-[1.5px] border-line-strong px-3 text-[13px] font-semibold text-ink transition-colors chamfer-6 hover:border-ink"
      >
        <PeopleIcon />
        Ver a todo el grupo <span className="font-normal text-ink-soft">({members.length})</span>
      </button>

      <dialog
        ref={dialog}
        aria-label="Todo el grupo"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-0 mt-auto max-h-[85svh] w-full max-w-none bg-sheet p-0 text-ink backdrop:bg-black/60 backdrop:backdrop-blur-[2px] sm:m-auto sm:max-h-[80svh] sm:max-w-2xl sm:chamfer-14 max-sm:rounded-t-[22px]"
      >
        <div className="flex max-h-[inherit] flex-col">
          <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3 px-5 pt-3.5 pb-3">
            <div>
              <p className="font-display text-lg font-extrabold tracking-[-0.02em]">
                Todo el grupo <span className="font-semibold text-ink-soft">· {members.length}</span>
              </p>
              <p className="text-[13px] text-ink-soft">Para que no se te escape nadie. Para nominar, escribe el nombre en la ficha.</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Cerrar"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-raised text-lg text-ink-soft hover:text-ink"
            >
              ×
            </button>
          </div>
          <ul className="grid grid-cols-2 gap-2 overflow-y-auto overscroll-contain px-4 pb-5 sm:grid-cols-3">
            {sorted.map((m) => {
              const self = m.id === selfId;
              return (
                <li
                  key={m.id}
                  className={cn("flex min-h-14 items-center gap-2.5 bg-raised p-2 chamfer-8", self && "opacity-70")}
                >
                  {m.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- foto pequeña del invitado
                    <img src={m.photoUrl} alt="" className="size-11 shrink-0 object-cover grayscale-[0.2] chamfer-6" />
                  ) : (
                    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-sand font-display text-xs font-bold chamfer-6">
                      {initials(m.name)}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-[14px] leading-tight font-semibold">{m.name}</span>
                    {(m.nickname || self) && (
                      <span className="block truncate text-[12px] text-ink-soft italic">
                        {self ? "Tú" : `«${m.nickname}»`}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>
    </>
  );
}

function PeopleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="currentColor">
      <circle cx="7" cy="6.5" r="3" />
      <circle cx="14" cy="7.5" r="2.4" />
      <path d="M1.5 16.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5Z" />
      <path d="M13 16.5c0-1.6-.5-3-1.4-4 .8-.4 1.5-.5 2.4-.5 2.6 0 4.5 1.7 4.5 4.5Z" />
    </svg>
  );
}
