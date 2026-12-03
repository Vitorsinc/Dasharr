import { Fragment, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { LineChart } from "@/components/LineChart";
import { Empty, Loading } from "@/components/ui";
import { useContainerHistory, useServerContainers } from "@/hooks/useBeszel";
import { oneOf, usePersistedSort } from "@/hooks/usePersistedSort";
import { RANGES, type ContainerHealth, type ContainerInfo, type RangeId } from "@/api/beszelHistory";
import { t } from "@/i18n/es";
import { cn } from "@/lib/cn";
import { formatBytes, formatSpeed } from "@/lib/format";

export type ContainerSortKey = "name" | "cpu" | "memory" | "net";
export interface ContainerSort {
  key: ContainerSortKey;
  dir: "asc" | "desc";
}
const SORT_KEYS: readonly ContainerSortKey[] = ["name", "cpu", "memory", "net"];
const isSort = (v: unknown): v is ContainerSort =>
  !!v && typeof v === "object" && oneOf(SORT_KEYS)((v as ContainerSort).key) && oneOf(["asc", "desc"] as const)((v as ContainerSort).dir);

/** Ordena sin tocar la lista. Los que no traen dato van siempre al final; el nombre desempata. */
export function sortContainers(list: readonly ContainerInfo[], sort: ContainerSort): ContainerInfo[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sort.key === "name") return sign * a.name.localeCompare(b.name, "es", { sensitivity: "base" });
    const av = a[sort.key];
    const bv = b[sort.key];
    if (av == null && bv == null) return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
    if (av == null) return 1;
    if (bv == null) return -1;
    return av === bv ? a.name.localeCompare(b.name, "es", { sensitivity: "base" }) : sign * (av - bv);
  });
}

const fmtPct = (n: number) => `${n < 10 ? n.toFixed(1).replace(".", ",") : Math.round(n)} %`;

const healthStyle: Record<ContainerHealth, string> = {
  none: "bg-surface-2 text-muted",
  starting: "bg-warning/15 text-warning",
  healthy: "bg-success/15 text-success",
  unhealthy: "bg-danger/15 text-danger",
};

function SortHeader({ col, label, title, sort, onSort, className }: { col: ContainerSortKey; label: string; title?: string; sort: ContainerSort; onSort: (c: ContainerSortKey) => void; className?: string }) {
  const active = sort.key === col;
  return (
    <th scope="col" className={cn("px-3 py-2 font-medium", className)} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} title={title}>
      <button type="button" onClick={() => onSort(col)} aria-label={t.serverDetail.containerList.sortBy(label)} className={cn("inline-flex items-center gap-1 hover:text-fg", active && "text-fg")}>
        {label}
        {active && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
      </button>
    </th>
  );
}

function DetailCharts({ name, history, range }: { name: string; history: ReturnType<typeof useContainerHistory>; range: RangeId }) {
  const d = t.serverDetail;
  if (history.isError) return <ErrorPanel service="beszel" error={history.error} onRetry={() => history.refetch()} compact />;
  if (!history.data) return <Loading />;
  const h = history.data;
  const s = h.byName[name];
  if (!s || !h.times.length) return <p className="py-2 text-xs text-muted">{d.containerList.historyNone}</p>;
  const common = { times: h.times, from: h.from, to: h.to, gapMs: RANGES[range].interval * 1.5 };
  return (
    <div className="grid gap-4 lg:grid-cols-3" aria-label={name}>
      <div>
        <h3 className="mb-1 text-xs font-medium text-muted">{d.charts.cpu}</h3>
        <LineChart {...common} label={d.chartLabel(`${d.charts.cpu} · ${name}`)} format={fmtPct} minTop={5} series={[{ id: "cpu", label: d.charts.cpu, tone: "accent", values: s.cpu }]} />
      </div>
      <div>
        <h3 className="mb-1 text-xs font-medium text-muted">{d.charts.memory}</h3>
        <LineChart {...common} label={d.chartLabel(`${d.charts.memory} · ${name}`)} format={formatBytes} series={[{ id: "memory", label: d.charts.memory, tone: "accent", values: s.memory }]} />
      </div>
      <div>
        <h3 className="mb-1 text-xs font-medium text-muted">{d.charts.network}</h3>
        <LineChart {...common} label={d.chartLabel(`${d.charts.network} · ${name}`)} format={formatSpeed} series={[{ id: "net", label: d.containerList.net, tone: "warning", values: s.net }]} />
      </div>
    </div>
  );
}

