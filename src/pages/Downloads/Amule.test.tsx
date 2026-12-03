import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";

/** Lo que devuelve Mularr en torrents/info (sin amount_left, tags, tracker…; `num_leechers` en vez de `num_leechs`). */
const downloads = [
  {
    hash: "a".repeat(40),
    name: "Big.Buck.Bunny.avi",
    size: 700 * 1024 ** 2,
    progress: 0.5,
    dlspeed: 200 * 1024,
    upspeed: 0,
    priority: 0,
    num_seeds: 12,
    num_leechers: 0,
    state: "downloading",
    save_path: "/downloads",
    eta: 1800,
    category: "radarr",
    added_on: 1,
  },
  {
    hash: "b".repeat(40),
    name: "Terminado.mkv",
    size: 1024 ** 3,
    progress: 1,
    dlspeed: 0,
    upspeed: 0,
    num_seeds: 0,
    state: "pausedUP",
    eta: 0,
    category: "sonarr",
    added_on: 1,
  },
];

function backend() {
  const posts: { path: string; body: any }[] = [];
  const gets: string[] = [];
  mockBackend({
    api: {
      amule: (req) => {
        if (req.method === "POST") {
          posts.push({ path: req.path, body: req.body });
          return "Ok.";
        }
        gets.push(req.path);
        if (req.path === "/api/v2/torrents/info") return downloads;
        if (req.path === "/api/v2/torrents/categories") return { all: {}, radarr: {}, sonarr: {} };
        if (req.path === "/api/amule/status")
          return { downloadSpeed: 300 * 1024, uploadSpeed: 1024 ** 2, isHighID: true, connectionState: { ed2kConnected: true, kadConnected: true } };
        if (req.path === "/api/v2/torrents/properties") return { save_path: "/downloads", seeds: 12, seeds_total: 12, addition_date: 0 };
        if (req.path === "/api/v2/torrents/files") return [{ index: 0, name: "Big.Buck.Bunny.avi", size: 1, progress: 0.5, priority: 0 }];
        throw { kind: "Http", status: 404, message: "" };
      },
    },
  });
  return { posts, gets };
}

