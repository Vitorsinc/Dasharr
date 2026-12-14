import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Eye, EyeOff, FileX, FolderSearch, Pencil, RefreshCw, Search, TextCursorInput, Trash2, User } from "lucide-react";
import { ContextMenuArea, type MenuEntry } from "@/components/ContextMenu";
import { DetailHero, DetailQuickCards, OverviewCard } from "@/components/media/MobileDetail";
import { arrScores, visibleScores } from "@/components/media/RatingBadges";
import { useIsNarrow } from "@/hooks/useIsNarrow";
import { usePrefs } from "@/hooks/usePrefs";
import { useFaRatings } from "@/hooks/useFilmAffinity";
import { faKey } from "@/api/filmaffinity";
import { toast } from "@/lib/toast";
import { ConfirmDialog, Dialog } from "@/components/Dialog";
import { ArrRatings } from "@/components/media/ArrRatings";
import { FaInfo } from "@/components/media/FilmAffinity";
import { Poster } from "@/components/media/PosterCard";
import { FactSection } from "@/components/media/DetailFacts";
import { ReleaseSearchDialog } from "@/components/media/ReleaseSearchDialog";
import { SearchChoice } from "@/components/media/SearchChoice";
import { EpisodeMark } from "@/components/media/EpisodeMark";
import { MonitorToggle, PosterMonitorToggle, seriesRibbon } from "@/components/media/MonitorToggle";

