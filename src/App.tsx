import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { t } from "@/i18n/es";
import { errorMessage } from "@/lib/errors";
import { reportError } from "@/lib/errorLog";
import { isApiError, SERVICE_KINDS, type ServiceKind } from "@/lib/types";
import { createMemoryRouter, createBrowserRouter, Navigate, RouterProvider, useParams, type RouteObject } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { RouteError } from "@/components/RouteError";
import HomePage from "@/pages/Home";
import MoviesPage from "@/pages/Movies";
import CollectionsPage from "@/pages/Collections";
import SeriesPage from "@/pages/Series";
import DownloadsPage from "@/pages/Downloads";
import DuplicatesPage from "@/pages/Duplicates";
import SearchPage from "@/pages/Search";
import SubtitlesPage from "@/pages/Subtitles";
import SubtitleProvidersPage from "@/pages/SubtitleProviders";
import CalendarPage from "@/pages/Calendar";
import SettingsPage from "@/pages/Settings";
import HistoryPage from "@/pages/History";
import PlexPage from "@/pages/Plex";
import TrackersPage from "@/pages/Trackers";
import IndexersPage from "@/pages/Indexers";
import ActivityPage from "@/pages/Activity";
import RequestsPage from "@/pages/Requests";
import DiscoverPage from "@/pages/Discover";
import ServerPage from "@/pages/Server";
import { manageTabs } from "@/pages/Manage";
import { SERVICES_SETTINGS_PATH, serviceSettingsPath } from "@/lib/settingsPaths";

/** Compatibilidad con los enlaces antiguos /gestion/:service/:tab (por defecto, perfiles). */
function ManageRedirect() {
  const { service, tab = manageTabs[0].id } = useParams();
  const to = service === "radarr" || service === "sonarr" ? serviceSettingsPath(service, tab) : SERVICES_SETTINGS_PATH;
  return <Navigate to={to} replace />;
}

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { path: "/", element: <HomePage /> },
          { path: "/peliculas", element: <MoviesPage /> },
          { path: "/colecciones", element: <CollectionsPage /> },
          { path: "/series", element: <SeriesPage key="series" kind="series" /> },
          { path: "/anime", element: <SeriesPage key="anime" kind="anime" /> },
          { path: "/descargas", element: <DownloadsPage /> },
          { path: "/amule", element: <DownloadsPage key="amule" service="amule" /> },
          { path: "/duplicados", element: <DuplicatesPage /> },
          { path: "/buscar", element: <SearchPage /> },
          { path: "/subtitulos", element: <SubtitlesPage /> },
          { path: "/proveedores", element: <SubtitleProvidersPage /> },
          { path: "/calendario", element: <CalendarPage /> },
          { path: "/historial", element: <HistoryPage /> },
          { path: "/plex", element: <PlexPage /> },
          { path: "/trackers", element: <TrackersPage /> },
          { path: "/solicitudes/:tab?", element: <RequestsPage /> },
          { path: "/descubrir", element: <DiscoverPage /> },
          { path: "/servidor/:tab?", element: <ServerPage /> },
          { path: "/indexadores/:tab?", element: <IndexersPage /> },
          { path: "/actividad/radarr/:tab?", element: <ActivityPage key="radarr" service="radarr" /> },
          { path: "/actividad/sonarr/:tab?", element: <ActivityPage key="sonarr" service="sonarr" /> },
          // La gestión de Radarr/Sonarr vivía en /gestion; ahora está en Ajustes → Servicios.
          { path: "/gestion/:service?/:tab?", element: <ManageRedirect /> },
          { path: "/registro", element: <Navigate to="/ajustes/registro" replace /> },
          { path: "/ajustes/servicios/:service?/:section?", element: <SettingsPage /> },
          { path: "/ajustes/:tab?", element: <SettingsPage /> },
        ],
      },
    ],
  },
];

/**
 * Una consulta a un servicio que falla (tras su reintento) va a la campanita. Las de servicios sin configurar no
 * son un error, y las de extras como notas de Letterboxd o FilmAffinity fallan a menudo sin que importe.
 */
function reportQueryError(e: unknown, query: { queryKey: readonly unknown[] }) {
  const service = query.queryKey[0];
  if (!SERVICE_KINDS.includes(service as ServiceKind)) return;
  if (isApiError(e) && e.kind === "NotConfigured") return;
  reportError(errorMessage(e, service as ServiceKind), t.services[service as ServiceKind]);
}

export function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: reportQueryError }),
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 5_000 } },
  });
}

export default function App({ client, initialPath }: { client?: QueryClient; initialPath?: string }) {
  const router =
    typeof window !== "undefined" && !import.meta.env.VITEST
      ? createBrowserRouter(routes)
      : createMemoryRouter(routes, { initialEntries: [initialPath ?? "/"] });
  return (
    <QueryClientProvider client={client ?? makeQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