/** Pestaña Contenedores: tabla ordenable con lo que Beszel recoge de Docker/Podman y, al abrir una fila, sus gráficos. */
export function ServerContainers({ systemId, range }: { systemId: string; range: RangeId }) {
  const q = useServerContainers(systemId);
  const [sort, setSort] = usePersistedSort<ContainerSort>("servidor:contenedores", { key: "cpu", dir: "desc" }, isSort);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const history = useContainerHistory(systemId, range, open.size > 0);
  const d = t.serverDetail.containerList;

  const list = q.data ?? [];
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return sortContainers(f ? list.filter((c) => c.name.toLowerCase().includes(f) || c.image?.toLowerCase().includes(f)) : list, sort);
  }, [list, filter, sort]);

  if (q.isError) return <ErrorPanel service="beszel" error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading) return <Loading />;
  if (!list.length) return <Empty>{d.none}</Empty>;

  const onSort = (key: ContainerSortKey) =>
    setSort(sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" ? "asc" : "desc" });
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted" aria-live="polite">
          {d.count(list.length, rows.length)}
        </span>
        <input type="search" className="input w-full max-w-64" placeholder={d.filter} aria-label={d.filter} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      {!rows.length ? (
        <Empty>{d.noMatch}</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <SortHeader col="name" label={d.name} sort={sort} onSort={onSort} />
                <SortHeader col="cpu" label={d.cpu} sort={sort} onSort={onSort} className="w-36" />
                <SortHeader col="memory" label={d.memory} sort={sort} onSort={onSort} className="w-28" />
                <SortHeader col="net" label={d.net} title={d.netTitle} sort={sort} onSort={onSort} className="w-28" />
                <th scope="col" className="px-3 py-2 font-medium">
                  {d.status}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const expanded = open.has(c.id);
                return (
                  <Fragment key={c.id}>
                    <tr className="border-t border-border align-middle hover:bg-surface-2/40">
                      <td className="max-w-0 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => toggle(c.id)}
                          aria-expanded={expanded}
                          aria-label={d.details(c.name)}
                          className="flex w-full min-w-0 items-center gap-1.5 text-left"
                        >
                          <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted transition-transform", expanded && "rotate-90")} aria-hidden />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{c.name}</span>
                            {c.image && <span className="block truncate text-xs text-muted">{c.image}</span>}
                          </span>
                        </button>
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {c.cpu == null ? (
                          "—"
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="w-12 shrink-0">{fmtPct(c.cpu)}</span>
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(c.cpu > 0 ? 2 : 0, c.cpu))}%` }} />
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 tabular-nums">{c.memory == null ? "—" : formatBytes(c.memory)}</td>
                      <td className="px-3 py-2 tabular-nums">{c.net == null ? "—" : formatSpeed(c.net)}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {c.health && c.health !== "none" && <span className={cn("chip", healthStyle[c.health])}>{d.health[c.health]}</span>}
                          {c.updatable && <span className="chip bg-accent/15 text-accent">{d.updatable}</span>}
                          {c.status ? <span className="truncate text-xs text-muted" title={c.status}>{c.status}</span> : !c.health && !c.updatable ? "—" : null}
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="border-t border-border bg-surface-2/20">
                        <td colSpan={5} className="px-3 py-3">
                          <DetailCharts name={c.name} history={history} range={range} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
