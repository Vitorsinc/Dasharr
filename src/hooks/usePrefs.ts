import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { SeriesKind } from "@/lib/anime";
import type { MinimumAvailability } from "@/api/radarr";
import type { MonitorOption } from "@/api/sonarr";

export type Theme = "dark" | "light" | "system";
/** Búsqueda al añadir: no buscar, búsqueda automática o abrir la búsqueda manual después de añadir. */
export type SearchOnAdd = "none" | "auto" | "manual";
/** Valores por defecto al añadir. Todos opcionales: lo que falta se resuelve con `ADD_DEFAULTS`. */
export interface LibraryDefaults {
  rootFolderPath?: string;
  qualityProfileId?: number;
  /** Qué hacer al añadir (por defecto, búsqueda automática). */
  searchMode?: SearchOnAdd;
  /** Solo películas: disponibilidad mínima (por defecto, estrenada). */
  minimumAvailability?: MinimumAvailability;
  /** Solo series y anime: qué episodios monitorizar (por defecto, todos). */
  monitor?: MonitorOption;
}
/** Lo que se usa cuando en Ajustes no se ha elegido nada. */
export const ADD_DEFAULTS = {
  searchMode: "auto",
  minimumAvailability: "released",
  monitor: "all",
} as const satisfies { searchMode: SearchOnAdd; minimumAvailability: MinimumAvailability; monitor: MonitorOption };
/** Fuentes de notas que se pueden mostrar u ocultar en Ajustes. */
export const RATING_SOURCES = ["filmaffinity", "letterboxd", "imdb", "tmdb", "rottenTomatoes", "metacritic", "trakt", "tvdb"] as const;
export type RatingSource = (typeof RATING_SOURCES)[number];
/** Datos de Beszel que se pueden mostrar u ocultar en la sección Servidor de Inicio. */
export const SERVER_FIELDS = ["cpu", "memory", "disk", "temp", "uptime", "system", "load", "network", "gpu", "swap", "agent", "disks", "sensors"] as const;
export type ServerField = (typeof SERVER_FIELDS)[number];

export interface Prefs {
  theme: Theme;
  notifications: boolean;
  plexNotifications: boolean;
  /** Carpeta y perfil de Sonarr con los que se añaden series y anime. */
  seriesDefaults: Partial<Record<SeriesKind, LibraryDefaults>>;
  /** Carpeta y perfil de Radarr con los que se añaden películas. */
  movieDefaults: LibraryDefaults;
  /** Grupos del menú lateral que el usuario ha plegado. */
  sidebarCollapsed: string[];
  /** Notas que el usuario ha decidido no ver. */
  hiddenRatings: RatingSource[];
  /** País (ISO 3166-1) cuyas fechas de estreno de películas se muestran. */
  releaseCountry: string;
  /** Cómo se ve la semana en el calendario. */
  weekStyle: "agenda" | "posters" | "strip";
  /** Instalar sola la versión nueva al encontrarla (avisando antes unos segundos). */
  autoUpdate: boolean;
  /** Último orden elegido en cada pantalla (clave de pantalla -> valor guardado por `usePersistedSort`). */
  sorts: Record<string, unknown>;
  /** Persona de Tracearr que eres tú (tu usuario de Plex): marca en el catálogo lo que ya has visto. */
  watchUserId: string | null;
  /** Al borrar una película o serie, quitar también sus torrents de qBittorrent (se recuerda la última elección). */
  deleteTorrents: boolean;
  /** Columnas visibles en Descargas (null = las de siempre). */
  downloadColumns: string[] | null;
  /** Datos de Beszel que no se quieren ver en Inicio (los nuevos salen por defecto). */
  hiddenServerFields: ServerField[];
  /** Ya se preguntó al abrir si usar la cuenta de Google (es de cada dispositivo). */
  googlePromptSeen: boolean;
  /** Biblioteca en el móvil: filas con fanart (lista) o pósters (cuadrícula). */
  libraryView: "list" | "grid";
}

const KEY = "dasharr.prefs";
const DEFAULTS: Prefs = {
  theme: "dark",
  notifications: true,
  plexNotifications: true,
  seriesDefaults: {},
  movieDefaults: {},
  sidebarCollapsed: [],
  hiddenRatings: [],
  releaseCountry: "ES",
  weekStyle: "agenda",
  autoUpdate: true,
  sorts: {},
  watchUserId: null,
  deleteTorrents: false,
  downloadColumns: null,
  hiddenServerFields: [],
  googlePromptSeen: false,
  libraryView: "list",
};
const listeners = new Set<() => void>();
let cache: Prefs | null = null;

function read(): Prefs {
  if (cache) return cache;
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    cache = { ...DEFAULTS, ...stored };
    // Un valor corrupto no debe romper las pantallas que leen el orden.
    if (!cache!.sorts || typeof cache!.sorts !== "object" || Array.isArray(cache!.sorts)) cache!.sorts = {};
  } catch {
    cache = DEFAULTS;
  }
  return cache!;
}

export function setPrefs(patch: Partial<Prefs>) {
  cache = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* sin almacenamiento: se mantiene en memoria */
  }
  listeners.forEach((l) => l());
}

/** Avisa de cada cambio de preferencias (para subirlas a Google). */
export function subscribePrefs(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function getPrefs(): Prefs {
  return read();
}

export function usePrefs(): [Prefs, (patch: Partial<Prefs>) => void] {
  const prefs = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    read,
  );
  return [prefs, useCallback(setPrefs, [])];
}

/** Aplica el tema elegido a <html>. */
export function useApplyTheme() {
  const [{ theme }] = usePrefs();
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, [theme]);
}
