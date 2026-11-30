"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

// Música de fondo para Nominar y Votar (decisión del usuario, 2026-11-29). El
// celular no deja que suene sola: empieza apagada y cada persona la prende con
// el botón. Si el archivo no está en public/, el botón no aparece.

export const MUSIC_SRC = "/musica/sala.mp3";
const VOLUME = 0.35;

// Un solo reproductor para toda la página: si la papeleta cambia de pantalla y
// el botón se vuelve a montar, la música sigue sin cortarse.
let audio: HTMLAudioElement | null = null;
let available: Promise<boolean> | null = null;

function player(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = "none"; // no gastar datos del celular si nunca la prende
    audio.src = MUSIC_SRC;
    audio.loop = true;
    audio.volume = VOLUME;
  }
  return audio;
}

function musicAvailable(): Promise<boolean> {
  available ??= fetch(MUSIC_SRC, { method: "HEAD" })
    .then((r) => r.ok)
    .catch(() => false);
  return available;
}

function subscribe(onChange: () => void) {
  const a = player();
  a.addEventListener("play", onChange);
  a.addEventListener("pause", onChange);
  return () => {
    a.removeEventListener("play", onChange);
    a.removeEventListener("pause", onChange);
  };
}

export function MusicToggle({ className }: { className?: string }) {
  const [show, setShow] = useState(false);
  const playing = useSyncExternalStore(subscribe, () => !player().paused, () => false);

  useEffect(() => {
    let alive = true;
    void musicAvailable().then((ok) => alive && setShow(ok));
    return () => {
      alive = false;
    };
  }, []);

  if (!show) return null;

  function toggle() {
    const a = player();
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  }

  const label = playing ? "Pausar la música" : "Poner música";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-pressed={playing}
      title={label}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 border-[1.5px] border-line-strong px-3 text-sm font-semibold text-ink transition-colors hover:border-ink chamfer-6",
        playing && "border-ink",
        className,
      )}
    >
      {playing ? <PauseIcon /> : <NoteIcon />}
      <span className="max-sm:sr-only">{playing ? "Pausa" : "Música"}</span>
    </button>
  );
}

function NoteIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="currentColor">
      <path d="M16 2.5v10.2a2.8 2.8 0 1 1-1.6-2.5V6.1L8 7.6v6.9a2.8 2.8 0 1 1-1.6-2.5V4.6Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="currentColor">
      <rect x="5" y="3.5" width="3.4" height="13" />
      <rect x="11.6" y="3.5" width="3.4" height="13" />
    </svg>
  );
}
