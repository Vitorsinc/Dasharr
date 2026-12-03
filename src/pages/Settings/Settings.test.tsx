import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockBackend, renderApp, view } from "@/test/utils";
import type { ServiceKind, ServiceSettingsView } from "@/lib/types";
import { resetUpdateState } from "@/hooks/useUpdates";
import { getPrefs, setPrefs } from "@/hooks/usePrefs";

const settings = {
  radarr: view({ local: "http://192.168.1.50:7878", external: "https://radarr.x.com" }),
  sonarr: view({}, { hasApiKey: false }),
  prowlarr: view({}, { hasApiKey: false }),
  bazarr: view({}, { hasApiKey: false }),
  qbittorrent: view({}, { hasApiKey: false }),
} as Record<ServiceKind, ServiceSettingsView>;

test("carga la configuración y prueba la conexión con éxito", async () => {
  const mock = mockBackend({ settings, commands: { test_service: () => "5.2.0" } });
  renderApp("/ajustes");
  const radarr = await screen.findByRole("region", { name: "Radarr" });
  expect(within(radarr).getByDisplayValue("http://192.168.1.50:7878")).toBeInTheDocument();
  expect(within(radarr).getByPlaceholderText("•••••••• (guardada)")).toBeInTheDocument();
  await userEvent.click(within(radarr).getByRole("button", { name: "Probar conexión" }));
  expect(await within(radarr).findByText("Conectado · 5.2.0")).toBeInTheDocument();
  expect(mock).toHaveBeenCalledWith("test_service", {
    service: "radarr",
    config: { localUrl: "http://192.168.1.50:7878", externalUrl: "https://radarr.x.com", enabled: true },
    secrets: { apiKey: undefined, username: undefined, password: undefined, proxyUsername: "", proxyPassword: undefined },
  });
});

test("muestra el error de API key incorrecta", async () => {
  mockBackend({ settings, commands: { test_service: () => Promise.reject({ kind: "Unauthorized" }) } });
  renderApp("/ajustes");
  const radarr = await screen.findByRole("region", { name: "Radarr" });
  await userEvent.click(within(radarr).getByRole("button", { name: "Probar conexión" }));
  expect(await within(radarr).findByText(/API key o credenciales incorrectas\. Cópiala de Radarr/)).toBeInTheDocument();
});

test("Beszel se configura con correo y contraseña, sin proxy", async () => {
  const save = vi.fn();
  mockBackend({ settings, commands: { save_service: save } });
  renderApp("/ajustes/servicios/beszel");
  const beszel = await screen.findByRole("region", { name: "Beszel" });
  await userEvent.type(within(beszel).getByLabelText("Dirección local"), "http://h:8090");
  await userEvent.type(within(beszel).getByLabelText("Correo"), "yo@casa.es");
  await userEvent.type(within(beszel).getByLabelText("Contraseña"), "pw");
  expect(within(beszel).queryByText(/Autenticación del proxy/)).not.toBeInTheDocument();
  await userEvent.click(within(beszel).getByRole("button", { name: "Guardar" }));
  expect(save).toHaveBeenCalledWith({
    service: "beszel",
    config: { localUrl: "http://h:8090", externalUrl: null, enabled: true },
    secrets: { apiKey: undefined, username: "yo@casa.es", password: "pw", proxyUsername: undefined, proxyPassword: undefined },
  });
});

test("aMule (Mularr) se guarda solo con la dirección: usuario, contraseña y API key son opcionales", async () => {
  const save = vi.fn();
  mockBackend({ settings, commands: { save_service: save } });
  renderApp("/ajustes/servicios/amule");
  const amule = await screen.findByRole("region", { name: "aMule" });
  expect(within(amule).getByText(/Solo la dirección de Mularr, sin ruta/)).toBeInTheDocument();
  expect(within(amule).getByLabelText("Usuario")).toBeInTheDocument();
  expect(within(amule).getByLabelText(/API key de Mularr/)).toBeInTheDocument();
  await userEvent.type(within(amule).getByLabelText(/^Dirección local/), "http://192.168.1.138:8940");
  await userEvent.click(within(amule).getByRole("button", { name: "Guardar" }));
  expect(save).toHaveBeenCalledWith({
    service: "amule",
    config: { localUrl: "http://192.168.1.138:8940", externalUrl: null, enabled: true },
    secrets: { apiKey: undefined, username: "", password: undefined, proxyUsername: "", proxyPassword: undefined },
  });
});

