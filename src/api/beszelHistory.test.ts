import { invoke } from "@tauri-apps/api/core";
import {
  RANGES,
  fetchContainerHistory,
  fetchContainers,
  fetchHistory,
  pbTimestamp,
  statToContainerInfo,
  statsFilter,
  toContainerHistory,
  toContainerInfo,
  toHistoryPoint,
} from "./beszelHistory";

const mockInvoke = vi.mocked(invoke);
const MB = 1024 * 1024;
const NOW = Date.parse("2026-12-03T12:00:00Z");

const queryOf = (callIndex = 0) => {
  const req = (mockInvoke.mock.calls[callIndex][1] as { request: { path: string; query: [string, string][] } }).request;
  return { path: req.path, q: Object.fromEntries(req.query) };
};

beforeEach(() => mockInvoke.mockReset());

describe("filtros de PocketBase", () => {
  it("escribe la fecha en UTC como PocketBase, con espacio", () => {
    expect(pbTimestamp(new Date("2026-12-03T10:05:09.987Z"))).toBe("2026-12-03 10:05:09");
  });

  it("monta el mismo filtro que la web de Beszel y limpia el id", () => {
    expect(statsFilter("abc123", "10m", new Date("2026-12-03T00:00:00Z"))).toBe("system='abc123' && created>'2026-12-03 00:00:00' && type='10m'");
    expect(statsFilter("a'b", "1m", new Date(0))).toContain("system='ab'");
  });

  it("cada rango usa el tipo de registro de Beszel", () => {
    expect(Object.fromEntries(Object.entries(RANGES).map(([k, v]) => [k, v.type]))).toEqual({ "1h": "1m", "12h": "10m", "24h": "20m", "1w": "120m", "30d": "480m" });
  });
});

describe("toHistoryPoint", () => {
  it("lee un registro de agente nuevo (bytes/s)", () => {
    const p = toHistoryPoint("2026-12-03 10:00:00.123Z", { cpu: 12.5, mp: 40, dp: 63, b: [1000, 5000], t: { cpu: 52, nvme: 0, gpu: 61 } })!;
    expect(p.t).toBe(Date.parse("2026-12-03T10:00:00.123Z"));
    expect(p).toMatchObject({ cpu: 12.5, memory: 40, disk: 63, netUp: 1000, netDown: 5000, temps: { cpu: 52, gpu: 61 } });
  });

  it("convierte ns/nr (MB/s) de registros antiguos", () => {
    const p = toHistoryPoint("2026-12-03 10:00:00.000Z", { cpu: 1, mp: 2, dp: 3, ns: 0.5, nr: 2 })!;
    expect(p.netUp).toBe(0.5 * MB);
    expect(p.netDown).toBe(2 * MB);
  });

  it("calcula memoria y disco cuando falta el porcentaje", () => {
    const p = toHistoryPoint("2026-12-03 10:00:00.000Z", { cpu: 1, mem: [8e9, 2e9, 0, 0], d: 500, du: 100 })!;
    expect(p.memory).toBeCloseTo(25);
    expect(p.disk).toBeCloseTo(20);
  });

  it("una red parada (sin b, ns ni nr) cuenta como 0, no como hueco", () => {
    const p = toHistoryPoint("2026-12-03 10:00:00.000Z", { cpu: 3, mp: 10, dp: 10 })!;
    expect(p.netUp).toBe(0);
    expect(p.netDown).toBe(0);
  });

  it("descarta lo que no es una medida", () => {
    expect(toHistoryPoint("no es fecha", { cpu: 1 })).toBeNull();
    expect(toHistoryPoint("2026-12-03 10:00:00.000Z", null)).toBeNull();
    expect(toHistoryPoint(undefined, {})).toBeNull();
  });

  it("limita los porcentajes a 0–100", () => {
    expect(toHistoryPoint("2026-12-03 10:00:00.000Z", { cpu: 140, mp: -1, dp: 50 })).toMatchObject({ cpu: 100, memory: 0 });
  });
});

describe("fetchHistory", () => {
  it("pide system_stats con el tipo del rango, ordenado y con los campos mínimos", async () => {
    mockInvoke.mockResolvedValueOnce({
      items: [
        { created: "2026-12-03 11:00:00.000Z", stats: { cpu: 5, mp: 6, dp: 7 } },
        { created: "2026-12-03 11:20:00.000Z", stats: { cpu: 8, mp: 9, dp: 7 } },
        { created: "mal", stats: {} },
      ],
    });
    const h = await fetchHistory("sys1", "24h", NOW);
    const { path, q } = queryOf();
    expect(path).toBe("/api/collections/system_stats/records");
    expect(q.filter).toBe("system='sys1' && created>'2026-12-02 12:00:00' && type='20m'");
    expect(q).toMatchObject({ sort: "created", fields: "created,stats", perPage: "500" });
    expect(h.points.map((p) => p.cpu)).toEqual([5, 8]);
    expect(h).toMatchObject({ from: NOW - 24 * 3_600_000, to: NOW });
  });

  it("una lista vacía (token caducado de PocketBase) da un historial sin puntos, sin romper", async () => {
    mockInvoke.mockResolvedValueOnce({ items: [] });
    expect((await fetchHistory("sys1", "1h", NOW)).points).toEqual([]);
    mockInvoke.mockResolvedValueOnce(null);
    expect((await fetchHistory("sys1", "1h", NOW)).points).toEqual([]);
  });
});

