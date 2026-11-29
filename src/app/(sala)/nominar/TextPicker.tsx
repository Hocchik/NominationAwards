"use client";

import { useId, useState } from "react";
import { type Author, type Candidate, type Nominee, TEXT_MAX, cleanAuthor, cleanText } from "@/lib/ballots/nomination";
import { NomineePicker } from "./NomineePicker";

/**
 * Para las categorías de texto libre (la mejor frase, el mejor profe): una
 * casilla por cada cupo. Lo escrito se guarda tal cual; el organizador lee
 * todos los textos al cierre (sin saber quién los escribió), junta los que son lo mismo y pasan los más escritos.
 * Si la categoría pide autor (La mejor frase), cada frase lleva «¿Quién la dijo?»:
 * alguien del grupo (también uno mismo) o de fuera.
 */
export function TextPicker({
  picked,
  maxPicks,
  placeholder,
  onChange,
  authors,
  accent = "copper",
}: {
  picked: Nominee[];
  maxPicks: number;
  placeholder: string;
  onChange: (list: Nominee[]) => void;
  /** Si la categoría pide autor: a quiénes se puede elegir (todo el grupo, uno mismo incluido). */
  authors?: Candidate[];
  accent?: "copper" | "sage";
}) {
  const id = useId();
  const slots = Math.max(1, maxPicks);
  // Cada casilla conserva su lugar aunque otra quede vacía.
  const [values, setValues] = useState<string[]>(() =>
    Array.from({ length: slots }, (_, i) => {
      const n = picked[i];
      return n?.type === "text" ? n.text : "";
    }),
  );
  const [by, setBy] = useState<(Author | undefined)[]>(() =>
    Array.from({ length: slots }, (_, i) => {
      const n = picked[i];
      return n?.type === "text" ? n.by : undefined;
    }),
  );

  function emit(nextValues: string[], nextBy: (Author | undefined)[]) {
    const seen = new Set<string>();
    const list: Nominee[] = [];
    nextValues.forEach((raw, i) => {
      const text = cleanText(raw);
      const key = text.toLocaleLowerCase("es");
      if (text.length < 2 || seen.has(key)) return;
      seen.add(key);
      // Sin autor elegido la frase igual entra: la revisión avisa que falta.
      const author = authors ? nextBy[i] : undefined;
      list.push(author ? { type: "text", text, by: author } : { type: "text", text });
    });
    onChange(list);
  }

  function updateText(index: number, value: string) {
    const next = values.map((v, i) => (i === index ? value : v));
    setValues(next);
    emit(next, by);
  }

  function updateAuthor(index: number, author: Author | undefined) {
    const next = by.map((a, i) => (i === index ? author : a));
    setBy(next);
    emit(values, next);
  }

  const authorName = (author: Author) =>
    author.type === "external" ? author.name : (authors?.find((c) => c.id === author.id)?.name ?? "Alguien del grupo");

  return (
    <div className="space-y-5">
      {values.map((value, i) => {
        const author = by[i];
        return (
          <div key={i} className="space-y-2">
            <div className="space-y-1.5">
              <label htmlFor={`${id}-${i}`} className="block font-display text-[10px] font-semibold tracking-[0.14em] text-ink-soft uppercase">
                {i + 1} · Escribe {maxPicks > 1 ? (i === 0 ? "el primero" : "otro (opcional)") : "aquí"}
              </label>
              <textarea
                id={`${id}-${i}`}
                value={value}
                maxLength={TEXT_MAX}
                rows={2}
                placeholder={placeholder}
                onChange={(e) => updateText(i, e.target.value)}
                className="w-full resize-none border-0 border-b-2 border-ink bg-transparent px-0.5 py-1.5 text-lg text-ink placeholder:text-ink-soft"
              />
            </div>
            {authors &&
              (author ? (
                <div className="flex min-h-11 items-center gap-2 pl-0.5">
                  <span className="text-sm text-ink-soft">La dijo</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{authorName(author)}</span>
                  {author.type === "external" && (
                    <span className="text-[11px] font-bold tracking-[0.08em] text-ink-soft uppercase">De fuera</span>
                  )}
                  <button
                    type="button"
                    onClick={() => updateAuthor(i, undefined)}
                    className="min-h-11 px-2 text-sm font-semibold underline underline-offset-4"
                  >
                    Cambiar
                  </button>
                </div>
              ) : (
                (value.trim().length > 0 || i === 0) && (
                  <NomineePicker
                    candidates={authors}
                    picked={[]}
                    disabled={false}
                    selfName=""
                    step={i + 1}
                    accent={accent}
                    label={`¿Quién la dijo?${value.trim() ? " (obligatorio)" : ""}`}
                    onAdd={(nominee) =>
                      updateAuthor(i, nominee.type === "participant" || nominee.type === "external" ? cleanAuthor(nominee, authors) : undefined)
                    }
                  />
                )
              ))}
          </div>
        );
      })}
      <p className="text-xs text-ink-soft">
        Hasta {TEXT_MAX} caracteres cada uno. Nadie sabe quién lo escribió
        {authors ? "; quien la dijo sí aparece con la frase si llega a finalista." : "."}
      </p>
    </div>
  );
}
