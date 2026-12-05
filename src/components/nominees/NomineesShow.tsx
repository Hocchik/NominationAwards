import Link from "next/link";
import { type CSSProperties, Fragment, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { Countdown } from "@/components/ui/Countdown";
import { LoaderLink } from "@/components/ui/LoaderLink";
import type { CategoryFraming } from "@/generated/prisma/enums";
import { categoryKicker, categoryTitle } from "@/lib/event/categoryKinds";
import type { FinalistKind } from "@/lib/event/finalistDisplay";
import { CategoryNav } from "./CategoryNav";
import { PairZoom } from "./PairZoom";
import { cn } from "@/lib/cn";
import type { GroupPhotoView } from "@/lib/event/groupPhotos";
import { initials } from "@/lib/initials";
import "./show.css";

// Nominados — «Estreno con recuerdos» (lienzo, Ronda 8 · A2). Siempre de noche.
// 1) Entrada: las tres fotos grupales en abanico; al bajar, cada una pasa a
//    pantalla completa como diapositiva, con una frase. 2) Un capítulo por
//    categoría con sus finalistas (nombre y apodo, sin conteos: regla 8).
// Mientras no se revelan, cada capítulo muestra cartas boca abajo y al
// navegador no llega ningún finalista.

export interface BoardFinalist {
  id: string;
  name: string;
  photoUrl: string | null;
  /** Primer apodo del invitado, si es del grupo y tiene. */
  nickname: string | null;
  /** Referente de fuera del grupo (no es participante). */
  external: boolean;
  /** Persona, pareja (dos fotos) u opción del organizador. */
  kind?: FinalistKind;
  partnerPhotoUrl?: string | null;
  /** Pareja con foto conjunta: se muestra entera. */
  jointPhoto?: boolean;
  /** Detalle de una opción: quién dijo la frase, el curso del profe… */
  blurb?: string | null;
  /** Quién dijo la frase (La mejor frase). */
  author?: string | null;
}

export interface BoardCategory {
  id: string;
  /** Número del capítulo: "01", "02"… */
  num: string;
  name: string;
  description: string;
  type: "PRIZE" | "HONORARY";
  framing?: CategoryFraming;
  /** Cartas boca abajo de esta categoría (cuántos finalistas pasan). */
  slots?: number;
  /** Vacío mientras los nominados no se revelan. */
  finalists: BoardFinalist[];
}

/** El botón Votar: sin `href` se ve pero no se puede tocar (todavía no abre, ya votaste o cerró). */
export interface VoteCta {
  label: string;
  href: string | null;
  /** Si viene, el botón muestra la carga antes de ir a votar (el demo, que no espera al servidor). */
  loadingLabel?: string;
}

/** Frase final de la entrada: «{lead} <em>{em}</em> {tail}». */
export interface ClosingLine {
  lead: string;
  em: string;
  tail: string;
}

const TYPE_LABEL = { PRIZE: "Premio", HONORARY: "Honorífica" } as const;

// Siluetas de un grupo para las fotos de marcador (fijas, para que el servidor y
// el navegador dibujen lo mismo).
const CROWDS = [
  [[10, 20, 4.4], [17, 23, 3.6], [25, 18, 4.6], [33, 22, 3.8], [41, 19, 4.4], [49, 21, 4]],
  [[12, 21, 4.2], [21, 18, 4.6], [30, 22, 3.8], [39, 19, 4.4], [48, 22, 3.6]],
  [[9, 22, 3.8], [16, 19, 4.4], [23, 21, 4], [30, 18, 4.6], [37, 22, 3.8], [44, 20, 4.2], [51, 21, 3.8]],
] as const;

function Crowd({ index }: { index: number }) {
  const people = CROWDS[index % CROWDS.length]!;
  return (
    <svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {people.map(([cx, cy, r]) => (
        <g key={`${cx}-${cy}`} fill="#000" fillOpacity="0.38">
          <circle cx={cx} cy={cy} r={r} />
          <ellipse cx={cx} cy={cy + r * 3.3} rx={r * 1.9} ry={r * 2.1} />
        </g>
      ))}
    </svg>
  );
}

// Orden en que pasan a pantalla completa: la del centro, la de la izquierda y la de la derecha.
const SLIDES = [
  { photo: 0, side: 0, range: "contain 8% contain 40%", delay: "0.4s", z: 3 },
  { photo: 1, side: -1, range: "contain 26% contain 62%", delay: "0.65s", z: 2 },
  { photo: 2, side: 1, range: "contain 48% contain 100%", delay: "0.77s", z: 1 },
] as const;

export function NomineesShow({
  eyebrow,
  subline,
  revealed,
  categories,
  slots,
  revealNote,
  groupPhotos,
  countdown,
  vote,
  closing,
  strip,
}: {
  eyebrow: string;
  subline: string;
  revealed: boolean;
  categories: BoardCategory[];
  /** Cartas boca abajo por categoría mientras no se revelan. */
  slots: number;
  /** Texto bajo cada carta boca abajo. */
  revealNote: string;
  groupPhotos: GroupPhotoView[];
  countdown: { title: string; target: string } | null;
  vote: VoteCta | null;
  closing: ClosingLine;
  /** Franja de participación (si hay sesión), entre la entrada y los capítulos. */
  strip?: ReactNode;
}) {
  const lines: ClosingLine[] = [
    { lead: "Un año", em: "de momentos", tail: "juntos." },
    { lead: "Viajes, cumpleaños", em: "y noches", tail: "que no se repiten." },
    closing,
  ];
  const sayRanges = ["contain 17% contain 38%", "contain 37% contain 60%", "contain 70% contain 140%"];

  return (
    <div className="theme-night palette-claro bg-bg text-ink">
      {/* 1 · Entrada */}
      <section className="nx-intro" aria-label="Entrada">
        <div className="nx-stage">
          {SLIDES.map((s, k) => {
            const photo = groupPhotos[s.photo];
            const last = k === SLIDES.length - 1;
            return (
              <div key={s.photo} className="nx-rise-in" style={{ animationDelay: s.delay, zIndex: s.z }}>
                <div
                  className={cn("nx-slide", last && "is-last")}
                  style={{ "--side": s.side, "--lift": Math.abs(s.side) * 3, animationRange: s.range } as CSSProperties}
                >
                  <span className="nx-frame">
                    <span className="nx-fill">
                      <span className="nx-zoom">
                        {photo?.photoUrl ? (
                          // Color normal de la foto (decisión del usuario, 2026-12-05: sin duotono)
                          <span style={{ position: "absolute", inset: 0, display: "block" }}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- foto guardada como data URL */}
                            <img src={photo.photoUrl} alt="" />
                          </span>
                        ) : (
                          <span className="nx-sample">
                            <Crowd index={s.photo} />
                          </span>
                        )}
                      </span>
                      <span className="nx-scrim" />
                      {last && <span className="nx-shade" />}
                      {photo?.caption && (
                        <span className="absolute right-[clamp(10px,1.6cqw,26px)] bottom-[clamp(10px,1.6cqw,26px)] inline-flex max-w-[calc(100%-24px)] items-center gap-2.5 truncate bg-black px-3 py-1.5 text-[clamp(11px,1cqw,15px)] font-semibold italic chamfer-8">
                          <b className="font-display text-[0.85em] not-italic tracking-[0.12em] text-copper">0{s.photo + 1}</b>
                          {photo.caption}
                        </span>
                      )}
                    </span>
                  </span>
                </div>
              </div>
            );
          })}

          {/* Arriba: cuenta regresiva y acción; a la derecha, de qué se trata */}
          <div className="nx-leave absolute top-5 right-4 left-4 z-[4] flex flex-wrap items-start justify-between gap-4 sm:right-8 sm:left-8 lg:top-8 lg:right-16 lg:left-16">
            <div className="flex flex-col items-start gap-3">
              {countdown && <Countdown title={countdown.title} target={countdown.target} />}
              {vote && <VoteButton vote={vote} className="max-sm:min-h-11" />}
            </div>
            <div className="max-w-xs space-y-1.5 text-right max-sm:hidden">
              <p className="text-xs font-bold tracking-[0.18em] text-copper uppercase">{eyebrow}</p>
              <p className="text-[15px] leading-snug text-ink-soft">{subline}</p>
            </div>
          </div>

          {/* La palabra gigante */}
          <div className="nx-sink absolute inset-x-0 bottom-[3svh] z-[2] px-4 sm:px-0">
            <h1 className="overflow-hidden text-center font-display leading-[0.86] font-black tracking-[-0.055em] uppercase max-sm:text-left">
              {/* .nx-word fija display:block, así que el «solo PC / solo celular» va en un envoltorio */}
              <span className="block max-sm:hidden">
                <span className="nx-word text-[12cqw]">Nominados</span>
              </span>
              <span className="block sm:hidden">
                <span className="nx-word text-[20.5cqw]">
                  Nomi
                  <br />
                  nados
                </span>
              </span>
            </h1>
            <div className="flex justify-between px-0 pt-3 text-[11px] font-bold tracking-[0.22em] uppercase sm:px-8 sm:text-[13px] lg:px-16">
              <span className="text-ink-soft">{eyebrow}</span>
              <span>Baja para entrar ↓</span>
            </div>
          </div>

          {/* Una frase por diapositiva */}
          {lines.map((line, i) => (
            <p
              key={line.lead}
              className={cn(
                "nx-say absolute bottom-[10svh] z-[6] m-0 max-w-[min(64cqw,60rem)] font-display text-[clamp(30px,4.6cqw,66px)] leading-[1.04] font-medium tracking-[-0.03em] [text-shadow:0_2px_30px_rgb(0_0_0/0.55)] max-sm:right-4 max-sm:left-4 max-sm:max-w-none",
                i === 1 ? "right-[clamp(16px,4.4cqw,64px)] text-right max-sm:text-left" : "left-[clamp(16px,4.4cqw,64px)]",
              )}
              style={{ animationRange: sayRanges[i] }}
            >
              {line.lead} <em className="font-sans font-semibold italic">{line.em}</em> {line.tail}
            </p>
          ))}
        </div>
      </section>

      {strip && <div className="mx-auto max-w-[90rem] px-4 py-6 sm:px-6 lg:px-16">{strip}</div>}

      {/* 2 · Un capítulo por categoría, con el hilo pegado arriba (y el riel en PC) */}
      {categories.length > 1 && (
        <CategoryNav
          categories={categories.map((c) => ({
            num: c.num,
            name: categoryTitle(c),
            type: c.type,
            // En La mejor frase, las iniciales son las del autor, como en las tarjetas.
            initials: c.finalists.map((f) => initials(f.author ?? f.name)),
          }))}
        />
      )}
      {categories.map((c, i) => (
        <Fragment key={c.id}>
          {/* Premios primero y luego honoríficas: un título al empezar cada sección */}
          {categories.some((o) => o.type !== c.type) && categories[i - 1]?.type !== c.type && (
            <SectionTitle type={c.type} count={categories.filter((o) => o.type === c.type).length} />
          )}
          <Chapter
            category={c}
            all={categories}
            revealed={revealed}
            slots={c.slots ?? slots}
            revealNote={revealNote}
            // Solo con la votación abierta: veinte botones apagados serían ruido (arriba ya está el de la cuenta regresiva).
            vote={vote?.href ? vote : null}
          />
        </Fragment>
      ))}
    </div>
  );
}

