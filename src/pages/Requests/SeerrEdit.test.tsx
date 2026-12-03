import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";
import { editableSeasons, type MediaRequest, type TvDetails } from "@/api/seerr";

const user = (id: number, displayName: string) => ({ id, displayName, email: `${displayName}@x`, requestCount: 2 });
const movieRequest = {
  id: 7,
  status: 1,
  type: "movie",
  is4k: false,
  createdAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-01T10:00:00Z",
  media: { id: 3, tmdbId: 603, status: 2, mediaType: "movie" },
  requestedBy: user(2, "Ana"),
  serverId: 1,
  profileId: 1,
  rootFolder: "/movies",
  tags: [],
};
const tvRequest = {
  id: 8,
  status: 1,
  type: "tv",
  is4k: false,
  createdAt: "2026-11-02T10:00:00Z",
  updatedAt: "2026-11-02T10:00:00Z",
  media: { id: 9, tmdbId: 1399, status: 2, mediaType: "tv" },
  requestedBy: user(2, "Ana"),
  seasons: [{ id: 1, seasonNumber: 2, status: 1 }],
  serverId: 2,
  profileId: 10,
  rootFolder: "/tv",
  languageProfileId: 1,
  tags: [5],
};
const tvDetails: TvDetails = {
  id: 1399,
  name: "Juego de tronos",
  seasons: [
    { id: 0, seasonNumber: 0, name: "Especiales", episodeCount: 3 },
    { id: 1, seasonNumber: 1, name: "T1", episodeCount: 10 },
    { id: 2, seasonNumber: 2, name: "T2", episodeCount: 10 },
    { id: 3, seasonNumber: 3, name: "T3", episodeCount: 10 },
    { id: 4, seasonNumber: 4, name: "T4", episodeCount: 10 },
  ],
  mediaInfo: {
    id: 9,
    tmdbId: 1399,
    status: 4,
    seasons: [{ seasonNumber: 1, status: 5 }],
    requests: [
      tvRequest as unknown as MediaRequest,
      { id: 3, status: 2, type: "tv", is4k: false, createdAt: "", updatedAt: "", media: {} as never, seasons: [{ seasonNumber: 4, status: 2 }] },
    ],
  },
};

const radarrServer = { id: 1, name: "Radarr", is4k: false, isDefault: true, activeDirectory: "/movies", activeProfileId: 1 };
const sonarrServers = [
  { id: 2, name: "Sonarr", is4k: false, isDefault: true, activeDirectory: "/tv", activeProfileId: 10, activeLanguageProfileId: 1 },
  { id: 3, name: "Sonarr anime", is4k: false, isDefault: false, activeDirectory: "/anime", activeProfileId: 20, activeLanguageProfileId: 1 },
];

type Call = { method: string; path: string; body: any; query: [string, string][] };

function backend(opts: { list: unknown[]; putError?: unknown } = { list: [movieRequest] }) {
  const calls: Call[] = [];
  mockBackend({
    api: {
      seerr: (req) => {
        calls.push(req);
        const p = req.path;
        if (p === "/api/v1/request" && req.method === "GET") return { pageInfo: { page: 1, pages: 1, results: opts.list.length }, results: opts.list };
        if (p === "/api/v1/request/count") return { total: 1, movie: 1, tv: 0, pending: 1, approved: 0, declined: 0, processing: 0, available: 0 };
        if (p === "/api/v1/request/7" && req.method === "PUT") {
          if (opts.putError) throw opts.putError;
          return movieRequest;
        }
        if (p === "/api/v1/request/8" && req.method === "PUT") {
          if (opts.putError) throw opts.putError;
          return tvRequest;
        }
        if (p.startsWith("/api/v1/request/")) return movieRequest;
        if (p === "/api/v1/movie/603") return { id: 603, title: "Matrix", releaseDate: "1999-03-31", mediaInfo: { id: 3, tmdbId: 603, status: 2, requests: [movieRequest] } };
        if (p === "/api/v1/tv/1399") return tvDetails;
        if (p === "/api/v1/service/radarr") return [radarrServer];
        if (p === "/api/v1/service/radarr/1")
          return {
            server: radarrServer,
            profiles: [
              { id: 1, name: "HD" },
              { id: 2, name: "UHD" },
            ],
            rootFolders: [
              { id: 1, path: "/movies" },
              { id: 2, path: "/movies4k" },
            ],
            tags: [
              { id: 5, label: "anime" },
              { id: 6, label: "familia" },
            ],
          };
        if (p === "/api/v1/service/sonarr") return sonarrServers;
        if (p === "/api/v1/service/sonarr/2" || p === "/api/v1/service/sonarr/3") {
          const server = sonarrServers.find((s) => p.endsWith(String(s.id)))!;
          return {
            server,
            profiles: [
              { id: 10, name: "HD-1080p" },
              { id: 20, name: "Anime" },
            ],
            rootFolders: [
              { id: 1, path: "/tv" },
              { id: 2, path: "/anime" },
            ],
            languageProfiles: [
              { id: 1, name: "Español" },
              { id: 2, name: "Inglés" },
            ],
            tags: [{ id: 5, label: "anime" }],
          };
        }
        throw { kind: "Http", status: 404, message: p };
      },
    },
  });
  return calls;
}

const puts = (calls: Call[]) => calls.filter((c) => c.method === "PUT");
const approves = (calls: Call[]) => calls.filter((c) => c.method === "POST" && c.path.endsWith("/approve"));

