"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { FormMessage, TextField } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import { type FormState, initialFormState } from "@/lib/forms";
import { updateScheduleAction } from "../actions";

// Las fechas se escriben en la hora del dispositivo del admin y se guardan en
// UTC. La conversión se hace aquí, en el navegador, porque el servidor (Vercel)
// no sabe en qué zona horaria está el grupo.

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIso(local: FormDataEntryValue | null): string {
  if (typeof local !== "string" || !local) return "";
  const date = new Date(local); // "2026-11-22T18:00" se interpreta en hora local
  return Number.isNaN(date.getTime()) ? "invalid" : date.toISOString();
}

type Unit = "hours" | "days";

/** La duración guardada, en días si es exacta y si no en horas. */
function initialDuration(openIso: string | null, closeIso: string | null): { value: string; unit: Unit } {
  if (!openIso || !closeIso) return { value: "", unit: "days" };
  const hours = Math.round((new Date(closeIso).getTime() - new Date(openIso).getTime()) / 3_600_000);
  if (hours <= 0) return { value: "", unit: "days" };
  return hours % 24 === 0 ? { value: String(hours / 24), unit: "days" } : { value: String(hours), unit: "hours" };
}

const longDate = new Intl.DateTimeFormat("es", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

const noop = () => () => {};

const control =
  "min-h-12 border border-line-strong bg-raised px-4 text-base text-ink transition-colors " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:border-2";

export function ScheduleForm({
  nominationsOpenAt,
  nominationsCloseAt,
  opensAt,
  closesAt,
  editable,
  nominationsOpenEditable,
  nominationsCloseEditable,
}: {
  nominationsOpenAt: string | null;
  nominationsCloseAt: string | null;
  opensAt: string | null;
  closesAt: string | null;
  editable: boolean;
  /** Solo en Preparación. */
  nominationsOpenEditable: boolean;
  /** Solo hasta que cierran las nominaciones. */
  nominationsCloseEditable: boolean;
}) {
  // En el servidor no se conoce la zona horaria del admin: los campos se
  // llenan recién en el navegador (y se vuelven a montar con `key`).
  const isClient = useSyncExternalStore(noop, () => true, () => false);
  const timeZone = isClient ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";

  const [state, formAction, pending] = useActionState(
    async (prev: FormState, formData: FormData) => {
      formData.set("nominationsOpenAt", toIso(formData.get("openLocal")));
      const amount = String(formData.get("durationValue") ?? "").trim();
      const perUnit = formData.get("durationUnit") === "hours" ? 1 : 24;
      formData.set("nominationsHours", amount ? String(Number(amount) * perUnit) : "");
      formData.set("votingOpensAt", toIso(formData.get("opensLocal")));
      formData.set("votingClosesAt", toIso(formData.get("closesLocal")));
      return updateScheduleAction(prev, formData);
    },
    initialFormState,
  );

  return (
    <form action={formAction} className="space-y-6" key={isClient ? "client" : "server"}>
      <NominationsFields
        isClient={isClient}
        state={state}
        openAt={nominationsOpenAt}
        closeAt={nominationsCloseAt}
        openEditable={editable && nominationsOpenEditable}
        closeEditable={editable && nominationsCloseEditable}
      />
      <fieldset className="space-y-3">
        <legend className="font-display text-sm font-semibold">Votación</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            name="opensLocal"
            type="datetime-local"
            label="Abre la votación"
            defaultValue={state.values?.opensLocal ?? (isClient ? toLocalInput(opensAt) : "")}
            disabled={!editable}
            errors={state.errors?.votingOpensAt}
          />
          <TextField
            name="closesLocal"
            type="datetime-local"
            label="Cierra la votación"
            defaultValue={state.values?.closesLocal ?? (isClient ? toLocalInput(closesAt) : "")}
            disabled={!editable}
            errors={state.errors?.votingClosesAt}
          />
        </div>
      </fieldset>
      <p className="text-xs text-ink-soft">
        {editable
          ? `Hora de tu dispositivo${timeZone ? ` (${timeZone})` : ""}. Las nominaciones abren solas a su hora si ya están las categorías, la lista de invitados y las llaves del notario, y cierran solas al terminar su duración (después el notario las abre). La votación abre y cierra sola si hay categorías activas; lo normal es abrirla un día antes de la reunión. También puedes adelantar cualquier paso con el botón de fases. La sala muestra la cuenta regresiva.`
          : "La votación ya cerró: el horario no se puede cambiar."}
      </p>
      <FormMessage state={state} />
      {editable && (
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar horario"}
        </Button>
      )}
    </form>
  );
}

/** «Abren a tal hora y duran tanto», con la hora de cierre calculada a la vista. */
function NominationsFields({
  isClient,
  state,
  openAt,
  closeAt,
  openEditable,
  closeEditable,
}: {
  isClient: boolean;
  state: FormState;
  openAt: string | null;
  closeAt: string | null;
  openEditable: boolean;
  closeEditable: boolean;
}) {
  const saved = initialDuration(openAt, closeAt);
  const [open, setOpen] = useState(state.values?.openLocal ?? (isClient ? toLocalInput(openAt) : ""));
  const [amount, setAmount] = useState(state.values?.durationValue ?? saved.value);
  const [unit, setUnit] = useState<Unit>((state.values?.durationUnit as Unit | undefined) ?? saved.unit);

  const start = open ? new Date(open) : null;
  const hours = Number(amount) * (unit === "hours" ? 1 : 24);
  const end = start && !Number.isNaN(start.getTime()) && hours > 0 ? new Date(start.getTime() + hours * 3_600_000) : null;
  const durationErrors = [...(state.errors?.nominationsHours ?? []), ...(state.errors?.nominationsCloseAt ?? [])];
  const invalid = durationErrors.length > 0;

  return (
    <fieldset className="space-y-3">
      <legend className="font-display text-sm font-semibold">Nominaciones</legend>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="openLocal"
          type="datetime-local"
          label={openEditable ? "Abren las nominaciones" : "Abrieron"}
          value={open}
          onChange={(e) => setOpen(e.target.value)}
          disabled={!openEditable}
          errors={state.errors?.nominationsOpenAt}
        />
        <div className="space-y-1.5">
          <label htmlFor="field-durationValue" className="block text-sm font-semibold text-ink">
            Duran
          </label>
          <div className="flex gap-2">
            <input
              id="field-durationValue"
              name="durationValue"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={!closeEditable}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? "durationValue-error" : undefined}
              className={cn(control, "w-24")}
            />
            <select
              name="durationUnit"
              aria-label="Unidad de la duración"
              value={unit}
              onChange={(e) => setUnit(e.target.value as Unit)}
              disabled={!closeEditable}
              className={cn(control, "flex-1")}
            >
              <option value="days">{amount === "1" ? "día" : "días"}</option>
              <option value="hours">{amount === "1" ? "hora" : "horas"}</option>
            </select>
          </div>
          {invalid && (
            <p id="durationValue-error" className="text-sm font-semibold text-danger">
              {durationErrors.join(" ")}
            </p>
          )}
        </div>
      </div>
      <p className="text-sm text-ink-soft" aria-live="polite">
        {end
          ? `Cierran el ${longDate.format(end)}.`
          : closeAt && !openAt && isClient
            ? `Cierran el ${longDate.format(new Date(closeAt))}. Pon cuándo abren para programarlas por duración.`
            : "Sin duración, cierran solo con el botón de fases."}
      </p>
    </fieldset>
  );
}
