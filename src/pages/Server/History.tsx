import { useMemo, type ReactNode } from "react";
import { Cpu, HardDrive, MemoryStick, Network, Thermometer } from "lucide-react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { LineChart, type ChartSeries } from "@/components/LineChart";
import { Empty, Loading } from "@/components/ui";
import { useServerHistory } from "@/hooks/useBeszel";
import { RANGES, type HistoryPoint, type RangeId } from "@/api/beszelHistory";
import { t } from "@/i18n/es";
import { formatSpeed } from "@/lib/format";

const fmtPct = (n: number) => `${n < 10 ? n.toFixed(1).replace(".", ",") : Math.round(n)} %`;
const fmtTemp = (n: number) => `${Math.round(n)} °C`;

const last = (values: (number | null)[]) => {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] != null) return values[i]!;
  return null;
};
const maxOf = (values: (number | null)[]) => values.reduce<number | null>((m, v) => (v == null ? m : m == null || v > m ? v : m), null);

function ChartCard({ icon, title, summary, children }: { icon: ReactNode; title: string; summary: string | null; children: ReactNode }) {
  return (
    <section className="card flex flex-col gap-2 p-3" aria-label={title}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="text-muted">{icon}</span>
          {title}
        </h2>
        {summary && <span className="text-xs tabular-nums text-muted">{summary}</span>}
      </header>
      {children}
    </section>
  );
}

/** Temperaturas: una línea por sensor, los 4 más calientes del periodo. */
function tempSeries(points: HistoryPoint[]): ChartSeries[] {
  const peak = new Map<string, number>();
  for (const p of points) for (const [name, v] of Object.entries(p.temps)) peak.set(name, Math.max(peak.get(name) ?? 0, v));
  const tones = ["accent", "warning", "success", "muted"] as const;
  return [...peak.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name], i) => ({ id: name, label: name, tone: tones[i], values: points.map((p) => p.temps[name] ?? null) }));
}

/** Pestaña Historial: CPU, memoria, disco, red y temperatura del equipo en el periodo elegido. */
export function ServerHistory({ systemId, range }: { systemId: string; range: RangeId }) {
  const q = useServerHistory(systemId, range);
  const data = q.data;
  const c = useMemo(() => {
    if (!data) return null;
    const pts = data.points;
    return {
      times: pts.map((p) => p.t),
      cpu: pts.map((p) => p.cpu),
      memory: pts.map((p) => p.memory),
      disk: pts.map((p) => p.disk),
      up: pts.map((p) => p.netUp),
      down: pts.map((p) => p.netDown),
      temps: tempSeries(pts),
    };
  }, [data]);

  if (q.isError) return <ErrorPanel service="beszel" error={q.error} onRetry={() => q.refetch()} />;
  if (!data || !c) return <Loading />;
  if (!data.points.length) return <Empty>{t.serverDetail.noHistory}</Empty>;

  const common = { times: c.times, from: data.from, to: data.to, gapMs: RANGES[range].interval * 1.5 };
  const d = t.serverDetail;
  const pctSummary = (v: (number | null)[]) => {
    const now = last(v);
    const max = maxOf(v);
    return now == null || max == null ? null : `${d.now} ${fmtPct(now)} · ${d.max} ${fmtPct(max)}`;
  };
  const netNow = last(c.down);
  const hot = c.temps[0];

  return (
    <div className="grid gap-3 xl:grid-cols-2" aria-busy={q.isFetching && q.isPlaceholderData}>
      <ChartCard icon={<Cpu className="h-4 w-4" aria-hidden />} title={d.charts.cpu} summary={pctSummary(c.cpu)}>
        <LineChart {...common} label={d.chartLabel(d.charts.cpu)} format={fmtPct} max={100} minTop={5} series={[{ id: "cpu", label: d.charts.cpu, tone: "accent", values: c.cpu }]} />
      </ChartCard>
      <ChartCard icon={<MemoryStick className="h-4 w-4" aria-hidden />} title={d.charts.memory} summary={pctSummary(c.memory)}>
        <LineChart {...common} label={d.chartLabel(d.charts.memory)} format={fmtPct} max={100} minTop={5} series={[{ id: "memory", label: d.charts.memory, tone: "accent", values: c.memory }]} />
      </ChartCard>
      <ChartCard icon={<HardDrive className="h-4 w-4" aria-hidden />} title={d.charts.disk} summary={pctSummary(c.disk)}>
        <LineChart {...common} label={d.chartLabel(d.charts.disk)} format={fmtPct} max={100} minTop={5} series={[{ id: "disk", label: d.charts.disk, tone: "accent", values: c.disk }]} />
      </ChartCard>
      <ChartCard
        icon={<Network className="h-4 w-4" aria-hidden />}
        title={d.charts.network}
        summary={netNow == null ? null : `${d.down} ${formatSpeed(netNow)} · ${d.up} ${formatSpeed(last(c.up))}`}
      >
        <LineChart
          {...common}
          label={d.chartLabel(d.charts.network)}
          format={formatSpeed}
          series={[
            { id: "down", label: d.down, tone: "accent", values: c.down },
            { id: "up", label: d.up, tone: "warning", values: c.up },
          ]}
        />
      </ChartCard>
      {hot && (
        <ChartCard
          icon={<Thermometer className="h-4 w-4" aria-hidden />}
          title={d.charts.temp}
          summary={last(hot.values) == null ? null : `${hot.label} ${fmtTemp(last(hot.values)!)} · ${d.max} ${fmtTemp(maxOf(hot.values)!)}`}
        >
          <LineChart {...common} label={d.chartLabel(d.charts.temp)} format={fmtTemp} minTop={50} series={c.temps} />
        </ChartCard>
      )}
    </div>
  );
}
