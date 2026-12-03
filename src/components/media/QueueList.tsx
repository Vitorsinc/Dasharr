import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, FileInput, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { arrCommon, type ArrService, type QueueRecord } from "@/api/arr";
import { Dialog } from "@/components/Dialog";
import { ContextMenuArea, copyEntry, type MenuEntry } from "@/components/ContextMenu";
import { ManualImportDialog } from "./ManualImportDialog";
import { Empty, ProgressBar, Segmented } from "@/components/ui";
import { t } from "@/i18n/es";
import { cn } from "@/lib/cn";
import { errorMessage } from "@/lib/errors";
import { formatBytes } from "@/lib/format";

function label(r: QueueRecord) {
  if (r.movie) return `${r.movie.title}${r.movie.year ? ` (${r.movie.year})` : ""}`;
  if (r.series && r.episode)
    return `${r.series.title} · ${r.episode.seasonNumber}x${String(r.episode.episodeNumber).padStart(2, "0")} ${r.episode.title}`;
  return r.title;
}

function warnings(r: QueueRecord) {
  const msgs = (r.statusMessages ?? []).flatMap((m) => m.messages ?? (m.title ? [m.title] : []));
  if (r.errorMessage) msgs.unshift(r.errorMessage);
  return msgs;
}

/** Elementos retenidos por el perfil de retraso: aún no se han enviado al cliente de descargas. */
const isDelayed = (r: QueueRecord) => r.status === "delay";
const hasIssues = (r: QueueRecord) => (!!r.trackedDownloadStatus && r.trackedDownloadStatus !== "ok") || r.status === "warning" || !!r.errorMessage;
const needsImport = (r: QueueRecord) => r.trackedDownloadState === "importPending" || r.trackedDownloadState === "importBlocked";

type Filter = "all" | "issues" | "import" | "delayed";
const FILTERS: Record<Filter, (r: QueueRecord) => boolean> = {
  all: () => true,
  issues: hasIssues,
  import: needsImport,
  delayed: isDelayed,
};

function stateLabel(r: QueueRecord) {
  // Mientras descarga, el estado del cliente (pausada, en cola…) dice más que «downloading».
  const key = r.trackedDownloadState && r.trackedDownloadState !== "downloading" ? r.trackedDownloadState : r.status;
  return t.queue.states[key] ?? t.queue.states[r.trackedDownloadState ?? ""] ?? key;
}

function stateTone(r: QueueRecord) {
  if (r.trackedDownloadStatus === "error" || r.trackedDownloadState?.startsWith("failed")) return "bg-danger/15 text-danger";
  if (hasIssues(r)) return "bg-warning/15 text-warning";
  if (isDelayed(r) || r.status === "paused" || r.status === "queued") return "bg-surface-2 text-muted";
  return "bg-accent/15 text-accent";
}

