import { apiRequest } from "@/lib/tauri";
import { isApiError } from "@/lib/types";

/*
 * Historial y contenedores de Beszel (PocketBase). Comprobado contra henrygd/beszel (rama main):
 *  - `system_stats` / `container_stats`: { system, type, stats (JSON), created }. El `type` depende del rango, igual que
 *    en la web de Beszel (internal/site/src/lib/utils.ts, chartTimeData): 1h→1m, 12h→10m, 24h→20m, 1w→120m, 30d→480m.
 *  - La web pide `system={:id} && created > {:created} && type={:type}` con `created` en UTC «YYYY-MM-DD HH:mm:ss»,
 *    `fields: created,stats` y `sort: created` (components/routes/system/chart-data.ts → getStats).
 *  - Medidas del sistema (internal/entities/system/system.go): cpu %, mp memoria %, dp disco %, b [enviados, recibidos]
 *    en bytes/s (agentes y registros antiguos: ns/nr en MB/s), t {sensor: °C}. Los campos con `omitzero` (b, ns, nr, t)
 *    no vienen cuando valen 0: una red parada llega sin `b`.
 *  - Contenedores (internal/entities/container/container.go): n nombre, c CPU %, m memoria en MB, b [enviados, recibidos]
 *    en bytes/s (antiguos: ns/nr en MB).
 *  - Colección `containers` (0.17+; internal/hub/systems/system.go → createContainerRecords): id, system, name, image,
 *    status, health (0 ninguno, 1 iniciando, 2 sano, 3 no sano), cpu %, memory MB, net bytes/s (enviados + recibidos),
 *    updatable, updated (ms). El hub borra los que llevan más de 10 min sin actualizarse.
 *
 * Los filtros llevan espacios y comillas: Dasharr los manda como parámetros de consulta y el cliente HTTP del backend los
 * codifica (los espacios salen como «+», que PocketBase decodifica como espacio, igual que ya hace el filtro del último minuto).
 */

export const RANGES = {
  "1h": { type: "1m", ms: 3_600_000, interval: 60_000 },
  "12h": { type: "10m", ms: 12 * 3_600_000, interval: 600_000 },
  "24h": { type: "20m", ms: 24 * 3_600_000, interval: 1_200_000 },
  "1w": { type: "120m", ms: 7 * 86_400_000, interval: 7_200_000 },
  "30d": { type: "480m", ms: 30 * 86_400_000, interval: 28_800_000 },
} as const;

export type RangeId = keyof typeof RANGES;
export const RANGE_IDS = Object.keys(RANGES) as RangeId[];

const MB = 1024 * 1024;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pair = (v: unknown): [number, number] | null =>
  Array.isArray(v) && v.length === 2 && typeof v[0] === "number" && typeof v[1] === "number" ? [v[0], v[1]] : null;

