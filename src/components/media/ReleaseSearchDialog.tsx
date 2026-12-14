import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Download,
  ExternalLink,
  Filter,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog, Dialog } from "@/components/Dialog";
import { ErrorPanel } from "@/components/ErrorPanel";
import { Empty, Spinner } from "@/components/ui";
import { usePersistedSort } from "@/hooks/usePersistedSort";
import { useIsNarrow } from "@/hooks/useIsNarrow";
import { SubtitleBadge } from "./SubtitleBadge";
import {
  filterReleases,
  getReleases,
  grabRelease,
  isReleaseSort,
  releaseSortDefaultDir,
  sortReleases,
  type ArrService,
  type Release,
  type ReleaseQuery,
  type ReleaseSort,
  type ReleaseSortKey,
} from "@/api/arr";
import { t } from "@/i18n/es";
import { errorMessage } from "@/lib/errors";
import { isApiError } from "@/lib/types";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";

const DEFAULT_RELEASE_SORT: ReleaseSort = { key: "default", dir: "asc" };

function age(r: Release) {
  const h = r.ageHours ?? (r.age != null ? r.age * 24 : undefined);
  if (h == null) return "—";
  return h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
}

/** Cabecera de columna que ordena al pulsarla; vuelve a pulsar para invertir el sentido. */
function SortTh({
  k,
  sort,
  onSort,
  className,
  children,
}: {
  k: ReleaseSortKey;
  sort: ReleaseSort;
  onSort: (k: ReleaseSortKey) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const active = sort.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={cn("px-2 py-0 font-medium", className)} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(k)}
        className={cn("group flex items-center gap-1 py-2 hover:text-fg", active && "text-fg")}
      >
        {children}
        <Icon className={cn("h-3 w-3 shrink-0", active ? "text-accent" : "opacity-0 group-hover:opacity-60")} />
      </button>
    </th>
  );
}

const SORT_KEYS: ReleaseSortKey[] = ["default", "title", "indexer", "quality", "size", "seeders", "age", "score"];
const sortLabel = (k: ReleaseSortKey) =>
  ({
    default: t.releases.sortDefault,
    title: t.search.title,
    indexer: t.releases.indexer,
    quality: t.releases.quality,
    size: t.search.size,
    seeders: t.search.seeders,
    age: t.search.age,
    score: t.releases.score,
  })[k];