import { Loading, ProgressBar } from "@/components/ui";
import { fanartUrl, posterUrl, type ReleaseQuery } from "@/api/arr";
import { PlexBadge } from "@/components/plex/PlexBadge";
import { RequestedBy } from "@/components/seerr/RequestedBy";
import { ReportIssueButton } from "@/components/seerr/ReportIssue";
import { seriesItem } from "@/api/filmaffinity";
import { episodeStatus, sonarr, type Episode, type EpisodeFile, type MonitorChange, type Series, type SeriesType } from "@/api/sonarr";
import { deleteWithTorrents, findSeasonTorrents } from "@/api/mediaTorrents";
import { qbit } from "@/api/qbit";
import { ArrHistory } from "@/components/media/ArrHistory";
import { EditMediaDialog } from "@/components/media/EditMediaDialog";
import { MediaTags } from "@/components/media/TagPicker";
import { DeleteMediaDialog } from "@/components/media/DeleteMediaDialog";
import { DeleteSeasonDialog } from "@/components/media/DeleteSeasonDialog";
import { RenameDialog } from "./RenameDialog";
import { useEpisodeFiles, useEpisodes, useSonarrMeta } from "@/hooks/useArr";
import { useMediaHistory } from "@/hooks/useTracearr";
import { episodeKey, playsByEpisode, showRefs, type MyWatch, type Play } from "@/api/tracearr";
import { EpisodeWatchMark, MyWatchChip } from "@/components/watch/MyWatch";
import { useMyWatchedEpisodes, useMyWatchedShows } from "@/hooks/useMyWatched";
import { EpisodeViewersButton, PlayList, SeriesWatchSummary } from "@/components/watch/WatchHistory";
import { t } from "@/i18n/es";
import { errorMessage } from "@/lib/errors";
import { formatBytes, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { seriesTypeLabel } from "@/lib/anime";

function SeasonBlock({
  series,
  season,
  episodes,
  run,
  onManual,
  watch,
  mine,
  files,
  onDeleteFile,
  onDeleteSeason,
}: {
  series: Series;
  season: number;
  episodes: Episode[];
  files: Map<number, EpisodeFile>;
  onDeleteFile: (file: EpisodeFile, what: string) => void;
  onDeleteSeason: (files: EpisodeFile[], monitored: boolean) => void;
  /** Reproducciones de Tracearr por episodio (`"1x3"`); undefined sin Tracearr. */
  watch?: Map<string, Play[]>;
  /** Episodios que has visto tú (`"1x3"`); undefined si no has elegido tu usuario de Plex. */
  mine?: Map<string, MyWatch>;
  run: (fn: () => Promise<unknown>, ok?: string) => void;
  onManual: (q: ReleaseQuery, what: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [openEp, setOpenEp] = useState<number | null>(null);
  const have = episodes.filter((e) => e.hasFile).length;
  const aired = episodes.filter((e) => episodeStatus(e) !== "unaired").length;
  const seen = mine ? episodes.filter((e) => mine.get(episodeKey(e.seasonNumber, e.episodeNumber))?.state === "watched").length : 0;
  const seasonMonitored = series.seasons?.find((x) => x.seasonNumber === season)?.monitored ?? episodes.some((e) => e.monitored);
  const seasonFiles = [...new Set(episodes.map((e) => e.episodeFileId).filter((id): id is number => !!id))]
    .map((id) => files.get(id))
    .filter((f): f is EpisodeFile => !!f);
  const seasonName = t.library.season(season);
  const seasonMenu = (): MenuEntry[] => [
    {
      label: t.library.searchNow,
      icon: Search,
      onSelect: () => run(() => sonarr.searchSeason(series.id, season), t.library.searchStarted),
    },
    {
      label: t.releases.manual,
      icon: User,
      onSelect: () => onManual({ seriesId: series.id, seasonNumber: season }, `${series.title} · ${seasonName}`),
    },
    {
      label: seasonMonitored ? t.library.monitorOff : t.library.monitorOn,
      icon: seasonMonitored ? EyeOff : Eye,
      onSelect: () => run(() => sonarr.setSeasonMonitored(series, season, !seasonMonitored)),
    },
    "-",
    seasonFiles.length > 0 && {
      label: t.seriesTools.deleteSeason,
      icon: Trash2,
      danger: true,
      onSelect: () => onDeleteSeason(seasonFiles, seasonMonitored),
    },
  ];
  return (
    <div className="card overflow-hidden">
      <ContextMenuArea className="flex items-center gap-2 px-3 py-3 md:gap-3 md:px-4" entries={seasonMenu} title={`${series.title} · ${seasonName}`}>
        <MonitorToggle
          monitored={seasonMonitored}
          what={t.library.season(season)}
          onToggle={() => run(() => sonarr.setSeasonMonitored(series, season, !seasonMonitored))}
        />
        <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} />
          {/* En el móvil, el número de episodios va debajo del nombre para dejar sitio a los botones. */}
          <span className="flex min-w-0 flex-col md:flex-row md:items-center md:gap-2">
            <span className="truncate whitespace-nowrap font-medium">{t.library.season(season)}</span>
            <span className="whitespace-nowrap text-xs text-muted">{t.library.episodes(have, episodes.length)}</span>
          </span>
          {seen > 0 && (
            <span className="chip bg-plex/15 text-plex" title={t.myWatch.episodes(seen, episodes.length)}>
              {t.myWatch.seasonSeen(seen, episodes.length)}
            </span>
          )}
        </button>
        <div className="w-28 max-md:hidden">
          <ProgressBar value={aired ? have / aired : 0} tone={have >= aired && aired > 0 ? "success" : "accent"} />
        </div>
        <SearchChoice
          what={t.library.season(season)}
          onAuto={() => run(() => sonarr.searchSeason(series.id, season), t.library.searchStarted)}
          onManual={() => onManual({ seriesId: series.id, seasonNumber: season }, `${series.title} · ${t.library.season(season)}`)}
        />
        <button
          className="btn-ghost p-1.5 text-muted hover:text-danger disabled:opacity-30 disabled:hover:text-muted"
          title={t.seriesTools.deleteSeason}
          aria-label={`${t.seriesTools.deleteSeason}: ${t.library.season(season)}`}
          disabled={seasonFiles.length === 0}
          onClick={() => onDeleteSeason(seasonFiles, seasonMonitored)}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </ContextMenuArea>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {episodes.map((e) => {
            const st = episodeStatus(e);
            const plays = watch?.get(episodeKey(e.seasonNumber, e.episodeNumber)) ?? [];
            const file = e.episodeFileId ? files.get(e.episodeFileId) : undefined;
            const code = `${e.seasonNumber}x${String(e.episodeNumber).padStart(2, "0")}`;
            const epMenu = (): MenuEntry[] => [
              {
                label: t.library.searchNow,
                icon: Search,
                onSelect: () => run(() => sonarr.searchEpisodes([e.id]), t.library.searchStarted),
              },
              { label: t.releases.manual, icon: User, onSelect: () => onManual({ episodeId: e.id }, `${series.title} · ${code}`) },
              {
                label: e.monitored ? t.library.monitorOff : t.library.monitorOn,
                icon: e.monitored ? EyeOff : Eye,
                onSelect: () => run(() => sonarr.setEpisodesMonitored([e.id], !e.monitored)),
              },
              "-",
              file && {
                label: t.seriesTools.deleteFile,
                icon: FileX,
                danger: true,
                onSelect: () => onDeleteFile(file, `${series.title} ${code}`),
              },
            ];
            return (
              <ContextMenuArea as="li" key={e.id} className="px-3 py-2 text-sm md:px-4" entries={epMenu} title={`${code} · ${e.title}`}>
                <div className="flex items-center gap-2 md:gap-3">
                  <MonitorToggle
                    monitored={e.monitored}
                    what={e.title}
                    onToggle={() => run(() => sonarr.setEpisodesMonitored([e.id], !e.monitored))}
                  />
                  <EpisodeMark status={st} number={e.episodeNumber} />
                  {mine && <EpisodeWatchMark watch={mine.get(episodeKey(e.seasonNumber, e.episodeNumber))} />}
                  {/* En el móvil, la fecha y el archivo van debajo del título (borrar el archivo, en el menú de la fila). */}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{e.title}</span>
                    <span className="block truncate text-xs text-muted md:hidden">
                      {[formatDate(e.airDateUtc), file && `${file.quality?.quality?.name ?? ""} · ${formatBytes(file.size)}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {file && (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted max-md:hidden" title={file.relativePath}>
                      {file.quality?.quality?.name} · {formatBytes(file.size)}
                      <button
                        className="btn-ghost p-1 text-muted hover:text-danger"
                        title={t.seriesTools.deleteFile}
                        aria-label={`${t.seriesTools.deleteFile}: ${code}`}
                        onClick={() => onDeleteFile(file, `${series.title} ${code}`)}
                      >
                        <FileX className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  )}
                  <span className="w-20 text-xs text-muted max-md:hidden">{formatDate(e.airDateUtc)}</span>
                  {watch &&
                    (plays.length ? (
                      <EpisodeViewersButton
                        plays={plays}
                        open={openEp === e.id}
                        onToggle={() => setOpenEp(openEp === e.id ? null : e.id)}
                      />
                    ) : (
                      <span className="w-20 max-md:hidden" />
                    ))}
                  <SearchChoice
                    what={e.title}
                    onAuto={() => run(() => sonarr.searchEpisodes([e.id]), t.library.searchStarted)}
                    onManual={() => onManual({ episodeId: e.id }, `${series.title} · ${code}`)}
                  />
                </div>
                {openEp === e.id && plays.length > 0 && (
                  <div className="mt-2 rounded-lg bg-surface-2 px-3 py-2">
                    <PlayList plays={plays} />
                  </div>
                )}
              </ContextMenuArea>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Abrir directamente un diálogo de la ficha (desde el menú contextual), sin la ficha detrás. */
export type SeriesIntent = "edit" | "rename" | "delete";

export function SeriesDetail({ series, onClose, intent }: { series: Series | null; onClose: () => void; intent?: SeriesIntent }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(intent === "delete");
  /** Con `intent` solo está ese diálogo: al cerrarlo se cierra todo. */
  const done = () => intent && onClose();
  const [manual, setManual] = useState<{ query: ReleaseQuery; what: string } | null>(null);
  const episodes = useEpisodes(series?.id);
  const episodeFiles = useEpisodeFiles(series?.id);
  const files = useMemo(
    () => new Map((Array.isArray(episodeFiles.data) ? episodeFiles.data : []).map((f) => [f.id, f])),
    [episodeFiles.data],
  );
  const meta = useSonarrMeta();
  const [editing, setEditing] = useState(intent === "edit");
  const [monitorChange, setMonitorChange] = useState<MonitorChange | "">("");
  const [renaming, setRenaming] = useState(intent === "rename");
  const [deleting, setDeleting] = useState<{ file: EpisodeFile; what: string } | null>(null);
  const [deletingSeason, setDeletingSeason] = useState<{ season: number; files: EpisodeFile[]; monitored: boolean } | null>(null);
  const watchQ = useMediaHistory(series ? showRefs(series) : []);
  const watch = useMemo(() => (watchQ.data && !watchQ.data.notFound ? playsByEpisode(watchQ.data.plays) : undefined), [watchQ.data]);
  const myShows = useMyWatchedShows();
  const myEpisodes = useMyWatchedEpisodes(!!series);
  const ids = series ? { tvdbId: series.tvdbId, tmdbId: series.tmdbId, imdbId: series.imdbId } : undefined;
  const myShow = ids ? myShows?.get(ids) : undefined;
  // Con tu usuario elegido, una serie que no has empezado da un mapa vacío (todo sin ver), no "sin datos".
  const mine = myEpisodes && ids ? (myEpisodes.forShow(ids) ?? new Map<string, MyWatch>()) : undefined;
  const narrow = useIsNarrow();
  const [{ hiddenRatings }] = usePrefs();
  const faList = useMemo(
    () => (narrow && series && !hiddenRatings.includes("filmaffinity") ? [seriesItem(series)] : []),
    [narrow, series, hiddenRatings],
  );
  const fa = useFaRatings(faList);
  const seasons = useMemo(() => {
    const map = new Map<number, Episode[]>();
    for (const e of episodes.data ?? []) map.set(e.seasonNumber, [...(map.get(e.seasonNumber) ?? []), e]);
    return [...map.entries()]
      .sort(([a], [b]) => (a === 0 ? 1 : b === 0 ? -1 : b - a))
      .map(([n, eps]) => [n, eps.sort((x, y) => y.episodeNumber - x.episodeNumber)] as const);
  }, [episodes.data]);
  if (!series) return null;
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
      await qc.invalidateQueries({ queryKey: ["sonarr"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const st = series.statistics;
  const toggleMonitor = () =>
    run(() => sonarr.setMonitored(series, !series.monitored), series.monitored ? t.library.unmonitoredLabel : t.library.monitoredLabel);
  const have = st?.episodeFileCount ?? 0;
  const total = st?.episodeCount ?? 0;
  const heroStatus =
    total > 0 && have >= total
      ? { tone: "success" as const, label: t.library.episodes(have, total) }
      : have > 0
        ? { tone: "warning" as const, label: t.library.episodes(have, total) }
        : total > 0 && series.monitored
          ? { tone: "danger" as const, label: t.library.statusMissing }
          : series.status
            ? { tone: "cinema" as const, label: t.detail.seriesStatus[series.status] ?? series.status }
            : undefined;
  const mobileTop = (
    <>
      <DetailHero
        fanart={fanartUrl("sonarr", series)}
        poster={posterUrl("sonarr", series)}
        title={series.title}
        status={heroStatus}
        meta={[
          series.year ? String(series.year) : null,
          st?.seasonCount ? t.library.seasons(st.seasonCount) : null,
          series.network,
        ]}
        genres={series.genres}
        actions={[
          { label: t.library.searchNow, icon: Search, onClick: () => run(() => sonarr.searchSeries(series.id), t.library.searchStarted) },
          {
            label: t.editMedia.edit,
            icon: Pencil,
            onClick: () => {
              setMonitorChange("");
              setEditing(true);
            },
          },
          { label: t.common.delete, icon: Trash2, onClick: () => setConfirm(true), danger: true },
        ]}
      />
      <DetailQuickCards
        monitored={series.monitored}
        onToggleMonitor={toggleMonitor}
        profile={(Array.isArray(meta.profiles.data) ? meta.profiles.data : []).find((p) => p.id === series.qualityProfileId)?.name}
        scores={visibleScores(
          { ...arrScores({ tvdb: series.ratings }), filmaffinity: fa[faKey(seriesItem(series))]?.rating ?? undefined },
          hiddenRatings,
        )}
      />
      {st && total > 0 ? (
        <section className="mx-4 flex flex-col gap-2 rounded-2xl bg-surface-2 p-4">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold">{t.library.episodes(have, total)}</span>
            {st.sizeOnDisk ? <span className="text-muted">{formatBytes(st.sizeOnDisk)}</span> : null}
          </div>
          <ProgressBar value={have / total} />
        </section>
      ) : null}
      <OverviewCard text={series.overview} />
      <div className="flex flex-col gap-4 px-4">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">{t.library.seriesType}</span>
          <select
            className="input w-auto py-1"
            value={series.seriesType ?? "standard"}
            onChange={(e) => {
              const type = e.target.value as SeriesType;
              run(() => sonarr.setSeriesType(series, type), t.library.typeChanged(series.title, seriesTypeLabel[type]));
            }}
          >
            {(Object.keys(seriesTypeLabel) as SeriesType[]).map((v) => (
              <option key={v} value={v}>
                {seriesTypeLabel[v]}
              </option>
            ))}
          </select>
        </label>
        <MyWatchChip watch={myShow} />
        <PlexBadge kind="show" ids={{ tvdbId: series.tvdbId, tmdbId: series.tmdbId, imdbId: series.imdbId }} />
        <RequestedBy type="tv" tmdbId={series.tmdbId} />
        <ReportIssueButton type="tv" tmdbId={series.tmdbId} title={series.title} />
        <MediaTags
          service="sonarr"
          value={series.tags ?? []}
          onChange={(tags) => run(() => sonarr.setTags(series, tags), t.manage.tags.saved)}
        />
        <p className="text-xs text-muted">{t.library.seriesManualHint}</p>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-ghost px-2 py-1 text-xs"
            onClick={() => run(() => sonarr.refreshSeries(series.id), t.seriesTools.refreshStarted)}
          >
            <RefreshCw className="h-3.5 w-3.5" /> {t.seriesTools.refresh}
          </button>
          <button
            className="btn-ghost px-2 py-1 text-xs"
            onClick={() => run(() => sonarr.rescanSeries(series.id), t.seriesTools.rescanStarted)}
          >
            <FolderSearch className="h-3.5 w-3.5" /> {t.seriesTools.rescan}
          </button>
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setRenaming(true)}>
            <TextCursorInput className="h-3.5 w-3.5" /> {t.seriesTools.rename}
          </button>
        </div>
      </div>
    </>
  );
  return (
    <>
      <Dialog
        open={!intent}
        onOpenChange={(o) => !o && onClose()}
        title={series.title}
        wide
        backdrop={narrow ? undefined : fanartUrl("sonarr", series)}
        bare={narrow}
      >
        <div className={cn("flex flex-col gap-6", narrow && "gap-4 pb-8")}>
          {narrow ? (
            mobileTop
          ) : (
            <div className="flex flex-col gap-5 md:flex-row md:gap-6">
              <aside className="grid shrink-0 grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-4 md:flex md:w-48 md:flex-col md:gap-5">
                <div className="relative w-full">
                  <Poster src={posterUrl("sonarr", series)} title={series.title} className="w-full" />
                  <PosterMonitorToggle
                    monitored={series.monitored}
                    state={seriesRibbon(series)}
                    onToggle={() =>
                      run(
                        () => sonarr.setMonitored(series, !series.monitored),
                        series.monitored ? t.library.unmonitoredLabel : t.library.monitoredLabel,
                      )
                    }
                  />
                </div>
                <FactSection title={t.detail.ratings}>
                  <FaInfo item={seriesItem(series)} list />
                  <ArrRatings ratings={{ tvdb: series.ratings }} list />
                </FactSection>
                {series.genres?.length ? (
                  <div className="col-span-2 flex flex-wrap gap-1.5">
                    {series.genres.map((g) => (
                      <span key={g} className="chip bg-surface-2 text-muted">
                        {g}
                      </span>
                    ))}
                  </div>
                ) : null}
              </aside>
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                  <span>{series.year}</span>
                  {series.network && <span>{series.network}</span>}
                  {series.status && <span>{t.detail.seriesStatus[series.status] ?? series.status}</span>}
                  {st && <span>{t.library.episodes(st.episodeFileCount, st.episodeCount)}</span>}
                  {st?.sizeOnDisk ? <span>{formatBytes(st.sizeOnDisk)}</span> : null}
                  {series.runtime ? <span>{t.library.runtime(series.runtime)}</span> : null}
                  <span>{series.monitored ? t.library.monitoredLabel : t.library.unmonitoredLabel}</span>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-muted">{t.library.seriesType}</span>
                  <select
                    className="input w-auto py-1"
                    value={series.seriesType ?? "standard"}
                    onChange={(e) => {
                      const type = e.target.value as SeriesType;
                      run(() => sonarr.setSeriesType(series, type), t.library.typeChanged(series.title, seriesTypeLabel[type]));
                    }}
                  >
                    {(Object.keys(seriesTypeLabel) as SeriesType[]).map((v) => (
                      <option key={v} value={v}>
                        {seriesTypeLabel[v]}
                      </option>
                    ))}
                  </select>
                </label>
                <MyWatchChip watch={myShow} />
                {series.overview && <p className="text-sm leading-relaxed text-fg">{series.overview}</p>}
                <PlexBadge kind="show" ids={{ tvdbId: series.tvdbId, tmdbId: series.tmdbId, imdbId: series.imdbId }} />
                <RequestedBy type="tv" tmdbId={series.tmdbId} />
                <ReportIssueButton type="tv" tmdbId={series.tmdbId} title={series.title} />
                <MediaTags
                  service="sonarr"
                  value={series.tags ?? []}
                  onChange={(tags) => run(() => sonarr.setTags(series, tags), t.manage.tags.saved)}
                />
                <div className="mt-auto flex flex-wrap gap-2">
                  <button className="btn-primary" onClick={() => run(() => sonarr.searchSeries(series.id), t.library.searchStarted)}>
                    <Search className="h-4 w-4" /> {t.library.searchNow}
                  </button>
                  <button
                    className="btn-outline"
                    onClick={() => {
                      setMonitorChange("");
                      setEditing(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" /> {t.editMedia.edit}
                  </button>
                  <button className="btn-ghost ml-auto text-danger" onClick={() => setConfirm(true)}>
                    <Trash2 className="h-4 w-4" /> {t.common.delete}
                  </button>
                </div>
                <p className="-mt-2 text-xs text-muted">{t.library.seriesManualHint}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn-ghost px-2 py-1 text-xs"
                    title={t.seriesTools.refreshHint}
                    onClick={() => run(() => sonarr.refreshSeries(series.id), t.seriesTools.refreshStarted)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> {t.seriesTools.refresh}
                  </button>
                  <button
                    className="btn-ghost px-2 py-1 text-xs"
                    title={t.seriesTools.rescanHint}
                    onClick={() => run(() => sonarr.rescanSeries(series.id), t.seriesTools.rescanStarted)}
                  >
                    <FolderSearch className="h-3.5 w-3.5" /> {t.seriesTools.rescan}
                  </button>
                  <button className="btn-ghost px-2 py-1 text-xs" title={t.seriesTools.renameHint} onClick={() => setRenaming(true)}>
                    <TextCursorInput className="h-3.5 w-3.5" /> {t.seriesTools.rename}
                  </button>
                </div>
              </div>
            </div>
          )}
          <div className={cn("flex flex-col gap-6", narrow && "px-4")}>
            <SeriesWatchSummary q={watchQ} />
            <ArrHistory service="sonarr" id={series.id} load={() => sonarr.getHistory(series.id)} />
            {episodes.isLoading ? (
              <Loading />
            ) : (
              <div className="flex flex-col gap-2">
                {seasons.map(([n, eps]) => (
                  <SeasonBlock
                    key={n}
                    series={series}
                    season={n}
                    episodes={eps}
                    run={run}
                    watch={watch}
                    mine={mine}
                    files={files}
                    onDeleteFile={(file, what) => setDeleting({ file, what })}
                    onDeleteSeason={(files, monitored) => setDeletingSeason({ season: n, files, monitored })}
                    onManual={(query, what) => setManual({ query, what })}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </Dialog>
      <ReleaseSearchDialog service="sonarr" query={manual?.query ?? null} what={manual?.what ?? ""} onClose={() => setManual(null)} />
      {editing && (
        <EditMediaDialog
          title={t.editMedia.titleSeries(series.title)}
          profiles={meta.profiles.data ?? []}
          rootFolders={meta.roots.data ?? []}
          initial={series}
          extra={
            <label>
              <span className="label">{t.editMedia.monitorChange}</span>
              <select className="input" value={monitorChange} onChange={(e) => setMonitorChange(e.target.value as MonitorChange | "")}>
                <option value="">{t.editMedia.monitorKeep}</option>
                {Object.entries(t.editMedia.monitorOptions).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          }
          onSave={async (v) => {
            await sonarr.updateSeries(series, { ...v, monitor: monitorChange || undefined });
            await qc.invalidateQueries({ queryKey: ["sonarr"] });
          }}
          onClose={() => {
            setEditing(false);
            done();
          }}
        />
      )}
      {renaming && (
        <RenameDialog
          series={series}
          onClose={() => {
            setRenaming(false);
            done();
          }}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t.seriesTools.deleteFileTitle}
        message={deleting ? t.seriesTools.deleteFileMessage(deleting.what) : ""}
        onConfirm={() => deleting && run(() => sonarr.deleteEpisodeFile(deleting.file.id), t.seriesTools.fileDeleted)}
      />
      {deletingSeason && (
        <DeleteSeasonDialog
          open
          onOpenChange={(o) => !o && setDeletingSeason(null)}
          title={t.seriesTools.deleteSeasonTitle(t.library.season(deletingSeason.season))}
          message={t.seriesTools.deleteSeasonMessage(
            `${series.title} · ${t.library.season(deletingSeason.season)}`,
            deletingSeason.files.length,
            formatBytes(deletingSeason.files.reduce((a, f) => a + (f.size ?? 0), 0)),
          )}
          seriesId={series.id}
          season={deletingSeason.season}
          monitored={deletingSeason.monitored}
          onConfirm={(o) => {
            const { season, files: doomed } = deletingSeason;
            void run(async () => {
              const hashes = o.torrentHashes ?? (await findSeasonTorrents(series.id, season)).map((tr) => tr.hash);
              await sonarr.deleteEpisodeFiles(doomed.map((f) => f.id));
              toast.success(t.seriesTools.seasonDeleted(doomed.length));
              if (o.unmonitor) await sonarr.setSeasonMonitored(series, season, false);
              if (hashes.length) {
                await qbit.removeWithFiles(hashes);
                toast.success(t.library.torrentsDeleted(hashes.length));
                void qc.invalidateQueries({ queryKey: ["qbittorrent"] });
              }
            });
          }}
        />
      )}
      <DeleteMediaDialog
        open={confirm}
        onOpenChange={(o) => {
          setConfirm(o);
          if (!o) done();
        }}
        title={t.library.deleteSeries}
        message={t.library.deleteMessage(series.title)}
        exclusionLabel={t.library.addExclusion}
        lookup={{ service: "sonarr", ids: [series.id] }}
        onConfirm={(o) =>
          run(async () => {
            const n = await deleteWithTorrents("sonarr", [series.id], o, () => sonarr.deleteSeries(series.id, o));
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
