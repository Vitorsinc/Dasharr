import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";

const movieSubs = [
  { name: "Spanish", code2: "es", code3: "spa", path: "/subs/Dune.es.srt", forced: false, hi: false, file_size: 100 },
  { name: "English", code2: "en", code3: "eng", path: null, forced: false, hi: false, embedded_track_id: 1 },
];

function backend(opts: { syncDelay?: Promise<unknown> } = {}) {
  const calls: any[] = [];
  mockBackend({
    api: {
      bazarr: (req) => {
        calls.push(req);
        if (req.path === "/api/movies/wanted")
          return { data: [{ title: "Arrival", radarrId: 8, missing_subtitles: [{ name: "Spanish", code2: "es" }] }] };
        if (req.path === "/api/episodes/wanted") return { data: [] };
        if (req.path === "/api/movies" && req.method === "GET")
          return { data: [{ title: "Dune", year: "2021", radarrId: 5, subtitles: movieSubs }] };
        if (req.path === "/api/series")
          return { data: [{ title: "Severance", sonarrSeriesId: 2, episodeFileCount: 1 }] };
        if (req.path === "/api/episodes" && req.method === "GET")
          return {
            data: [
              {
                title: "Good News",
                season: 1,
                episode: 1,
                sonarrSeriesId: 2,
                sonarrEpisodeId: 9,
                subtitles: [{ name: "Spanish", code2: "es", path: "/subs/S01E01.es.srt", forced: false, hi: false }],
              },
            ],
          };
        if (req.path === "/api/system/languages")
          return [
            { name: "English", code2: "en", code3: "eng", enabled: false },
            { name: "Spanish", code2: "es", code3: "spa", enabled: true },
          ];
        if (req.path === "/api/subtitles" && req.method === "PATCH") return opts.syncDelay ?? "";
        return "";
      },
    },
  });
  return calls;
}

async function openExisting() {
  renderApp("/subtitulos");
  await userEvent.click(await screen.findByRole("tab", { name: "Existentes" }));
}

test("subtítulos existentes: sincronizar muestra «Sincronizando…» y llama a Bazarr", async () => {
  let done!: () => void;
  const calls = backend({ syncDelay: new Promise((r) => (done = () => r(""))) });
  await openExisting();
  const sync = await screen.findByRole("button", { name: "Sincronizar: Dune Spanish" });
  // El incrustado no se puede sincronizar ni borrar.
  expect(screen.queryByRole("button", { name: "Sincronizar: Dune English" })).not.toBeInTheDocument();
  await userEvent.click(sync);
  expect(await screen.findByText("Sincronizando…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sincronizar: Dune Spanish" })).toBeDisabled();
  done();
  expect(await screen.findByText("Subtítulo en Spanish sincronizado")).toBeInTheDocument();
  const patch = calls.find((c) => c.method === "PATCH");
  expect(Object.fromEntries(patch.query)).toMatchObject({ action: "sync", type: "movie", id: "5", language: "es", path: "/subs/Dune.es.srt" });
});

test("subtítulos existentes: borrar pide confirmación y no borra al cancelar", async () => {
  const calls = backend();
  await openExisting();
  await userEvent.click(await screen.findByRole("button", { name: "Borrar: Dune Spanish" }));
  const dialog = await screen.findByRole("dialog", { name: "Borrar subtítulo" });
  expect(within(dialog).getByText(/Dune\.es\.srt/)).toBeInTheDocument();
  expect(within(dialog).getByText(/No se puede deshacer/)).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(calls.some((c) => c.method === "DELETE")).toBe(false);

  await userEvent.click(screen.getByRole("button", { name: "Borrar: Dune Spanish" }));
  const again = await screen.findByRole("dialog", { name: "Borrar subtítulo" });
  await userEvent.click(within(again).getByRole("button", { name: "Borrar" }));
  await vi.waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
  const del = calls.find((c) => c.method === "DELETE");
  expect(del.path).toBe("/api/movies/subtitles");
  expect(Object.fromEntries(del.query)).toEqual({ radarrid: "5", language: "es", forced: "false", hi: "false", path: "/subs/Dune.es.srt" });
  expect(await screen.findByText("Subtítulo en Spanish borrado")).toBeInTheDocument();
});

test("subtítulos existentes: subir un archivo a una película", async () => {
  const calls = backend();
  await openExisting();
  await userEvent.click(await screen.findByRole("button", { name: "Subir subtítulo: Dune" }));
  const dialog = await screen.findByRole("dialog", { name: "Subir subtítulo · Dune" });
  const submit = within(dialog).getByRole("button", { name: "Subir" });
  expect(submit).toBeDisabled();
  const select = await within(dialog).findByRole("combobox", { name: "Idioma del subtítulo" });
  await vi.waitFor(() => expect(select).toHaveValue("es"));
  // Un formato no admitido se rechaza antes de enviar nada.
  await userEvent.upload(within(dialog).getByLabelText("Archivo de subtítulos"), new File(["x"], "notas.txt"), { applyAccept: false });
  expect(within(dialog).getByText(/Formato no admitido/)).toBeInTheDocument();
  expect(submit).toBeDisabled();
  await userEvent.upload(within(dialog).getByLabelText("Archivo de subtítulos"), new File(["1\n00:00:01,000 --> 00:00:02,000\nHola"], "Dune.srt"));
  await userEvent.selectOptions(select, "en");
  await userEvent.click(within(dialog).getByRole("checkbox", { name: "Forzados" }));
  await userEvent.click(submit);
  await vi.waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
  const post = calls.find((c) => c.method === "POST");
  expect(post.path).toBe("/api/movies/subtitles");
  expect(Object.fromEntries(post.body.value.fields)).toEqual({ radarrid: "5", language: "en", forced: "true", hi: "false" });
  expect(post.body.value.files).toHaveLength(1);
  expect(post.body.value.files[0]).toMatchObject({ field: "file", filename: "Dune.srt" });
  expect(post.body.value.files[0].base64).toBeTruthy();
  expect(await screen.findByText("Subtítulo en en subido")).toBeInTheDocument();
});

test("episodios: se abre la serie, se ve el episodio y se puede subir y borrar", async () => {
  const calls = backend();
  await openExisting();
  await userEvent.click(screen.getByRole("tab", { name: /Episodios/ }));
  await userEvent.click(await screen.findByRole("button", { name: "Severance" }));
  expect(await screen.findByText("1x01 · Good News")).toBeInTheDocument();
  expect(calls.find((c) => c.path === "/api/episodes" && c.method === "GET").query).toEqual([["seriesid[]", "2"]]);
  await userEvent.click(screen.getByRole("button", { name: "Borrar: Severance · 1x01 Spanish" }));
  const dialog = await screen.findByRole("dialog", { name: "Borrar subtítulo" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Borrar" }));
  await vi.waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
  const del = calls.find((c) => c.method === "DELETE");
  expect(del.path).toBe("/api/episodes/subtitles");
  expect(Object.fromEntries(del.query)).toMatchObject({ seriesid: "2", episodeid: "9", path: "/subs/S01E01.es.srt" });
  expect(screen.getByRole("button", { name: "Subir subtítulo: Severance · 1x01" })).toBeInTheDocument();
});

test("subtítulos que faltan: también se puede subir uno propio", async () => {
  backend();
  renderApp("/subtitulos");
  await userEvent.click(await screen.findByRole("button", { name: "Subir subtítulo: Arrival" }));
  expect(await screen.findByRole("dialog", { name: "Subir subtítulo · Arrival" })).toBeInTheDocument();
});
