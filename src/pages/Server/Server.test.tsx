import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";
import { setPrefs } from "@/hooks/usePrefs";

const system = { id: "sys1", name: "Vyrtubuntu", status: "up", info: { cpu: 10, mp: 40, dp: 60 }, updated: "2026-12-03 11:59:00.000Z" };
const system2 = { id: "sys2", name: "Respaldo", status: "up", info: { cpu: 1, mp: 5, dp: 5 }, updated: "2026-12-03 11:59:00.000Z" };

const stamp = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString().replace("T", " ");
const history = [30, 20, 10, 1].map((m, i) => ({
  created: stamp(m),
  stats: { cpu: 10 + i * 10, mp: 40, dp: 60, b: [1000 * (i + 1), 5000], t: { cpu_thermal: 50 + i } },
}));

const containers = [
  { id: "c1", name: "plex", image: "plexinc/pms-docker", cpu: 12, memory: 900, net: 5000, health: 2, status: "Up 2 days (healthy)", updatable: false },
  { id: "c2", name: "radarr", image: "lscr.io/linuxserver/radarr", cpu: 3, memory: 1500, net: 100, health: 0, status: "Up 2 days", updatable: true },
  { id: "c3", name: "bazarr", image: "lscr.io/linuxserver/bazarr", cpu: 0.5, memory: 200, net: 10_000, health: 3, status: "Up 1 hour (unhealthy)", updatable: false },
];

type Req = { path: string; query: [string, string][] };
const requests: Req[] = [];

function backend(systems = [system]) {
  requests.length = 0;
  mockBackend({
    api: {
      beszel: (req) => {
        requests.push(req);
        const q = Object.fromEntries(req.query);
        if (req.path === "/api/beszel/info") return { v: "0.18.3" };
        if (req.path === "/api/collections/systems/records") return { items: systems };
        if (req.path === "/api/collections/system_details/records/sys1") return {};
        if (req.path === "/api/collections/system_stats/records")
          return { items: q.fields === "created,stats" ? history : [{ stats: { cpu: 10, mp: 40, dp: 60 } }] };
        if (req.path === "/api/collections/containers/records") return { items: containers };
        if (req.path === "/api/collections/container_stats/records")
          return {
            items: history.map((h, i) => ({ created: h.created, stats: [{ n: "plex", c: 5 + i, m: 900, b: [100, 200] }] })),
          };
        throw { kind: "Http", status: 404, message: "" };
      },
    },
  });
}

beforeEach(() => setPrefs({ sorts: {} }));

describe("Servidor: historial", () => {
  it("enseña los gráficos del equipo para el periodo por defecto (1 hora → registros de 1 minuto)", async () => {
    backend();
    renderApp("/servidor");
    expect(await screen.findByRole("heading", { name: "Servidor" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "CPU" })).toBeInTheDocument();
    for (const name of ["Memoria", "Disco", "Red", "Temperatura"]) expect(screen.getByRole("region", { name: name })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "CPU" })).getByText(/Ahora 40 %/)).toBeInTheDocument();
    const stats = requests.find((r) => r.path.endsWith("/system_stats/records") && r.query.some(([k]) => k === "fields" && /created/.test(r.query.find(([kk]) => kk === "fields")![1])))!;
    expect(Object.fromEntries(stats.query).filter).toMatch(/^system='sys1' && created>'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d' && type='1m'$/);
  });

  it("al cambiar de periodo pide otro tipo de registro y lo recuerda", async () => {
    backend();
    renderApp("/servidor");
    await screen.findByRole("region", { name: "CPU" });
    await userEvent.click(screen.getByRole("tab", { name: "1 semana" }));
    await waitFor(() =>
      expect(requests.some((r) => r.query.some(([k, v]) => k === "filter" && v.endsWith("type='120m'")))).toBe(true),
    );
    expect(screen.getByRole("tab", { name: "1 semana" })).toHaveAttribute("aria-selected", "true");
  });

  it("sin datos en el periodo lo dice en vez de enseñar gráficos vacíos", async () => {
    backend();
    mockBackend({
      api: {
        beszel: (req) => {
          if (req.path === "/api/collections/systems/records") return { items: [system] };
          if (req.path === "/api/collections/system_stats/records") return { items: [] };
          throw { kind: "Http", status: 404, message: "" };
        },
      },
    });
    renderApp("/servidor");
    expect(await screen.findByText("Beszel todavía no tiene datos de este periodo.")).toBeInTheDocument();
  });

  it("con varios equipos se elige cuál ver, y ?equipo= abre el indicado", async () => {
    backend([system, system2]);
    renderApp("/servidor?equipo=sys2");
    await screen.findByRole("region", { name: "CPU" });
    expect(screen.getByRole("tab", { name: "Respaldo" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(requests.some((r) => r.query.some(([k, v]) => k === "filter" && v.startsWith("system='sys2'")))).toBe(true));
    await userEvent.click(screen.getByRole("tab", { name: "Vyrtubuntu" }));
    await waitFor(() => expect(requests.some((r) => r.query.some(([k, v]) => k === "filter" && v.startsWith("system='sys1' && created")))).toBe(true));
  });
});