/** Móvil: el orden se elige en un desplegable (no hay cabeceras de tabla que pulsar). */
function MobileSort({ sort, onChange }: { sort: ReleaseSort; onChange: (s: ReleaseSort) => void }) {
  return (
    <div className="flex w-full items-center gap-2">
      <span className="shrink-0">{t.downloads.sortSelect}</span>
      <select
        className="input min-w-0 flex-1 py-1.5"
        aria-label={t.downloads.sortSelect}
        value={sort.key}
        onChange={(e) => {
          const key = e.target.value as ReleaseSortKey;
          onChange({ key, dir: releaseSortDefaultDir[key] });
        }}
      >
        {SORT_KEYS.map((k) => (
          <option key={k} value={k}>
            {sortLabel(k)}
          </option>
        ))}
      </select>
      {sort.key !== "default" && (
        <button
          type="button"
          className="btn-ghost shrink-0 p-2"
          aria-label={sort.dir === "asc" ? t.downloads.sortAsc : t.downloads.sortDesc}
          title={sort.dir === "asc" ? t.downloads.sortAsc : t.downloads.sortDesc}
          onClick={() => onChange({ ...sort, dir: sort.dir === "asc" ? "desc" : "asc" })}
        >
          {sort.dir === "asc" ? <ArrowUpNarrowWide className="h-4 w-4" /> : <ArrowDownWideNarrow className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}

/** Móvil: cada release es una tarjeta con el título entero, sus datos en chips y un botón grande para descargar. */
function ReleaseCard({ r, grabbing, onGrab }: { r: Release; grabbing: boolean; onGrab: () => void }) {
  const score = r.customFormatScore ?? 0;
  return (
    <div className={cn("flex gap-2 px-3 py-3", r.rejected && "text-muted")}>
      <div className="min-w-0 flex-1">
        <div className="text-sm leading-snug [overflow-wrap:anywhere]">{r.title}</div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          {r.quality?.quality?.name && <span className="chip bg-surface-2 font-medium text-fg">{r.quality.quality.name}</span>}
          <span className="tabular-nums">{formatBytes(r.size)}</span>
          <span className="text-muted">·</span>
          <span className="tabular-nums">{r.protocol === "torrent" ? `${r.seeders ?? "—"} / ${r.leechers ?? "—"} seeds` : "Usenet"}</span>
          <span className="text-muted">·</span>
          <span className="tabular-nums">{age(r)}</span>
          {score !== 0 && (
            <span className={cn("tabular-nums", score > 0 ? "text-success" : "text-danger")} title={t.releases.score}>
              {score > 0 ? `+${score}` : score}
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="min-w-0 truncate">{r.indexer}</span>
          {r.languages?.length ? <span>· {r.languages.map((l) => l.name).join(", ")}</span> : null}
          <SubtitleBadge title={r.title} infoUrl={r.infoUrl} />
        </div>
        {r.rejected && (
          <div className="mt-1.5 flex items-start gap-1.5 text-xs text-danger">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{r.rejections?.length ? r.rejections.join(" · ") : t.releases.rejected}</span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1">
        <button
          className="btn-ghost h-10 w-10 justify-center p-0 text-accent"
          disabled={grabbing}
          onClick={onGrab}
          aria-label={`${t.releases.download}: ${r.title}`}
          title={t.releases.download}
        >
          {grabbing ? <Spinner className="h-5 w-5" /> : <Download className="h-5 w-5" />}
        </button>
        {r.infoUrl && (
          <a
            className="btn-ghost h-10 w-10 justify-center p-0 text-muted"
            href={r.infoUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="Ver en el indexador"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
}

/** Búsqueda interactiva como la de Radarr/Sonarr: lista las releases y permite elegir cuál descargar. */
export function ReleaseSearchDialog({
  service,
  query,
  what,
  onClose,
}: {
  service: ArrService;
  query: ReleaseQuery | null;
  what: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const narrow = useIsNarrow();
  const releases = useQuery({
    queryKey: [service, "releases", query],
    queryFn: () => getReleases(service, query!),
    enabled: query !== null,
    // Cada apertura debe consultar de nuevo a los indexadores: sin caché ni refetch al volver a la ventana.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const [sort, setSort] = usePersistedSort<ReleaseSort>(`releases.${service}`, DEFAULT_RELEASE_SORT, isReleaseSort);
  const [filter, setFilter] = useState("");
  const [showRejected, setShowRejected] = useState(true);
  // Varias descargas pueden estar en curso a la vez: se guardan todas las releases en proceso.
  const [grabbing, setGrabbing] = useState<ReadonlySet<string>>(new Set());
  const [confirm, setConfirm] = useState<Release | null>(null);
  // Al cerrar el diálogo se descartan filtro y opciones, para que la siguiente búsqueda empiece limpia.
  useEffect(() => {
    if (query !== null) return;
    setFilter("");
    setShowRejected(true);
    setConfirm(null);
  }, [query]);
  const list = useMemo(
    () =>
      sortReleases(
        filterReleases(
          (releases.data ?? []).filter((r) => showRejected || !r.rejected),
          filter,
        ),
        sort,
      ),
    [releases.data, sort, showRejected, filter],
  );
  const onSort = (key: ReleaseSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: releaseSortDefaultDir[key] }));

  async function grab(r: Release) {
    setGrabbing((s) => new Set(s).add(r.guid));
    try {
      await grabRelease(service, r);
      toast.success(t.releases.grabbed, { description: r.title });
      void qc.invalidateQueries({ queryKey: [service, "queue"] });
    } catch (e) {
      const status = isApiError(e) && e.kind === "Http" ? e.status : undefined;
      toast.error(status === 404 ? t.releases.expired : status === 409 ? t.releases.indexerFailed : errorMessage(e, service));
    } finally {
      setGrabbing((s) => {
        const next = new Set(s);
        next.delete(r.guid);
        return next;
      });
    }
  }

  if (!query) return null;
  const accepted = (releases.data ?? []).filter((r) => !r.rejected).length;
  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()} title={t.releases.title(what)} wide="xl">
        {releases.isLoading ? (
          <div className="flex flex-col items-center gap-3 py-16 text-sm text-muted">
            <Spinner className="h-6 w-6" />
            {t.releases.searching}
          </div>
        ) : releases.isError ? (
          <ErrorPanel service={service} error={releases.error} onRetry={() => releases.refetch()} compact />
        ) : !releases.data?.length ? (
          <Empty>{t.releases.none}</Empty>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
              <span>{t.releases.count(releases.data.length, accepted)}</span>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} />
                {t.releases.showRejected}
              </label>
              {list.length !== releases.data.length && <span>{t.releases.filtered(list.length)}</span>}
              {!narrow && sort.key !== "default" && (
                <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setSort(DEFAULT_RELEASE_SORT)}>
                  <X className="h-3.5 w-3.5" /> {t.releases.sortReset}
                </button>
              )}
              <div className="relative w-full md:ml-auto md:w-72">
                <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  className="input py-1.5 pl-9"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder={t.releases.filter}
                  aria-label={t.releases.filter}
                />
              </div>
              {narrow && <MobileSort sort={sort} onChange={setSort} />}
            </div>
            {narrow ? (
              <div className="card divide-y divide-border">
                {list.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">{t.releases.noMatch}</p>}
                {list.map((r) => (
                  <ReleaseCard key={r.guid} r={r} grabbing={grabbing.has(r.guid)} onGrab={() => (r.rejected ? setConfirm(r) : grab(r))} />
                ))}
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="border-b border-border bg-surface-2/50 text-left text-xs text-muted">
                    <tr>
                      <SortTh k="title" sort={sort} onSort={onSort} className="pl-3">
                        {t.search.title}
                      </SortTh>
                      <SortTh k="indexer" sort={sort} onSort={onSort} className="w-28">
                        {t.releases.indexer}
                      </SortTh>
                      <SortTh k="quality" sort={sort} onSort={onSort} className="w-28">
                        {t.releases.quality}
                      </SortTh>
                      <SortTh k="size" sort={sort} onSort={onSort} className="w-20">
                        {t.search.size}
                      </SortTh>
                      <SortTh k="seeders" sort={sort} onSort={onSort} className="w-20">
                        {t.search.seeders}
                      </SortTh>
                      <SortTh k="age" sort={sort} onSort={onSort} className="w-16">
                        {t.search.age}
                      </SortTh>
                      <SortTh k="score" sort={sort} onSort={onSort} className="w-16">
                        {t.releases.score}
                      </SortTh>
                      <th className="w-20 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {list.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-3 py-6 text-center text-sm text-muted">
                          {t.releases.noMatch}
                        </td>
                      </tr>
                    )}
                    {list.map((r) => (
                      <tr
                        key={r.guid}
                        className={cn("border-b border-border last:border-0 hover:bg-surface-2/60", r.rejected && "text-muted")}
                      >
                        <td className="max-w-0 px-3 py-2">
                          <div className="line-clamp-2 break-all" title={r.title}>
                            {r.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                            {r.languages?.length ? <span>{r.languages.map((l) => l.name).join(", ")}</span> : null}
                            <SubtitleBadge title={r.title} infoUrl={r.infoUrl} />
                            {r.rejected && (
                              <span className="chip bg-danger/10 text-danger" title={r.rejections?.join("\n")}>
                                <AlertTriangle className="h-3 w-3" /> {t.releases.rejected}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="max-w-0 truncate px-2 py-2 text-xs" title={r.indexer}>
                          {r.indexer}
                        </td>
                        <td className="px-2 py-2 text-xs">{r.quality?.quality?.name ?? "—"}</td>
                        <td className="px-2 py-2 text-xs tabular-nums">{formatBytes(r.size)}</td>
                        <td className="px-2 py-2 text-xs tabular-nums">
                          {r.protocol === "torrent" ? `${r.seeders ?? "—"} / ${r.leechers ?? "—"}` : "Usenet"}
                        </td>
                        <td className="px-2 py-2 text-xs tabular-nums">{age(r)}</td>
                        <td
                          className={cn(
                            "px-2 py-2 text-xs tabular-nums",
                            (r.customFormatScore ?? 0) > 0 ? "text-success" : (r.customFormatScore ?? 0) < 0 ? "text-danger" : "",
                          )}
                        >
                          {r.customFormatScore ?? 0}
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex justify-end gap-0.5">
                            {r.infoUrl && (
                              <a
                                className="btn-ghost p-1.5"
                                href={r.infoUrl}
                                target="_blank"
                                rel="noreferrer"
                                aria-label="Ver en el indexador"
                              >
                                <ExternalLink className="h-4 w-4" />
                              </a>
                            )}
                            <button
                              className="btn-ghost p-1.5 text-accent"
                              disabled={grabbing.has(r.guid)}
                              onClick={() => (r.rejected ? setConfirm(r) : grab(r))}
                              aria-label={`${t.releases.download}: ${r.title}`}
                              title={t.releases.download}
                            >
                              {grabbing.has(r.guid) ? <Spinner className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Dialog>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t.releases.confirmRejectedTitle}
        message={t.releases.confirmRejected(confirm?.rejections?.join("; ") ?? "")}
        confirmLabel={t.releases.download}
        onConfirm={() => confirm && grab(confirm)}
      />
    </>
  );
}