test("guarda con semántica de parche: el secreto no tocado no se envía", async () => {
  const save = vi.fn();
  mockBackend({ settings, commands: { save_service: save } });
  renderApp("/ajustes/servicios/sonarr");
  const sonarr = await screen.findByRole("region", { name: "Sonarr" });
  await userEvent.type(within(sonarr).getByLabelText("Dirección local"), "http://h:8989");
  await userEvent.type(within(sonarr).getByLabelText(/API key/), "k123");
  await userEvent.click(within(sonarr).getByRole("button", { name: "Guardar" }));
  expect(save).toHaveBeenCalledWith({
    service: "sonarr",
    config: { localUrl: "http://h:8989", externalUrl: null, enabled: true },
    secrets: { apiKey: "k123", username: undefined, password: undefined, proxyUsername: "", proxyPassword: undefined },
  });
});

test("pide al menos una dirección", async () => {
  mockBackend({ settings });
  renderApp("/ajustes/servicios/bazarr");
  const bazarr = await screen.findByRole("region", { name: "Bazarr" });
  await userEvent.click(within(bazarr).getByRole("button", { name: "Probar conexión" }));
  expect(await within(bazarr).findByText("Indica al menos una dirección.")).toBeInTheDocument();
});

test("importa la configuración desde un archivo JSON", async () => {
  const save = vi.fn();
  let current = settings;
  mockBackend({
    commands: {
      save_service: (a: any) => {
        save(a);
        current = { ...current, [a.service]: view({ local: a.config.localUrl }) };
      },
      get_settings: () => current,
    },
  });
  renderApp("/ajustes");
  await screen.findByRole("region", { name: "Radarr" });
  const file = new File([JSON.stringify({ services: { sonarr: { localUrl: "http://h:8989", apiKey: "abc" } } })], "dasharr-config.json", {
    type: "application/json",
  });
  await userEvent.upload(screen.getByLabelText("Importar desde archivo"), file);
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      service: "sonarr",
      config: { localUrl: "http://h:8989", externalUrl: null, enabled: true },
      secrets: { apiKey: "abc", username: undefined, password: undefined, proxyUsername: undefined, proxyPassword: undefined },
    }),
  );
  await userEvent.click(within(screen.getByRole("navigation", { name: "Servicio" })).getByRole("link", { name: "Sonarr" }));
  const sonarr = await screen.findByRole("region", { name: "Sonarr" });
  expect(await within(sonarr).findByDisplayValue("http://h:8989")).toBeInTheDocument();
});