describe("Servidor: contenedores", () => {
  const names = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);

  it("lista los contenedores con CPU, memoria, red y estado", async () => {
    backend();
    renderApp("/servidor/contenedores");
    const plex = (await screen.findByText("plex")).closest("tr")!;
    expect(within(plex).getByText("12 %")).toBeInTheDocument();
    expect(within(plex).getByText("900 MB")).toBeInTheDocument();
    expect(within(plex).getByText("Sano")).toBeInTheDocument();
    expect(screen.getByText("No sano")).toBeInTheDocument();
    expect(screen.getByText("Actualización disponible")).toBeInTheDocument();
    expect(screen.getByText("3 contenedores")).toBeInTheDocument();
  });

  it("se ordena por CPU (de más a menos) y se cambia por memoria o nombre", async () => {
    backend();
    renderApp("/servidor/contenedores");
    await screen.findByText("plex");
    expect(names()).toEqual(["plexplexinc/pms-docker", "radarrlscr.io/linuxserver/radarr", "bazarrlscr.io/linuxserver/bazarr"]);
    await userEvent.click(screen.getByRole("button", { name: "Ordenar por Memoria" }));
    expect(names()[0]).toMatch(/^radarr/);
    await userEvent.click(screen.getByRole("button", { name: "Ordenar por Memoria" }));
    expect(names()[0]).toMatch(/^bazarr/);
    await userEvent.click(screen.getByRole("button", { name: "Ordenar por Contenedor" }));
    expect(names()[0]).toMatch(/^bazarr/);
    await userEvent.click(screen.getByRole("button", { name: "Ordenar por Contenedor" }));
    expect(names()[0]).toMatch(/^radarr/);
  });

  it("filtra por nombre o imagen", async () => {
    backend();
    renderApp("/servidor/contenedores");
    await screen.findByText("plex");
    await userEvent.type(screen.getByRole("searchbox", { name: "Filtrar contenedores…" }), "linuxserver");
    expect(screen.queryByText("plex")).not.toBeInTheDocument();
    expect(screen.getByText("2 de 3 contenedores")).toBeInTheDocument();
  });

  it("al abrir un contenedor pide su historial y enseña sus gráficos", async () => {
    backend();
    renderApp("/servidor/contenedores");
    await screen.findByText("plex");
    expect(requests.some((r) => r.path.endsWith("/container_stats/records"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Ver gráficos de plex" }));
    expect(await screen.findByRole("img", { name: "Gráfico de CPU · plex" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Gráfico de Memoria · plex" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Gráfico de Red · plex" })).toBeInTheDocument();
    expect(Object.fromEntries(requests.find((r) => r.path.endsWith("/container_stats/records"))!.query).filter).toMatch(/type='1m'$/);
  });

  it("dice qué falta si Beszel no recoge contenedores", async () => {
    mockBackend({
      api: {
        beszel: (req) => {
          if (req.path === "/api/collections/systems/records") return { items: [system] };
          if (req.path === "/api/collections/containers/records" || req.path === "/api/collections/container_stats/records") return { items: [] };
          throw { kind: "Http", status: 404, message: "" };
        },
      },
    });
    renderApp("/servidor/contenedores");
    expect(await screen.findByText(/no ha recogido contenedores/)).toBeInTheDocument();
  });
});

describe("Servidor: accesos", () => {
  it("la tarjeta de Inicio enlaza con el historial de ese equipo", async () => {
    backend();
    renderApp("/");
    const link = await screen.findByRole("link", { name: "Ver el historial y los contenedores de Vyrtubuntu" });
    expect(link).toHaveAttribute("href", "/servidor?equipo=sys1");
    await userEvent.click(link);
    expect(await screen.findByRole("region", { name: "CPU" })).toBeInTheDocument();
  });

  it("el menú lateral tiene la entrada Servidor", async () => {
    backend();
    renderApp("/");
    expect(await screen.findByRole("link", { name: "Servidor · Beszel" })).toHaveAttribute("href", "/servidor");
  });

  it("una pestaña desconocida vuelve al historial", async () => {
    backend();
    renderApp("/servidor/nada");
    expect(await screen.findByRole("region", { name: "CPU" })).toBeInTheDocument();
  });
});
