import { forwardRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ArrowLeft, AudioLines, ChevronDown, Download, FileX, Languages, Tag } from "lucide-react";
import type { MediaInfo } from "@/api/radarr";
import type { RatingSource } from "@/hooks/usePrefs";
import { RATING_SOURCES } from "@/hooks/usePrefs";
import { DialogClose } from "@/components/Dialog";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";
import { t } from "@/i18n/es";
import type { Scores } from "./library";
import { MonitorIcon } from "./MonitorToggle";
import { Poster } from "./PosterCard";
import { formatScore, ratingName, RatingIcon, scoreTone } from "./RatingBadges";
import { Chip, type ChipTone } from "./MediaList";

/**
 * Piezas de la ficha en el móvil: el fanart arriba con los botones encima, el póster montado sobre él
 * con estado, título y datos, y tarjetas debajo (monitorizar, perfil, notas, archivo, sinopsis).
 */

export interface HeroAction {
  label: string;
  icon: typeof ArrowLeft;
  onClick: () => void;
  danger?: boolean;
}

const RoundButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }>(
  function RoundButton({ children, label, danger, className, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        aria-label={label}
        title={label}
        {...rest}
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md active:bg-black/65",
          danger && "text-[rgb(252_165_165)]",
          className,
        )}
      >
        {children}
      </button>
    );
  },
);

