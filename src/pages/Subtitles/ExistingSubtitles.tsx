import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/Dialog";
import { ContextMenuArea, copyEntry } from "@/components/ContextMenu";
import { ErrorPanel } from "@/components/ErrorPanel";
import { Empty, Loading, Spinner } from "@/components/ui";
import { bazarr, langLabel, type ExistingSub, type LibraryEpisode, type ManualSubTarget } from "@/api/bazarr";
import { REFRESH, useServiceQuery } from "@/hooks/useServiceQuery";
import { t } from "@/i18n/es";
import { errorMessage } from "@/lib/errors";

/** Cuántas filas se pintan a la vez: la biblioteca puede tener miles de títulos. */
const MAX_ROWS = 100;

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** Un subtítulo con sus acciones: sincronizar con el vídeo y borrar (con confirmación). */
function SubtitleLine({ target, what, sub }: { target: ManualSubTarget; what: string; sub: ExistingSub }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const label = langLabel(sub);
  const sync = useMutation({
    mutationFn: () => bazarr.syncSubtitle(target, sub),
    onSuccess: async () => {
      toast.success(t.subtitles.synced(sub.name));
      await qc.invalidateQueries({ queryKey: ["bazarr"] });
    },
    onError: (e) => toast.error(errorMessage(e, "bazarr")),
  });
  const del = useMutation({
    mutationFn: () => bazarr.deleteSubtitle(target, sub),
    onSuccess: async () => {
      toast.success(t.subtitles.deleted(sub.name));
      setConfirm(false);
      await qc.invalidateQueries({ queryKey: ["bazarr"] });
    },
    onError: (e) => toast.error(errorMessage(e, "bazarr")),
  });
  const busy = sync.isPending || del.isPending;
  return (
    <ContextMenuArea
      className="flex items-center gap-3 py-1 text-sm"
      title={`${what} · ${label}`}
      entries={() =>
        sub.path
          ? [
              { label: t.subtitles.sync, icon: RefreshCw, disabled: busy, onSelect: () => sync.mutate() },
              copyEntry(t.menu.copyPath, sub.path),
              "-",
              { label: t.subtitles.deleteSub, icon: Trash2, danger: true, disabled: busy, onSelect: () => setConfirm(true) },
            ]
          : []
      }
    >
      <span className="chip bg-surface-2 text-muted">{label}</span>
      {sub.path ? (
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={sub.path}>
          {fileName(sub.path)}
        </span>
      ) : (
        <span className="min-w-0 flex-1 truncate text-xs text-muted" title={t.subtitles.embeddedHint}>
          {t.subtitles.embedded}
        </span>
      )}
      {sub.path && (
        <>
          <button
            className="btn-outline px-2.5 py-1"
            disabled={busy}
            title={t.subtitles.syncHint}
            aria-label={`${t.subtitles.sync}: ${what} ${label}`}
            onClick={() => sync.mutate()}
          >
            {sync.isPending ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
            {sync.isPending ? t.subtitles.syncing : t.subtitles.sync}
          </button>
          <button
            className="btn-outline px-2.5 py-1 text-danger"
            disabled={busy}
            aria-label={`${t.subtitles.deleteSub}: ${what} ${label}`}
            onClick={() => setConfirm(true)}
          >
            <Trash2 className="h-4 w-4" /> {t.subtitles.deleteSub}
          </button>
          <Dialog open={confirm} onOpenChange={(o) => !del.isPending && setConfirm(o)} title={t.subtitles.deleteTitle}>
            <div className="flex flex-col gap-4">
              <div className="text-sm text-muted">{t.subtitles.deleteConfirm(fileName(sub.path), what)}</div>
              <div className="flex justify-end gap-2">
                <button className="btn-ghost" disabled={del.isPending} onClick={() => setConfirm(false)}>
                  {t.common.cancel}
                </button>
                <button className="btn-danger" disabled={del.isPending} onClick={() => del.mutate()}>
                  {del.isPending && <Spinner className="h-4 w-4" />} {t.common.delete}
                </button>
              </div>
            </div>
          </Dialog>
        </>
      )}
    </ContextMenuArea>
  );
}

/** Una película o un episodio con sus subtítulos y el botón de subir uno propio. */
function MediaBlock({
  title,
  subtitle,
  subs,
  target,
  what,
  onUpload,
}: {
  title: string;
  subtitle?: string;
  subs: ExistingSub[];
  target: ManualSubTarget;
  what: string;
  onUpload: (target: ManualSubTarget, what: string) => void;
}) {
  return (
    <div className="px-4 py-3">
      <ContextMenuArea
        className="flex items-center gap-4"
        title={what}
        entries={() => [{ label: t.subtitles.upload, icon: Upload, onSelect: () => onUpload(target, what) }]}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{title}</div>
          {subtitle && <div className="truncate text-xs text-muted">{subtitle}</div>}
        </div>
        <button className="btn-outline px-2.5 py-1.5" aria-label={`${t.subtitles.upload}: ${what}`} onClick={() => onUpload(target, what)}>
          <Upload className="h-4 w-4" /> {t.subtitles.upload}
        </button>
      </ContextMenuArea>
      {subs.length === 0 ? (
        <div className="pt-1 text-xs text-muted">{t.subtitles.noSubs}</div>
      ) : (
        <div className="pt-1">
          {subs.map((s) => (
            <SubtitleLine key={`${s.code2}${s.forced}${s.hi}${s.path ?? s.embedded_track_id}`} target={target} what={what} sub={s} />
          ))}
        </div>
      )}
    </div>
  );
}

function Filter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      className="input mb-3 max-w-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t.subtitles.filterTitles}
      aria-label={t.subtitles.filterTitles}
    />
  );
}

