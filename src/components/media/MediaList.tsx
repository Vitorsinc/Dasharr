import { useState, type ReactNode } from "react";
import { CheckCircle2, Circle, Film, Plus, Search } from "lucide-react";
import type { MyWatch } from "@/api/tracearr";
import type { RatingSource } from "@/hooks/usePrefs";
import { useContextMenu, type MenuEntry } from "@/components/ContextMenu";
import { cn } from "@/lib/cn";
import { t } from "@/i18n/es";
import type { LibSort, Scores } from "./library";
import { MonitorIcon } from "./MonitorToggle";
import { WatchMark } from "./PosterCard";
import { formatScore, ratingName, RatingIcon } from "./RatingBadges";

/**
 * Vista de lista de la biblioteca en el móvil: una fila por película o serie con el póster a la izquierda,
 * el fanart difuminado de fondo, los datos en una línea y el estado en etiquetas de color.
 */

export type ChipTone = "success" | "danger" | "info" | "warning" | "cinema" | "neutral";

const chipTone: Record<ChipTone, string> = {
  success: "bg-success/15 text-success",
  danger: "bg-danger/15 text-danger",
  info: "bg-[rgb(56_189_248/0.15)] text-[rgb(2_132_199)] dark:text-[rgb(125_211_252)]",
  warning: "bg-warning/15 text-warning",
  cinema: "bg-[rgb(34_211_238/0.15)] text-[rgb(8_145_178)] dark:text-[rgb(103_232_249)]",
  neutral: "bg-fg/10 text-fg/75",
};

export function Chip({
  tone = "neutral",
  icon: Icon,
  children,
  title,
}: {
  tone?: ChipTone;
  icon?: typeof Film;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-medium",
        chipTone[tone],
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
      {children}
    </span>
  );
}

/** «Falta» en rojo con el botón de búsqueda automática pegado, como una sola pastilla. */
export function MissingChip({ onSearch }: { onSearch?: () => void }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-stretch overflow-hidden rounded-full bg-danger/15 text-xs font-medium text-danger">
      <span className="flex items-center px-2.5">{t.library.statusMissing}</span>
      {onSearch && (
        <button
          type="button"
          className="flex items-center gap-1 bg-danger/20 px-2.5 font-semibold active:bg-danger/35"
          title={t.library.searchAutoHint}
          onClick={(e) => {
            e.stopPropagation();
            onSearch();
          }}
        >
          <Search className="h-3.5 w-3.5" aria-hidden />
          {t.library.searchFor}
        </button>
      )}
    </span>
  );
}

/** Nota principal de la fila: la del orden elegido si es por nota; si no, la primera que haya en el orden de `sources`. */
export function mainScore(
  scores: Scores | undefined,
  sources: RatingSource[],
  sort: LibSort,
): { source: RatingSource; value: number } | null {
  if (!scores) return null;
  const order = sort.startsWith("rating:") ? [sort.slice("rating:".length) as RatingSource, ...sources] : sources;
  for (const s of order) if (scores[s] != null) return { source: s, value: scores[s]! };
  return null;
}