/** Fecha en UTC como la guarda PocketBase: «YYYY-MM-DD HH:mm:ss». */
export function pbTimestamp(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

/** Los ids de PocketBase son alfanuméricos; se quitan comillas y barras por si acaso, para no romper el filtro. */
const safeId = (id: string) => id.replace(/['"\\]/g, "");

/** Filtro de `system_stats`/`container_stats`: un equipo, un tipo de registro y solo lo posterior a `since`. */
export function statsFilter(systemId: string, type: string, since: Date): string {
  return `system='${safeId(systemId)}' && created>'${pbTimestamp(since)}' && type='${type}'`;
}

// ---------------------------------------------------------------------------------------------------- sistema

interface RawHistoryStats {
  cpu?: number;
  mp?: number;
  dp?: number;
  m?: number;
  mu?: number;
  d?: number;
  du?: number;
  mem?: number[];
  t?: Record<string, number>;
  b?: number[];
  ns?: number;
  nr?: number;
}

export interface HistoryPoint {
  /** Milisegundos (UTC). */
  t: number;
  /** 0–100. */
  cpu: number | null;
  memory: number | null;
  disk: number | null;
  /** Bytes/s. */
  netUp: number | null;
  netDown: number | null;
  /** °C por sensor (solo los que dan una lectura válida). */
  temps: Record<string, number>;
}

export interface History {
  /** Ventana pedida: de `from` (ahora − rango) a `to` (ahora), en ms. */
  from: number;
  to: number;
  points: HistoryPoint[];
}

const pct = (v: number | null) => (v == null ? null : Math.min(100, Math.max(0, v)));

/** Convierte un registro de `system_stats` en un punto; ignora lo que no es una medida válida. */
export function toHistoryPoint(created: unknown, stats: unknown): HistoryPoint | null {
  const t = typeof created === "string" ? Date.parse(created.replace(" ", "T")) : NaN;
  if (!Number.isFinite(t) || !stats || typeof stats !== "object") return null;
  const s = stats as RawHistoryStats;
  const cpu = num(s.cpu);
  const memory =
    num(s.mp) ??
    (num(s.mem?.[0]) && num(s.mem?.[1]) != null ? (s.mem![1] / s.mem![0]) * 100 : null) ??
    (num(s.m) && num(s.mu) != null ? (s.mu! / s.m!) * 100 : null);
  const disk = num(s.dp) ?? (num(s.d) && num(s.du) != null ? (s.du! / s.d!) * 100 : null);
  // Agentes nuevos: `b` en bytes/s. Antiguos: ns/nr en MB/s. Sin ninguno (campos a cero omitidos) la red estaba parada.
  const bw = pair(s.b);
  const hasOld = num(s.ns) != null || num(s.nr) != null;
  const bwBytes: [number, number] | null = bw && (bw[0] || bw[1]) ? bw : hasOld ? [(s.ns ?? 0) * MB, (s.nr ?? 0) * MB] : null;
  const alive = cpu != null || memory != null;
  const temps: Record<string, number> = {};
  for (const [name, v] of Object.entries(s.t ?? {})) if (num(v) != null && v > 0) temps[name] = v;
  return {
    t,
    cpu: pct(cpu),
    memory: pct(memory),
    disk: pct(disk),
    netUp: bwBytes ? bwBytes[0] : alive ? 0 : null,
    netDown: bwBytes ? bwBytes[1] : alive ? 0 : null,
    temps,
  };
}

interface List<T> {
  items: T[];
}

/** Medidas del equipo en el rango pedido (una página de 500 sobra: el máximo son ~90 registros por tipo). */
export async function fetchHistory(systemId: string, range: RangeId, now = Date.now()): Promise<History> {
  const r = RANGES[range];
  const from = now - r.ms;
  const res = await apiRequest<List<{ created?: string; stats?: unknown }>>("beszel", {
    path: "/api/collections/system_stats/records",
    query: {
      filter: statsFilter(systemId, r.type, new Date(from)),
      sort: "created",
      perPage: "500",
      skipTotal: "1",
      fields: "created,stats",
    },
  });
  const points = (res?.items ?? []).map((i) => toHistoryPoint(i.created, i.stats)).filter((p): p is HistoryPoint => p != null);
  return { from, to: now, points };
}

// ------------------------------------------------------------------------------------------------- contenedores

export type ContainerHealth = "none" | "starting" | "healthy" | "unhealthy";
const HEALTH: ContainerHealth[] = ["none", "starting", "healthy", "unhealthy"];

export interface ContainerInfo {
  id: string;
  name: string;
  image: string | null;
  /** 0–100 (puede pasar de 100 con varios núcleos). */
  cpu: number | null;
  /** Bytes. */
  memory: number | null;
  /** Bytes/s, enviados + recibidos. */
  net: number | null;
  health: ContainerHealth | null;
  /** Texto de Docker: «Up 3 hours (healthy)». */
  status: string | null;
  updatable: boolean;
}

interface RawContainerRecord {
  id?: string;
  name?: string;
  image?: string;
  cpu?: number;
  memory?: number;
  net?: number;
  health?: number;
  status?: string;
  updatable?: boolean;
}

interface RawContainerStat {
  n?: string;
  c?: number;
  m?: number;
  ns?: number;
  nr?: number;
  b?: number[];
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function statNet(c: RawContainerStat): number | null {
  const bw = pair(c.b);
  if (bw && (bw[0] || bw[1])) return bw[0] + bw[1];
  if (num(c.ns) != null || num(c.nr) != null) return ((c.ns ?? 0) + (c.nr ?? 0)) * MB;
  return 0;
}

export function toContainerInfo(r: RawContainerRecord): ContainerInfo | null {
  const name = text(r.name);
  if (!name) return null;
  return {
    id: text(r.id) ?? name,
    name,
    image: text(r.image),
    cpu: num(r.cpu),
    memory: num(r.memory) != null ? r.memory! * MB : null,
    net: num(r.net),
    health: num(r.health) != null ? (HEALTH[r.health!] ?? null) : null,
    status: text(r.status),
    updatable: r.updatable === true,
  };
}

/** Un contenedor de `container_stats` (sin estado ni imagen): el plan B cuando no existe la colección `containers`. */
export function statToContainerInfo(c: RawContainerStat): ContainerInfo | null {
  const name = text(c.n);
  if (!name) return null;
  return {
    id: name,
    name,
    image: null,
    cpu: num(c.c),
    memory: num(c.m) != null ? c.m! * MB : null,
    net: statNet(c),
    health: null,
    status: null,
    updatable: false,
  };
}

const notFound = (e: unknown) => isApiError(e) && e.kind === "Http" && e.status === 404;

/** Contenedores del último minuto, tal como los guarda el hub en `container_stats` (Beszel sin colección `containers`). */
async function latestContainerStats(systemId: string): Promise<ContainerInfo[]> {
  const res = await apiRequest<List<{ stats?: RawContainerStat[] }>>("beszel", {
    path: "/api/collections/container_stats/records",
    query: { filter: `system='${safeId(systemId)}' && type='1m'`, sort: "-created", perPage: "1", skipTotal: "1", fields: "stats" },
  });
  const stats = res?.items?.[0]?.stats;
  return (Array.isArray(stats) ? stats : []).map(statToContainerInfo).filter((c): c is ContainerInfo => c != null);
}

/** Contenedores del equipo: la colección `containers` (con estado e imagen) o, si no existe o viene vacía, el último `container_stats`. */
export async function fetchContainers(systemId: string): Promise<ContainerInfo[]> {
  let list: ContainerInfo[] = [];
  try {
    const res = await apiRequest<List<RawContainerRecord>>("beszel", {
      path: "/api/collections/containers/records",
      query: {
        filter: `system='${safeId(systemId)}'`,
        sort: "name",
        perPage: "500",
        skipTotal: "1",
        fields: "id,name,image,updatable,cpu,memory,net,health,status,updated",
      },
    });
    list = (res?.items ?? []).map(toContainerInfo).filter((c): c is ContainerInfo => c != null);
  } catch (e) {
    if (!notFound(e)) throw e;
  }
  return list.length ? list : latestContainerStats(systemId);
}

export interface ContainerSeries {
  cpu: (number | null)[];
  /** Bytes. */
  memory: (number | null)[];
  /** Bytes/s, enviados + recibidos. */
  net: (number | null)[];
}

export interface ContainerHistory {
  from: number;
  to: number;
  /** ms, común a todos los contenedores. */
  times: number[];
  /** Por nombre de contenedor; null donde no había datos de él. */
  byName: Record<string, ContainerSeries>;
}

/** Une los registros de `container_stats` (uno por instante, con todos los contenedores) en series por contenedor. */
export function toContainerHistory(items: { created?: string; stats?: unknown }[], from: number, to: number): ContainerHistory {
  const rows = items
    .map((i) => ({ t: typeof i.created === "string" ? Date.parse(i.created.replace(" ", "T")) : NaN, stats: i.stats }))
    .filter((r) => Number.isFinite(r.t) && Array.isArray(r.stats)) as { t: number; stats: RawContainerStat[] }[];
  const byName: Record<string, ContainerSeries> = {};
  rows.forEach((row, i) => {
    for (const c of row.stats) {
      const name = text(c?.n);
      if (!name) continue;
      const s = (byName[name] ??= {
        cpu: new Array(rows.length).fill(null),
        memory: new Array(rows.length).fill(null),
        net: new Array(rows.length).fill(null),
      });
      s.cpu[i] = num(c.c);
      s.memory[i] = num(c.m) != null ? c.m! * MB : null;
      s.net[i] = statNet(c);
    }
  });
  return { from, to, times: rows.map((r) => r.t), byName };
}

export async function fetchContainerHistory(systemId: string, range: RangeId, now = Date.now()): Promise<ContainerHistory> {
  const r = RANGES[range];
  const from = now - r.ms;
  const res = await apiRequest<List<{ created?: string; stats?: unknown }>>("beszel", {
    path: "/api/collections/container_stats/records",
    query: {
      filter: statsFilter(systemId, r.type, new Date(from)),
      sort: "created",
      perPage: "500",
      skipTotal: "1",
      fields: "created,stats",
    },
  });
  return toContainerHistory(res?.items ?? [], from, now);
}
