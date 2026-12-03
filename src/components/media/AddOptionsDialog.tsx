import { useEffect, useState, type ReactNode } from "react";
import { Dialog } from "@/components/Dialog";
import { Segmented, Spinner } from "@/components/ui";
import type { QualityProfile, RootFolder } from "@/api/arr";
import type { MinimumAvailability } from "@/api/radarr";
import type { MonitorOption, SeriesType } from "@/api/sonarr";
import { seriesTypeLabel } from "@/lib/anime";
import { formatBytes } from "@/lib/format";
import { t } from "@/i18n/es";
import { Poster } from "./PosterCard";

/** Lo que se elige antes de añadir a Radarr/Sonarr. Los campos opcionales solo vienen si el diálogo los muestra. */
export interface AddOptionsChoice {
  qualityProfileId: number;
  rootFolderPath: string;
  /** Solo Sonarr. */
  seriesType?: SeriesType;
  /** Solo Sonarr. */
  monitor?: MonitorOption;
  /** Solo Radarr, con `withAvailability`. */
  minimumAvailability?: MinimumAvailability;
  /** Solo con `withSearch`: búsqueda automática al añadir. */
  search?: boolean;
}

const AVAILABILITY: MinimumAvailability[] = ["announced", "inCinemas", "released"];

function trimSlash(p?: string) {
  return (p ?? "").replace(/[\\/]+$/, "");
}

/** Carpeta de la lista que coincide con `path` aunque difiera la barra final; si no está, la propia ruta. */
function matchRoot(roots: RootFolder[], path?: string) {
  if (!path) return roots[0]?.path ?? "";
  return roots.find((r) => trimSlash(r.path) === trimSlash(path))?.path ?? path;
}

/**
 * Opciones antes de añadir una película o serie (perfil de calidad, carpeta raíz y, según el caso,
 * tipo de serie, qué monitorizar, disponibilidad mínima y búsqueda al añadir), con valores por defecto.
 */
export function AddOptionsDialog({
  open,
  service,
  dialogTitle,
  itemTitle,
  year,
  poster,
  hint,
  profiles,
  roots,
  defaults,
  withSearch,
  withAvailability,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  service: "radarr" | "sonarr";
  dialogTitle: string;
  itemTitle: string;
  year?: number;
  poster?: string;
  hint?: ReactNode;
  profiles: QualityProfile[];
  roots: RootFolder[];
  defaults: Partial<AddOptionsChoice>;
  withSearch?: boolean;
  withAvailability?: boolean;
  confirmLabel?: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (c: AddOptionsChoice) => void;
}) {
  const [profileId, setProfileId] = useState<number | "">("");
  const [root, setRoot] = useState("");
  const [seriesType, setSeriesType] = useState<SeriesType>("standard");
  const [monitor, setMonitor] = useState<MonitorOption>("all");
  const [availability, setAvailability] = useState<MinimumAvailability>("released");
  const [search, setSearch] = useState(true);

  // Se rellenan al abrir y si cambian los valores por defecto (p. ej. al llegar perfiles y carpetas).
  const defaultsKey = JSON.stringify([defaults, profiles.map((p) => p.id), roots.map((r) => r.path)]);
  useEffect(() => {
    if (!open) return;
    const wanted = defaults.qualityProfileId;
    setProfileId(wanted && profiles.some((p) => p.id === wanted) ? wanted : (profiles[0]?.id ?? wanted ?? ""));
    setRoot(matchRoot(roots, defaults.rootFolderPath));
    setSeriesType(defaults.seriesType ?? "standard");
    setMonitor(defaults.monitor ?? "all");
    setAvailability(defaults.minimumAvailability ?? "released");
    setSearch(defaults.search ?? true);
  }, [open, defaultsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const rootOptions: { key: string | number; path: string; freeSpace?: number | null }[] = roots.map((f) => ({
    key: f.id,
    path: f.path,
    freeSpace: f.freeSpace,
  }));
  if (root && !roots.some((f) => f.path === root)) rootOptions.unshift({ key: root, path: root });

  const ready = profileId !== "" && !!root;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onCancel()} title={dialogTitle} wide>
      {open && (
        <div className="flex gap-5">
          <Poster src={poster} title={itemTitle} className="w-36 shrink-0 max-sm:hidden" />
          <form
            className="flex min-w-0 flex-1 flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (profileId === "" || !root) return;
              onConfirm({
                qualityProfileId: profileId,
                rootFolderPath: root,
                ...(service === "sonarr" ? { seriesType, monitor } : {}),
                ...(withAvailability ? { minimumAvailability: availability } : {}),
                ...(withSearch ? { search } : {}),
              });
            }}
          >
            <div>
              <h3 className="text-lg font-semibold">
                {itemTitle} {year ? <span className="text-muted">({year})</span> : null}
              </h3>
              {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
            </div>
            <label>
              <span className="label">{t.library.qualityProfile}</span>
              <select className="input" value={profileId} onChange={(e) => setProfileId(Number(e.target.value))}>
                {profiles.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">{t.library.rootFolder}</span>
              <select className="input" value={root} onChange={(e) => setRoot(e.target.value)}>
                {rootOptions.map((f) => (
                  <option key={f.key} value={f.path}>
                    {f.path}
                    {f.freeSpace != null ? ` (${formatBytes(f.freeSpace)} libres)` : ""}
                  </option>
                ))}
              </select>
            </label>
            {service === "sonarr" && (
              <>
                <label>
                  <span className="label">{t.library.seriesType}</span>
                  <select className="input" value={seriesType} onChange={(e) => setSeriesType(e.target.value as SeriesType)}>
                    {(Object.keys(seriesTypeLabel) as SeriesType[]).map((v) => (
                      <option key={v} value={v}>
                        {seriesTypeLabel[v]}
                      </option>
                    ))}
                  </select>
                  {seriesType === "anime" && <span className="mt-1 block text-xs text-muted">{t.library.typeHint}</span>}
                </label>
                <label>
                  <span className="label">{t.library.monitor}</span>
                  <select className="input" value={monitor} onChange={(e) => setMonitor(e.target.value as MonitorOption)}>
                    <option value="all">{t.library.monitorAll}</option>
                    <option value="future">{t.library.monitorFuture}</option>
                    <option value="latestSeason">{t.library.monitorLatest}</option>
                  </select>
                </label>
              </>
            )}
            {withAvailability && (
              <label>
                <span className="label">{t.editMedia.minimumAvailability}</span>
                <select className="input" value={availability} onChange={(e) => setAvailability(e.target.value as MinimumAvailability)}>
                  {AVAILABILITY.map((a) => (
                    <option key={a} value={a}>
                      {t.editMedia.availability[a]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {withSearch && (
              <div>
                <span className="label">{t.library.searchOnAdd}</span>
                <Segmented<"none" | "auto">
                  label={t.library.searchOnAdd}
                  value={search ? "auto" : "none"}
                  onChange={(v) => setSearch(v === "auto")}
                  options={[
                    { value: "none", label: t.library.addNoSearch },
                    { value: "auto", label: t.library.searchAuto },
                  ]}
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>
                {t.common.cancel}
              </button>
              <button type="submit" className="btn-primary" disabled={busy || !ready}>
                {busy && <Spinner className="h-4 w-4 text-current" />}
                {confirmLabel ?? t.common.add}
              </button>
            </div>
          </form>
        </div>
      )}
    </Dialog>
  );
}
