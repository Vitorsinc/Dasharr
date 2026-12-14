import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Clapperboard,
  CheckSquare,
  Download,
  Eye,
  EyeOff,
  FileX,
  FolderSearch,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  TextCursorInput,
  Trash2,
  User,
} from "lucide-react";
import type { MenuEntry } from "@/components/ContextMenu";
import { Page } from "@/components/Page";
import { ErrorPanel, NotConfigured } from "@/components/ErrorPanel";
import { Empty, Loading, Segmented } from "@/components/ui";
import { AddMediaDialog } from "@/components/media/AddMediaDialog";
import { LibraryToolbar } from "@/components/media/LibraryToolbar";
import { PosterCard, PosterGrid } from "@/components/media/PosterCard";
import { AddFab, Chip, formatRuntime, mainScore, MediaList, MediaRow, MissingChip } from "@/components/media/MediaList";
import { useIsNarrow } from "@/hooks/useIsNarrow";
import { QueueList } from "@/components/media/QueueList";
import { ReleaseSearchDialog } from "@/components/media/ReleaseSearchDialog";
import { usePersistedSort } from "@/hooks/usePersistedSort";
import {
  fetchOrder,
  filterSort,
  isAvailable,
  isLibSort,
  libState,
  matchesWatch,
  MOVIE_SOURCES,
  type LibFilter,
  type LibSort,
  type WatchFilter,
} from "@/components/media/library";
import { useMyWatchedMovies } from "@/hooks/useMyWatched";
import { arrScores, visibleScores } from "@/components/media/RatingBadges";
import { posterUrl, rowFanartUrl, type WantedKind } from "@/api/arr";
import { WantedList } from "@/components/media/WantedList";
import { toast } from "@/lib/toast";
import { errorMessage } from "@/lib/errors";
import { formatBytes, formatDate } from "@/lib/format";
import { faKey, movieItem } from "@/api/filmaffinity";
import { movieReleaseDate, radarr, type Movie } from "@/api/radarr";
import { deleteWithTorrents } from "@/api/mediaTorrents";
import { useMovies, useRadarrMeta, useRadarrQueue, useRadarrWanted } from "@/hooks/useArr";
import { useFaRatings } from "@/hooks/useFilmAffinity";
import { useLbRatings } from "@/hooks/useLetterboxd";
import { useRun, useTags } from "@/hooks/useArrManage";
import { BulkEditBar } from "@/components/media/BulkEditBar";
import { usePrefs } from "@/hooks/usePrefs";
import { t } from "@/i18n/es";
import { movieDefaultsFor } from "@/lib/anime";
import { MovieDetail, type MovieIntent } from "./MovieDetail";
import { UpcomingMovies } from "./Upcoming";

type Tab = "library" | "upcoming" | "wanted" | "queue";

