import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";

const torrents = [
  {
    hash: "h1",
    name: "Dune.2024",
    size: 100,
    progress: 0.5,
    dlspeed: 0,
    upspeed: 0,
    eta: 60,
    state: "downloading",
    category: "radarr",
    num_seeds: 3,
    save_path: "/dl/movies",
    tags: "4k",
    max_ratio: 2,
    max_seeding_time: 90,
    ratio_limit: 2,
    seeding_time_limit: -2,
    inactive_seeding_time_limit: 15,
  },
  {
    hash: "h2",
    name: "Shogun.S01",
    size: 100,
    progress: 1,
    dlspeed: 0,
    upspeed: 0,
    eta: 0,
    state: "uploading",
    category: "",
    num_seeds: 1,
    save_path: "/dl/tv",
    tags: "",
  },
];

function backend() {
  const calls: any[] = [];
  mockBackend({
    api: {
      qbittorrent: (req) => {
        calls.push(req);
        if (req.path === "/api/v2/torrents/info") return torrents;
        if (req.path === "/api/v2/torrents/categories") return { radarr: {}, sonarr: {} };
        if (req.path === "/api/v2/torrents/tags") return ["4k", "anime"];
        if (req.path === "/api/v2/transfer/downloadLimit") return "2097152";
        if (req.path === "/api/v2/transfer/uploadLimit") return "0";
        if (req.path === "/api/v2/torrents/properties")
          return { save_path: "/dl/movies", addition_date: 1, completion_date: -1, share_ratio: 0.5, total_downloaded: 1, total_uploaded: 1, seeds: 1, seeds_total: 1, peers: 1, peers_total: 1, dl_limit: -1, up_limit: -1 };
        return "Ok.";
      },
    },
  });
  return calls;
}

const form = (c: any) => Object.fromEntries(c.body.value);
const post = (calls: any[], path: string) => calls.find((c) => c.method === "POST" && c.path === path);

