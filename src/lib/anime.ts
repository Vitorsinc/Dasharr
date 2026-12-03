import type { RootFolder, QualityProfile } from "@/api/arr";
import type { MinimumAvailability } from "@/api/radarr";
import type { MonitorOption, Series, SeriesType } from "@/api/sonarr";
import { ADD_DEFAULTS, type LibraryDefaults, type SearchOnAdd } from "@/hooks/usePrefs";
import { t } from "@/i18n/es";

export type SeriesKind = "series" | "anime";

/** Cadenas japonesas y plataformas que emiten casi solo anime. */
const ANIME_NETWORKS = [
  "tokyo mx",
  "tv tokyo",
  "at-x",
  "bs11",
  "mbs",
  "fuji tv",
  "tbs",
  "nippon tv",
  "tv asahi",
  "abc tv (japan)",
  "nhk",
  "crunchyroll",
  "funimation",
  "animax",
];

type LookupMeta = Pick<Series, "genres" | "network" | "seriesType" | "originalLanguage">;

/**
 * Adivina si un resultado de búsqueda es anime con los datos que da Sonarr:
 * el género "Anime" de TVDB, o animación japonesa (idioma original o cadena).
 */
export function looksLikeAnime(s: LookupMeta): boolean {
  if (s.seriesType === "anime") return true;
  const genres = (s.genres ?? []).map((g) => g.toLowerCase());
  if (genres.includes("anime")) return true;
  if (!genres.includes("animation")) return false;
  if (s.originalLanguage?.name?.toLowerCase() === "japanese") return true;
  const network = s.network?.toLowerCase() ?? "";
  return ANIME_NETWORKS.some((n) => network === n || network.startsWith(`${n} `));
}

export const seriesTypeLabel: Record<SeriesType, string> = {
  standard: t.library.typeStandard,
  anime: t.library.typeAnime,
  daily: t.library.typeDaily,
};

export const isAnime = (s: Pick<Series, "seriesType">) => s.seriesType === "anime";
export const kindOf = (s: Pick<Series, "seriesType">): SeriesKind => (isAnime(s) ? "anime" : "series");
export const typeForKind = (k: SeriesKind): SeriesType => (k === "anime" ? "anime" : "standard");

const mentionsAnime = (s: string) => /anime/i.test(s);

/**
 * Carpeta y perfil por defecto para series o anime: lo elegido en Ajustes si sigue existiendo;
 * si no, para anime lo que se llame "anime" y para series lo primero que no.
 */
export function defaultsFor(kind: SeriesKind, roots: RootFolder[], profiles: QualityProfile[], saved?: LibraryDefaults) {
  const want = (name: string) => (kind === "anime" ? mentionsAnime(name) : !mentionsAnime(name));
  const root = roots.find((r) => r.path === saved?.rootFolderPath) ?? roots.find((r) => want(r.path)) ?? roots[0];
  const profile = profiles.find((p) => p.id === saved?.qualityProfileId) ?? profiles.find((p) => want(p.name)) ?? profiles[0];
  return {
    rootFolderPath: root?.path,
    qualityProfileId: profile?.id,
    searchMode: pick(SEARCH_MODES, saved?.searchMode, ADD_DEFAULTS.searchMode),
    monitor: pick(MONITOR_OPTIONS, saved?.monitor, ADD_DEFAULTS.monitor),
  };
}

/**
 * Carpeta, perfil, disponibilidad mínima y búsqueda de Radarr para añadir películas:
 * lo guardado en Ajustes o, si no está, el primero disponible y los valores de siempre.
 */
export function movieDefaultsFor(roots: RootFolder[], profiles: QualityProfile[], saved?: LibraryDefaults) {
  const rs = Array.isArray(roots) ? roots : [];
  const ps = Array.isArray(profiles) ? profiles : [];
  const root = rs.find((r) => r.path === saved?.rootFolderPath) ?? rs[0];
  const profile = ps.find((p) => p.id === saved?.qualityProfileId) ?? ps[0];
  return {
    rootFolderPath: root?.path,
    qualityProfileId: profile?.id,
    searchMode: pick(SEARCH_MODES, saved?.searchMode, ADD_DEFAULTS.searchMode),
    minimumAvailability: pick(AVAILABILITIES, saved?.minimumAvailability, ADD_DEFAULTS.minimumAvailability),
  };
}

export const SEARCH_MODES: readonly SearchOnAdd[] = ["none", "auto", "manual"];
export const MONITOR_OPTIONS: readonly MonitorOption[] = ["all", "future", "latestSeason"];
export const AVAILABILITIES: readonly MinimumAvailability[] = ["announced", "inCinemas", "released"];

/** Un valor guardado solo vale si es uno de los conocidos (las preferencias pueden venir de una versión anterior o estar dañadas). */
function pick<T extends string>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}