export default function MoviesPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("library");
  const movies = useMovies();
  const queue = useRadarrQueue();
  const meta = useRadarrMeta();
  const [wantedKind, setWantedKind] = useState<WantedKind>("missing");
  const wanted = useRadarrWanted(wantedKind, tab === "wanted");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibFilter>("all");
  const [watchFilter, setWatchFilter] = useState<WatchFilter>("all");
  const myWatched = useMyWatchedMovies();
  const [sort, setSort] = usePersistedSort<LibSort>("movies", "title", isLibSort);
  const [tag, setTag] = useState<number | null>(null);
  const tags = useTags("radarr");
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const run = useRun("radarr");
  const togglePick = (id: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const exitSelection = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const activeTag = tags.data?.some((x) => x.id === tag) ? tag : null;
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [intent, setIntent] = useState<MovieIntent | undefined>();
  const openDetail = (id: number | null, i?: MovieIntent) => {
    setSelectedId(id);
    setIntent(i);
  };
  const [manualFor, setManualFor] = useState<Movie | null>(null);

  const [{ hiddenRatings, movieDefaults, libraryView }, setPrefs] = usePrefs();
  const narrow = useIsNarrow();
  const asList = narrow && libraryView === "list";
  const preset = movieDefaultsFor(meta.roots.data ?? [], meta.profiles.data ?? [], movieDefaults);
  const showFa = !hiddenRatings.includes("filmaffinity");
  const showLb = !hiddenRatings.includes("letterboxd");
  const sortSources = MOVIE_SOURCES.filter((s) => !hiddenRatings.includes(s));
  const activeSort = isAvailable(sort, sortSources) ? sort : "title";
  const base = useMemo(
    () => (movies.data ?? []).map((m) => ({ ...m, downloaded: m.hasFile, missing: m.monitored && !m.hasFile })),
    [movies.data],
  );
  // FilmAffinity y Letterboxd se piden en el orden en que se ve la lista (o por título al ordenar por nota).
  const shown = useMemo(
    () => (tab === "library" ? filterSort(base, { query, filter, tag: activeTag, sort: fetchOrder(activeSort) }) : []),
    [base, tab, query, filter, activeTag, activeSort],
  );
  const faItems = useMemo(() => (showFa ? shown.map(movieItem) : []), [shown, showFa]);
  const lbIds = useMemo(() => (showLb ? shown.map((m) => m.tmdbId).filter(Boolean) : []), [shown, showLb]);
  const ratings = useFaRatings(faItems);
  const lb = useLbRatings(lbIds);
  const items = useMemo(
    () =>
      filterSort(
        base.map((m) => ({
          ...m,
          scores: visibleScores(
            {
              ...arrScores(m.ratings),
              filmaffinity: ratings[faKey(movieItem(m))]?.rating ?? undefined,
              letterboxd: lb[m.tmdbId]?.rating ?? undefined,
            },
            hiddenRatings,
          ),
          watch: myWatched?.get({ tmdbId: m.tmdbId, imdbId: m.imdbId }),
        })),
        { query, filter, tag: activeTag, sort: activeSort },
      ).filter((m) => !myWatched || matchesWatch(m.watch?.state, watchFilter)),
    [base, ratings, lb, hiddenRatings, query, filter, activeTag, activeSort, myWatched, watchFilter],
  );
  const existing = useMemo(() => new Set((movies.data ?? []).map((m) => m.tmdbId)), [movies.data]);
  const selected = movies.data?.find((m) => m.id === selectedId) ?? null;
  /** Menú contextual de un póster: lo mismo que la ficha, sin abrirla. En modo selección no hay menú. */
  const movieMenu = (m: Movie): MenuEntry[] =>
    selecting
      ? []
      : [
          { label: t.menu.open, icon: Info, onSelect: () => openDetail(m.id) },
          "-",
          { label: t.library.searchNow, icon: Search, onSelect: () => run(() => radarr.search([m.id]), t.library.searchStarted) },
          { label: t.releases.manual, icon: User, onSelect: () => setManualFor(m) },
          {
            label: m.monitored ? t.library.monitorOff : t.library.monitorOn,
            icon: m.monitored ? EyeOff : Eye,
            onSelect: () =>
              run(
                () => radarr.editMovies([m.id], { monitored: !m.monitored }),
                m.monitored ? t.library.unmonitoredLabel : t.library.monitoredLabel,
              ),
          },
          "-",
          { label: t.editMedia.edit, icon: Pencil, onSelect: () => openDetail(m.id, "edit") },
          {
            label: t.seriesTools.refresh,
            icon: RefreshCw,
            onSelect: () => run(() => radarr.refreshMovie(m.id), t.movieTools.refreshStarted),
          },
          {
            label: t.seriesTools.rescan,
            icon: FolderSearch,
            onSelect: () => run(() => radarr.rescanMovie(m.id), t.seriesTools.rescanStarted),
          },
          m.hasFile && { label: t.seriesTools.rename, icon: TextCursorInput, onSelect: () => openDetail(m.id, "rename") },
          "-",
          {
            label: t.bulk.select,
            icon: CheckSquare,
            onSelect: () => {
              setSelecting(true);
              setPicked(new Set([m.id]));
            },
          },
          "-",
          m.hasFile &&
            m.movieFile?.id != null && {
              label: t.seriesTools.deleteFile,
              icon: FileX,
              danger: true,
              onSelect: () => openDetail(m.id, "deleteFile"),
            },
          { label: t.common.delete, icon: Trash2, danger: true, onSelect: () => openDetail(m.id, "delete") },
        ];
  const downloadingIds = useMemo(() => new Set((queue.data ?? []).map((r) => r.movieId)), [queue.data]);
  const profileName = useMemo(() => new Map((Array.isArray(meta.profiles.data) ? meta.profiles.data : []).map((p) => [p.id, p.name])), [meta.profiles.data]);
  const toggleMonitor = (m: Movie) =>
    run(() => radarr.editMovies([m.id], { monitored: !m.monitored }), m.monitored ? t.library.unmonitoredLabel : t.library.monitoredLabel);
  /** Etiquetas de estado de una fila de la lista: archivo, descarga, estreno o «Falta», y el perfil de calidad. */
  const movieChips = (m: Movie) => {
    const profile = m.qualityProfileId != null ? profileName.get(m.qualityProfileId) : undefined;
    const quality = m.movieFile?.quality?.quality?.name;
    const size = m.movieFile?.size ?? m.sizeOnDisk;
    const premiere = m.inCinemas ?? movieReleaseDate(m);
    return (
      <>
        {m.hasFile ? (
          <Chip tone="success" icon={Download}>
            {[quality, size ? formatBytes(size) : null].filter(Boolean).join(" · ") || t.library.statusDownloaded}
          </Chip>
        ) : downloadingIds.has(m.id) ? (
          <Chip tone="info" icon={Download}>
            {t.library.downloading}
          </Chip>
        ) : m.status === "announced" ? (
          <Chip tone="cinema">
            {premiere
              ? t.library.announced(new Date(premiere).toLocaleDateString("es-ES", { month: "short", year: "numeric" }))
              : t.library.announcedNoDate}
          </Chip>
        ) : m.status === "inCinemas" && m.isAvailable === false ? (
          <Chip tone="warning" icon={Clapperboard}>
            {t.library.inCinemas}
          </Chip>
        ) : m.monitored ? (
          <MissingChip onSearch={() => run(() => radarr.search([m.id]), t.library.searchStarted)} />
        ) : null}
        {profile && <Chip>{profile}</Chip>}
      </>
    );
  };

  if (movies.configured === false)
    return (
      <Page title={t.nav.movies}>
        <NotConfigured service="radarr" />
      </Page>
    );

  return (
    <Page
      title={t.nav.movies}
      actions={
        <>
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "library", label: t.library.library },
              { value: "upcoming", label: t.premieres.tab },
              { value: "wanted", label: t.wanted.tab },
              { value: "queue", label: t.library.queue },
            ]}
          />
          {narrow ? (
            <AddFab label={t.library.addMovie} onClick={() => setAdding(true)} />
          ) : (
            <button className="btn-primary" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> {t.library.addMovie}
            </button>
          )}
        </>
      }
    >
      {tab === "upcoming" ? (
        movies.isLoading || movies.configured === undefined ? (
          <Loading />
        ) : movies.isError ? (
          <ErrorPanel service="radarr" error={movies.error} onRetry={() => movies.refetch()} />
        ) : (
          <UpcomingMovies movies={movies.data ?? []} onOpen={setSelectedId} />
        )
      ) : tab === "wanted" ? (
        <WantedList
          service="radarr"
          kind={wantedKind}
          onKind={setWantedKind}
          isLoading={wanted.isLoading}
          error={wanted.error}
          onRetry={() => wanted.refetch()}
          searchAllLabel={t.wanted.searchAll}
          onSearchAll={() =>
            radarr.searchWanted(wantedKind).then(
              () => toast.success(t.wanted.searchAllStarted),
              (e) => toast.error(errorMessage(e, "radarr")),
            )
          }
          rows={(wanted.data ?? []).map((m) => ({
            key: m.id,
            title: `${m.title} (${m.year})`,
            subtitle:
              wantedKind === "cutoff"
                ? t.wanted.current(m.movieFile?.quality?.quality?.name ?? "?")
                : movieReleaseDate(m)
                  ? formatDate(movieReleaseDate(m))
                  : undefined,
            poster: posterUrl("radarr", m, 250),
            onOpen: () => setSelectedId(m.id),
            onAuto: () =>
              radarr.search([m.id]).then(
                () => toast.success(t.library.searchStarted, { description: m.title }),
                (e) => toast.error(errorMessage(e, "radarr")),
              ),
            onManual: () => setManualFor(m),
          }))}
        />
      ) : tab === "queue" ? (
        queue.isLoading ? (
          <Loading />
        ) : queue.isError ? (
          <ErrorPanel service="radarr" error={queue.error} onRetry={() => queue.refetch()} />
        ) : (
          <QueueList service="radarr" records={queue.data ?? []} />
        )
      ) : (
        <>
          <LibraryToolbar
            query={query}
            onQuery={setQuery}
            filter={filter}
            onFilter={setFilter}
            sort={activeSort}
            onSort={setSort}
            ratingSources={sortSources}
            tags={tags.data ?? []}
            tag={activeTag}
            onTag={setTag}
            selecting={selecting}
            onSelecting={(v) => (v ? setSelecting(true) : exitSelection())}
            watch={myWatched ? watchFilter : undefined}
            onWatch={setWatchFilter}
            view={libraryView}
            onView={(v) => setPrefs({ libraryView: v })}
          />
          {movies.isLoading || movies.configured === undefined ? (
            <Loading />
          ) : movies.isError ? (
            <ErrorPanel service="radarr" error={movies.error} onRetry={() => movies.refetch()} />
          ) : items.length === 0 ? (
            <Empty>{t.library.emptyLibrary}</Empty>
          ) : asList ? (
            <MediaList
              items={items}
              sort={activeSort}
              render={(m) => (
                <MediaRow
                  key={m.id}
                  title={m.title}
                  poster={posterUrl("radarr", m, 250)}
                  fanart={rowFanartUrl("radarr", m)}
                  meta={[m.year ? String(m.year) : null, formatRuntime(m.runtime)]}
                  score={mainScore(m.scores, sortSources, activeSort)}
                  chips={movieChips(m)}
                  monitored={m.monitored}
                  watch={m.watch}
                  selected={selecting ? picked.has(m.id) : undefined}
                  onToggleMonitor={() => toggleMonitor(m)}
                  onClick={() => (selecting ? togglePick(m.id) : setSelectedId(m.id))}
                  menu={() => movieMenu(m)}
                />
              )}
            />
          ) : (
            <PosterGrid>
              {items.map((m) => (
                <PosterCard
                  key={m.id}
                  title={m.title}
                  subtitle={String(m.year)}
                  poster={posterUrl("radarr", m)}
                  state={libState(m)}
                  scores={m.scores}
                  watch={m.watch}
                  selected={selecting ? picked.has(m.id) : undefined}
                  monitored={m.monitored}
                  downloading={!m.hasFile && downloadingIds.has(m.id)}
                  onToggleMonitor={() =>
                    run(
                      () => radarr.editMovies([m.id], { monitored: !m.monitored }),
                      m.monitored ? t.library.unmonitoredLabel : t.library.monitoredLabel,
                    )
                  }
                  onClick={() => (selecting ? togglePick(m.id) : setSelectedId(m.id))}
                  menu={() => movieMenu(m)}
                />
              ))}
            </PosterGrid>
          )}
          {selecting && (
            <BulkEditBar
              service="radarr"
              count={picked.size}
              visible={items.length}
              profiles={meta.profiles.data ?? []}
              rootFolders={meta.roots.data ?? []}
              exclusionLabel={t.library.addExclusion}
              selectedIds={[...picked]}
              onSelectAll={() => setPicked(new Set(items.map((m) => m.id)))}
              onClear={() => setPicked(new Set())}
              onExit={exitSelection}
              onApply={(e) => run(() => radarr.editMovies([...picked], e), t.bulk.applied(picked.size))}
              onDelete={async (o) => {
                const ids = [...picked];
                const ok = await run(
                  async () => {
                    const n = await deleteWithTorrents("radarr", ids, o, () => radarr.deleteMovies(ids, o));
                    if (o.deleteTorrents) toast.success(t.library.torrentsDeleted(n));
                  },
                  t.bulk.deleted(ids.length),
                  [["radarr"], ["qbittorrent"]],
                );
                if (ok) setPicked(new Set());
                return ok;
              }}
            />
          )}
        </>
      )}
      <MovieDetail key={`${selectedId}:${intent ?? ""}`} movie={selected} intent={intent} onClose={() => openDetail(null)} />
      <AddMediaDialog<Movie>
        open={adding}
        onOpenChange={setAdding}
        title={t.library.addMovie}
        lookup={radarr.lookup}
        toItem={(m) => ({
          key: m.tmdbId,
          title: m.title,
          year: m.year,
          overview: m.overview,
          poster: posterUrl("radarr", { images: m.images }),
          exists: existing.has(m.tmdbId),
        })}
        preset={preset}
        profiles={meta.profiles.data ?? []}
        rootFolders={meta.roots.data ?? []}
        manualHint={t.library.addManualMovieHint}
        onAdd={async (m, o) => {
          const added = await radarr.addMovie(m, { ...o, monitored: true, minimumAvailability: preset.minimumAvailability });
          await qc.invalidateQueries({ queryKey: ["radarr"] });
          if (o.searchMode === "manual") setManualFor(added);
        }}
      />
      <ReleaseSearchDialog
        service="radarr"
        query={manualFor ? { movieId: manualFor.id } : null}
        what={manualFor?.title ?? ""}
        onClose={() => setManualFor(null)}
      />
    </Page>
  );
}