test("separa los ajustes en pestañas", async () => {
  mockBackend({ settings });
  renderApp("/ajustes");
  await screen.findByRole("region", { name: "Radarr" });
  const tabs = screen.getByRole("navigation", { name: "Secciones de ajustes" });
  await userEvent.click(within(tabs).getByRole("link", { name: "Aspecto" }));
  expect(await screen.findByText("Tema")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Radarr" })).not.toBeInTheDocument();
  await userEvent.click(within(tabs).getByRole("link", { name: "Notificaciones" }));
  expect(screen.getByRole("switch", { name: "Avisar cuando termine una descarga" })).toBeInTheDocument();
  await userEvent.click(within(tabs).getByRole("link", { name: "Servicios" }));
  expect(await screen.findByRole("region", { name: "Radarr" })).toBeInTheDocument();
});

test("Servicios se divide en una subpestaña por servicio y solo muestra el formulario elegido", async () => {
  mockBackend({ settings });
  renderApp("/ajustes/servicios");
  const services = await screen.findByRole("navigation", { name: "Servicio" });
  expect(within(services).getAllByRole("link").map((l) => l.textContent)).toEqual([
    "Radarr",
    "Sonarr",
    "Prowlarr",
    "Bazarr",
    "qBittorrent",
    "Tracearr",
    "Plex",
    "Seerr",
    "Beszel",
    "aMule",
  ]);
  expect(await screen.findByRole("region", { name: "Radarr" })).toBeInTheDocument();
  for (const other of ["Sonarr", "Prowlarr", "Bazarr", "qBittorrent", "Tracearr", "Plex", "Seerr", "Beszel", "aMule"])
    expect(screen.queryByRole("region", { name: other })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Importar desde archivo" })).toBeInTheDocument();
  await userEvent.click(within(services).getByRole("link", { name: "Bazarr" }));
  expect(await screen.findByRole("region", { name: "Bazarr" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Radarr" })).not.toBeInTheDocument();
  expect(within(services).getByRole("link", { name: "Bazarr" })).toHaveAttribute("aria-current", "page");
  // Bazarr no tiene menús de gestión; Radarr sí (y Sonarr, sin configurar, no los enseña).
  expect(screen.queryByRole("navigation", { name: /^Secciones de Bazarr/ })).not.toBeInTheDocument();
  await userEvent.click(within(services).getByRole("link", { name: "Sonarr" }));
  expect(await screen.findByRole("region", { name: "Sonarr" })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Secciones de Sonarr" })).not.toBeInTheDocument();
});

test("la gestión de un servicio sin configurar vuelve a su conexión", async () => {
  mockBackend({ settings });
  renderApp("/ajustes/servicios/sonarr/etiquetas");
  expect(await screen.findByRole("region", { name: "Sonarr" })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Secciones de Sonarr" })).not.toBeInTheDocument();
});

test("buscar actualizaciones avisa si ya está al día", async () => {
  mockBackend({ commands: { check_update: () => null } });
  renderApp("/ajustes/sistema");
  await userEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));
  expect(await screen.findByText("Tienes la última versión")).toBeInTheDocument();
});

const update = {
  version: "0.2.0",
  notes: "### Añadido\n- Algo nuevo",
  installerUrl: "https://github.com/Vitorsinc/Dasharr/releases/download/v0.2.0/Dasharr_0.2.0_x64-setup.exe",
  checksumUrl: null,
};

test("buscar actualizaciones muestra la versión nueva, sus novedades y la instala con un clic", async () => {
  resetUpdateState();
  const mock = mockBackend({ commands: { check_update: () => update, install_update: () => new Promise(() => {}) } });
  renderApp("/ajustes/sistema");
  await userEvent.click(await screen.findByRole("button", { name: "Buscar actualizaciones" }));
  expect(await screen.findByText("Nueva versión disponible: v0.2.0")).toBeInTheDocument();
  expect(screen.getByText("Novedades")).toBeInTheDocument();
  // El menú lateral también avisa.
  expect(screen.getByRole("link", { name: "Actualizar a v0.2.0" })).toHaveAttribute("href", "/ajustes/sistema");
  await userEvent.click(screen.getByRole("button", { name: "Instalar ahora" }));
  expect(mock).toHaveBeenCalledWith("install_update", { installerUrl: update.installerUrl, checksumUrl: null });
  resetUpdateState();
});

test("la instalación automática se puede desactivar", async () => {
  resetUpdateState();
  mockBackend();
  renderApp("/ajustes/sistema");
  const toggle = await screen.findByRole("switch", { name: "Instalar las actualizaciones automáticamente" });
  expect(toggle).toHaveAttribute("aria-checked", "true");
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(getPrefs().autoUpdate).toBe(false);
  setPrefs({ autoUpdate: true });
});

function arrMeta() {
  return (req: { path: string }) => {
    if (req.path === "/api/v3/rootfolder") return [{ id: 1, path: "/tv" }, { id: 2, path: "/anime" }];
    if (req.path === "/api/v3/qualityprofile") return [{ id: 1, name: "HD" }, { id: 2, name: "Anime" }];
    return [];
  };
}

test("series y anime tienen cada uno su bloque y guardan sus propios valores por defecto", async () => {
  mockBackend({ api: { sonarr: arrMeta(), radarr: arrMeta() } });
  renderApp("/ajustes/contenido");
  const series = await screen.findByRole("region", { name: "Valores por defecto de Series" });
  const anime = screen.getByRole("region", { name: "Valores por defecto de Anime" });
  expect(within(series).getByRole("heading", { name: "Series" })).toBeInTheDocument();
  expect(within(anime).getByRole("heading", { name: "Anime" })).toBeInTheDocument();
  // Sin nada guardado: todos los episodios y búsqueda automática.
  expect(within(anime).getByLabelText("Monitorizar Anime")).toHaveValue("all");
  expect(within(anime).getByRole("tab", { name: "Búsqueda automática" })).toHaveAttribute("aria-selected", "true");

  await userEvent.selectOptions(within(anime).getByLabelText("Monitorizar Anime"), "latestSeason");
  await userEvent.click(within(anime).getByRole("tab", { name: "Búsqueda manual" }));
  await userEvent.selectOptions(within(series).getByLabelText("Perfil de calidad Series"), "1");
  await userEvent.click(within(series).getByRole("tab", { name: "No buscar" }));

  const { seriesDefaults } = getPrefs();
  expect(seriesDefaults.anime).toMatchObject({ rootFolderPath: "/anime", qualityProfileId: 2, monitor: "latestSeason", searchMode: "manual" });
  expect(seriesDefaults.series).toMatchObject({ rootFolderPath: "/tv", qualityProfileId: 1, monitor: "all", searchMode: "none" });
  setPrefs({ seriesDefaults: {}, movieDefaults: {} });
});

test("películas guarda la disponibilidad mínima y la búsqueda al añadir", async () => {
  mockBackend({ api: { sonarr: arrMeta(), radarr: arrMeta() } });
  renderApp("/ajustes/contenido");
  const movies = await screen.findByRole("region", { name: "Valores por defecto de Películas" });
  expect(within(movies).getByLabelText("Disponibilidad mínima Películas")).toHaveValue("released");
  await userEvent.selectOptions(within(movies).getByLabelText("Disponibilidad mínima Películas"), "inCinemas");
  await userEvent.click(within(movies).getByRole("tab", { name: "No buscar" }));
  expect(getPrefs().movieDefaults).toMatchObject({ minimumAvailability: "inCinemas", searchMode: "none" });
  setPrefs({ seriesDefaults: {}, movieDefaults: {} });
});
