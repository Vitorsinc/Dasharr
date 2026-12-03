import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp } from "@/test/utils";
import { normalizeReleaseProfile, normalizeTerms, parseTimeSpan, taskDate, termsToText, textToTerms } from "@/api/arrManage";
import { formatTaskDuration, relativeTime, taskLabel } from "./Tasks";

test("términos: lista (Sonarr 4) o texto con comas (Sonarr 3), y una línea por término", () => {
  expect(normalizeTerms(["SubsPlease", " /\\bv2\\b/i ", ""])).toEqual(["SubsPlease", "/\\bv2\\b/i"]);
  expect(normalizeTerms("x265, HEVC ,,")).toEqual(["x265", "HEVC"]);
  expect(normalizeTerms(undefined)).toEqual([]);
  expect(textToTerms("a\r\n\n /b{1,3}/ \n")).toEqual(["a", "/b{1,3}/"]);
  expect(termsToText(["a", "b"])).toBe("a\nb");
  expect(normalizeReleaseProfile({ id: 1, required: "a,b", ignored: ["c"] as unknown as string[] })).toMatchObject({
    required: ["a", "b"],
    ignored: ["c"],
    indexerId: 0,
    tags: [],
    enabled: false,
  });
});

test("tareas: fechas sin ejecutar, duración de .NET y textos relativos", () => {
  expect(taskDate("0001-01-01T00:00:00Z")).toBeNull();
  expect(taskDate("2026-12-03T10:00:00Z")).toBeInstanceOf(Date);
  expect(parseTimeSpan("00:00:01.5000000")).toBe(1.5);
  expect(parseTimeSpan("00:03:04.1")).toBeCloseTo(184.1);
  expect(parseTimeSpan("1.02:00:00")).toBe(93600);
  expect(parseTimeSpan("nope")).toBeNull();
  expect(formatTaskDuration(1.5)).toBe("1,5 s");
  expect(formatTaskDuration(184)).toBe("3 min 4 s");
  expect(formatTaskDuration(0)).toBe("—");
  const now = new Date("2026-12-03T12:00:00Z");
  expect(relativeTime(new Date("2026-12-03T09:00:00Z"), now)).toBe("hace 3 h");
  expect(relativeTime(new Date("2026-12-03T12:20:00Z"), now)).toBe("en 20 min");
  expect(relativeTime(null, now)).toBe("Nunca");
  expect(taskLabel({ name: "Rss Sync", taskName: "RssSync" })).toBe("Sincronizar RSS");
  expect(taskLabel({ name: "Some New Thing", taskName: "SomeNewThing" })).toBe("Some New Thing");
});

function tasksBackend(commandResult: Record<string, unknown>) {
  const calls: any[] = [];
  const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
  mockBackend({
    api: {
      radarr: (req) => {
        calls.push(req);
        if (req.path === "/api/v3/system/task")
          return [
            { id: 2, name: "Some New Thing", taskName: "SomeNewThing", interval: 90, lastExecution: iso(3 * 3600_000), lastStartTime: iso(3 * 3600_000 + 2000), nextExecution: new Date(Date.now() + 20 * 60_000).toISOString(), lastDuration: "00:00:02" },
            { id: 1, name: "Rss Sync", taskName: "RssSync", interval: 15, lastExecution: "0001-01-01T00:00:00Z", lastStartTime: "0001-01-01T00:00:00Z", nextExecution: "0001-01-01T00:15:00Z", lastDuration: "00:00:00" },
          ];
        if (req.path === "/api/v3/command" && req.method === "POST") return { id: 77, name: req.body.value.name, status: "queued" };
        if (req.path === "/api/v3/command/77") return { id: 77, ...commandResult };
        return [];
      },
    },
  });
  return calls;
}