function SectionTitle({ type, count }: { type: "PRIZE" | "HONORARY"; count: number }) {
  const prize = type === "PRIZE";
  return (
    <div className={cn("border-t border-line", prize ? "accent-prize" : "accent-honor")}>
      <div className="mx-auto flex max-w-[90rem] flex-wrap items-end justify-between gap-x-8 gap-y-2 px-4 pt-16 pb-6 sm:px-6 lg:px-16 lg:pt-24">
        <h2 className="font-display text-[clamp(44px,8vw,120px)] leading-[0.9] font-black tracking-[-0.05em] uppercase">
          {prize ? "Premios" : "Honoríficas"}
        </h2>
        <p className="flex items-center gap-2.5 pb-2 text-sm font-bold tracking-[0.2em] text-ink-soft uppercase">
          <span aria-hidden="true" className="size-2.5 rotate-45 bg-(--accent)" />
          {count} {count === 1 ? "categoría" : "categorías"}
        </p>
      </div>
    </div>
  );
}

function VoteButton({ vote, size, className }: { vote: VoteCta; size?: "lg"; className?: string }) {
  if (vote.href && vote.loadingLabel) {
    return (
      <LoaderLink href={vote.href} label={vote.loadingLabel} className={buttonClasses({ size, className })}>
        {vote.label}
      </LoaderLink>
    );
  }
  if (vote.href) {
    return (
      <Link href={vote.href} className={buttonClasses({ size, className })}>
        {vote.label}
      </Link>
    );
  }
  return (
    <span aria-disabled="true" className={buttonClasses({ size, className: cn("pointer-events-none opacity-45 saturate-50", className) })}>
      {vote.label}
    </span>
  );
}

