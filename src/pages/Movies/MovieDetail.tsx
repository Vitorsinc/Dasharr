import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FileX, FolderSearch, Library, Pencil, RefreshCw, Search, TextCursorInput, Trash2, User } from "lucide-react";
import { PosterMonitorToggle } from "@/components/media/MonitorToggle";
import { toast } from "@/lib/toast";
import { ConfirmDialog, Dialog } from "@/components/Dialog";
import { RenameDialog } from "@/components/media/RenameDialog";
import { ArrRatings } from "@/components/media/ArrRatings";
import { FaInfo } from "@/components/media/FilmAffinity";
import { LbInfo } from "@/components/media/Letterboxd";
import { Poster } from "@/components/media/PosterCard";
import { FactSection } from "@/components/media/DetailFacts";
import { ReleaseSearchDialog } from "@/components/media/ReleaseSearchDialog";
import { ArrHistory } from "@/components/media/ArrHistory";
import { EditMediaDialog } from "@/components/media/EditMediaDialog";
import { MediaTags } from "@/components/media/TagPicker";
import { DeleteMediaDialog } from "@/components/media/DeleteMediaDialog";
import { useRadarrMeta } from "@/hooks/useArr";
import { useMovieReleases } from "@/hooks/useMovieReleases";
import { RELEASE_KINDS } from "@/lib/releases";
import { fanartUrl, posterUrl } from "@/api/arr";
import { movieRefs } from "@/api/tracearr";
import { MovieWatchHistory } from "@/components/watch/WatchHistory";
import { PlexBadge } from "@/components/plex/PlexBadge";
import { MyWatchChip } from "@/components/watch/MyWatch";
import { useMyWatchedMovies } from "@/hooks/useMyWatched";
import { RequestedBy } from "@/components/seerr/RequestedBy";
import { ReportIssueButton } from "@/components/seerr/ReportIssue";
import { movieItem } from "@/api/filmaffinity";
import { radarr, type MinimumAvailability, type Movie } from "@/api/radarr";
import { deleteWithTorrents } from "@/api/mediaTorrents";
import { t } from "@/i18n/es";
import { errorMessage } from "@/lib/errors";
import { formatBytes } from "@/lib/format";

function Info({ label, value }: { label: string; value?: React.ReactNode }) {
  if (value == null || value === "") return null;
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="text-sm">{value}</div>
    </div>
  );
}

const fullDate = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });

/** Estrenos en cines, digital y física, con las fechas del país elegido en Ajustes si hay clave de TMDB. */
function ReleaseInfo({ movie }: { movie: Movie }) {
  const releases = useMovieReleases([movie])(movie);
  return (
    <>
      {RELEASE_KINDS.map((k) => (
        <Info key={k} label={t.premieres.kind[k]} value={releases[k] ? fullDate.format(releases[k]) : undefined} />
      ))}
    </>
  );
}

/** Abrir directamente un diálogo de la ficha (desde el menú contextual), sin la ficha detrás. */
export type MovieIntent = "edit" | "rename" | "delete" | "deleteFile";