describe("contenedores", () => {
  const record = { id: "c1", name: "radarr", image: "lscr.io/linuxserver/radarr", cpu: 2.5, memory: 300, net: 4096, health: 2, status: "Up 3 hours (healthy)", updatable: true };

  it("convierte un registro de la colección containers (memoria en MB, red en bytes/s)", () => {
    expect(toContainerInfo(record)).toEqual({
      id: "c1",
      name: "radarr",
      image: "lscr.io/linuxserver/radarr",
      cpu: 2.5,
      memory: 300 * MB,
      net: 4096,
      health: "healthy",
      status: "Up 3 hours (healthy)",
      updatable: true,
    });
    expect(toContainerInfo({ id: "x" })).toBeNull();
    expect(toContainerInfo({ ...record, health: 9 })?.health).toBeNull();
  });

  it("convierte una entrada de container_stats (b en bytes/s o ns/nr en MB)", () => {
    expect(statToContainerInfo({ n: "a", c: 1, m: 10, b: [100, 300] })).toMatchObject({ name: "a", memory: 10 * MB, net: 400, status: null, health: null });
    expect(statToContainerInfo({ n: "b", c: 1, m: 10, ns: 1, nr: 1 })?.net).toBe(2 * MB);
    expect(statToContainerInfo({ n: "c", c: 0, m: 1 })?.net).toBe(0);
  });

  it("usa la colección containers filtrada por equipo", async () => {
    mockInvoke.mockResolvedValueOnce({ items: [record] });
    const list = await fetchContainers("sys1");
    const { path, q } = queryOf();
    expect(path).toBe("/api/collections/containers/records");
    expect(q.filter).toBe("system='sys1'");
    expect(list.map((c) => c.name)).toEqual(["radarr"]);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it("si Beszel no tiene la colección (404) o viene vacía, cae al último container_stats", async () => {
    const stats = { items: [{ stats: [{ n: "plex", c: 9, m: 800, b: [1, 2] }] }] };
    mockInvoke.mockRejectedValueOnce({ kind: "Http", status: 404, message: "" }).mockResolvedValueOnce(stats);
    expect((await fetchContainers("sys1")).map((c) => c.name)).toEqual(["plex"]);
    expect(queryOf(1).path).toBe("/api/collections/container_stats/records");
    expect(queryOf(1).q.filter).toBe("system='sys1' && type='1m'");

    mockInvoke.mockReset();
    mockInvoke.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce(stats);
    expect((await fetchContainers("sys1")).map((c) => c.name)).toEqual(["plex"]);
  });

  it("otros errores no se tragan", async () => {
    mockInvoke.mockRejectedValueOnce({ kind: "Unauthorized" });
    await expect(fetchContainers("sys1")).rejects.toEqual({ kind: "Unauthorized" });
  });

  it("junta container_stats en series por contenedor, con hueco donde falta", () => {
    const h = toContainerHistory(
      [
        { created: "2026-12-03 10:00:00.000Z", stats: [{ n: "a", c: 1, m: 10, b: [1, 1] }, { n: "b", c: 2, m: 20 }] },
        { created: "2026-12-03 10:01:00.000Z", stats: [{ n: "a", c: 3, m: 30, b: [2, 2] }] },
        { created: "2026-12-03 10:02:00.000Z", stats: "mal" },
      ],
      0,
      1,
    );
    expect(h.times).toHaveLength(2);
    expect(h.byName.a.cpu).toEqual([1, 3]);
    expect(h.byName.a.memory).toEqual([10 * MB, 30 * MB]);
    expect(h.byName.a.net).toEqual([2, 4]);
    expect(h.byName.b.cpu).toEqual([2, null]);
  });

  it("fetchContainerHistory usa el tipo del rango", async () => {
    mockInvoke.mockResolvedValueOnce({ items: [] });
    await fetchContainerHistory("sys1", "1w", NOW);
    const { path, q } = queryOf();
    expect(path).toBe("/api/collections/container_stats/records");
    expect(q.filter).toBe("system='sys1' && created>'2026-11-26 12:00:00' && type='120m'");
  });
});
