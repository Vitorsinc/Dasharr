import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";

const dune = { id: 1, title: "Dune", year: 2021, tmdbId: 10, hasFile: true, monitored: true, images: [] };

type Call = { method: string; path: string; body: any };

function backend(seerrMedia: unknown) {
  const calls: Call[] = [];
  mockBackend({
    api: {
      radarr: (req) => {
        if (req.path === "/api/v3/movie" && req.method === "GET") return [dune];
        return [];
      },
      seerr: (req) => {
        calls.push(req);
        if (req.path === "/api/v1/movie/10") return seerrMedia;
        if (req.path === "/api/v1/issue" && req.method === "POST") return { id: 1 };
        throw { kind: "Http", status: 404, message: req.path };
      },
    },
  });
  return calls;
}

async function openDune() {
  renderApp("/peliculas");
  await userEvent.click(await screen.findByRole("button", { name: "Dune" }));
  return screen.findByRole("dialog", { name: "Dune (2021)" });
}

test("ficha de película: reporta un problema de subtítulos con el id interno de Seerr", async () => {
  const calls = backend({ id: 10, title: "Dune", mediaInfo: { id: 42, tmdbId: 10, status: 5, requests: [] } });
  const dialog = await openDune();
  await userEvent.click(await within(dialog).findByRole("button", { name: "Reportar problema" }));
  const form = await screen.findByRole("dialog", { name: "Reportar un problema con «Dune»" });
  // Sin descripción no se puede enviar.
  expect(within(form).getByRole("button", { name: "Enviar" })).toBeDisabled();
  expect(within(form).queryByRole("combobox", { name: "Temporada" })).not.toBeInTheDocument();
  await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Tipo de problema" }), "3");
  await userEvent.type(within(form).getByRole("textbox", { name: "Describe el problema" }), "  Subtítulos desfasados  ");
  await userEvent.click(within(form).getByRole("button", { name: "Enviar" }));
  await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/api/v1/issue")).toBe(true));
  expect(calls.find((c) => c.path === "/api/v1/issue")!.body.value).toEqual({ issueType: 3, message: "Subtítulos desfasados", mediaId: 42 });
  await waitFor(() => expect(screen.queryByRole("dialog", { name: /Reportar un problema/ })).not.toBeInTheDocument());
});

test("ficha de película: sin ese título en Seerr no hay botón de reportar", async () => {
  backend({ id: 10, title: "Dune", mediaInfo: null });
  const dialog = await openDune();
  expect(await within(dialog).findByText("Nadie lo ha pedido en Seerr.")).toBeInTheDocument();
  expect(within(dialog).queryByRole("button", { name: "Reportar problema" })).not.toBeInTheDocument();
});
