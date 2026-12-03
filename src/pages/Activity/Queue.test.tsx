import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { mockBackend, renderApp } from "@/test/utils";

const queue = [
  {
    id: 1,
    title: "Dune.2021.1080p",
    size: 1000,
    sizeleft: 500,
    status: "downloading",
    trackedDownloadState: "downloading",
    trackedDownloadStatus: "ok",
    downloadId: "abc",
    downloadClient: "qBittorrent",
    indexer: "IdxA",
    quality: { quality: { name: "Bluray-1080p" } },
    movieId: 1,
    movie: { title: "Dune", year: 2021 },
  },
  {
    id: 2,
    title: "Arrival.2016.720p",
    size: 1000,
    sizeleft: 0,
    status: "completed",
    trackedDownloadState: "importPending",
    trackedDownloadStatus: "warning",
    statusMessages: [{ title: "x", messages: ["No se encontró ningún archivo"] }],
    downloadId: "def",
    movieId: 2,
    movie: { title: "Arrival", year: 2016 },
  },
  { id: 3, title: "Tenet.2020", size: 0, sizeleft: 0, status: "delay", movieId: 3, movie: { title: "Tenet", year: 2020 } },
];

function backend() {
  const calls: any[] = [];
  mockBackend({
    api: {
      radarr: (req) => {
        calls.push(req);
        if (req.path === "/api/v3/queue") return { records: queue };
        return {};
      },
    },
  });
  return calls;
}

test("cola: filtra, quita varias con bloqueo sin rebuscar y descarga ya las retrasadas", async () => {
  const calls = backend();
  renderApp("/actividad/radarr");
  expect(await screen.findByText("Dune (2021)")).toBeInTheDocument();
  expect(screen.getByText("Pendiente de importar")).toBeInTheDocument();
  expect(screen.getByText("Bluray-1080p · IdxA · qBittorrent · 1000 B", { exact: false })).toBeInTheDocument();

  await userEvent.click(screen.getByRole("tab", { name: "Con avisos (1)" }));
  expect(screen.queryByText("Dune (2021)")).not.toBeInTheDocument();
  expect(screen.getByText("Arrival (2016)")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "Todo" }));

  await userEvent.click(await screen.findByLabelText("Seleccionar Dune (2021)"));
  await userEvent.click(screen.getByLabelText("Seleccionar Arrival (2016)"));
  await userEvent.click(screen.getByRole("button", { name: /Quitar 2/ }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByLabelText(/Bloquear esta release/));
  await userEvent.click(within(dialog).getByLabelText(/No buscar otra release/));
  await userEvent.click(within(dialog).getByRole("button", { name: "Quitar de la cola" }));
  const del = await vi.waitFor(() => {
    const c = calls.find((c) => c.method === "DELETE" && c.path === "/api/v3/queue/bulk");
    if (!c) throw new Error("sin DELETE");
    return c;
  });
  expect(del.query).toEqual([
    ["removeFromClient", "true"],
    ["blocklist", "true"],
    ["skipRedownload", "true"],
  ]);
  expect(del.body).toEqual({ type: "json", value: { ids: [1, 2] } });

  await userEvent.click(screen.getByRole("button", { name: "Descargar ya: Tenet (2020)" }));
  await vi.waitFor(() => {
    if (!calls.some((c) => c.method === "POST" && c.path === "/api/v3/queue/grab/3")) throw new Error("sin grab");
  });

  await userEvent.click(screen.getByRole("button", { name: /Actualizar/ }));
  await vi.waitFor(() => {
    const c = calls.find((c) => c.method === "POST" && c.path === "/api/v3/command");
    if (c?.body?.value?.name !== "RefreshMonitoredDownloads") throw new Error("sin refresh");
  });
});