test("editableSeasons: las de la solicitud se pueden cambiar; las de otras o ya disponibles, no", () => {
  expect(editableSeasons(tvDetails, tvRequest as unknown as MediaRequest).map((s) => [s.season.seasonNumber, s.state])).toEqual([
    [1, "available"],
    [2, "mine"],
    [3, "free"],
    [4, "requested"],
  ]);
});

test("editar una solicitud de película: cambia perfil y carpeta y la aprueba", async () => {
  const calls = backend();
  renderApp("/solicitudes");
  await userEvent.click(await screen.findByRole("button", { name: "Editar: Matrix" }));
  const dialog = await screen.findByRole("dialog", { name: "Editar la solicitud de «Matrix»" });
  const profile = await within(dialog).findByRole("combobox", { name: "Perfil de calidad" });
  await within(dialog).findByRole("option", { name: "UHD" });
  // Parte de lo que ya tenía la solicitud.
  expect(profile).toHaveValue("1");
  expect(within(dialog).getByRole("combobox", { name: "Carpeta" })).toHaveValue("/movies");
  expect(within(dialog).queryByRole("combobox", { name: "Servidor" })).not.toBeInTheDocument();

  await userEvent.selectOptions(profile, "2");
  await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Carpeta" }), "/movies4k");
  await userEvent.click(within(dialog).getByRole("checkbox", { name: "familia" }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Guardar y aprobar" }));

  await waitFor(() => expect(approves(calls)).toHaveLength(1));
  expect(puts(calls)).toHaveLength(1);
  expect(puts(calls)[0].path).toBe("/api/v1/request/7");
  expect(puts(calls)[0].body.value).toMatchObject({
    mediaType: "movie",
    is4k: false,
    serverId: 1,
    profileId: 2,
    rootFolder: "/movies4k",
    tags: [6],
  });
  expect(approves(calls)[0].path).toBe("/api/v1/request/7/approve");
  // Primero guarda y después aprueba.
  expect(calls.indexOf(puts(calls)[0])).toBeLessThan(calls.indexOf(approves(calls)[0]));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

test("«Guardar» solo guarda: no aprueba", async () => {
  const calls = backend();
  renderApp("/solicitudes");
  await userEvent.click(await screen.findByRole("button", { name: "Editar: Matrix" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("option", { name: "UHD" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(puts(calls)).toHaveLength(1));
  // Sin tocar nada se manda lo mismo que tenía.
  expect(puts(calls)[0].body.value).toMatchObject({ serverId: 1, profileId: 1, rootFolder: "/movies", tags: [] });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(approves(calls)).toHaveLength(0);
});

test("si Seerr rechaza el cambio no se aprueba y el diálogo sigue abierto", async () => {
  const calls = backend({ list: [movieRequest], putError: { kind: "Http", status: 409, message: '{"message":"Only pending requests can be modified."}' } });
  renderApp("/solicitudes");
  await userEvent.click(await screen.findByRole("button", { name: "Editar: Matrix" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("option", { name: "UHD" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Guardar y aprobar" }));
  expect(await screen.findByText("Only pending requests can be modified.")).toBeInTheDocument();
  expect(approves(calls)).toHaveLength(0);
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

test("editar una serie: temporadas, servidor, idioma y etiquetas", async () => {
  const calls = backend({ list: [tvRequest] });
  renderApp("/solicitudes");
  await userEvent.click(await screen.findByRole("button", { name: /^Editar: / }));
  const dialog = await screen.findByRole("dialog");
  // Temporada 2 (la suya) marcada; la 1 está disponible, la 4 la pidió otra solicitud, la 3 se puede añadir.
  const s2 = await within(dialog).findByRole("checkbox", { name: /Temporada 2/ });
  expect(s2).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: /Temporada 1/ })).toBeDisabled();
  expect(within(dialog).getByRole("checkbox", { name: /Temporada 4/ })).toBeDisabled();
  expect(within(dialog).getByRole("checkbox", { name: /Temporada 3/ })).not.toBeChecked();
  expect(within(dialog).queryByRole("checkbox", { name: /Especiales|Temporada 0/ })).not.toBeInTheDocument();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Temporada 3/ }));
  await within(dialog).findByRole("option", { name: "Inglés" });
  expect(within(dialog).getByRole("combobox", { name: "Perfil de idioma" })).toHaveValue("1");
  await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Perfil de idioma" }), "2");
  // Cambiar de servidor devuelve perfil y carpeta a los de ese servidor y quita las etiquetas.
  await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Servidor" }), "3");
  await within(dialog).findByRole("option", { name: /Anime/ });
  expect(within(dialog).getByRole("combobox", { name: "Perfil de calidad" })).toHaveValue("20");
  expect(within(dialog).getByRole("checkbox", { name: "anime" })).not.toBeChecked();

  await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(puts(calls)).toHaveLength(1));
  expect(puts(calls)[0].path).toBe("/api/v1/request/8");
  expect(puts(calls)[0].body.value).toEqual({
    mediaType: "tv",
    is4k: false,
    seasons: [2, 3],
    serverId: 3,
    profileId: 20,
    rootFolder: "/anime",
    languageProfileId: 1,
    tags: [],
  });
});

test("una serie sin ninguna temporada marcada no se puede guardar", async () => {
  backend({ list: [tvRequest] });
  renderApp("/solicitudes");
  await userEvent.click(await screen.findByRole("button", { name: /^Editar: / }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(await within(dialog).findByRole("checkbox", { name: /Temporada 2/ }));
  expect(within(dialog).getByText("Elige al menos una temporada.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Guardar y aprobar" })).toBeDisabled();
});