test("tareas de Radarr: tabla traducida y ejecutar una con aviso de éxito", async () => {
  const calls = tasksBackend({ status: "completed", result: "successful" });
  renderApp("/ajustes/servicios/radarr/tareas");
  const table = await screen.findByRole("table", { name: "Tareas" });
  const rows = within(table).getAllByRole("row");
  // Orden por nombre en español: «Some New Thing» (sin traducir) va tras «Sincronizar RSS».
  expect(within(rows[1]).getByText("Sincronizar RSS")).toBeInTheDocument();
  expect(within(rows[1]).getByText("Nunca")).toBeInTheDocument();
  expect(within(rows[1]).getByText("15 min")).toBeInTheDocument();
  expect(within(rows[2]).getByText("Some New Thing")).toBeInTheDocument();
  expect(within(rows[2]).getByText("hace 3 h")).toBeInTheDocument();
  expect(within(rows[2]).getByText("en 20 min")).toBeInTheDocument();
  expect(within(rows[2]).getByText("2 s")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Ejecutar Sincronizar RSS" }));
  await vi.waitFor(() => expect(calls.find((c) => c.method === "POST" && c.path === "/api/v3/command")?.body.value).toEqual({ name: "RssSync" }));
  expect(await screen.findByText("Tarea «Sincronizar RSS» terminada")).toBeInTheDocument();
  // Tras ejecutar, vuelve a pedir la lista.
  await vi.waitFor(() => expect(calls.filter((c) => c.path === "/api/v3/system/task").length).toBeGreaterThan(1));
});

test("tareas: si el comando falla, avisa con el motivo", async () => {
  tasksBackend({ status: "failed", result: "unsuccessful", message: "disco lleno" });
  renderApp("/ajustes/servicios/radarr/tareas");
  await userEvent.click(await screen.findByRole("button", { name: "Ejecutar Sincronizar RSS" }));
  expect(await screen.findByText("La tarea «Sincronizar RSS» ha fallado: disco lleno")).toBeInTheDocument();
});

test("Radarr no tiene perfiles de release; Sonarr sí", async () => {
  mockBackend({ api: { radarr: () => [], sonarr: () => [] } });
  renderApp("/ajustes/servicios/radarr");
  expect(await screen.findByRole("link", { name: "Tareas" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Perfiles de release" })).not.toBeInTheDocument();
});

test("perfiles de release de Sonarr: listar (texto con comas incluido), crear, editar, activar y borrar", async () => {
  const calls: any[] = [];
  const profiles: any[] = [
    { id: 5, name: "Anime", enabled: true, required: ["SubsPlease", "/\\bv2\\b/i"], ignored: "x265, RAW", indexerId: 9, tags: [1], excludedTags: [2], airDateRestriction: false },
  ];
  mockBackend({
    api: {
      sonarr: (req) => {
        calls.push(req);
        if (req.path === "/api/v3/releaseprofile" && req.method === "GET") return profiles;
        if (req.path === "/api/v3/tag") return [{ id: 1, label: "anime" }, { id: 2, label: "kids" }];
        if (req.path === "/api/v3/indexer") return [{ id: 9, name: "Nyaa" }, { id: 4, name: "Otro" }];
        if (req.method === "POST" || req.method === "PUT") return req.body.value;
        return {};
      },
    },
  });
  renderApp("/ajustes/servicios/sonarr/release");
  expect(await screen.findByText("Anime")).toBeInTheDocument();
  expect(await screen.findByText("2 requeridos · 2 ignorados · Nyaa · anime")).toBeInTheDocument();

  // Crear: sin términos no se puede guardar.
  await userEvent.click(screen.getByRole("button", { name: "Perfil de release nuevo" }));
  let dialog = await screen.findByRole("dialog", { name: "Perfil de release nuevo" });
  expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeDisabled();
  await userEvent.type(within(dialog).getByRole("textbox", { name: "Nombre" }), "Sin v2");
  await userEvent.type(within(dialog).getByRole("textbox", { name: /No debe contener/ }), "/\\bv2\\b/i{enter}  HEVC ");
  await userEvent.selectOptions(within(dialog).getByRole("combobox", { name: "Indexador" }), "Otro");
  await userEvent.click(within(dialog).getByRole("button", { name: "Etiqueta kids" }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
  await vi.waitFor(() => expect(calls.find((c) => c.method === "POST")).toBeTruthy());
  expect(calls.find((c) => c.method === "POST")).toMatchObject({
    path: "/api/v3/releaseprofile",
    body: { value: { name: "Sin v2", enabled: true, required: [], ignored: ["/\\bv2\\b/i", "HEVC"], indexerId: 4, tags: [2] } },
  });

  // Editar: el texto con comas llega como lista y se conservan los campos que no se tocan.
  await userEvent.click(await screen.findByRole("button", { name: "Editar perfil de release: Anime" }));
  dialog = await screen.findByRole("dialog", { name: "Editar perfil de release" });
  const ignored = within(dialog).getByRole("textbox", { name: /No debe contener/ }) as HTMLTextAreaElement;
  expect(ignored.value).toBe("x265\nRAW");
  await userEvent.type(ignored, "{enter}Judas");
  await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
  await vi.waitFor(() => expect(calls.find((c) => c.method === "PUT")).toBeTruthy());
  expect(calls.find((c) => c.method === "PUT")).toMatchObject({
    path: "/api/v3/releaseprofile/5",
    body: { value: { id: 5, required: ["SubsPlease", "/\\bv2\\b/i"], ignored: ["x265", "RAW", "Judas"], indexerId: 9, tags: [1], excludedTags: [2], airDateRestriction: false } },
  });

  // Desactivar desde el interruptor.
  calls.length = 0;
  await userEvent.click(screen.getByRole("switch", { name: "Desactivar Anime" }));
  await vi.waitFor(() => expect(calls.find((c) => c.method === "PUT")).toBeTruthy());
  expect(calls.find((c) => c.method === "PUT")?.body.value).toMatchObject({ id: 5, enabled: false, required: ["SubsPlease", "/\\bv2\\b/i"] });

  // Borrar con confirmación.
  await userEvent.click(screen.getByRole("button", { name: "Borrar: Anime" }));
  await userEvent.click(within(await screen.findByRole("dialog", { name: "Borrar perfil de release" })).getByRole("button", { name: "Borrar" }));
  await vi.waitFor(() => expect(calls.find((c) => c.method === "DELETE")?.path).toBe("/api/v3/releaseprofile/5"));
});
