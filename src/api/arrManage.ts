import { apiRequest } from "@/lib/tauri";
import { waitForCommand, type ArrService, type CommandStatus, type QualityProfile, type RootFolder } from "./arr";

export interface Tag {
  id: number;
  label: string;
}

/** `GET /tag/detail`: en qué se usa cada etiqueta. Radarr trae `movieIds`; Sonarr, `seriesIds`. */
export interface TagDetail extends Tag {
  movieIds?: number[];
  seriesIds?: number[];
  delayProfileIds?: number[];
  importListIds?: number[];
  notificationIds?: number[];
  indexerIds?: number[];
  downloadClientIds?: number[];
  restrictionIds?: number[];
  /** Radarr 5+ y Sonarr 4 llaman así a las antiguas restricciones. */
  releaseProfileIds?: number[];
  autoTagIds?: number[];
}

export interface QualityDefinition {
  id: number;
  name: string;
  source?: string;
  resolution?: number;
}

/** Elemento del perfil: una calidad suelta (`quality`) o un grupo (`id`, `name`, `items`). */
export interface ProfileItem {
  id?: number;
  name?: string;
  quality?: QualityDefinition;
  items: ProfileItem[];
  allowed: boolean;
}

export interface FormatItem {
  format: number;
  name: string;
  score: number;
}

/**
 * Perfil de calidad completo. `items` va de peor a mejor calidad (como lo guarda el *arr; su web lo
 * enseña al revés). `cutoff` es el id de la calidad o del grupo hasta el que se mejora.
 */
export interface QualityProfileFull extends QualityProfile {
  upgradeAllowed: boolean;
  cutoff: number;
  items: ProfileItem[];
  minFormatScore: number;
  cutoffFormatScore: number;
  minUpgradeFormatScore?: number;
  formatItems: FormatItem[];
  [extra: string]: unknown;
}

export interface CustomFormatSpec {
  id?: number;
  name: string;
  implementation: string;
  implementationName?: string;
  negate: boolean;
  required: boolean;
  fields: { name: string; value: unknown }[];
}

export interface CustomFormat {
  id: number;
  name: string;
  includeCustomFormatWhenRenaming?: boolean;
  specifications: CustomFormatSpec[];
}

export interface RootFolderFull extends RootFolder {
  accessible?: boolean;
  unmappedFolders?: { name: string; path: string }[];
}

export interface DelayProfile {
  id: number;
  enableUsenet: boolean;
  enableTorrent: boolean;
  preferredProtocol: "usenet" | "torrent";
  /** Minutos. */
  usenetDelay: number;
  torrentDelay: number;
  bypassIfHighestQuality: boolean;
  bypassIfAboveCustomFormatScore?: boolean;
  minimumCustomFormatScore?: number;
  order: number;
  tags: number[];
}

/** Lista de importación (Trakt, TMDb, Plex watchlist…). El resto de campos se devuelve tal cual al guardar. */
export interface ImportList {
  id: number;
  name: string;
  implementation?: string;
  implementationName?: string;
  listType?: string;
  /** Radarr: si la lista está activa. */
  enabled?: boolean;
  /** Radarr: si añade sola lo que encuentra. */
  enableAuto?: boolean;
  /** Sonarr: si la lista está activa (añade sola lo que encuentra). */
  enableAutomaticAdd?: boolean;
  [extra: string]: unknown;
}

/** Elemento que las listas no deben volver a añadir. Radarr: `tmdbId`, `movieTitle`; Sonarr: `tvdbId`, `title`. */
export interface ImportExclusion {
  id: number;
  tmdbId?: number;
  movieTitle?: string;
  movieYear?: number;
  tvdbId?: number;
  title?: string;
}

/** Campo que activa o desactiva una lista: Radarr usa `enabled`; Sonarr, `enableAutomaticAdd`. */
export function importListEnabledKey(service: ArrService): "enabled" | "enableAutomaticAdd" {
  return service === "radarr" ? "enabled" : "enableAutomaticAdd";
}

export function isImportListEnabled(service: ArrService, list: ImportList): boolean {
  return !!list[importListEnabledKey(service)];
}

/** Las exclusiones están en `/exclusions` en Radarr y en `/importlistexclusion` en Sonarr. */
export function exclusionsPath(service: ArrService) {
  return service === "radarr" ? "/api/v3/exclusions" : "/api/v3/importlistexclusion";
}