function Chapter({
  category,
  all,
  revealed,
  slots,
  revealNote,
  vote,
}: {
  category: BoardCategory;
  all: BoardCategory[];
  revealed: boolean;
  slots: number;
  revealNote: string;
  /** Votar a mano en cada capítulo (en PC queda pegado con el número al bajar). */
  vote: VoteCta | null;
}) {
  const prize = category.type === "PRIZE";
  const count = revealed ? category.finalists.length : slots;
  return (
    <section id={`categoria-${category.num}`} className={cn("nx-chapter relative scroll-mt-(--nav-top) border-t border-line", prize ? "accent-prize" : "accent-honor")}>
      {/* Cinta «fina y espaciada» (lienzo R23 · E): un detalle que se desliza con el scroll, sin competir con el título */}
      <div aria-hidden="true" className="overflow-hidden border-b border-line py-4 whitespace-nowrap lg:py-[18px]">
        <span className="nx-marquee inline-flex items-center font-display text-[13px] font-bold tracking-[0.32em] text-ink/25 uppercase lg:text-lg">
          {Array.from({ length: 10 }, (_, i) => (
            <Fragment key={i}>
              {i > 0 && <span className="mx-3.5 inline-block size-1.5 shrink-0 rotate-45 bg-(--accent)/60 lg:mx-6" />}
              <span>{categoryTitle(category)}</span>
            </Fragment>
          ))}
        </span>
      </div>

      <div className="mx-auto grid max-w-[90rem] gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(250px,30%)_minmax(0,1fr)] lg:gap-16 lg:px-16 lg:py-24">
        <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-[calc(var(--nav-top,0px)+2rem)]">
          <span className="self-start bg-(--accent) px-2.5 py-1.5 text-xs font-bold tracking-[0.22em] uppercase chamfer-6">
            {TYPE_LABEL[category.type]}
          </span>
          {/* En el celular, Votar va al lado del número; en PC, bajo la raya de avance (y queda pegado al bajar) */}
          <div className="flex items-end justify-between gap-4 lg:flex-col lg:items-start">
            <span aria-hidden="true" className="nx-num font-display text-[clamp(120px,15vw,230px)] leading-[0.8] font-black tracking-[-0.07em]">
              {category.num}
            </span>
            {vote && <VoteButton vote={vote} className="shrink-0 mb-1 lg:hidden" />}
          </div>
          {/* En PC la consigna va en la columna del número; en el celular, bajo el título (se lee después del nombre) */}
          <p className="text-[19px] leading-relaxed text-ink-soft max-lg:hidden">{category.description}</p>
          <div className="h-0.5 bg-line">
            <div className="nx-progress h-0.5 bg-(--accent)" />
          </div>
          {vote && <VoteButton vote={vote} className="mt-4 self-start max-lg:hidden" />}
        </aside>

        <div>
          <p className="text-xs font-bold tracking-[0.24em] text-ink-soft uppercase">
            Categoría {category.num} de {String(all.length).padStart(2, "0")}
            {revealed && ` · ${count} ${count === 1 ? "nominado" : "nominados"}`}
          </p>
          {categoryKicker(category) && (
            <p className="mt-4 text-xl font-bold text-(--accent) italic lg:text-[26px]">{categoryKicker(category)}…</p>
          )}
          <h2 className="nx-reveal mt-4 font-display text-[clamp(40px,6.2vw,92px)] leading-[0.98] font-extrabold tracking-[-0.04em]">
            {category.name}
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-ink-soft lg:hidden">{category.description}</p>

          <ul className="mt-10 grid grid-cols-2 gap-x-3.5 gap-y-8 lg:mt-14 lg:grid-cols-12 lg:gap-x-5 lg:gap-y-10">
            {revealed
              ? category.finalists.map((f, i) => (
                  <li key={f.id} className={cn("nx-card", i % 2 === 1 && "mt-11 lg:mt-0", cardSpan(category.finalists.length, i))}>
                    <FinalistCard finalist={f} compact={category.finalists.length >= 4} />
                  </li>
                ))
              : Array.from({ length: slots }, (_, i) => (
                  <li key={i} className={cn("nx-card", i % 2 === 1 && "mt-11 lg:mt-0", cardSpan(slots, i))}>
                    <div className="card-facedown grid aspect-[4/5] place-items-center border border-line chamfer-14">
                      <span aria-hidden="true" className="font-display text-5xl font-black text-(--accent) lg:text-7xl">
                        ?
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-ink-soft">{revealNote}</p>
                  </li>
                ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function CardPhoto({ photoUrl, name, small = false }: { photoUrl: string | null | undefined; name: string; small?: boolean }) {
  return photoUrl ? (
    // Color normal de la foto (decisión del usuario, 2026-12-05: sin duotono)
    // eslint-disable-next-line @next/next/no-img-element -- foto pequeña guardada como data URL
    <img src={photoUrl} alt={`Foto de ${name}`} className="size-full object-cover" />
  ) : (
    <span
      className={cn(
        "grid size-full place-items-center bg-sand font-display font-extrabold text-(--accent)",
        small ? "text-[clamp(20px,3.4vw,44px)]" : "text-[clamp(28px,5vw,64px)]",
      )}
    >
      {initials(name)}
    </span>
  );
}

/**
 * Cuánto ocupa cada tarjeta en la grilla de 12 columnas de PC: 4 finalistas en
 * una fila, 3 en una fila, y con 5, tres arriba y dos abajo centrados. En el
 * celular siguen de a 2, con la segunda un poco más abajo (decisión del usuario, 2026-12-05).
 */
function cardSpan(total: number, index: number): string {
  if (total === 4) return "lg:col-span-3";
  if (total === 5 && index === 3) return "lg:col-span-4 lg:col-start-3";
  return "lg:col-span-4";
}

function FinalistCard({ finalist, compact = false }: { finalist: BoardFinalist; compact?: boolean }) {
  // Pareja: la foto partida al medio, una mitad para cada uno.
  const at = finalist.name.indexOf(" y ");
  const halves = at < 0 ? [finalist.name, ""] : [finalist.name.slice(0, at), finalist.name.slice(at + 3)];
  // Sin «Nº 01»: solo la foto (decisión del usuario, 2026-12-05).
  const photo = (
    <div className="relative aspect-[4/5] bg-(--accent) p-px chamfer-14 lg:chamfer-18">
      <div className="relative size-full overflow-hidden [clip-path:inherit]">
        {finalist.kind === "pair" && !finalist.jointPhoto ? (
          <div className="grid size-full grid-cols-2 gap-[3px] bg-bg">
            <div className="relative overflow-hidden">
              <CardPhoto photoUrl={finalist.photoUrl} name={halves[0]!} small />
            </div>
            <div className="relative overflow-hidden">
              <CardPhoto photoUrl={finalist.partnerPhotoUrl} name={halves[1]!} small />
            </div>
          </div>
        ) : (
          <CardPhoto photoUrl={finalist.photoUrl} name={finalist.author ?? finalist.name} />
        )}
      </div>
    </div>
  );
  return (
    <article>
      {finalist.kind === "pair" ? (
        // Con un toque se ven las dos fotos en grande (solo para mirar).
        <PairZoom
          title={finalist.name}
          nickname={finalist.nickname}
          jointPhotoUrl={finalist.jointPhoto ? finalist.photoUrl : null}
          halves={[
            { name: halves[0]!, photoUrl: finalist.photoUrl },
            { name: halves[1]!, photoUrl: finalist.partnerPhotoUrl },
          ]}
        >
          {photo}
        </PairZoom>
      ) : (
        photo
      )}
      <h3
        className={cn(
          "mt-3 font-display leading-tight font-bold tracking-[-0.02em] lg:mt-5",
          // Una frase larga no puede verse del tamaño de un nombre
          finalist.name.length > 40 ? "text-sm lg:text-lg" : compact ? "text-base lg:text-[22px]" : "text-base lg:text-[27px]",
        )}
      >
        {finalist.name.length > 40 ? `«${finalist.name}»` : finalist.name}
      </h3>
      {finalist.nickname && <p className="mt-1 text-sm text-(--accent) italic lg:text-[15px]">«{finalist.nickname}»</p>}
      {finalist.author && <p className="mt-1 text-sm text-ink-soft italic lg:text-[15px]">— {finalist.author}</p>}
      {finalist.external && !finalist.nickname && !finalist.author && <p className="mt-1 text-sm text-ink-soft italic">De fuera del grupo</p>}
      {finalist.kind === "option" && finalist.blurb && <p className="mt-1 text-sm text-ink-soft lg:text-[15px]">{finalist.blurb}</p>}
    </article>
  );
}