test("la vista de aMule lista las descargas con la red y sin lo que Mularr no tiene", async () => {
  const { gets } = backend();
  renderApp("/amule");
  expect(await screen.findByText("Big.Buck.Bunny.avi")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Descargas · aMule" })).toBeInTheDocument();
  // Velocidades totales y red desde /api/amule/status (la subida de cada descarga es siempre 0).
  expect(await screen.findByText("eD2k: ID alta · Kad: OK")).toBeInTheDocument();
  expect(screen.getByText("1 MB/s")).toBeInTheDocument();
  // Sin pausa, forzar, límite alternativo, límites globales ni etiquetas.
  expect(screen.queryByRole("button", { name: "Pausar" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Forzar inicio" })).not.toBeInTheDocument();
  expect(screen.queryByText("Límite alternativo")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Límites globales" })).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Etiquetas" })).not.toBeInTheDocument();
  expect(gets).not.toContain("/api/v2/sync/maindata");
  expect(gets).not.toContain("/api/v2/torrents/tags");
  expect(gets.some((p) => p.startsWith("/api/v2/transfer/"))).toBe(false);
  // La descarga terminada (pausedUP al 100 %) sale como completada.
  await userEvent.click(screen.getByRole("tab", { name: "Completados" }));
  expect(screen.getByText("Terminado.mkv")).toBeInTheDocument();
  expect(screen.queryByText("Big.Buck.Bunny.avi")).not.toBeInTheDocument();
});

test("con varias seleccionadas solo ofrece categoría y quitar", async () => {
  backend();
  renderApp("/amule");
  await userEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar Big.Buck.Bunny.avi" }));
  const bar = screen.getByText("1 seleccionados").parentElement!;
  expect(within(bar).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Cambiar categoría", "Borrar"]);
});

test("quitar una descarga avisa de que Mularr borra el archivo y no pregunta por los archivos", async () => {
  const { posts } = backend();
  renderApp("/amule");
  const row = (await screen.findByText("Terminado.mkv")).closest("tr")!;
  await userEvent.click(within(row).getByRole("button", { name: "Borrar" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText(/Mularr borra también el archivo/)).toBeInTheDocument();
  expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: "Borrar" }));
  expect(posts[0]).toEqual({
    path: "/api/v2/torrents/delete",
    body: { type: "form", value: [["hashes", "b".repeat(40)], ["deleteFiles", "true"]] },
  });
});

test("añadir acepta enlaces ed2k, sin archivo .torrent, y los manda como formulario", async () => {
  const { posts } = backend();
  renderApp("/amule");
  await userEvent.click(await screen.findByRole("button", { name: "Añadir enlace ed2k" }));
  const dialog = await screen.findByRole("dialog", { name: "Añadir a aMule" });
  expect(within(dialog).queryByText("O elige un archivo .torrent")).not.toBeInTheDocument();
  await userEvent.type(within(dialog).getByRole("textbox"), "ed2k://|file|Peli.avi|100|0123456789ABCDEF0123456789ABCDEF|/");
  await userEvent.click(within(dialog).getByRole("button", { name: "Añadir" }));
  expect(await screen.findByText("Enlace añadido a aMule")).toBeInTheDocument();
  expect(posts).toHaveLength(1);
  expect(posts[0].path).toBe("/api/v2/torrents/add");
  expect(posts[0].body.type).toBe("form");
  expect(posts[0].body.value[0][1]).toMatch(/^magnet:\?xt=urn:btih:0123456789abcdef0123456789abcdef00000000&dn=ed2k/);
});

test("añadir un enlace que no es ed2k avisa sin llamar a Mularr", async () => {
  const { posts } = backend();
  renderApp("/amule");
  await userEvent.click(await screen.findByRole("button", { name: "Añadir enlace ed2k" }));
  const dialog = await screen.findByRole("dialog", { name: "Añadir a aMule" });
  await userEvent.type(within(dialog).getByRole("textbox"), "magnet:?xt=urn:btih:abc");
  await userEvent.click(within(dialog).getByRole("button", { name: "Añadir" }));
  expect(await screen.findByText(/no es un enlace ed2k de archivo/)).toBeInTheDocument();
  expect(posts).toHaveLength(0);
});

test("la ficha solo tiene General y Archivos, y la categoría no se puede vaciar", async () => {
  const { posts } = backend();
  renderApp("/amule");
  await userEvent.click(await screen.findByRole("button", { name: "Ver detalles de Big.Buck.Bunny.avi" }));
  const dialog = await screen.findByRole("dialog", { name: "Big.Buck.Bunny.avi" });
  expect(within(dialog).getAllByRole("tab").map((x) => x.textContent)).toEqual(["General", "Archivos"]);
  expect(within(dialog).queryByRole("button", { name: /Renombrar|Mover a otra carpeta|Cambiar etiquetas|Limitar velocidad|Límite de siembra/ })).not.toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: "Cambiar categoría" }));
  const cat = await screen.findByRole("dialog", { name: "Cambiar categoría" });
  const select = within(cat).getByRole("combobox");
  expect(within(select).queryByRole("option", { name: "Sin categoría" })).not.toBeInTheDocument();
  expect(select).toHaveValue("radarr");
  await userEvent.selectOptions(select, "sonarr");
  await userEvent.click(within(cat).getByRole("button", { name: "Aplicar" }));
  expect(posts[0]).toEqual({
    path: "/api/v2/torrents/setCategory",
    body: { type: "form", value: [["hashes", "a".repeat(40)], ["category", "sonarr"]] },
  });
});

test("en el menú, aMule tiene su propia entrada de Descargas", async () => {
  backend();
  renderApp("/amule");
  expect(await screen.findByRole("link", { name: "Descargas · aMule" })).toHaveAttribute("href", "/amule");
});
