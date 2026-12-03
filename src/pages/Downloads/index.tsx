import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowDownWideNarrow, ArrowUp, ArrowUpNarrowWide, ChevronDown, ChevronUp, FolderInput, Gauge, Info, Network, Pause, Pencil, Play, Plus, RotateCw, Scale, Tag, Tags, Trash2, Turtle, Zap } from "lucide-react";
import { toast } from "@/lib/toast";
import { Page } from "@/components/Page";
import { ErrorPanel, NotConfigured } from "@/components/ErrorPanel";
import { ConfirmDialog } from "@/components/Dialog";
import { copyEntry, useContextMenu, type MenuEntry } from "@/components/ContextMenu";
import { Empty, Loading, ProgressBar, Segmented } from "@/components/ui";
import { t } from "@/i18n/es";
import { parseTags, qbitFor, torrentGroup, type AmuleNetwork, type QbitClient, type QbitService, type Torrent, type TorrentGroup } from "@/api/qbit";
import { useCategories, useGlobalLimits, useServerState, useTags, useTorrents } from "@/hooks/useTorrents";
import { errorMessage } from "@/lib/errors";
import { formatBytes, formatEta, formatPercent, formatSpeed } from "@/lib/format";
import { cn } from "@/lib/cn";
import { usePrefs } from "@/hooks/usePrefs";
import { usePersistedSort } from "@/hooks/usePersistedSort";
import { useIsNarrow } from "@/hooks/useIsNarrow";
import { AddTorrentDialog } from "./AddTorrentDialog";
import { CategoryDialog, GlobalLimitsDialog, LimitsDialog, LocationDialog, RenameDialog, ShareLimitsDialog, TagsDialog } from "./BulkDialogs";
import { TorrentDetail, type DetailAction } from "./TorrentDetail";
import { ColumnPicker } from "./ColumnPicker";
import {
  columnDefs,
  DEFAULT_DOWNLOAD_SORT,
  DOWNLOAD_COLUMNS,
  firstDir,
  isDownloadSort,
  sortTorrents,
  TagChips,
  visibleColumns,
  type DownloadColumn,
  type DownloadSort,
  type SortKey,
} from "./columns";

type Filter = "all" | TorrentGroup;

const groupStyle: Record<TorrentGroup, string> = {
  downloading: "bg-accent/15 text-accent",
  seeding: "bg-success/15 text-success",
  paused: "bg-surface-2 text-muted",
  completed: "bg-success/15 text-success",
  error: "bg-danger/15 text-danger",
};

function IconButton({
  label,
  onClick,
  children,
  danger,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button className={cn("btn-ghost p-1.5", danger && "hover:text-danger")} onClick={onClick} aria-label={label} title={label}>
      {children}
    </button>
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
  children,
}: {
  label: string;
  sortKey: SortKey;
  sort: DownloadSort;
  onSort: (k: SortKey) => void;
  className?: string;
  children?: React.ReactNode;
}) {
  const active = sort.key === sortKey;
  const Icon = sort.dir === "asc" ? ChevronUp : ChevronDown;
  return (
    <th className={cn("px-3 py-2 font-medium", className)} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        className={cn("inline-flex items-center gap-1 whitespace-nowrap hover:text-fg", active && "text-fg")}
        onClick={() => onSort(sortKey)}
        title={t.downloads.sortBy(label)}
        aria-label={t.downloads.sortBy(label)}
      >
        {children ?? label}
        <Icon className={cn("h-3.5 w-3.5", active ? "text-accent" : "invisible")} aria-hidden />
      </button>
    </th>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof ArrowDown; label: string; value: string }) {
  return (
    <div className="card flex items-center gap-3 px-4 py-3">
      <Icon className="h-5 w-5 text-muted" aria-hidden />
      <div>
        <div className="text-xs text-muted">{label}</div>
        <div className="font-semibold tabular-nums">{value}</div>
      </div>
    </div>
  );
}