export function DetailHero({
  fanart,
  poster,
  title,
  status,
  meta,
  genres,
  actions,
}: {
  fanart?: string;
  poster?: string;
  title: string;
  status?: { tone: ChipTone; label: string; icon?: typeof Download };
  meta: (string | null | undefined | false)[];
  genres?: string[];
  actions: HeroAction[];
}) {
  const [loaded, setLoaded] = useState(false);
  const parts = meta.filter(Boolean) as string[];
  return (
    <div className="relative">
      <div className="relative h-56 overflow-hidden bg-surface-2">
        {fanart && (
          <img
            src={fanart}
            alt=""
            aria-hidden
            onLoad={() => setLoaded(true)}
            className={cn("h-full w-full object-cover object-top transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0")}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-bg" aria-hidden />
      </div>
      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
        <DialogClose asChild>
          <RoundButton label={t.detail.back}>
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </RoundButton>
        </DialogClose>
        <div className="flex gap-2">
          {actions.map((a) => (
            <RoundButton key={a.label} label={a.label} onClick={a.onClick} danger={a.danger}>
              <a.icon className="h-[1.15rem] w-[1.15rem]" aria-hidden />
            </RoundButton>
          ))}
        </div>
      </div>
      <div className="relative -mt-24 flex items-end gap-4 px-4">
        <Poster src={poster} title={title} className="w-[7.25rem] shrink-0 rounded-xl shadow-xl ring-1 ring-black/20" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 pb-0.5">
          {status && (
            <span className="self-start">
              <Chip tone={status.tone} icon={status.icon}>
                {status.label}
              </Chip>
            </span>
          )}
          <h2 className="text-[1.65rem] leading-[1.05]">{title}</h2>
          {parts.length > 0 && <div className="text-sm font-medium text-fg/80">{parts.join(" · ")}</div>}
          {genres?.length ? <div className="line-clamp-2 text-xs text-muted">{genres.join(" · ")}</div> : null}
        </div>
      </div>
    </div>
  );
}

/** Fila de tarjetas bajo la cabecera: marcador de monitorizar, perfil de calidad y notas. */
export function DetailQuickCards({
  monitored,
  onToggleMonitor,
  profile,
  scores,
}: {
  monitored: boolean;
  onToggleMonitor: () => void;
  profile?: string;
  scores: Scores;
}) {
  const items = RATING_SOURCES.flatMap((s) => (scores[s] != null ? [{ source: s as RatingSource, value: scores[s]! }] : []));
  const [main, ...rest] = items;
  return (
    <div className="flex flex-wrap items-stretch gap-2 px-4">
      <button
        type="button"
        onClick={onToggleMonitor}
        className="flex w-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2 active:bg-fg/10"
        aria-pressed={monitored}
        aria-label={monitored ? t.library.monitoredClick : t.library.unmonitoredClick}
        title={monitored ? t.library.monitoredClick : t.library.unmonitoredClick}
      >
        <MonitorIcon monitored={monitored} className="h-5 w-5" />
      </button>
      {profile && (
        <div className="flex min-w-0 shrink items-center rounded-2xl bg-surface-2 px-3.5 py-3" title={t.library.qualityProfile}>
          <span className="truncate text-sm font-semibold">{profile}</span>
        </div>
      )}
      {main && (
        <div className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-2xl bg-surface-2 px-3.5 py-2.5", rest.length > 1 && "basis-full")}>
          <span
            className="flex shrink-0 items-center gap-1.5"
            title={t.library.ratingBadge(ratingName(main.source), formatScore(main.source, main.value))}
          >
            <RatingIcon source={main.source} className="h-5 w-5" />
            <span className="whitespace-nowrap text-xl font-bold tabular-nums">{formatScore(main.source, main.value)}</span>
          </span>
          {rest.length > 0 && (
            <span className="grid min-w-0 flex-1 grid-cols-3 gap-x-2 gap-y-1 border-l border-border pl-3">
              {rest.slice(0, 6).map((r) => (
                <span
                  key={r.source}
                  className={cn("flex items-center gap-1 whitespace-nowrap text-xs font-semibold tabular-nums", scoreTone(r.source, r.value))}
                  title={t.library.ratingBadge(ratingName(r.source), formatScore(r.source, r.value))}
                >
                  <RatingIcon source={r.source} className="h-3 w-3" />
                  {formatScore(r.source, r.value)}
                </span>
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value?: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface/80 px-3 py-2.5 dark:bg-black/30">
      <div className="text-[0.65rem] font-semibold uppercase tracking-wider text-muted">{label}</div>
      <div className={cn("truncate text-[0.95rem] font-semibold", tone)}>{value ?? "—"}</div>
    </div>
  );
}

const dateFmt = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });

/** Tarjeta del archivo descargado: nombre, audio, calidad, HDR, tamaño y puntuación de formatos. */
export function FileCard({
  file,
  onDelete,
}: {
  file: {
    relativePath?: string;
    size?: number;
    dateAdded?: string;
    quality?: { quality?: { name?: string } };
    languages?: { name: string }[];
    customFormats?: { name: string }[];
    customFormatScore?: number;
    mediaInfo?: MediaInfo;
  };
  onDelete?: () => void;
}) {
  const [open, setOpen] = useState(true);
  const mi = file.mediaInfo;
  const audio = [mi?.audioCodec, mi?.audioChannels ? String(mi.audioChannels) : null].filter(Boolean).join(" ");
  const langs = mi?.audioLanguages || file.languages?.map((l) => l.name).join("/");
  const score = file.customFormatScore;
  const formats = file.customFormats?.length ?? 0;
  return (
    <section className="mx-4 rounded-2xl bg-success/10 p-4 ring-1 ring-success/20">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Download className="h-5 w-5 text-success" aria-hidden />
        <span className="font-semibold text-success">{t.library.statusDownloaded}</span>
        {file.dateAdded && <span className="ml-auto text-xs text-muted">{dateFmt.format(new Date(file.dateAdded))}</span>}
        <ChevronDown
          className={cn("h-4 w-4 text-muted transition-transform", !file.dateAdded && "ml-auto", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-3">
          {file.relativePath && <div className="break-words text-sm font-semibold leading-snug">{file.relativePath}</div>}
          {(audio || langs) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              {audio && (
                <span className="flex items-center gap-1">
                  <AudioLines className="h-3.5 w-3.5" aria-hidden /> {audio}
                </span>
              )}
              {langs && (
                <span className="flex items-center gap-1">
                  <Languages className="h-3.5 w-3.5" aria-hidden /> {langs}
                </span>
              )}
            </div>
          )}
          <div className="grid grid-cols-[1.35fr_1fr_1fr] gap-2">
            <Stat label={t.library.quality} value={file.quality?.quality?.name} />
            <Stat label={t.detail.hdr} value={mi?.videoDynamicRangeType || "SDR"} />
            <Stat label={t.library.size} value={file.size ? formatBytes(file.size) : undefined} tone="text-warning" />
          </div>
          {score != null && (
            <div className="flex items-center gap-2 rounded-xl bg-surface/80 px-3 py-2.5 dark:bg-black/30">
              <Tag className="h-4 w-4 text-warning" aria-hidden />
              <span className="whitespace-nowrap text-[0.65rem] font-semibold uppercase tracking-wider text-muted">{t.detail.formatScore}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-sm font-bold tabular-nums",
                  score < 0 ? "bg-danger/15 text-danger" : score > 0 ? "bg-success/15 text-success" : "bg-fg/10",
                )}
              >
                {score > 0 ? `+${score}` : score}
              </span>
              {formats > 0 && (
                <span className="ml-auto whitespace-nowrap text-xs text-muted" title={file.customFormats!.map((f) => f.name).join(", ")}>
                  {t.detail.formats(formats)}
                </span>
              )}
            </div>
          )}
          {onDelete && (
            <button type="button" className="btn-ghost self-start px-2 py-1 text-xs text-muted" onClick={onDelete}>
              <FileX className="h-3.5 w-3.5" aria-hidden /> {t.seriesTools.deleteFile}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Sinopsis recortada a cuatro líneas con «Ver más». */
export function OverviewCard({ text }: { text?: string }) {
  const [more, setMore] = useState(false);
  if (!text) return null;
  const long = text.length > 220;
  return (
    <section className="mx-4 rounded-2xl bg-surface-2 p-4">
      <h3 className="mb-1.5 text-sm font-semibold">{t.detail.overview}</h3>
      <p className={cn("text-sm leading-relaxed text-fg/80", long && !more && "line-clamp-4")}>{text}</p>
      {long && (
        <button type="button" className="mt-1 text-sm font-semibold text-accent" onClick={() => setMore((v) => !v)}>
          {more ? t.detail.showLess : t.detail.showMore}
        </button>
      )}
    </section>
  );
}

/** El resto de la ficha (historial, etiquetas, herramientas…) en una tarjeta con margen. */
export function DetailRest({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 px-4 pb-8">{children}</div>;
}
