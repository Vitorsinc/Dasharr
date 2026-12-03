import { useCallback, useMemo, useState } from "react";
import type { MediaType } from "@/api/seerr";
import { useSeerrServerDetails, useSeerrServers } from "@/hooks/useSeerr";
import { t } from "@/i18n/es";
import { cn } from "@/lib/cn";

/** Opciones de servidor ya elegidas (al editar una solicitud) para rellenar el formulario. */
export interface ServerChoiceInitial {
  serverId?: number | null;
  profileId?: number | null;
  rootFolder?: string | null;
  languageProfileId?: number | null;
  tags?: number[] | null;
}

/**
 * Servidor, perfil de calidad, carpeta (y, al editar, perfil de idioma y etiquetas) de Radarr/Sonarr vía Seerr.
 * Por defecto vale lo de Seerr; solo cambia lo que se toque. Lo comparten el diálogo de pedir y el de editar.
 */
export function useServerChoice(type: MediaType, is4k: boolean, o: { enabled?: boolean; initial?: ServerChoiceInitial } = {}) {
  const { enabled = true, initial } = o;
  const servers = useSeerrServers(type);
  const candidates = useMemo(() => (servers.data ?? []).filter((s) => s.is4k === is4k), [servers.data, is4k]);
  const defaultServer = candidates.find((s) => s.isDefault) ?? candidates[0];
  const [serverId, setServerId] = useState<number | undefined>(initial?.serverId ?? undefined);
  const [profileId, setProfileId] = useState<number | undefined>(initial?.profileId ?? undefined);
  const [rootFolder, setRootFolder] = useState<string | undefined>(initial?.rootFolder ?? undefined);
  const [languageProfileId, setLanguageProfileId] = useState<number | undefined>(initial?.languageProfileId ?? undefined);
  const [tags, setTags] = useState<number[] | undefined>(initial?.tags ?? undefined);
  const server = candidates.find((s) => s.id === serverId) ?? defaultServer;
  const details = useSeerrServerDetails(type, enabled ? server?.id : undefined);

  /** Vuelve a lo que diga Seerr por defecto (al cambiar de 4K). */
  const reset = useCallback(() => {
    setServerId(undefined);
    setProfileId(undefined);
    setRootFolder(undefined);
    setLanguageProfileId(undefined);
    setTags(undefined);
  }, []);
  /** Otro servidor: su perfil, carpeta, idioma y etiquetas ya no valen. */
  const pickServer = useCallback((id: number) => {
    setServerId(id);
    setProfileId(undefined);
    setRootFolder(undefined);
    setLanguageProfileId(undefined);
    setTags([]);
  }, []);

  return {
    candidates,
    server,
    details,
    serverId,
    profileId,
    rootFolder,
    languageProfileId,
    tags,
    setProfileId,
    setRootFolder,
    setLanguageProfileId,
    setTags,
    pickServer,
    reset,
  };
}

export type ServerChoice = ReturnType<typeof useServerChoice>;

/**
 * Los desplegables (se colocan dentro de una cuadrícula del formulario). Con `extras` salen también
 * el perfil de idioma (solo Sonarr v3) y las etiquetas, si el servidor las tiene.
 */
export function ServerFields({ choice, extras }: { choice: ServerChoice; extras?: boolean }) {
  const { candidates, server, details, profileId, rootFolder, languageProfileId, tags } = choice;
  const languages = details.data?.languageProfiles ?? [];
  const allTags = details.data?.tags ?? [];
  return (
    <>
      {candidates.length > 1 && (
        <label className="block">
          <span className="label">{t.seerr.server}</span>
          <select className="input" value={server?.id ?? ""} onChange={(e) => choice.pickServer(Number(e.target.value))}>
            {candidates.map((s) => (
              <option key={s.id} value={s.id}>
                {s.isDefault ? t.seerr.defaultOption(s.name) : s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block">
        <span className="label">{t.seerr.profile}</span>
        <select
          className="input"
          value={profileId ?? server?.activeProfileId ?? ""}
          onChange={(e) => choice.setProfileId(Number(e.target.value))}
          disabled={!details.data}
        >
          {(details.data?.profiles ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.id === server?.activeProfileId ? t.seerr.defaultOption(p.name) : p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">{t.seerr.rootFolder}</span>
        <select
          className="input"
          value={rootFolder ?? server?.activeDirectory ?? ""}
          onChange={(e) => choice.setRootFolder(e.target.value)}
          disabled={!details.data}
        >
          {(details.data?.rootFolders ?? []).map((f) => (
            <option key={f.id} value={f.path}>
              {f.path === server?.activeDirectory ? t.seerr.defaultOption(f.path) : f.path}
            </option>
          ))}
        </select>
      </label>
      {extras && languages.length > 0 && (
        <label className="block">
          <span className="label">{t.seerr.languageProfile}</span>
          <select
            className="input"
            value={languageProfileId ?? server?.activeLanguageProfileId ?? ""}
            onChange={(e) => choice.setLanguageProfileId(Number(e.target.value))}
          >
            {languages.map((l) => (
              <option key={l.id} value={l.id}>
                {l.id === server?.activeLanguageProfileId ? t.seerr.defaultOption(l.name) : l.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {extras && allTags.length > 0 && (
        <fieldset className="md:col-span-2">
          <legend className="label">{t.seerr.tagsLabel}</legend>
          <div className="flex flex-wrap gap-1.5">
            {allTags.map((tag) => {
              const on = (tags ?? []).includes(tag.id);
              return (
                <label
                  key={tag.id}
                  className={cn("chip cursor-pointer select-none", on ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted hover:text-fg")}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={on}
                    onChange={(e) => choice.setTags(e.target.checked ? [...(tags ?? []), tag.id] : (tags ?? []).filter((x) => x !== tag.id))}
                  />
                  {tag.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </>
  );
}
