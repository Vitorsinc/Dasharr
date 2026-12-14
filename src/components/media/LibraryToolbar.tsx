import { useState } from "react";
import { ArrowDownWideNarrow, CheckSquare, LayoutGrid, List, Search, SlidersHorizontal } from "lucide-react";
import { Segmented } from "@/components/ui";
import { useIsNarrow } from "@/hooks/useIsNarrow";
import { cn } from "@/lib/cn";
import { t } from "@/i18n/es";
import type { RatingSource } from "@/hooks/usePrefs";
import type { Tag } from "@/api/arrManage";
import type { LibFilter, LibraryView, LibSort, WatchFilter } from "./library";
import { ratingName } from "./RatingBadges";

export function LibraryToolbar({
  query,
  onQuery,
  filter,
  onFilter,
  sort,
  onSort,
  series,
  ratingSources = [],
  tags = [],
  tag = null,
  onTag,
  selecting,
  onSelecting,
  watch,
  onWatch,
  view,
  onView,
}: {
  query: string;
  onQuery: (v: string) => void;
  filter: LibFilter;
  onFilter: (v: LibFilter) => void;
  sort: LibSort;
  onSort: (v: LibSort) => void;
  series?: boolean;
  /** Notas visibles por las que se puede ordenar. */
  ratingSources?: RatingSource[];
  /** Etiquetas del *arr para filtrar; sin etiquetas no se ve el filtro. */
  tags?: Tag[];
  tag?: number | null;
  onTag?: (id: number | null) => void;
  /** Modo selección para la edición masiva. */
  selecting?: boolean;
  onSelecting?: (v: boolean) => void;
  /** Filtro por lo que has visto tú; solo aparece si has elegido tu usuario de Plex. */
  watch?: WatchFilter;
  onWatch?: (v: WatchFilter) => void;
  /** Lista o cuadrícula (solo en el móvil). */
  view?: LibraryView;
  onView?: (v: LibraryView) => void;
}) {
  const narrow = useIsNarrow();
  const [showFilters, setShowFilters] = useState(false);
  const tagSelect = tags.length > 0 && onTag && (
    <select
      className="input w-auto"
      aria-label={t.manage.tags.filter}
      value={tag ?? ""}
      onChange={(e) => onTag(e.target.value ? Number(e.target.value) : null)}
    >
      <option value="">{t.manage.tags.allTags}</option>
      {[...tags]
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
    </select>
  );
  const watchSelect = watch && onWatch && (
    <select
      className="input w-auto"
      aria-label={t.myWatch.filterLabel}
      value={watch}
      onChange={(e) => onWatch(e.target.value as WatchFilter)}
    >
      <option value="all">{t.myWatch.filterAll}</option>
      <option value="seen">{t.myWatch.filterSeen}</option>
      <option value="started">{t.myWatch.filterStarted}</option>
      <option value="unseen">{t.myWatch.filterUnseen}</option>
    </select>
  );
  const sortOptions = (
    <>
      <option value="title">{t.library.sortTitle}</option>
      <option value="added">{t.library.sortAdded}</option>
      <option value="year">{t.library.sortYear}</option>
      {ratingSources.map((s) => (
        <option key={s} value={`rating:${s}`}>
          {t.library.sortRating(ratingName(s))}
        </option>
      ))}
    </>
  );
  const filterOptions: { value: LibFilter; label: string }[] = [
    { value: "all", label: series ? t.library.allSeries : t.library.all },
    { value: "downloaded", label: series ? t.library.downloadedSeries : t.library.downloaded },
    { value: "missing", label: t.library.missing },
    { value: "monitored", label: t.library.monitored },
  ];

  if (narrow) {
    const hasExtra = !!(tagSelect || watchSelect);
    const extraActive = tag != null || (watch != null && watch !== "all");
    const pill = "flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-medium";
    const iconBtn = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface";
    return (
      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            className="input h-11 rounded-full pl-10"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={t.library.searchPlaceholder}
            aria-label={t.library.searchPlaceholder}
          />
        </div>
        <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4" role="tablist" aria-label="Filtro">
          {filterOptions.map((o) => (
            <button
              key={o.value}
              type="button"
              role="tab"
              aria-selected={filter === o.value}
              onClick={() => onFilter(o.value)}
              className={cn(
                "h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold transition-colors",
                filter === o.value ? "bg-accent/20 text-accent" : "text-muted active:bg-fg/5",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label className={cn(pill, "relative min-w-0 flex-1")}>
            <span className="sr-only">{t.library.sortBy}</span>
            <ArrowDownWideNarrow className="h-4 w-4 shrink-0 text-accent" aria-hidden />
            <select
              className="min-w-0 flex-1 appearance-none truncate bg-transparent outline-none"
              aria-label={t.library.sortBy}
              value={sort}
              onChange={(e) => onSort(e.target.value as LibSort)}
            >
              {sortOptions}
            </select>
          </label>
          {hasExtra && (
            <button
              type="button"
              className={cn(pill, "shrink-0", (showFilters || extraActive) && "border-accent/60 text-accent")}
              aria-expanded={showFilters}
              onClick={() => setShowFilters((v) => !v)}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              {t.library.filters}
            </button>
          )}
          {onSelecting && (
            <button
              type="button"
              className={cn(iconBtn, selecting && "border-accent bg-accent text-accent-fg")}
              aria-pressed={!!selecting}
              title={t.bulk.select}
              aria-label={t.bulk.select}
              onClick={() => onSelecting(!selecting)}
            >
              <CheckSquare className="h-4 w-4" aria-hidden />
            </button>
          )}
          {view && onView && (
            <button
              type="button"
              className={iconBtn}
              title={view === "list" ? t.library.viewGrid : t.library.viewList}
              aria-label={view === "list" ? t.library.viewGrid : t.library.viewList}
              onClick={() => onView(view === "list" ? "grid" : "list")}
            >
              {view === "list" ? <LayoutGrid className="h-4 w-4" aria-hidden /> : <List className="h-4 w-4" aria-hidden />}
            </button>
          )}
        </div>
        {hasExtra && showFilters && (
          <div className="flex flex-wrap gap-2 [&>select]:flex-1">
            {tagSelect}
            {watchSelect}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative w-64">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          className="input pl-9"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={t.library.searchPlaceholder}
          aria-label={t.library.searchPlaceholder}
        />
      </div>
      <Segmented<LibFilter> label="Filtro" value={filter} onChange={onFilter} options={filterOptions} />
      {tagSelect}
      {watchSelect}
      <label className="ml-auto flex items-center gap-2 text-sm text-muted">
        {t.library.sortBy}
        <select className="input w-auto" value={sort} onChange={(e) => onSort(e.target.value as LibSort)}>
          {sortOptions}
        </select>
      </label>
      {onSelecting && (
        <button
          className={selecting ? "btn-primary" : "btn-outline"}
          aria-pressed={!!selecting}
          title={t.bulk.selectHint}
          onClick={() => onSelecting(!selecting)}
        >
          <CheckSquare className="h-4 w-4" aria-hidden /> {t.bulk.select}
        </button>
      )}
    </div>
  );
}