export function exclusionLabel(e: ImportExclusion): string {
  const title = e.movieTitle ?? e.title ?? "?";
  return e.movieYear ? `${title} (${e.movieYear})` : title;
}

/** El perfil de retraso por defecto (sin etiquetas, el último) no se puede borrar ni etiquetar. */
export const DEFAULT_DELAY_PROFILE_ID = 1;

/**
 * Tarea programada (`GET /system/task`, igual en Radarr y Sonarr). Las fechas van en UTC; una tarea que
 * nunca se ha ejecutado trae `0001-01-01`. `lastDuration` es un TimeSpan de .NET ("00:00:01.2345678").
 */
export interface ScheduledTask {
  id: number;
  /** Nombre en inglés con espacios ("Rss Sync"). */
  name: string;
  /** Nombre del comando ("RssSync"): el que se manda a `POST /command` para ejecutarla ya. */
  taskName: string;
  /** Minutos entre ejecuciones; 0 si no se repite sola. */
  interval: number;
  lastExecution?: string;
  lastStartTime?: string;
  nextExecution?: string;
  lastDuration?: string;
}

/** Fecha de una tarea, o null si nunca se ha ejecutado (el *arr manda el año 1 en lugar de null). */
export function taskDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 ? null : d;
}

/** Segundos de un TimeSpan de .NET (`[-][d.]hh:mm:ss[.fffffff]`), o null si no se entiende. */
export function parseTimeSpan(s: string | null | undefined): number | null {
  const m = /^(-)?(?:(\d+)\.)?(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec((s ?? "").trim());
  if (!m) return null;
  const secs = Number(m[2] ?? 0) * 86400 + Number(m[3]) * 3600 + Number(m[4]) * 60 + Number(m[5]) + (m[6] ? Number(`0.${m[6]}`) : 0);
  return m[1] ? -secs : secs;
}

/**
 * Ejecuta ya una tarea programada con el comando del mismo nombre (`POST /command { name }`) y espera a
 * que termine. Devuelve el estado final del comando; quien llama decide si fue bien (`commandSucceeded`).
 */
export async function runScheduledTask(service: ArrService, taskName: string): Promise<CommandStatus> {
  const started = await apiRequest<CommandStatus>(service, { method: "POST", path: "/api/v3/command", json: { name: taskName } });
  return waitForCommand(service, started.id, { intervalMs: 1500 });
}

/**
 * Perfil de release de Sonarr 4 (`/releaseprofile`). Lo que se escribe aquí se guarda; el resto de campos
 * (`airDateRestriction`, `excludedTags`…) se devuelve tal cual al guardar.
 */
export interface ReleaseProfileFields {
  name: string;
  enabled: boolean;
  /** Términos que debe contener la release (texto o regex entre barras: `/\bv2\b/i`). */
  required: string[];
  /** Términos que no debe contener. */
  ignored: string[];
  /** 0 = todos los indexadores. */
  indexerId: number;
  tags: number[];
  excludedTags?: number[];
  airDateRestriction?: boolean;
  airDateGracePeriod?: number;
  allowSeasonPackWithoutAllEpisodesAired?: boolean;
}

export interface ReleaseProfile extends ReleaseProfileFields {
  id: number;
  [extra: string]: unknown;
}

/** Un perfil sin guardar todavía (sin `id`). */
export type ReleaseProfileDraft = ReleaseProfileFields & { [extra: string]: unknown };

/**
 * Términos de un perfil. Sonarr 4 manda una lista; Sonarr 3 (y la API por compatibilidad) un texto con
 * los términos separados por comas.
 */
export function normalizeTerms(v: unknown): string[] {
  const parts = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return parts.map((x) => String(x).trim()).filter(Boolean);
}

/** Un término por línea (así se pueden escribir regex con comas, como `/a{1,3}/`). */
export const termsToText = (terms: string[]) => terms.join("\n");
export const textToTerms = (text: string) => normalizeTerms(text.split(/\r?\n/));

/** Perfil tal como llega de la API (`required`/`ignored` pueden venir como texto) con los campos que usa Dasharr ya normalizados. */
export function normalizeReleaseProfile(p: { id: number; [k: string]: unknown }): ReleaseProfile {
  return {
    ...p,
    id: p.id,
    name: typeof p.name === "string" ? p.name : "",
    enabled: !!p.enabled,
    required: normalizeTerms(p.required),
    ignored: normalizeTerms(p.ignored),
    indexerId: typeof p.indexerId === "number" ? p.indexerId : 0,
    tags: Array.isArray(p.tags) ? (p.tags as number[]) : [],
  };
}

export interface ArrIndexer {
  id: number;
  name: string;
}

/** Ajustes de biblioteca de Radarr/Sonarr (Settings → Profiles, Custom Formats, Media Management, Tags). */
export function arrManage(service: ArrService) {
  const req = apiRequest;
  return {
    getTags: () => req<Tag[]>(service, { path: "/api/v3/tag" }),
    getTagDetails: () => req<TagDetail[]>(service, { path: "/api/v3/tag/detail" }),
    createTag: (label: string) => req<Tag>(service, { method: "POST", path: "/api/v3/tag", json: { label } }),
    updateTag: (tag: Tag) => req<Tag>(service, { method: "PUT", path: `/api/v3/tag/${tag.id}`, json: tag }),
    deleteTag: (id: number) => req<unknown>(service, { method: "DELETE", path: `/api/v3/tag/${id}` }),
    /** Quita la etiqueta de esas películas o series de golpe; el *arr no deja borrar una etiqueta que se esté usando. */
    untagLibrary: (tagId: number, ids: number[]) =>
      service === "radarr"
        ? req<unknown>(service, { method: "PUT", path: "/api/v3/movie/editor", json: { movieIds: ids, tags: [tagId], applyTags: "remove" } })
        : req<unknown>(service, { method: "PUT", path: "/api/v3/series/editor", json: { seriesIds: ids, tags: [tagId], applyTags: "remove" } }),

    getQualityProfiles: () => req<QualityProfileFull[]>(service, { path: "/api/v3/qualityprofile" }),
    /** Plantilla de perfil nuevo con todas las calidades y formatos del *arr. */
    getQualityProfileSchema: () => req<QualityProfileFull>(service, { path: "/api/v3/qualityprofile/schema" }),
    createQualityProfile: (p: QualityProfileFull) =>
      req<QualityProfileFull>(service, { method: "POST", path: "/api/v3/qualityprofile", json: { ...p, id: undefined } }),
    updateQualityProfile: (p: QualityProfileFull) =>
      req<QualityProfileFull>(service, { method: "PUT", path: `/api/v3/qualityprofile/${p.id}`, json: p }),
    deleteQualityProfile: (id: number) => req<unknown>(service, { method: "DELETE", path: `/api/v3/qualityprofile/${id}` }),

    getCustomFormats: () => req<CustomFormat[]>(service, { path: "/api/v3/customformat" }),
    createCustomFormat: (cf: Omit<CustomFormat, "id">) => req<CustomFormat>(service, { method: "POST", path: "/api/v3/customformat", json: cf }),
    updateCustomFormat: (cf: CustomFormat) => req<CustomFormat>(service, { method: "PUT", path: `/api/v3/customformat/${cf.id}`, json: cf }),
    deleteCustomFormat: (id: number) => req<unknown>(service, { method: "DELETE", path: `/api/v3/customformat/${id}` }),

    getRootFolders: () => req<RootFolderFull[]>(service, { path: "/api/v3/rootfolder" }),
    addRootFolder: (path: string) => req<RootFolderFull>(service, { method: "POST", path: "/api/v3/rootfolder", json: { path } }),
    deleteRootFolder: (id: number) => req<unknown>(service, { method: "DELETE", path: `/api/v3/rootfolder/${id}` }),

    getImportLists: () => req<ImportList[]>(service, { path: "/api/v3/importlist" }),
    /** Se manda la lista completa tal como llegó, cambiando solo el campo de activación. */
    setImportListEnabled: (list: ImportList, on: boolean) =>
      req<ImportList>(service, {
        method: "PUT",
        path: `/api/v3/importlist/${list.id}`,
        json: { ...list, [importListEnabledKey(service)]: on },
      }),
    deleteImportList: (id: number) => req<unknown>(service, { method: "DELETE", path: `/api/v3/importlist/${id}` }),
    /** Consulta ahora todas las listas activas (comando `ImportListSync`). */
    syncImportLists: () => req<unknown>(service, { method: "POST", path: "/api/v3/command", json: { name: "ImportListSync" } }),
    getExclusions: () => req<ImportExclusion[]>(service, { path: exclusionsPath(service) }),
    deleteExclusion: (id: number) => req<unknown>(service, { method: "DELETE", path: `${exclusionsPath(service)}/${id}` }),

    getDelayProfiles: () => req<DelayProfile[]>(service, { path: "/api/v3/delayprofile" }),
    createDelayProfile: (p: Omit<DelayProfile, "id">) => req<DelayProfile>(service, { method: "POST", path: "/api/v3/delayprofile", json: p }),
    updateDelayProfile: (p: DelayProfile) => req<DelayProfile>(service, { method: "PUT", path: `/api/v3/delayprofile/${p.id}`, json: p }),
    deleteDelayProfile: (id: number) => req<unknown>(service, { method: "DELETE", path: `/api/v3/delayprofile/${id}` }),

    getTasks: () => req<ScheduledTask[]>(service, { path: "/api/v3/system/task" }),
    runTask: (taskName: string) => runScheduledTask(service, taskName),

    /** Solo Sonarr tiene perfiles de release. */
    getReleaseProfiles: async () => {
      const list = await req<{ id: number; [k: string]: unknown }[]>(service, { path: "/api/v3/releaseprofile" });
      return Array.isArray(list) ? list.map(normalizeReleaseProfile) : [];
    },
    createReleaseProfile: (p: ReleaseProfileDraft) => req<ReleaseProfile>(service, { method: "POST", path: "/api/v3/releaseprofile", json: p }),
    updateReleaseProfile: (p: ReleaseProfile) => req<ReleaseProfile>(service, { method: "PUT", path: `/api/v3/releaseprofile/${p.id}`, json: p }),
    deleteReleaseProfile: (id: number) => req<unknown>(service, { method: "DELETE", path: `/api/v3/releaseprofile/${id}` }),
    getIndexers: () => req<ArrIndexer[]>(service, { path: "/api/v3/indexer" }),
  };
}

/**
 * Convierte el JSON de un formato personalizado (exportado de Radarr/Sonarr o de las guías TRaSH) al
 * formato de la API. Las guías ponen `fields` como objeto (`{ "value": "x" }`); la API quiere una lista.
 * Lanza un Error con el motivo si el texto no sirve.
 */
export function parseCustomFormatJson(text: string): Omit<CustomFormat, "id"> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("invalid-json");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("invalid-json");
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== "string" || !o.name.trim()) throw new Error("missing-name");
  if (!Array.isArray(o.specifications)) throw new Error("missing-specs");
  const specifications = o.specifications.map((s): CustomFormatSpec => {
    const spec = (s ?? {}) as Record<string, unknown>;
    if (typeof spec.implementation !== "string") throw new Error("missing-specs");
    const f = spec.fields;
    const fields = Array.isArray(f)
      ? (f as { name: string; value: unknown }[]).map((x) => ({ name: x.name, value: x.value }))
      : f && typeof f === "object"
        ? Object.entries(f as Record<string, unknown>).map(([name, value]) => ({ name, value }))
        : [];
    return {
      name: String(spec.name ?? ""),
      implementation: spec.implementation,
      negate: !!spec.negate,
      required: !!spec.required,
      fields,
    };
  });
  return {
    name: o.name.trim(),
    includeCustomFormatWhenRenaming: !!o.includeCustomFormatWhenRenaming,
    specifications,
  };
}

/** JSON editable de un formato: lo mismo que exporta Radarr/Sonarr, sin ids. */
export function customFormatToJson(cf: Pick<CustomFormat, "name" | "includeCustomFormatWhenRenaming" | "specifications">): string {
  return JSON.stringify(
    {
      name: cf.name,
      includeCustomFormatWhenRenaming: !!cf.includeCustomFormatWhenRenaming,
      specifications: cf.specifications.map((s) => ({
        name: s.name,
        implementation: s.implementation,
        negate: s.negate,
        required: s.required,
        fields: Object.fromEntries(s.fields.map((f) => [f.name, f.value])),
      })),
    },
    null,
    2,
  );
}
