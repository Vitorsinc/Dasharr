import { useState } from "react";
import { cn } from "@/lib/cn";

export type ChartTone = "accent" | "success" | "warning" | "danger" | "muted";

// Clases escritas enteras para que Tailwind las encuentre.
const TONE: Record<ChartTone, { stroke: string; fill: string; dot: string }> = {
  accent: { stroke: "stroke-accent", fill: "fill-accent", dot: "bg-accent" },
  success: { stroke: "stroke-success", fill: "fill-success", dot: "bg-success" },
  warning: { stroke: "stroke-warning", fill: "fill-warning", dot: "bg-warning" },
  danger: { stroke: "stroke-danger", fill: "fill-danger", dot: "bg-danger" },
  muted: { stroke: "stroke-muted", fill: "fill-muted", dot: "bg-muted" },
};

export interface ChartSeries {
  id: string;
  label: string;
  tone: ChartTone;
  /** Un valor por instante de `times`; null donde no hay dato (la línea se corta). */
  values: (number | null)[];
}

/** Techo «redondo» (1, 2, 2.5, 5, 10 × 10ⁿ) para que el eje no acabe en un número raro. */
export function niceMax(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Trozos de línea continuos: se corta donde falta el dato o donde hay un hueco mayor que `gapMs`. */
export function lineSegments(times: number[], values: (number | null)[], gapMs: number): { i: number }[][] {
  const out: { i: number }[][] = [];
  let cur: { i: number }[] = [];
  for (let i = 0; i < times.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) {
      if (cur.length) out.push(cur);
      cur = [];
      continue;
    }
    if (cur.length && times[i] - times[cur[cur.length - 1].i] > gapMs) {
      out.push(cur);
      cur = [];
    }
    cur.push({ i });
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Índice del instante más cercano a `t` (los tiempos van en orden creciente). */
export function nearestIndex(times: number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  if (hi < 0) return -1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < t) lo = mid;
    else hi = mid;
  }
  return Math.abs(times[lo] - t) <= Math.abs(times[hi] - t) ? lo : hi;
}

const fmtClock = (ms: number) => new Date(ms).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

/**
 * Gráfico de líneas sin dependencias: SVG estirado al ancho disponible, ejes en HTML para que el texto no se deforme.
 * El eje X es la ventana `from`–`to` (ms), así un equipo con poco historial deja el hueco a la izquierda en vez de estirar los datos.
 */
export function LineChart({
  times,
  series,
  from,
  to,
  gapMs,
  format,
  label,
  max,
  minTop = 0,
  className,
}: {
  times: number[];
  series: ChartSeries[];
  from: number;
  to: number;
  gapMs: number;
  format: (v: number) => string;
  label: string;
  /** Techo fijo del eje Y (p. ej. 100 en porcentajes); sin él se ajusta a los datos. */
  max?: number;
  /** Techo mínimo del eje Y, para que una línea casi plana no parezca una montaña. */
  minTop?: number;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const span = Math.max(1, to - from);
  const x = (t: number) => clamp01((t - from) / span) * 100;
  const dataMax = Math.max(0, ...series.flatMap((s) => s.values.filter((v): v is number => v != null && Number.isFinite(v))));
  const fit = Math.max(minTop, niceMax(dataMax));
  const top = max != null ? Math.min(max, fit) : fit;
  const y = (v: number) => 100 - clamp01(v / top) * 100;
  const wide = span > 24 * 3_600_000;
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => from + f * span);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !times.length) return;
    setHover(nearestIndex(times, from + clamp01((e.clientX - r.left) / r.width) * span));
  };
  const hx = hover != null && times[hover] != null ? x(times[hover]) : null;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted" aria-label={label}>
          {series.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span className={cn("h-2 w-2 rounded-full", TONE[s.tone].dot)} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-1.5">
        <div className="relative h-36 w-11 shrink-0 text-[11px] tabular-nums text-muted" aria-hidden>
          {[1, 0.5, 0].map((f) => (
            <span key={f} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(1 - f) * 100}%` }}>
              {format(top * f)}
            </span>
          ))}
        </div>
        <div className="relative h-36 min-w-0 flex-1" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={label} className="absolute inset-0 h-full w-full overflow-visible">
            {[0, 50, 100].map((g) => (
              <line key={g} x1="0" x2="100" y1={g} y2={g} className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            {series.map((s, si) => {
              const segs = lineSegments(times, s.values, gapMs);
              const path = segs
                .map((seg) => {
                  const pts = seg.map(({ i }) => `${x(times[i]).toFixed(3)} ${y(s.values[i]!).toFixed(3)}`);
                  return pts.length === 1 ? `M${pts[0]} L${pts[0]}` : `M${pts.join(" L")}`;
                })
                .join(" ");
              const area =
                si === 0
                  ? segs
                      .filter((seg) => seg.length > 1)
                      .map((seg) => {
                        const pts = seg.map(({ i }) => `${x(times[i]).toFixed(3)} ${y(s.values[i]!).toFixed(3)}`);
                        return `M${x(times[seg[0].i]).toFixed(3)} 100 L${pts.join(" L")} L${x(times[seg[seg.length - 1].i]).toFixed(3)} 100 Z`;
                      })
                      .join(" ")
                  : "";
              return (
                <g key={s.id}>
                  {area && <path d={area} className={TONE[s.tone].fill} fillOpacity={0.12} />}
                  <path
                    d={path}
                    fill="none"
                    className={TONE[s.tone].stroke}
                    strokeWidth="1.75"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}
          </svg>
          {hover != null && hx != null && (
            <>
              <div className="pointer-events-none absolute inset-y-0 w-px bg-fg/30" style={{ left: `${hx}%` }} aria-hidden />
              {series.map((s) =>
                s.values[hover] != null ? (
                  <span
                    key={s.id}
                    className={cn("pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface", TONE[s.tone].dot)}
                    style={{ left: `${hx}%`, top: `${y(s.values[hover]!)}%` }}
                    aria-hidden
                  />
                ) : null,
              )}
              <div
                role="status"
                className={cn(
                  "pointer-events-none absolute top-1 z-10 min-w-24 rounded-md border border-border bg-surface px-2 py-1 text-xs shadow-lg",
                  hx > 60 ? "-translate-x-full" : "translate-x-2",
                )}
                style={{ left: `${hx}%` }}
              >
                <div className="mb-0.5 whitespace-nowrap text-muted">{wide ? `${fmtDay(times[hover])} ${fmtClock(times[hover])}` : fmtClock(times[hover])}</div>
                {series.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3 whitespace-nowrap tabular-nums">
                    <span className="flex items-center gap-1.5 text-muted">
                      <span className={cn("h-1.5 w-1.5 rounded-full", TONE[s.tone].dot)} aria-hidden />
                      {s.label}
                    </span>
                    <span className="font-medium">{s.values[hover] != null ? format(s.values[hover]!) : "—"}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="relative ml-[3.125rem] h-4 text-[11px] tabular-nums text-muted" aria-hidden>
        {xTicks.map((t, i) => (
          <span
            key={i}
            className={cn("absolute whitespace-nowrap", i === 0 ? "left-0" : i === xTicks.length - 1 ? "right-0" : "-translate-x-1/2")}
            style={i === 0 || i === xTicks.length - 1 ? undefined : { left: `${i * 25}%` }}
          >
            {wide ? fmtDay(t) : fmtClock(t)}
          </span>
        ))}
      </div>
    </div>
  );
}
