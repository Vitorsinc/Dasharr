import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";

const shogun = { id: 7, title: "Shōgun", year: 2024, tvdbId: 70, tmdbId: 126308, monitored: true, images: [], seasons: [{ seasonNumber: 1, monitored: true }] };

type Call = { method: string; path: string; body: any };

function backend() {
  const calls: Call[] = [];
  mockBackend({
    api: {
      sonarr: (req) => {
        if (req.path === "/api/v3/series" && req.method === "GET") return [shogun];
        return [];
      },
      seerr: (req) => {
        calls.push(req);
        if (req.path === "/api/v1/tv/126308")
          return {
            id: 126308,
            name: "Shōgun",
            seasons: [
              { id: 0, seasonNumber: 0, name: "Especiales", episodeCount: 2 },
              { id: 1, seasonNumber: 1, name: "T1", episodeCount: 10 },
              { id: 2, seasonNumber: 2, name: "T2", episodeCount: 8 },
            ],
            mediaInfo: { id: 77, tmdbId: 126308, status: 5, requests: [] },
          };
        if (req.path === "/api/v1/issue" && req.method === "POST") return { id: 1 };
        throw { kind: "Http", status: 404, message: req.path };
      },
    },
  });
  return calls;
}

async function openForm() {
  renderApp("/series");
  await userEvent.click(await screen.findByRole("button", { name: "Shōgun" }));
  const dialog = await screen.findByRole("dialog", { name: "Shōgun" });
  await userEvent.click(await within(dialog).findByRole("button", { name: "Reportar problema" }));
  return screen.findByRole("dialog", { name: "Reportar un problema con «Shōgun»" });
}

test("ficha de serie: reporta un problema de una temporada y episodio concretos", async () => {
  const calls = backend();
  const form = await openForm();
  const season = within(form).getByRole("combobox", { name: "Temporada" });
  const episode = within(form).getByRole("combobox", { name: "Episodio" });
  // Los especiales no se ofrecen y el episodio espera a que se elija temporada.
  expect(within(season).queryByRole("option", { name: /Especiales|Temporada 0/ })).not.toBeInTheDocument();
  expect(episode).toBeDisabled();
  await userEvent.selectOptions(season, "2");
  expect(episode).toBeEnabled();
  expect(within(episode).getAllByRole("option")).toHaveLength(1 + 8);
  await userEvent.selectOptions(episode, "5");
  await userEvent.type(within(form).getByRole("textbox", { name: "Describe el problema" }), "Se corta el audio");
  await userEvent.click(within(form).getByRole("button", { name: "Enviar" }));
  await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/v1/issue")).toBe(true));
  expect(calls.find((c) => c.path === "/api/v1/issue")!.body.value).toEqual({
    issueType: 1,
    message: "Se corta el audio",
    mediaId: 77,
    problemSeason: 2,
    problemEpisode: 5,
  });
});

test("ficha de serie: sin elegir temporada no se manda temporada ni episodio", async () => {
  const calls = backend();
  const form = await openForm();
  await userEvent.type(within(form).getByRole("textbox", { name: "Describe el problema" }), "Algo falla");
  await userEvent.click(within(form).getByRole("button", { name: "Enviar" }));
  await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/v1/issue")).toBe(true));
  expect(calls.find((c) => c.path === "/api/v1/issue")!.body.value).toEqual({ issueType: 1, message: "Algo falla", mediaId: 77 });
});