/** Quitar uno o varios elementos de la cola, con las mismas opciones que la web de Radarr/Sonarr. */
function RemoveDialog({ service, records, onClose, onDone }: { service: ArrService; records: QueueRecord[]; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const [removeFromClient, setRemoveFromClient] = useState(true);
  const [blocklist, setBlocklist] = useState(false);
  const [skipRedownload, setSkipRedownload] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!records.length) return null;
  const allDelayed = records.every(isDelayed);
  async function confirm() {
    setBusy(true);
    const api = arrCommon(service);
    try {
      if (records.length === 1) {
        const r = records[0];
        await api.removeFromQueue(r.id, { removeFromClient: removeFromClient && !isDelayed(r), blocklist, skipRedownload });
        toast.success(t.library.removed);
      } else {
        // Los retrasados no están en el cliente: el *arr ignora removeFromClient para ellos.
        await api.removeFromQueueBulk(
          records.map((r) => r.id),
          { removeFromClient: removeFromClient && !allDelayed, blocklist, skipRedownload },
        );
        toast.success(t.queue.removedMany(records.length));
      }
      void qc.invalidateQueries({ queryKey: [service, "queue"] });
      onDone();
      onClose();
    } catch (e) {
      toast.error(errorMessage(e, service));
    } finally {
      setBusy(false);
    }
  }
  const title = records.length === 1 ? t.library.removeTitle(label(records[0])) : t.queue.removeManyTitle(records.length);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={title}>
      <div className="flex flex-col gap-4 text-sm">
        {!allDelayed && (
          <label className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={removeFromClient} onChange={(e) => setRemoveFromClient(e.target.checked)} />
            {t.library.removeFromClient}
          </label>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={blocklist} onChange={(e) => setBlocklist(e.target.checked)} />
          {t.library.blocklist}
        </label>
        {blocklist && (
          <label className="ml-6 flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={skipRedownload} onChange={(e) => setSkipRedownload(e.target.checked)} />
            {t.library.skipRedownload}
          </label>
        )}
        <p className="text-xs text-muted">{t.library.removeHint}</p>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button className="btn-danger" disabled={busy} onClick={confirm}>
            {t.library.remove}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Cola de Radarr/Sonarr: progreso, avisos, quitar (una o varias), descargar ya los retrasados e importar a mano. */
export function QueueList({ service, records }: { service: ArrService; records: QueueRecord[] }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [importing, setImporting] = useState<QueueRecord | null>(null);
  const [removing, setRemoving] = useState<QueueRecord[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const visible = useMemo(() => records.filter(FILTERS[filter]), [records, filter]);
  // Lo seleccionado que sigue en la cola y a la vista (la cola cambia sola cada pocos segundos).
  const chosen = visible.filter((r) => selected.has(r.id));
  const chosenDelayed = chosen.filter(isDelayed);
  const allVisible = visible.length > 0 && visible.every((r) => selected.has(r.id));
  const counts = useMemo(
    () => Object.fromEntries((Object.keys(FILTERS) as Filter[]).map((f) => [f, records.filter(FILTERS[f]).length])) as Record<Filter, number>,
    [records],
  );

  const invalidate = () => qc.invalidateQueries({ queryKey: [service, "queue"] });
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function grab(items: QueueRecord[]) {
    try {
      const api = arrCommon(service);
      if (items.length === 1) await api.grabQueueItem(items[0].id);
      else await api.grabQueueItems(items.map((r) => r.id));
      toast.success(items.length === 1 ? t.library.grabbed : t.queue.grabbedMany(items.length), {
        description: items.length === 1 ? label(items[0]) : undefined,
      });
      setSelected(new Set());
      void invalidate();
    } catch (e) {
      toast.error(errorMessage(e, service));
    }
  }

  async function refresh() {
    setRefreshing(true);
    try {
      await arrCommon(service).refreshDownloads();
      toast.success(t.queue.refreshed);
      // El comando tarda un poco; volver a leer la cola en unos segundos.
      setTimeout(() => void invalidate(), 3000);
    } catch (e) {
      toast.error(errorMessage(e, service));
    } finally {
      setRefreshing(false);
    }
  }

  const filterOptions = (Object.keys(FILTERS) as Filter[]).map((f) => ({
    value: f,
    label: f === "all" ? t.queue.filters[f] : `${t.queue.filters[f]} (${counts[f]})`,
  }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={filter}
          onChange={(f) => {
            setFilter(f);
            setSelected(new Set());
          }}
          options={filterOptions}
          label={t.queue.filterLabel}
        />
        <span className="text-sm text-muted">{t.queue.count(records.length)}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {chosenDelayed.length > 0 && (
            <button className="btn-outline" onClick={() => grab(chosenDelayed)}>
              <Download className="h-4 w-4" aria-hidden /> {t.queue.grabSelected(chosenDelayed.length)}
            </button>
          )}
          {chosen.length > 0 && (
            <button className="btn-outline text-danger" onClick={() => setRemoving(chosen)}>
              <Trash2 className="h-4 w-4" aria-hidden /> {t.queue.removeSelected(chosen.length)}
            </button>
          )}
          <button className="btn-ghost" disabled={refreshing} onClick={refresh} title={t.queue.refreshHint}>
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} aria-hidden /> {t.queue.refresh}
          </button>
        </div>
      </div>

      {!records.length ? (
        <Empty>{t.library.emptyQueue}</Empty>
      ) : !visible.length ? (
        <Empty>{t.queue.emptyFilter}</Empty>
      ) : (
        <div className="card divide-y divide-border">
          <label className="flex items-center gap-2 px-4 py-2 text-sm text-muted">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={allVisible}
              onChange={(e) => setSelected(e.target.checked ? new Set(visible.map((r) => r.id)) : new Set())}
            />
            {t.queue.selectAll}
          </label>
          {visible.map((r) => {
            const progress = r.size > 0 ? 1 - r.sizeleft / r.size : 0;
            const msgs = warnings(r);
            const meta = [r.quality?.quality?.name, r.indexer, r.downloadClient, r.size > 0 ? formatBytes(r.size) : undefined]
              .filter(Boolean)
              .join(" · ");
            // Clic derecho en un elemento seleccionado junto con otros: la acción va a toda la selección.
            const many = selected.has(r.id) && chosen.length > 1;
            const group = many ? chosen : [r];
            const delayedInGroup = group.filter(isDelayed);
            const menu = (): MenuEntry[] => [
              delayedInGroup.length > 0 && {
                label: many ? t.queue.grabSelected(delayedInGroup.length) : t.library.grabNow,
                icon: Download,
                onSelect: () => grab(delayedInGroup),
              },
              !many && !!r.downloadId && { label: t.manualImport.action, icon: FileInput, onSelect: () => setImporting(r) },
              "-",
              !many && copyEntry(t.menu.copyName, r.title),
              "-",
              {
                label: many ? t.queue.removeSelected(group.length) : t.library.remove,
                icon: Trash2,
                danger: true,
                onSelect: () => setRemoving(group),
              },
            ];
            return (
              <ContextMenuArea
                key={r.id}
                entries={menu}
                title={many ? t.menu.selection(group.length) : label(r)}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:flex-nowrap"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0"
                  checked={selected.has(r.id)}
                  onChange={() => toggle(r.id)}
                  aria-label={t.common.select(label(r))}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-medium">{label(r)}</span>
                    <span className={cn("chip shrink-0 whitespace-nowrap", stateTone(r))}>{stateLabel(r)}</span>
                  </div>
                  <div className="truncate text-xs text-muted" title={r.title}>
                    {r.title}
                  </div>
                  {meta && <div className="truncate text-xs text-muted">{meta}</div>}
                  {hasIssues(r) && msgs.length > 0 && (
                    <div className="mt-1 flex items-start gap-1 text-xs text-warning">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="line-clamp-2" title={msgs.join("\n")}>
                        {msgs.join(" · ")}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {isDelayed(r) && (
                    <button
                      className="btn-ghost p-1.5"
                      title={t.library.grabNow}
                      aria-label={`${t.library.grabNow}: ${label(r)}`}
                      onClick={() => grab([r])}
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  )}
                  {r.downloadId && (
                    <button
                      className={cn("btn-ghost p-1.5", needsImport(r) && "text-warning")}
                      title={t.manualImport.action}
                      aria-label={`${t.manualImport.action}: ${label(r)}`}
                      onClick={() => setImporting(r)}
                    >
                      <FileInput className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    className="btn-ghost p-1.5"
                    title={t.library.remove}
                    aria-label={`${t.library.remove}: ${label(r)}`}
                    onClick={() => setRemoving([r])}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="w-full md:w-48 md:shrink-0">
                  <ProgressBar value={progress} />
                  <div className="mt-1 flex justify-between text-xs tabular-nums text-muted">
                    <span>{Math.round(progress * 100)} %</span>
                    {r.timeleft && <span>{r.timeleft}</span>}
                  </div>
                </div>
              </ContextMenuArea>
            );
          })}
        </div>
      )}
      <RemoveDialog
        key={removing.map((r) => r.id).join(",")}
        service={service}
        records={removing}
        onClose={() => setRemoving([])}
        onDone={() => setSelected(new Set())}
      />
      <ManualImportDialog
        service={service}
        downloadId={importing?.downloadId ?? null}
        what={importing ? label(importing) : ""}
        onClose={() => setImporting(null)}
      />
    </div>
  );
}