export function MovieDetail({ movie, onClose, intent }: { movie: Movie | null; onClose: () => void; intent?: MovieIntent }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(intent === "delete");
  const [manual, setManual] = useState(false);
  const [editing, setEditing] = useState(intent === "edit");
  const [renaming, setRenaming] = useState(intent === "rename");
  const [deletingFile, setDeletingFile] = useState(intent === "deleteFile");
  const [availability, setAvailability] = useState<MinimumAvailability>(
    intent === "edit" ? (movie?.minimumAvailability ?? "released") : "released",
  );
  /** Con `intent` solo está ese diálogo: al cerrarlo se cierra todo. */
  const done = () => intent && onClose();
  const meta = useRadarrMeta();
  const myWatched = useMyWatchedMovies();
  if (!movie) return null;
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
      await qc.invalidateQueries({ queryKey: ["radarr"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const status = movie.hasFile ? t.library.statusDownloaded : movie.monitored ? t.library.statusMissing : t.library.statusUnmonitored;
  return (
    <>
      <Dialog open={!intent} onOpenChange={(o) => !o && onClose()} title={`${movie.title} (${movie.year})`} wide backdrop={fanartUrl("radarr", movie)}>
        <div className="flex flex-col gap-5 md:flex-row md:gap-6">
          <aside className="grid shrink-0 grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-4 md:flex md:w-48 md:flex-col md:gap-5">
            <div className="relative w-full">
              <Poster src={posterUrl("radarr", movie)} title={movie.title} className="w-full" />
              <PosterMonitorToggle
                monitored={movie.monitored}
                state={movie.hasFile ? "downloaded" : movie.monitored ? "missing" : "none"}
                onToggle={() => run(() => radarr.setMonitored(movie, !movie.monitored), movie.monitored ? t.library.unmonitoredLabel : t.library.monitoredLabel)}
              />
            </div>
            <FactSection title={t.detail.ratings}>
              <FaInfo item={movieItem(movie)} list />
              <LbInfo tmdbId={movie.tmdbId} />
              <ArrRatings ratings={movie.ratings} list />
            </FactSection>
            {movie.genres?.length ? (
              <div className="col-span-2 flex flex-wrap gap-1.5">
                {movie.genres.map((g) => (
                  <span key={g} className="chip bg-surface-2 text-muted">
                    {g}
                  </span>
                ))}
              </div>
            ) : null}
          </aside>
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            {movie.overview && <p className="text-sm leading-relaxed text-fg">{movie.overview}</p>}
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <Info label={t.library.status} value={status} />
              <Info label={t.library.quality} value={movie.movieFile?.quality?.quality?.name} />
              <Info label={t.library.size} value={movie.sizeOnDisk ? formatBytes(movie.sizeOnDisk) : undefined} />
              <Info label={t.detail.runtime} value={movie.runtime ? t.library.runtime(movie.runtime) : undefined} />
              <ReleaseInfo movie={movie} />
            </div>
            {movie.movieFile?.relativePath && (
              <div className="flex items-end gap-2">
                <Info label={t.library.file} value={<span className="break-all font-mono text-xs">{movie.movieFile.relativePath}</span>} />
                {movie.movieFile.id != null && (
                  <button
                    className="btn-ghost shrink-0 p-1 text-muted hover:text-danger"
                    title={t.seriesTools.deleteFile}
                    aria-label={t.seriesTools.deleteFile}
                    onClick={() => setDeletingFile(true)}
                  >
                    <FileX className="h-3.5 w-3.5" aria-hidden />
                  </button>
                )}
              </div>
            )}
            {movie.collection?.tmdbId ? (
              <Link
                to={`/colecciones?c=${movie.collection.tmdbId}`}
                onClick={onClose}
                className="flex w-fit items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm transition-colors hover:border-accent hover:text-accent"
              >
                <Library className="h-4 w-4 text-accent" aria-hidden />
                <span className="text-muted">{t.collections.partOf}:</span> {movie.collection.title ?? movie.collection.tmdbId}
              </Link>
            ) : null}
            <MediaTags service="radarr" value={movie.tags ?? []} onChange={(tags) => run(() => radarr.setTags(movie, tags), t.manage.tags.saved)} />
            <MyWatchChip watch={myWatched?.get({ tmdbId: movie.tmdbId, imdbId: movie.imdbId })} />
            <MovieWatchHistory refs={movieRefs(movie)} />
            <RequestedBy type="movie" tmdbId={movie.tmdbId} />
            <ReportIssueButton type="movie" tmdbId={movie.tmdbId} title={movie.title} />
            <PlexBadge kind="movie" ids={{ tmdbId: movie.tmdbId, imdbId: movie.imdbId }} />
            <ArrHistory service="radarr" id={movie.id} load={() => radarr.getHistory(movie.id)} />
            <div className="mt-auto flex flex-wrap gap-2">
              <button className="btn-primary" onClick={() => run(() => radarr.search([movie.id]), t.library.searchStarted)}>
                <Search className="h-4 w-4" /> {t.library.searchNow}
              </button>
              <button className="btn-outline" onClick={() => setManual(true)}>
                <User className="h-4 w-4" /> {t.releases.manual}
              </button>
              <button
                className="btn-outline"
                onClick={() => {
                  setAvailability(movie.minimumAvailability ?? "released");
                  setEditing(true);
                }}
              >
                <Pencil className="h-4 w-4" /> {t.editMedia.edit}
              </button>
              <button className="btn-ghost ml-auto text-danger" onClick={() => setConfirm(true)}>
                <Trash2 className="h-4 w-4" /> {t.common.delete}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-ghost px-2 py-1 text-xs"
                title={t.movieTools.refreshHint}
                onClick={() => run(() => radarr.refreshMovie(movie.id), t.movieTools.refreshStarted)}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {t.seriesTools.refresh}
              </button>
              <button
                className="btn-ghost px-2 py-1 text-xs"
                title={t.movieTools.rescanHint}
                onClick={() => run(() => radarr.rescanMovie(movie.id), t.seriesTools.rescanStarted)}
              >
                <FolderSearch className="h-3.5 w-3.5" aria-hidden /> {t.seriesTools.rescan}
              </button>
              {movie.hasFile && (
                <button className="btn-ghost px-2 py-1 text-xs" title={t.movieTools.renameHint} onClick={() => setRenaming(true)}>
                  <TextCursorInput className="h-3.5 w-3.5" aria-hidden /> {t.seriesTools.rename}
                </button>
              )}
            </div>
          </div>
        </div>
      </Dialog>
      <ReleaseSearchDialog
        service="radarr"
        query={manual ? { movieId: movie.id } : null}
        what={movie.title}
        onClose={() => setManual(false)}
      />
      {editing && (
        <EditMediaDialog
          title={t.editMedia.titleMovie(movie.title)}
          profiles={meta.profiles.data ?? []}
          rootFolders={meta.roots.data ?? []}
          initial={movie}
          extra={
            <label>
              <span className="label">{t.editMedia.minimumAvailability}</span>
              <select className="input" value={availability} onChange={(e) => setAvailability(e.target.value as MinimumAvailability)}>
                {(["announced", "inCinemas", "released"] as const).map((v) => (
                  <option key={v} value={v}>
                    {t.editMedia.availability[v]}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-muted">{t.editMedia.availabilityHint}</span>
            </label>
          }
          onSave={async (v) => {
            await radarr.updateMovie(movie, { ...v, minimumAvailability: availability });
            await qc.invalidateQueries({ queryKey: ["radarr"] });
          }}
          onClose={() => {
            setEditing(false);
            done();
          }}
        />
      )}
      {renaming && (
        <RenameDialog
          service="radarr"
          title={t.seriesTools.renameTitle(movie.title)}
          queryKey={["movie", movie.id]}
          load={async () =>
            (await radarr.getRenamePreview(movie.id)).map((r) => ({ fileId: r.movieFileId, existingPath: r.existingPath, newPath: r.newPath }))
          }
          onRename={() => radarr.renameMovie(movie.id)}
          onClose={() => {
            setRenaming(false);
            done();
          }}
        />
      )}
      <ConfirmDialog
        open={deletingFile}
        onOpenChange={(o) => {
          setDeletingFile(o);
          if (!o) done();
        }}
        title={t.movieTools.deleteFileTitle}
        message={t.movieTools.deleteFileMessage(movie.title)}
        onConfirm={() => movie.movieFile?.id != null && run(() => radarr.deleteMovieFile(movie.movieFile!.id!), t.seriesTools.fileDeleted)}
      />
      <DeleteMediaDialog
        open={confirm}
        onOpenChange={(o) => {
          setConfirm(o);
          if (!o) done();
        }}
        title={t.library.deleteMovie}
        message={t.library.deleteMessage(movie.title)}
        exclusionLabel={t.library.addExclusion}
        lookup={{ service: "radarr", ids: [movie.id] }}
        onConfirm={(o) =>
          run(async () => {
            const n = await deleteWithTorrents("radarr", [movie.id], o, () => radarr.deleteMovie(movie.id, o));
            if (o.deleteTorrents) {
              toast.success(t.library.torrentsDeleted(n));
              void qc.invalidateQueries({ queryKey: ["qbittorrent"] });
            }
            onClose();
          })
        }
      />
    </>
  );
}
