import { useMemo, useState } from "react";
import { Check, Save } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { ErrorPanel } from "@/components/ErrorPanel";
import { Loading, Spinner } from "@/components/ui";
import { editableSeasons, userName, type MediaRequest, type RequestEdit, type TvDetails } from "@/api/seerr";
import { useSeerrEditRequest, useSeerrMedia } from "@/hooks/useSeerr";
import { t } from "@/i18n/es";
import { cn } from "@/lib/cn";
import { formatAge } from "@/lib/format";
import { ServerFields, useServerChoice } from "./ServerOptions";

/**
 * Edita una solicitud pendiente antes de aprobarla: temporadas (series), servidor, perfil de calidad,
 * carpeta, y perfil de idioma y etiquetas si el servidor los tiene. «Guardar» solo guarda; «Guardar y aprobar» la aprueba después.
 */
export function EditRequestDialog({ request, title, open, onClose }: { request: MediaRequest; title: string; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={t.seerr.editTitle(title)} wide>
      {open && <Loader request={request} title={title} onDone={onClose} />}
    </Dialog>
  );
}

function Loader({ request, title, onDone }: { request: MediaRequest; title: string; onDone: () => void }) {
  const isTv = request.type === "tv";
  // Las temporadas salen de la ficha de la serie; las películas no la necesitan.
  const details = useSeerrMedia("tv", isTv ? request.media?.tmdbId : undefined);
  if (isTv) {
    if (details.isLoading) return <Loading />;
    if (details.isError || !details.data) return <ErrorPanel service="seerr" error={details.error} onRetry={() => details.refetch()} compact />;
  }
  return <Form request={request} title={title} tv={isTv ? (details.data as TvDetails) : null} onDone={onDone} />;
}

function Form({ request, title, tv, onDone }: { request: MediaRequest; title: string; tv: TvDetails | null; onDone: () => void }) {
  const edit = useSeerrEditRequest();
  const choice = useServerChoice(request.type, request.is4k, { initial: request });
  const { server, profileId, rootFolder, languageProfileId, tags, details } = choice;

  const seasons = useMemo(() => (tv ? editableSeasons(tv, request) : []), [tv, request]);
  const [picked, setPicked] = useState<Set<number>>(() => new Set((request.seasons ?? []).map((s) => s.seasonNumber)));
  const selectable = seasons.filter((s) => s.state === "mine" || s.state === "free").map((s) => s.season.seasonNumber);
  const nothingPicked = !!tv && picked.size === 0;

  function body(): RequestEdit {
    const languages = details.data?.languageProfiles ?? [];
    return {
      mediaType: request.type,
      is4k: request.is4k,
      seasons: tv ? [...picked].sort((a, b) => a - b) : undefined,
      // Seerr sustituye lo que llegue, así que se manda siempre el servidor completo.
      serverId: server?.id,
      profileId: server ? (profileId ?? server.activeProfileId) : undefined,
      rootFolder: server ? (rootFolder ?? server.activeDirectory) : undefined,
      languageProfileId: server && languages.length > 0 ? (languageProfileId ?? server.activeLanguageProfileId) : undefined,
      tags,
    };
  }

  function submit(approve: boolean) {
    edit.mutate({ id: request.id, edit: body(), approve, title }, { onSuccess: onDone });
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">{t.seerr.requestedBy(userName(request.requestedBy), formatAge(request.createdAt))}</p>

      {tv && (
        <fieldset className="flex flex-col gap-1">
          <legend className="label">{t.seerr.seasonsLabel}</legend>
          <label className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-surface-2">
            <input
              type="checkbox"
              className="h-4 w-4"
              disabled={selectable.length === 0}
              checked={selectable.length > 0 && picked.size === selectable.length}
              ref={(el) => {
                if (el) el.indeterminate = picked.size > 0 && picked.size < selectable.length;
              }}
              onChange={(e) => setPicked(new Set(e.target.checked ? selectable : []))}
            />
            {t.seerr.allSeasons}
          </label>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {seasons.map(({ season, state }) => {
              const free = state === "mine" || state === "free";
              return (
                <label key={season.seasonNumber} className={cn("flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm", free ? "hover:bg-surface-2" : "text-muted")}>
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    disabled={!free}
                    checked={free ? picked.has(season.seasonNumber) : true}
                    onChange={(e) =>
                      setPicked((p) => {
                        const n = new Set(p);
                        if (e.target.checked) n.add(season.seasonNumber);
                        else n.delete(season.seasonNumber);
                        return n;
                      })
                    }
                  />
                  <span className="flex-1">{t.seerr.seasonLabel(season.seasonNumber, season.episodeCount)}</span>
                  {state !== "mine" && state !== "free" && (
                    <span className={cn("chip", state === "requested" ? "bg-warning/15 text-warning" : "bg-success/15 text-success")}>
                      {t.seerr.seasonState[state]}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <ServerFields choice={choice} extras />
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        {nothingPicked && <span className="mr-auto text-sm text-muted">{t.seerr.pickSeason}</span>}
        <button className="btn-ghost" onClick={onDone}>
          {t.common.cancel}
        </button>
        <button className="btn-outline" disabled={edit.isPending || nothingPicked} onClick={() => submit(false)}>
          <Save className="h-4 w-4" aria-hidden />
          {t.seerr.save}
        </button>
        <button className="btn-primary" disabled={edit.isPending || nothingPicked} onClick={() => submit(true)}>
          {edit.isPending ? <Spinner className="h-4 w-4 text-accent-fg" /> : <Check className="h-4 w-4" aria-hidden />}
          {t.seerr.saveApprove}
        </button>
      </div>
    </div>
  );
}
