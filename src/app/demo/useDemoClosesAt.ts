"use client";

import { useSyncExternalStore } from "react";

// Hora de cierre de ejemplo para las papeletas del demo, para ver la cuenta
// regresiva. Se calcula recién en el navegador (las páginas del demo se
// generan de antemano y la hora del build no sirve) y una sola vez por visita.

const noop = () => () => {};
const cache = new Map<number, string>();

export function useDemoClosesAt(hoursFromNow: number): string | null {
  return useSyncExternalStore(
    noop,
    () => {
      let iso = cache.get(hoursFromNow);
      if (!iso) {
        iso = new Date(Date.now() + hoursFromNow * 3_600_000).toISOString();
        cache.set(hoursFromNow, iso);
      }
      return iso;
    },
    () => null,
  );
}