/** «1h 48m» (o «48m»). */
export function formatRuntime(min?: number): string | null {
  if (!min) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

function Thumb({ src, title }: { src?: string; title: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img src={src} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" onError={() => setFailed(true)} />
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-surface-2 text-muted" aria-label={title}>
      <Film className="h-6 w-6" aria-hidden />
    </div>
  );
}

function Backdrop({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt=""
      aria-hidden
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-[3px] dark:opacity-40"
    />
  );
}

export function MediaRow({
  title,
  poster,
  fanart,
  meta,
  score,
  chips,
  monitored,
  onToggleMonitor,
  onClick,
  selected,
  watch,
  menu,
}: {
  title: string;
  poster?: string;
  fanart?: string;
  /** Datos en la línea de debajo del título (año, duración…), separados por «·». */
  meta: (string | null | undefined | false)[];
  score?: { source: RatingSource; value: number } | null;
  chips?: ReactNode;
  monitored: boolean;
  onToggleMonitor?: () => void;
  onClick?: () => void;
  /** En modo selección: si está elegida. */
  selected?: boolean;
  watch?: MyWatch;
  menu?: () => MenuEntry[];
}) {
  const ctx = useContextMenu(() => menu?.() ?? [], title);
  const selecting = selected !== undefined;
  const parts = meta.filter(Boolean) as string[];
  return (
    <div
      {...ctx}
      className={cn(
        "relative h-[6.5rem] overflow-hidden rounded-xl border border-border/60 bg-surface shadow-sm",
        selected && "ring-2 ring-accent",
      )}
    >
      <Backdrop src={fanart} />
      {/* Degradado para que el texto se lea sobre cualquier fanart, más opaco a la izquierda. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface via-surface/80 to-surface/35" aria-hidden />
      <button
        type="button"
        onClick={onClick}
        aria-label={title}
        aria-pressed={selected}
        className="relative flex h-full w-full items-stretch text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <div className="relative h-full w-[4.35rem] shrink-0 overflow-hidden">
          <Thumb src={poster} title={title} />
          {watch && !selecting && <WatchMark watch={watch} />}
          {selecting && (
            <span className={cn("absolute inset-0 flex items-start p-1.5", selected ? "bg-accent/30" : "bg-black/25")} aria-hidden>
              {selected ? (
                <CheckCircle2 className="h-5 w-5 rounded-full bg-accent text-accent-fg" />
              ) : (
                <Circle className="h-5 w-5 text-white drop-shadow" />
              )}
            </span>
          )}
        </div>
        <div className={cn("flex min-w-0 flex-1 flex-col justify-center gap-1 py-2 pl-3 pr-9", !monitored && "opacity-70")}>
          <div className="truncate text-[0.95rem] font-semibold leading-tight">{title}</div>
          <div className="flex min-w-0 items-center gap-1.5 truncate text-[0.8rem] text-muted">
            {parts.map((p, i) => (
              <span key={i} className="flex shrink-0 items-center gap-1.5">
                {i > 0 && <span aria-hidden>·</span>}
                {p}
              </span>
            ))}
            {score && (
              <span
                className="flex shrink-0 items-center gap-1 font-medium text-fg/85"
                title={t.library.ratingBadge(ratingName(score.source), formatScore(score.source, score.value))}
              >
                {parts.length > 0 && (
                  <span aria-hidden className="text-muted">
                    ·
                  </span>
                )}
                <RatingIcon source={score.source} className="h-3.5 w-3.5" />
                {formatScore(score.source, score.value)}
              </span>
            )}
          </div>
          {chips && (
            <div className="no-scrollbar mt-0.5 flex min-w-0 items-center gap-1.5 overflow-x-auto [mask-image:linear-gradient(to_right,black_88%,transparent)]">
              {chips}
            </div>
          )}
        </div>
      </button>
      {onToggleMonitor && !selecting && (
        <button
          type="button"
          className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full text-fg/80 active:bg-fg/10"
          title={monitored ? t.library.monitoredClick : t.library.unmonitoredClick}
          aria-label={monitored ? t.library.monitoredClick : t.library.unmonitoredClick}
          aria-pressed={monitored}
          onClick={onToggleMonitor}
        >
          <MonitorIcon monitored={monitored} className="h-[1.1rem] w-[1.1rem]" />
        </button>
      )}
    </div>
  );
}

/** Título del grupo según el orden: mes de alta, año o inicial. Por nota no se agrupa. */
export function groupKey(sort: LibSort, item: { title: string; year?: number; added?: string }): string | null {
  if (sort === "added") {
    if (!item.added) return "—";
    const d = new Date(item.added);
    return d.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  }
  if (sort === "year") return item.year ? String(item.year) : "—";
  if (sort === "title") {
    const c = item.title.normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase();
    return /[A-Z]/.test(c) ? c : "#";
  }
  return null;
}

/** Lista con cabeceras fijas al hacer scroll (mes, año o letra según el orden). */
export function MediaList<T extends { id: number; title: string; year?: number; added?: string }>({
  items,
  sort,
  render,
}: {
  items: T[];
  sort: LibSort;
  render: (item: T) => ReactNode;
}) {
  const groups: { key: string | null; items: T[] }[] = [];
  for (const it of items) {
    const k = groupKey(sort, it);
    const last = groups[groups.length - 1];
    if (last && last.key === k) last.items.push(it);
    else groups.push({ key: k, items: [it] });
  }
  return (
    <div className="flex flex-col gap-2">
      {groups.map((g, i) => (
        <section key={`${g.key}-${i}`} className="flex flex-col gap-2">
          {g.key && (
            <h2 className="sticky top-0 z-10 -mx-4 flex items-center gap-3 bg-bg/90 px-4 pb-1.5 pt-2.5 text-[1.05rem] backdrop-blur">
              <span className="first-letter:uppercase">{g.key}</span>
              <span className="h-px flex-1 bg-border" aria-hidden />
              <span className="text-xs font-normal text-muted">{g.items.length}</span>
            </h2>
          )}
          {g.items.map(render)}
        </section>
      ))}
    </div>
  );
}

/** Botón flotante de añadir en el móvil, encima de la barra inferior. */
export function AddFab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="fixed bottom-[4.5rem] right-4 z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accent-fg shadow-lg shadow-black/40 active:scale-95"
    >
      <Plus className="h-6 w-6" strokeWidth={2.5} aria-hidden />
    </button>
  );
}
