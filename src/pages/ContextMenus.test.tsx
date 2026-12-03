import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";

/** Menús contextuales de las páginas: clic derecho en una fila o un póster da sus acciones. */

const torrents = [
  { hash: "h1", name: "Dune.2160p", size: 1, progress: 0.5, dlspeed: 0, upspeed: 0, eta: 1, state: "downloading", category: "", num_seeds: 1, added_on: 2 },
  { hash: "h2", name: "Shogun.S01", size: 1, progress: 1, dlspeed: 0, upspeed: 0, eta: 1, state: "stoppedUP", category: "", num_seeds: 1, added_on: 1 },
];

function qbitBackend() {
  const posts: { path: string; body: any }[] = [];
  mockBackend({
    api: {
      qbittorrent: (req) => {
        if (req.method === "POST") {
          posts.push({ path: req.path, body: req.body });
          return null;
        }
        if (req.path === "/api/v2/torrents/info") return torrents;
        if (req.path === "/api/v2/sync/maindata") return { server_state: {} };
        if (req.path === "/api/v2/torrents/categories") return {};
        return null;
      },
    },
  });
  return posts;
}

const openMenu = (el: Element) => fireEvent.contextMenu(el, { clientX: 20, clientY: 20 });

test("torrent: clic derecho pausa solo ese torrent", async () => {
  const posts = qbitBackend();
  renderApp("/descargas");
  openMenu((await screen.findByText("Dune.2160p")).closest("tr")!);
  const menu = screen.getByRole("menu", { name: "Dune.2160p" });
  // Está descargando: se ofrece pausar, no reanudar.
  expect(within(menu).queryByRole("menuitem", { name: "Reanudar" })).not.toBeInTheDocument();
  await userEvent.click(within(menu).getByRole("menuitem", { name: "Pausar" }));
  expect(posts[0]).toEqual({ path: "/api/v2/torrents/stop", body: { type: "form", value: [["hashes", "h1"]] } });
});

test("torrent: con varios seleccionados, el menú actúa sobre la selección", async () => {
  const posts = qbitBackend();
  renderApp("/descargas");
  await userEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar Dune.2160p" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Shogun.S01" }));
  openMenu(screen.getByText("Shogun.S01").closest("tr")!);
  const menu = screen.getByRole("menu", { name: "2 seleccionados" });
  await userEvent.click(within(menu).getByRole("menuitem", { name: "Reanudar" }));
  expect(posts[0]).toEqual({ path: "/api/v2/torrents/start", body: { type: "form", value: [["hashes", "h1|h2"]] } });
});

test("torrent: borrar desde el menú pide confirmación", async () => {
  const posts = qbitBackend();
  renderApp("/descargas");
  openMenu((await screen.findByText("Shogun.S01")).closest("tr")!);
  await userEvent.click(screen.getByRole("menuitem", { name: "Borrar" }));
  expect(posts).toHaveLength(0);
  expect(await screen.findByRole("dialog", { name: "Borrar torrent" })).toBeInTheDocument();
});

const movies = [
  { id: 1, title: "Dune", year: 2021, tmdbId: 10, hasFile: false, monitored: true, added: "2024-01-01", images: [] },
];

function radarrBackend() {
  const calls: any[] = [];
  mockBackend({
    api: {
      radarr: (req) => {
        calls.push(req);
        if (req.path === "/api/v3/movie" && req.method === "GET") return movies;
        if (req.path === "/api/v3/qualityprofile") return [{ id: 4, name: "HD-1080p" }];
        if (req.path === "/api/v3/rootfolder") return [];
        return {};
      },
    },
  });
  return calls;
}

test("película: buscar desde el menú del póster", async () => {
  const calls = radarrBackend();
  renderApp("/peliculas");
  openMenu(await screen.findByRole("button", { name: "Dune" }));
  await userEvent.click(within(screen.getByRole("menu", { name: "Dune" })).getByRole("menuitem", { name: "Búsqueda automática" }));
  expect(calls.some((c) => c.method === "POST" && c.path === "/api/v3/command" && c.body?.value?.name === "MoviesSearch")).toBe(true);
});

test("película: borrar abre solo el diálogo de borrar, sin la ficha", async () => {
  radarrBackend();
  renderApp("/peliculas");
  openMenu(await screen.findByRole("button", { name: "Dune" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Borrar" }));
  const dialogs = await screen.findAllByRole("dialog");
  expect(dialogs).toHaveLength(1);
  expect(dialogs[0]).toHaveAccessibleName(/Borrar/);
});