async function openDetail(name: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Ver detalles de ${name}` }));
  return screen.findByRole("dialog", { name });
}

test("ficha: muestra etiquetas y límites de siembra, y mueve el torrent con la carpeta actual rellena", async () => {
  const calls = backend();
  renderApp("/descargas");
  const detail = await openDetail("Dune.2024");
  expect(await within(detail).findByText("2.00")).toBeInTheDocument();
  expect(within(detail).getByText("1 h 30 min")).toBeInTheDocument();
  await userEvent.click(within(detail).getByRole("button", { name: "Mover a otra carpeta" }));
  const dialog = await screen.findByRole("dialog", { name: "Mover a otra carpeta" });
  const input = within(dialog).getByLabelText("Carpeta de destino");
  expect(input).toHaveValue("/dl/movies");
  await userEvent.clear(input);
  await userEvent.type(input, "/dl/4k");
  await userEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));
  await vi.waitFor(() => expect(post(calls, "/api/v2/torrents/setLocation")).toBeTruthy());
  expect(form(post(calls, "/api/v2/torrents/setLocation"))).toEqual({ hashes: "h1", location: "/dl/4k" });
});

test("ficha: renombra el torrent", async () => {
  const calls = backend();
  renderApp("/descargas");
  const detail = await openDetail("Dune.2024");
  await userEvent.click(within(detail).getByRole("button", { name: "Renombrar" }));
  const dialog = await screen.findByRole("dialog", { name: "Renombrar torrent" });
  const input = within(dialog).getByLabelText("Nuevo nombre");
  expect(input).toHaveValue("Dune.2024");
  await userEvent.clear(input);
  await userEvent.type(input, "Dune Parte 1");
  await userEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));
  await vi.waitFor(() => expect(post(calls, "/api/v2/torrents/rename")).toBeTruthy());
  expect(form(post(calls, "/api/v2/torrents/rename"))).toEqual({ hash: "h1", name: "Dune Parte 1" });
});

test("ficha: límite de siembra propio parte de lo que ya tiene el torrent y conserva el resto", async () => {
  const calls = backend();
  renderApp("/descargas");
  const detail = await openDetail("Dune.2024");
  await userEvent.click(within(detail).getByRole("button", { name: "Límite de siembra" }));
  const dialog = await screen.findByRole("dialog", { name: "Límite de siembra" });
  // El ratio propio (2) llega relleno; el tiempo usa el global.
  expect(within(dialog).getByLabelText("Ratio máximo: Valor")).toHaveValue("2");
  await userEvent.clear(within(dialog).getByLabelText("Ratio máximo: Valor"));
  await userEvent.type(within(dialog).getByLabelText("Ratio máximo: Valor"), "3.5");
  await userEvent.selectOptions(within(dialog).getByLabelText("Tiempo sembrando máximo (min)"), "Límite propio");
  await userEvent.type(within(dialog).getByLabelText("Tiempo sembrando máximo (min): Valor"), "600");
  await userEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));
  await vi.waitFor(() => expect(post(calls, "/api/v2/torrents/setShareLimits")).toBeTruthy());
  expect(form(post(calls, "/api/v2/torrents/setShareLimits"))).toEqual({
    hashes: "h1",
    ratioLimit: "3.5",
    seedingTimeLimit: "600",
    inactiveSeedingTimeLimit: "15",
  });
});

test("varios seleccionados: etiquetas a medias, añadir, crear y quitar", async () => {
  const calls = backend();
  renderApp("/descargas");
  await userEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todos" }));
  await userEvent.click(screen.getByRole("button", { name: "Cambiar etiquetas" }));
  const dialog = await screen.findByRole("dialog", { name: "Etiquetas de 2 torrents" });
  const fourK = within(dialog).getByRole("checkbox", { name: "4k" }) as HTMLInputElement;
  expect(fourK.indeterminate).toBe(true);
  // A medias -> marcada -> desmarcada: quita la etiqueta de los dos.
  await userEvent.click(fourK);
  await userEvent.click(fourK);
  await userEvent.click(within(dialog).getByRole("checkbox", { name: "anime" }));
  await userEvent.type(within(dialog).getByLabelText("Etiquetas nuevas (separadas por comas)"), "vista, nueva");
  await userEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));
  await vi.waitFor(() => expect(post(calls, "/api/v2/torrents/removeTags")).toBeTruthy());
  expect(form(post(calls, "/api/v2/torrents/addTags"))).toEqual({ hashes: "h1|h2", tags: "anime,vista,nueva" });
  expect(form(post(calls, "/api/v2/torrents/removeTags"))).toEqual({ hashes: "h1|h2", tags: "4k" });
});

test("varios seleccionados: mover y límite de siembra sin tocar lo que cada uno tiene", async () => {
  const calls = backend();
  renderApp("/descargas");
  await userEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todos" }));
  await userEvent.click(screen.getByRole("button", { name: "Mover a otra carpeta" }));
  const move = await screen.findByRole("dialog", { name: "Mover 2 torrents a otra carpeta" });
  expect(within(move).getByLabelText("Carpeta de destino")).toHaveValue("");
  await userEvent.type(within(move).getByLabelText("Carpeta de destino"), "/dl/all");
  await userEvent.click(within(move).getByRole("button", { name: "Aplicar" }));
  await vi.waitFor(() => expect(post(calls, "/api/v2/torrents/setLocation")).toBeTruthy());
  expect(form(post(calls, "/api/v2/torrents/setLocation"))).toEqual({ hashes: "h1|h2", location: "/dl/all" });

  await userEvent.click(screen.getByRole("button", { name: "Límite de siembra" }));
  const share = await screen.findByRole("dialog", { name: "Límite de siembra de 2 torrents" });
  // Solo se cambia el ratio: el tiempo se queda como lo tiene cada torrent.
  await userEvent.selectOptions(within(share).getByLabelText("Ratio máximo"), "Sin límite");
  await userEvent.click(within(share).getByRole("button", { name: "Aplicar" }));
  await vi.waitFor(() => expect(calls.filter((c) => c.path === "/api/v2/torrents/setShareLimits")).toHaveLength(2));
  const sent = calls.filter((c) => c.path === "/api/v2/torrents/setShareLimits").map(form);
  expect(sent).toContainEqual({ hashes: "h1", ratioLimit: "-1", seedingTimeLimit: "-2", inactiveSeedingTimeLimit: "15" });
  expect(sent).toContainEqual({ hashes: "h2", ratioLimit: "-1", seedingTimeLimit: "-2", inactiveSeedingTimeLimit: "-2" });
});

test("límites globales de velocidad: se ven y se cambian en KiB/s o MiB/s", async () => {
  const calls = backend();
  renderApp("/descargas");
  const card = await screen.findByRole("button", { name: "Límites globales" });
  await vi.waitFor(() => expect(card).toBeEnabled());
  expect(card).toHaveTextContent("↓ 2 MB/s · ↑ ∞");
  await userEvent.click(card);
  const dialog = await screen.findByRole("dialog", { name: "Límites globales de velocidad" });
  expect(within(dialog).getByLabelText("Bajada máxima")).toHaveValue("2");
  expect(within(dialog).getByLabelText("Bajada máxima: Unidad")).toHaveValue("MiB");
  // Pasar a KiB/s conserva la velocidad: 2 MiB/s = 2048 KiB/s.
  await userEvent.selectOptions(within(dialog).getByLabelText("Bajada máxima: Unidad"), "KiB/s");
  expect(within(dialog).getByLabelText("Bajada máxima")).toHaveValue("2048");
  await userEvent.clear(within(dialog).getByLabelText("Bajada máxima"));
  await userEvent.type(within(dialog).getByLabelText("Bajada máxima"), "500");
  await userEvent.selectOptions(within(dialog).getByLabelText("Subida máxima: Unidad"), "MiB/s");
  await userEvent.clear(within(dialog).getByLabelText("Subida máxima"));
  await userEvent.type(within(dialog).getByLabelText("Subida máxima"), "1.5");
  await userEvent.click(within(dialog).getByRole("button", { name: "Aplicar" }));
  await vi.waitFor(() => expect(post(calls, "/api/v2/transfer/setUploadLimit")).toBeTruthy());
  expect(form(post(calls, "/api/v2/transfer/setDownloadLimit"))).toEqual({ limit: String(500 * 1024) });
  expect(form(post(calls, "/api/v2/transfer/setUploadLimit"))).toEqual({ limit: String(Math.round(1.5 * 1024 ** 2)) });
});

test("filtra por etiqueta y muestra la columna de etiquetas", async () => {
  backend();
  renderApp("/descargas");
  await screen.findByText("Shogun.S01");
  await userEvent.selectOptions(screen.getByLabelText("Etiquetas"), "4k");
  expect(screen.getByText("Dune.2024")).toBeInTheDocument();
  expect(screen.queryByText("Shogun.S01")).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Etiquetas"), "Sin etiquetas");
  expect(screen.queryByText("Dune.2024")).not.toBeInTheDocument();
  expect(screen.getByText("Shogun.S01")).toBeInTheDocument();

  await userEvent.selectOptions(screen.getByLabelText("Etiquetas"), "Todas las etiquetas");
  await userEvent.click(screen.getByRole("button", { name: "Columnas" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Etiquetas" }));
  expect(screen.getByRole("button", { name: "Ordenar por Etiquetas" })).toBeInTheDocument();
});