const norm = (s: string) => s.toLowerCase();

function MoviesExisting({ onUpload }: { onUpload: (target: ManualSubTarget, what: string) => void }) {
  const [filter, setFilter] = useState("");
  const q = useServiceQuery("bazarr", ["library-movies"], bazarr.getLibraryMovies, { refetchInterval: REFRESH.library });
  const list = useMemo(() => {
    const f = norm(filter.trim());
    return (q.data ?? []).filter((m) => !f || norm(m.title).includes(f)).sort((a, b) => a.title.localeCompare(b.title));
  }, [q.data, filter]);
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorPanel service="bazarr" error={q.error} onRetry={() => q.refetch()} />;
  return (
    <>
      <Filter value={filter} onChange={setFilter} />
      {!list.length ? (
        <Empty>{t.subtitles.existingNone}</Empty>
      ) : (
        <div className="card divide-y divide-border">
          {list.slice(0, MAX_ROWS).map((m) => (
            <MediaBlock
              key={m.radarrId}
              title={m.title}
              subtitle={m.year}
              subs={m.subtitles}
              target={{ kind: "movie", radarrId: m.radarrId }}
              what={m.title}
              onUpload={onUpload}
            />
          ))}
        </div>
      )}
      {list.length > MAX_ROWS && <div className="pt-2 text-xs text-muted">{t.subtitles.showingFirst(MAX_ROWS)}</div>}
    </>
  );
}

const episodeLabel = (e: LibraryEpisode) => `${e.season}x${String(e.episode).padStart(2, "0")}`;

function SeriesEpisodes({ seriesId, seriesTitle, onUpload }: { seriesId: number; seriesTitle: string; onUpload: (target: ManualSubTarget, what: string) => void }) {
  const q = useServiceQuery("bazarr", ["library-episodes", seriesId], () => bazarr.getLibraryEpisodes(seriesId));
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorPanel service="bazarr" error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <Empty>{t.subtitles.existingNone}</Empty>;
  return (
    <div className="divide-y divide-border border-t border-border bg-surface-2/30">
      {q.data.map((e) => (
        <MediaBlock
          key={e.sonarrEpisodeId}
          title={`${episodeLabel(e)} · ${e.title}`}
          subs={e.subtitles}
          target={{ kind: "episode", seriesId: e.sonarrSeriesId, episodeId: e.sonarrEpisodeId }}
          what={`${seriesTitle} · ${episodeLabel(e)}`}
          onUpload={onUpload}
        />
      ))}
    </div>
  );
}

function EpisodesExisting({ onUpload }: { onUpload: (target: ManualSubTarget, what: string) => void }) {
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const q = useServiceQuery("bazarr", ["library-series"], bazarr.getLibrarySeries, { refetchInterval: REFRESH.library });
  const list = useMemo(() => {
    const f = norm(filter.trim());
    return (q.data ?? []).filter((s) => !f || norm(s.title).includes(f)).sort((a, b) => a.title.localeCompare(b.title));
  }, [q.data, filter]);
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorPanel service="bazarr" error={q.error} onRetry={() => q.refetch()} />;
  return (
    <>
      <Filter value={filter} onChange={setFilter} />
      {!list.length ? (
        <Empty>{t.subtitles.existingNone}</Empty>
      ) : (
        <div className="card divide-y divide-border">
          {list.slice(0, MAX_ROWS).map((s) => {
            const expanded = open === s.sonarrSeriesId;
            return (
              <div key={s.sonarrSeriesId}>
                <button
                  className="flex w-full items-center gap-3 px-4 py-3 text-left"
                  aria-expanded={expanded}
                  aria-label={s.title}
                  onClick={() => setOpen(expanded ? null : s.sonarrSeriesId)}
                >
                  {expanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.title}</span>
                  <span className="text-xs text-muted">{t.subtitles.episodesCount(s.episodeFileCount ?? 0)}</span>
                </button>
                {expanded && <SeriesEpisodes seriesId={s.sonarrSeriesId} seriesTitle={s.title} onUpload={onUpload} />}
              </div>
            );
          })}
        </div>
      )}
      {list.length > MAX_ROWS && <div className="pt-2 text-xs text-muted">{t.subtitles.showingFirst(MAX_ROWS)}</div>}
    </>
  );
}

/** Pestaña «Existentes»: los subtítulos que Bazarr ya tiene, con sincronizar, borrar y subir uno propio. */
export function ExistingSubtitles({ kind, onUpload }: { kind: "movies" | "episodes"; onUpload: (target: ManualSubTarget, what: string) => void }) {
  return kind === "movies" ? <MoviesExisting onUpload={onUpload} /> : <EpisodesExisting onUpload={onUpload} />;
}