/** Texto de la tarjeta «Red» de aMule: eD2k (ID alta o baja) y Kad. */
function networkText(n: AmuleNetwork | undefined): string {
  if (!n) return "—";
  const a = t.downloads.amule;
  const ed2k = n.ed2k ? (n.highId ? a.highId : a.lowId) : a.offline;
  const kad = n.kad ? (n.kadFirewalled ? a.firewalled : "OK") : a.offline;
  return `${a.ed2k}: ${ed2k} · ${a.kad}: ${kad}`;
}

/**
 * Descargas de qBittorrent o, con `service="amule"`, de aMule a través de Mularr: la misma página, sin lo que la API
 * de Mularr no tiene (pausa, etiquetas, límites, mover…).
 */
export default function DownloadsPage({ service = "qbittorrent" }: { service?: QbitService } = {}) {
  const qc = useQueryClient();
  const client = qbitFor(service);
  const caps = client.caps;
  const isAmule = service === "amule";
  const torrents = useTorrents(service);
  const server = useServerState(service);
  const categories = useCategories(service);
  const tags = useTags(service);
  const globalLimits = useGlobalLimits(service);
  const [filter, setFilter] = useState<Filter>("all");
  const [category, setCategory] = useState<string>("__all");
  const [tag, setTag] = useState<string>("__all");
  const [globalOpen, setGlobalOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<string[] | null>(null);
  const [detailHash, setDetailHash] = useState<string | null>(null);
  const [bulk, setBulk] = useState<{ kind: DetailAction; hashes: string[] } | null>(null);
  const [prefs, setPrefs] = usePrefs();
  const narrow = useIsNarrow();
  const columns = visibleColumns(prefs.downloadColumns).filter((c) => caps.tags || c !== "tags");
  const [sort, setSort] = usePersistedSort<DownloadSort>("downloads", DEFAULT_DOWNLOAD_SORT, isDownloadSort);
  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir(key) }));

  const list = useMemo(() => {
    const filtered = (torrents.data ?? []).filter(
      (tr) =>
        (filter === "all" || torrentGroup(tr) === filter) &&
        (category === "__all" || tr.category === category) &&
        (!caps.tags || tag === "__all" || (tag === "" ? parseTags(tr.tags).length === 0 : parseTags(tr.tags).includes(tag))),
    );
    return sortTorrents(filtered, sort);
  }, [torrents.data, filter, category, tag, sort, caps.tags]);

  const refresh = () => qc.invalidateQueries({ queryKey: [service] });
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  /**
   * Menú contextual de un torrent. Si está seleccionado junto con otros, las acciones van a toda la selección (como en
   * un explorador de archivos); si no, solo a él.
   */
  const menuFor = (tr: Torrent): { title: string; entries: () => MenuEntry[] } => {
    const visibleSel = [...selected].filter((h) => list.some((x) => x.hash === h));
    const many = selected.has(tr.hash) && visibleSel.length > 1;
    const hashes = many ? visibleSel : [tr.hash];
    const group = torrentGroup(tr);
    const paused = group === "paused" || (group === "completed" && tr.state.startsWith("p")) || tr.state.startsWith("stopped");
    return {
      title: many ? t.menu.selection(hashes.length) : tr.name,
      entries: () => [
        !many && { label: t.menu.details, icon: Info, onSelect: () => setDetailHash(tr.hash) },
        "-",
        caps.control && (many || paused) && { label: t.downloads.resume, icon: Play, onSelect: () => run(() => client.resume(hashes)) },
        caps.control && (many || !paused) && { label: t.downloads.pause, icon: Pause, onSelect: () => run(() => client.pause(hashes)) },
        caps.control && { label: t.downloads.forceStart, icon: Zap, onSelect: () => run(() => client.forceStart(hashes)) },
        caps.control && { label: t.downloads.recheck, icon: RotateCw, onSelect: () => run(() => client.recheck(hashes)) },
        "-",
        !many && caps.rename && { label: t.downloads.rename, icon: Pencil, onSelect: () => setBulk({ kind: "rename", hashes }) },
        { label: t.downloads.setCategory, icon: Tag, onSelect: () => setBulk({ kind: "category", hashes }) },
        caps.tags && { label: t.downloads.setTags, icon: Tags, onSelect: () => setBulk({ kind: "tags", hashes }) },
        caps.location && { label: t.downloads.moveFiles, icon: FolderInput, onSelect: () => setBulk({ kind: "location", hashes }) },
        caps.speedLimits && { label: t.downloads.setLimits, icon: Gauge, onSelect: () => setBulk({ kind: "limits", hashes }) },
        caps.shareLimits && { label: t.downloads.shareLimits, icon: Scale, onSelect: () => setBulk({ kind: "share", hashes }) },
        "-",
        !many && copyEntry(t.menu.copyName, tr.name),
        !many && !isAmule && copyEntry(t.menu.copyHash, tr.hash),
        !many && copyEntry(t.menu.copyPath, tr.content_path || tr.save_path),
        "-",
        { label: t.common.delete, icon: Trash2, danger: true, onSelect: () => setToDelete(hashes) },
      ],
    };
  };

  const title = isAmule ? `${t.nav.downloads} · ${t.services.amule}` : t.nav.downloads;
  if (torrents.configured === false)
    return (
      <Page title={title}>
        <NotConfigured service={service} />
      </Page>
    );

  const sel = [...selected].filter((h) => list.some((tr) => tr.hash === h));
  const allSelected = list.length > 0 && sel.length === list.length;
  const toggle = (hash: string) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(hash) ? n.delete(hash) : n.add(hash);
      return n;
    });
  // aMule da la subida solo en total (sube de todo lo compartido, no de cada descarga): se usa la de Mularr si la hay.
  const totalDl = (isAmule ? server.data?.dl_info_speed : undefined) ?? (torrents.data ?? []).reduce((a, x) => a + x.dlspeed, 0);
  const totalUp = (isAmule ? server.data?.up_info_speed : undefined) ?? (torrents.data ?? []).reduce((a, x) => a + x.upspeed, 0);
  const alt = !!server.data?.use_alt_speed_limits;

  return (
    <Page
      title={title}
      actions={
        <button className="btn-primary" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> {isAmule ? t.downloads.amule.add : t.downloads.add}
        </button>
      }
    >
      <div className={cn("grid grid-cols-2 gap-2 md:gap-3", isAmule ? "md:grid-cols-3" : "md:grid-cols-4")}>
        <Stat icon={ArrowDown} label={t.downloads.dlSpeed} value={formatSpeed(totalDl)} />
        <Stat icon={ArrowUp} label={t.downloads.upSpeed} value={formatSpeed(totalUp)} />
        {isAmule && <Stat icon={Network} label={t.downloads.amule.network} value={networkText(server.data?.amule)} />}
        {caps.speedLimits && (
          <button
            className={cn(
              "card flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2",
              alt && "border-warning/50",
            )}
            onClick={() => run(client.toggleAltSpeed)}
            aria-pressed={alt}
          >
            <Turtle className={cn("h-5 w-5", alt ? "text-warning" : "text-muted")} aria-hidden />
            <div>
              <div className="text-xs text-muted">{t.downloads.altSpeed}</div>
              <div className="font-semibold">{alt ? "On" : "Off"}</div>
            </div>
          </button>
        )}
        {caps.speedLimits && (
          <button
            className="card flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2"
            onClick={() => setGlobalOpen(true)}
            aria-label={t.downloads.globalLimits}
            disabled={!globalLimits.data}
          >
            <Gauge className="h-5 w-5 text-muted" aria-hidden />
            <div>
              <div className="text-xs text-muted">{t.downloads.globalLimits}</div>
              <div className="text-sm font-semibold tabular-nums">
                {globalLimits.data
                  ? `↓ ${globalLimits.data.dl > 0 ? formatSpeed(globalLimits.data.dl) : "∞"} · ↑ ${globalLimits.data.up > 0 ? formatSpeed(globalLimits.data.up) : "∞"}`
                  : "—"}
              </div>
            </div>
          </button>
        )}
      </div>
      {isAmule && <p className="text-xs text-muted">{t.downloads.amule.readOnlyHint}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Segmented<Filter>
          label={t.nav.downloads}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: t.downloads.all },
            { value: "downloading", label: t.downloads.downloading },
            { value: "seeding", label: t.downloads.seeding },
            { value: "paused", label: t.downloads.paused },
            { value: "completed", label: t.downloads.completed },
            { value: "error", label: t.downloads.error },
          ]}
        />
        <select className="input w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t.downloads.category}>
          <option value="__all">{t.downloads.allCategories}</option>
          <option value="">{t.downloads.noCategory}</option>
          {(categories.data ?? []).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {caps.tags && (
          <select className="input w-auto" value={tag} onChange={(e) => setTag(e.target.value)} aria-label={t.downloads.tags}>
            <option value="__all">{t.downloads.allTags}</option>
            <option value="">{t.downloads.noTags}</option>
            {(tags.data ?? []).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {sel.length > 0 && (
            <div className="flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1">
              <span className="px-2 text-sm text-muted">{t.downloads.selected(sel.length)}</span>
              {caps.control && (
                <>
                  <IconButton label={t.downloads.resume} onClick={() => run(() => client.resume(sel))}>
                    <Play className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={t.downloads.pause} onClick={() => run(() => client.pause(sel))}>
                    <Pause className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={t.downloads.forceStart} onClick={() => run(() => client.forceStart(sel))}>
                    <Zap className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={t.downloads.recheck} onClick={() => run(() => client.recheck(sel))}>
                    <RotateCw className="h-4 w-4" />
                  </IconButton>
                </>
              )}
              <IconButton label={t.downloads.setCategory} onClick={() => setBulk({ kind: "category", hashes: sel })}>
                <Tag className="h-4 w-4" />
              </IconButton>
              {caps.tags && (
                <IconButton label={t.downloads.setTags} onClick={() => setBulk({ kind: "tags", hashes: sel })}>
                  <Tags className="h-4 w-4" />
                </IconButton>
              )}
              {caps.location && (
                <IconButton label={t.downloads.moveFiles} onClick={() => setBulk({ kind: "location", hashes: sel })}>
                  <FolderInput className="h-4 w-4" />
                </IconButton>
              )}
              {caps.speedLimits && (
                <IconButton label={t.downloads.setLimits} onClick={() => setBulk({ kind: "limits", hashes: sel })}>
                  <Gauge className="h-4 w-4" />
                </IconButton>
              )}
              {caps.shareLimits && (
                <IconButton label={t.downloads.shareLimits} onClick={() => setBulk({ kind: "share", hashes: sel })}>
                  <Scale className="h-4 w-4" />
                </IconButton>
              )}
              <IconButton label={t.common.delete} danger onClick={() => setToDelete(sel)}>
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </div>
          )}
          {narrow ? (
            <MobileSort sort={sort} onChange={setSort} />
          ) : (
            <ColumnPicker value={columns} onChange={(cols) => setPrefs({ downloadColumns: cols })} />
          )}
        </div>
      </div>

      {torrents.isLoading || torrents.configured === undefined ? (
        <Loading />
      ) : torrents.isError ? (
        <ErrorPanel service={service} error={torrents.error} onRetry={() => torrents.refetch()} />
      ) : list.length === 0 ? (
        <Empty />
      ) : narrow ? (
        <div className="card divide-y divide-border">
          {list.map((tr) => (
            <TorrentCard
              key={tr.hash}
              tr={tr}
              selected={selected.has(tr.hash)}
              onToggle={() => toggle(tr.hash)}
              client={client}
              run={run}
              onDelete={() => setToDelete([tr.hash])}
              onOpen={() => setDetailHash(tr.hash)}
              menu={menuFor(tr)}
            />
          ))}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted">
              <tr>
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={t.downloads.selectAll}
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(list.map((x) => x.hash)))}
                  />
                </th>
                <SortHeader label={t.downloads.name} sortKey="name" sort={sort} onSort={onSort} />
                {columns.map((c) => (
                  <SortHeader key={c} label={columnDefs[c].label} sortKey={c} sort={sort} onSort={onSort} className={columnDefs[c].width}>
                    {columnDefs[c].header}
                  </SortHeader>
                ))}
                <th className="w-36 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.map((tr) => (
                <TorrentRow
                  key={tr.hash}
                  tr={tr}
                  columns={columns}
                  selected={selected.has(tr.hash)}
                  onToggle={() => toggle(tr.hash)}
                  client={client}
                  run={run}
                  onDelete={() => setToDelete([tr.hash])}
                  onOpen={() => setDetailHash(tr.hash)}
                  menu={menuFor(tr)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <TorrentDetail
        client={client}
        torrent={torrents.data?.find((x) => x.hash === detailHash) ?? null}
        onClose={() => setDetailHash(null)}
        onAction={(kind) => detailHash && setBulk({ kind, hashes: [detailHash] })}
      />
      {bulk?.kind === "category" && (
        <CategoryDialog
          client={client}
          torrents={(torrents.data ?? []).filter((x) => bulk.hashes.includes(x.hash))}
          categories={categories.data ?? []}
          onDone={refresh}
          onClose={() => setBulk(null)}
        />
      )}
      {bulk?.kind === "limits" && (
        <LimitsDialog
          torrents={(torrents.data ?? []).filter((x) => bulk.hashes.includes(x.hash))}
          onDone={refresh}
          onClose={() => setBulk(null)}
        />
      )}
      {bulk?.kind === "location" && (
        <LocationDialog
          torrents={(torrents.data ?? []).filter((x) => bulk.hashes.includes(x.hash))}
          onDone={refresh}
          onClose={() => setBulk(null)}
        />
      )}
      {bulk?.kind === "tags" && (
        <TagsDialog
          torrents={(torrents.data ?? []).filter((x) => bulk.hashes.includes(x.hash))}
          allTags={tags.data ?? []}
          onDone={refresh}
          onClose={() => setBulk(null)}
        />
      )}
      {bulk?.kind === "share" && (
        <ShareLimitsDialog
          torrents={(torrents.data ?? []).filter((x) => bulk.hashes.includes(x.hash))}
          onDone={refresh}
          onClose={() => setBulk(null)}
        />
      )}
      {bulk?.kind === "rename" && torrents.data?.find((x) => x.hash === bulk.hashes[0]) && (
        <RenameDialog
          torrent={torrents.data.find((x) => x.hash === bulk.hashes[0])!}
          onDone={refresh}
          onClose={() => setBulk(null)}
        />
      )}
      {globalOpen && globalLimits.data && (
        <GlobalLimitsDialog dl={globalLimits.data.dl} up={globalLimits.data.up} onDone={refresh} onClose={() => setGlobalOpen(false)} />
      )}
      <AddTorrentDialog client={client} open={adding} onOpenChange={setAdding} categories={categories.data ?? []} onAdded={refresh} />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={isAmule ? t.downloads.amule.deleteTitle(toDelete?.length ?? 1) : t.downloads.deleteTitle(toDelete?.length ?? 1)}
        message={isAmule ? t.downloads.amule.deleteMessage : t.downloads.deleteMessage}
        checkboxLabel={caps.keepFiles ? t.common.deleteFiles : undefined}
        onConfirm={(deleteFiles) => {
          const hashes = toDelete ?? [];
          setSelected(new Set());
          // Mularr no deja elegir: si la descarga ya terminó, borra siempre el archivo.
          run(() => client.remove(hashes, caps.keepFiles ? deleteFiles : true));
        }}
      />
    </Page>
  );
}

function TorrentRow({
  tr,
  columns,
  selected,
  onToggle,
  client,
  run,
  onDelete,
  onOpen,
  menu,
}: {
  tr: Torrent;
  columns: DownloadColumn[];
  selected: boolean;
  onToggle: () => void;
  client: QbitClient;
  run: (fn: () => Promise<unknown>) => void;
  onDelete: () => void;
  onOpen: () => void;
  menu: { title: string; entries: () => MenuEntry[] };
}) {
  const ctx = useContextMenu(menu.entries, menu.title);
  const group = torrentGroup(tr);
  const paused = group === "paused" || (group === "completed" && tr.state.startsWith("p")) || tr.state.startsWith("stopped");
  return (
    <tr {...ctx} className={cn("border-b border-border last:border-0 hover:bg-surface-2/60", selected && "bg-accent/5")}>
      <td className="px-3 py-2.5">
        <input type="checkbox" aria-label={t.downloads.select(tr.name)} checked={selected} onChange={onToggle} />
      </td>
      <td className="min-w-[16rem] max-w-0 px-3 py-2.5">
        <button
          className="block w-full truncate text-left font-medium hover:text-accent"
          title={tr.name}
          aria-label={t.downloads.details(tr.name)}
          onClick={onOpen}
        >
          {tr.name}
        </button>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
          <span className={cn("chip", groupStyle[group])}>{t.downloads.state[group]}</span>
          {tr.category && !columns.includes("category") && <span>{tr.category}</span>}
          {!columns.includes("tags") && parseTags(tr.tags).length > 0 && <TagChips tags={parseTags(tr.tags)} />}
          {((tr.dl_limit ?? 0) > 0 || (tr.up_limit ?? 0) > 0) && (
            <span className="flex items-center gap-0.5" title={t.downloads.setLimits}>
              <Gauge className="h-3 w-3" />
              {(tr.dl_limit ?? 0) > 0 && <span>↓{formatSpeed(tr.dl_limit)}</span>}
              {(tr.up_limit ?? 0) > 0 && <span>↑{formatSpeed(tr.up_limit)}</span>}
            </span>
          )}
          {!columns.includes("peers") && (
            <span>
              {t.downloads.seeds}: {tr.num_seeds}
            </span>
          )}
        </div>
        {group === "error" && tr.error && (
          <div className="mt-0.5 truncate text-xs text-danger" title={tr.error}>
            {tr.error}
          </div>
        )}
      </td>
      {columns.map((c) => (
        <td key={c} className={cn("max-w-0 px-3 py-2.5", columnDefs[c].width, columnDefs[c].className)}>
          {columnDefs[c].cell(tr)}
        </td>
      ))}
      <td className="px-3 py-2.5">
        <div className="flex justify-end gap-0.5">
          {client.caps.control &&
            (paused ? (
              <IconButton label={t.downloads.resume} onClick={() => run(() => client.resume([tr.hash]))}>
                <Play className="h-4 w-4" />
              </IconButton>
            ) : (
              <IconButton label={t.downloads.pause} onClick={() => run(() => client.pause([tr.hash]))}>
                <Pause className="h-4 w-4" />
              </IconButton>
            ))}
          {client.caps.control && (
            <IconButton label={t.downloads.forceStart} onClick={() => run(() => client.forceStart([tr.hash]))}>
              <Zap className="h-4 w-4" />
            </IconButton>
          )}
          <IconButton label={t.common.delete} danger onClick={onDelete}>
            <Trash2 className="h-4 w-4" />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}

/** Móvil: orden con un desplegable (no hay cabeceras de tabla que pulsar). */
function MobileSort({ sort, onChange }: { sort: DownloadSort; onChange: (s: DownloadSort) => void }) {
  const keys: SortKey[] = ["name", ...DOWNLOAD_COLUMNS];
  const label = (k: SortKey) => (k === "name" ? t.downloads.name : columnDefs[k].label);
  return (
    <div className="flex items-center gap-1">
      <select
        className="input w-auto"
        aria-label={t.downloads.sortSelect}
        value={sort.key}
        onChange={(e) => {
          const key = e.target.value as SortKey;
          onChange({ key, dir: firstDir(key) });
        }}
      >
        {keys.map((k) => (
          <option key={k} value={k}>
            {label(k)}
          </option>
        ))}
      </select>
      <IconButton
        label={sort.dir === "asc" ? t.downloads.sortAsc : t.downloads.sortDesc}
        onClick={() => onChange({ ...sort, dir: sort.dir === "asc" ? "desc" : "asc" })}
      >
        {sort.dir === "asc" ? <ArrowUpNarrowWide className="h-4 w-4" /> : <ArrowDownWideNarrow className="h-4 w-4" />}
      </IconButton>
    </div>
  );
}

/** Móvil: cada torrent es una tarjeta con nombre, estado, progreso y las acciones de siempre. */
function TorrentCard({
  tr,
  selected,
  onToggle,
  client,
  run,
  onDelete,
  onOpen,
  menu,
}: {
  tr: Torrent;
  selected: boolean;
  onToggle: () => void;
  client: QbitClient;
  run: (fn: () => Promise<unknown>) => void;
  onDelete: () => void;
  onOpen: () => void;
  menu: { title: string; entries: () => MenuEntry[] };
}) {
  const ctx = useContextMenu(menu.entries, menu.title);
  const group = torrentGroup(tr);
  const paused = group === "paused" || (group === "completed" && tr.state.startsWith("p")) || tr.state.startsWith("stopped");
  const done = tr.progress >= 1;
  return (
    <div {...ctx} className={cn("flex gap-3 px-3 py-3", selected && "bg-accent/5")}>
      <input
        type="checkbox"
        className="mt-1 shrink-0"
        aria-label={t.downloads.select(tr.name)}
        checked={selected}
        onChange={onToggle}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <button className="line-clamp-2 break-all text-left text-sm font-medium" aria-label={t.downloads.details(tr.name)} onClick={onOpen}>
          {tr.name}
        </button>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className={cn("chip", groupStyle[group])}>{t.downloads.state[group]}</span>
          {tr.category && <span>{tr.category}</span>}
          {parseTags(tr.tags).length > 0 && <TagChips tags={parseTags(tr.tags)} />}
          <span className="tabular-nums">{formatBytes(tr.size)}</span>
        </div>
        {group === "error" && tr.error && <div className="truncate text-xs text-danger">{tr.error}</div>}
        <div className="flex items-center gap-3 text-xs tabular-nums text-muted">
          <div className="min-w-0 flex-1">
            <ProgressBar value={tr.progress} />
          </div>
          <span>{formatPercent(tr.progress)}</span>
          {!done && tr.dlspeed > 0 && <span>↓ {formatSpeed(tr.dlspeed)}</span>}
          {!done && <span>{formatEta(tr.eta)}</span>}
          {done && tr.upspeed > 0 && <span>↑ {formatSpeed(tr.upspeed)}</span>}
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-0.5">
        {client.caps.control &&
          (paused ? (
            <IconButton label={t.downloads.resume} onClick={() => run(() => client.resume([tr.hash]))}>
              <Play className="h-4 w-4" />
            </IconButton>
          ) : (
            <IconButton label={t.downloads.pause} onClick={() => run(() => client.pause([tr.hash]))}>
              <Pause className="h-4 w-4" />
            </IconButton>
          ))}
        <IconButton label={t.common.delete} danger onClick={onDelete}>
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>
    </div>
  );
}
