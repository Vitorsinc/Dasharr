import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Cpu, Library, Palette, Plug, ScrollText, Server, Upload, type LucideIcon } from "lucide-react";
import { Navigate, useParams } from "react-router-dom";
import { TabNav } from "@/components/TabNav";
import { toast } from "@/lib/toast";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { isMobile } from "@/lib/platform";
import { Page } from "@/components/Page";
import { Loading, Segmented, Toggle } from "@/components/ui";
import { t } from "@/i18n/es";
import { isApiError, SERVICE_KINDS, type ServiceKind } from "@/lib/types";
import { useIsConfigured, useSettings } from "@/hooks/useSettings";
import { SERVICES_SETTINGS_PATH, serviceSettingsPath } from "@/lib/settingsPaths";
import { isManageable, manageTabsFor } from "@/pages/Manage";
import radarrLogo from "@/assets/services/radarr.svg";
import sonarrLogo from "@/assets/services/sonarr.svg";
import prowlarrLogo from "@/assets/services/prowlarr.svg";
import bazarrLogo from "@/assets/services/bazarr.svg";
import qbittorrentLogo from "@/assets/services/qbittorrent.svg";
import tracearrLogo from "@/assets/services/tracearr.svg";
import plexLogo from "@/assets/services/plex.svg";
import seerrLogo from "@/assets/services/seerr.svg";
import beszelLogo from "@/assets/services/beszel.svg";
import amuleLogo from "@/assets/services/amule.svg";
import { useConnectionStates } from "@/hooks/useConnectionStates";
import { faClearQueue } from "@/api/filmaffinity";
import { lbClearQueue } from "@/api/letterboxd";
import { RatingIcon, ratingName } from "@/components/media/RatingBadges";
import {
  RATING_SOURCES,
  SERVER_FIELDS,
  usePrefs,
  type LibraryDefaults,
  type RatingSource,
  type SearchOnAdd,
  type ServerField,
  type Theme,
} from "@/hooks/usePrefs";
import { ServiceForm } from "./ServiceForm";
import { GoogleSync } from "./GoogleSync";
import { parseConfigFile } from "@/lib/importConfig";
import { openExternal, saveService } from "@/lib/tauri";
import { tmdbSaveKey } from "@/api/tmdb";
import { useTmdbHasKey } from "@/hooks/useMovieReleases";
import { COUNTRIES } from "@/lib/countries";
import { runUpdateCheck, startUpdate, useUpdateState } from "@/hooks/useUpdates";
import { versionLabel } from "@/lib/version";
import { errorMessage } from "@/lib/errors";
import { settingsKey } from "@/hooks/useSettings";
import { useRadarrMeta, useSonarrMeta } from "@/hooks/useArr";
import { AVAILABILITIES, defaultsFor, movieDefaultsFor, type SeriesKind } from "@/lib/anime";
import type { QualityProfile, RootFolder } from "@/api/arr";
import type { MinimumAvailability } from "@/api/radarr";
import type { MonitorOption } from "@/api/sonarr";
import { LogsPanel } from "@/pages/Logs";
import { cn } from "@/lib/cn";
import { useTracearrUsers } from "@/hooks/useTracearr";
import { useMyWatchedCheck } from "@/hooks/useMyWatched";
import { userLabel } from "@/api/tracearr";
import { Avatar } from "@/components/Avatar";
import { usePlexAvatar } from "@/hooks/usePlexAvatars";

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

function ImportButton({ onImported }: { onImported: () => void }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  async function onFile(file: File) {
    try {
      const services = parseConfigFile(await readText(file));
      for (const s of services) await saveService(s.service, s.config, s.secrets);
      await qc.invalidateQueries();
      await qc.refetchQueries({ queryKey: settingsKey });
      onImported();
      toast.success(t.settings.imported(services.length), { description: t.settings.importHint });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      if (input.current) input.current.value = "";
    }
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label={t.settings.import}
        onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
      />
      <button className="btn-outline" onClick={() => input.current?.click()}>
        <Upload className="h-4 w-4" /> {t.settings.import}
      </button>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 p-4">
      <span className="text-sm">{label}</span>
      {children}
    </div>
  );
}

function Appearance() {
  const [prefs, setPrefs] = usePrefs();
  return (
    <section className="card divide-y divide-border">
      <Row label={t.settings.theme}>
        <Segmented<Theme>
          label={t.settings.theme}
          value={prefs.theme}
          onChange={(theme) => setPrefs({ theme })}
          options={[
            { value: "dark", label: t.settings.themeDark },
            { value: "light", label: t.settings.themeLight },
            { value: "system", label: t.settings.themeSystem },
          ]}
        />
      </Row>
    </section>
  );
}

function Notifications() {
  const [prefs, setPrefs] = usePrefs();
  return (
    <section className="card divide-y divide-border">
      <Row label={t.settings.notifications}>
        <Toggle label={t.settings.notifications} checked={prefs.notifications} onChange={(notifications) => setPrefs({ notifications })} />
      </Row>
      <Row label={t.settings.plexNotifications}>
        <Toggle
          label={t.settings.plexNotifications}
          checked={prefs.plexNotifications}
          onChange={(plexNotifications) => setPrefs({ plexNotifications })}
        />
      </Row>
    </section>
  );
}

function UserChoice({ name, username, selected, onPick }: { name: string; username?: string; selected: boolean; onPick: () => void }) {
  const avatar = usePlexAvatar(username);
  return (
    <button
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className={cn(
        "flex items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
        selected ? "border-plex bg-plex/10 font-medium" : "border-border hover:border-plex/60",
      )}
    >
      {username !== undefined ? <Avatar name={name} sources={[avatar]} className="h-7 w-7" /> : <span className="h-7 w-7" aria-hidden />}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {selected && username !== undefined && <span className="chip bg-plex/15 text-plex">{t.myWatch.me}</span>}
    </button>
  );
}

/** Ajustes → Contenido: cuál de los usuarios de Plex (personas de Tracearr) eres tú. */
function MyPlexUser() {
  const [prefs, setPrefs] = usePrefs();
  const users = useTracearrUsers();
  const check = useMyWatchedCheck();
  if (users.configured === false) return <p className="card p-4 text-sm text-muted">{t.myWatch.needTracearr}</p>;
  if (users.isLoading || users.configured === undefined) return <Loading />;
  if (users.isError) return <p className="card p-4 text-sm text-danger">{errorMessage(users.error, "tracearr")}</p>;
  return (
    <section className="card flex flex-col gap-3 p-4" aria-label={t.myWatch.settingsTitle}>
      <div role="radiogroup" aria-label={t.myWatch.settingsTitle} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {(users.data ?? []).map((u) => (
          <UserChoice
            key={u.id}
            name={userLabel(u)}
            username={u.username}
            selected={prefs.watchUserId === u.id}
            onPick={() => setPrefs({ watchUserId: u.id })}
          />
        ))}
        <UserChoice name={t.myWatch.nobody} selected={!prefs.watchUserId} onPick={() => setPrefs({ watchUserId: null })} />
      </div>
      {prefs.watchUserId && check.isError && (
        <p className="text-sm text-warning">
          {isApiError(check.error) && check.error.kind === "Http" && check.error.status === 404 ? t.myWatch.oldTracearr : errorMessage(check.error, "tracearr")}
        </p>
      )}
    </section>
  );
}

function Autostart() {
  const [autostart, setAutostart] = useState<boolean | null>(null);
  useEffect(() => {
    isEnabled().then(setAutostart, () => setAutostart(null));
  }, []);
  const toggleAutostart = async (v: boolean) => {
    try {
      await (v ? enable() : disable());
      setAutostart(v);
    } catch {
      /* no disponible fuera de la app de escritorio */
    }
  };
  if (autostart === null) return null;
  return (
    <section className="card">
      <Row label={t.settings.autostart}>
        <Toggle label={t.settings.autostart} checked={autostart} onChange={toggleAutostart} />
      </Row>
    </section>
  );
}

/** Ajustes → Servicios → Beszel: qué datos de cada servidor salen en Inicio. */
function ServerFieldsSettings() {
  const [prefs, setPrefs] = usePrefs();
  const toggle = (f: ServerField, show: boolean) =>
    setPrefs({ hiddenServerFields: show ? prefs.hiddenServerFields.filter((h) => h !== f) : [...prefs.hiddenServerFields, f] });
  return (
    <section className="card p-5" aria-label={t.server.fieldsTitle}>
      <h2 className="text-base font-semibold">{t.server.fieldsTitle}</h2>
      <p className="mb-2 text-sm text-muted">{t.server.fieldsHint}</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3">
        {SERVER_FIELDS.map((f) => (
          <div key={f} className="flex items-center justify-between gap-4 py-2 pr-6">
            <span className="text-sm">{t.server.fields[f]}</span>
            <Toggle label={t.server.fields[f]} checked={!prefs.hiddenServerFields.includes(f)} onChange={(v) => toggle(f, v)} />
          </div>
        ))}
      </div>
    </section>
  );
}

function RatingsSettings() {
  const [prefs, setPrefs] = usePrefs();
  const label = ratingName;
  const toggle = (s: RatingSource, show: boolean) => {
    setPrefs({ hiddenRatings: show ? prefs.hiddenRatings.filter((h) => h !== s) : [...prefs.hiddenRatings, s] });
    if (s === "filmaffinity" && !show) faClearQueue().catch(() => {});
    if (s === "letterboxd" && !show) lbClearQueue().catch(() => {});
  };
  return (
    <section className="card grid divide-border sm:grid-cols-2" aria-label={t.settings.ratings}>
      {RATING_SOURCES.map((s) => (
        <div key={s} className="flex items-center justify-between gap-4 p-4">
          <span className="flex items-center gap-2.5 text-sm">
            <RatingIcon source={s} className="h-5 w-5" />
            {label(s)}
          </span>
          <Toggle label={label(s)} checked={!prefs.hiddenRatings.includes(s)} onChange={(v) => toggle(s, v)} />
        </div>
      ))}
    </section>
  );
}

/** Un bloque de valores por defecto al añadir: carpeta, perfil y los extras de cada servicio (`children`) y la búsqueda. */
function AddDefaultsCard({
  name,
  roots,
  profiles,
  value,
  onChange,
  children,
}: {
  name: string;
  roots: RootFolder[];
  profiles: QualityProfile[];
  value: { rootFolderPath?: string; qualityProfileId?: number; searchMode: SearchOnAdd };
  onChange: (patch: Partial<LibraryDefaults>) => void;
  children?: ReactNode;
}) {
  return (
    <section className="card flex flex-col gap-4 p-4" aria-label={`${t.settings.addDefaults} ${name}`}>
      <h3 className="text-sm font-semibold">{name}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="label">{t.library.rootFolder}</span>
          <select
            className="input"
            aria-label={`${t.library.rootFolder} ${name}`}
            value={value.rootFolderPath}
            onChange={(e) => onChange({ rootFolderPath: e.target.value })}
          >
            {roots.map((r) => (
              <option key={r.id} value={r.path}>
                {r.path}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t.library.qualityProfile}</span>
          <select
            className="input"
            aria-label={`${t.library.qualityProfile} ${name}`}
            value={value.qualityProfileId}
            onChange={(e) => onChange({ qualityProfileId: Number(e.target.value) })}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {children}
        <div>
          <span className="label">{t.library.searchOnAdd}</span>
          <Segmented<SearchOnAdd>
            label={`${t.library.searchOnAdd} ${name}`}
            value={value.searchMode}
            onChange={(searchMode) => onChange({ searchMode })}
            options={[
              { value: "none", label: t.library.addNoSearch },
              { value: "auto", label: t.library.searchAuto },
              { value: "manual", label: t.releases.manual },
            ]}
          />
        </div>
      </div>
    </section>
  );
}

function MovieDefaults() {
  const meta = useRadarrMeta();
  const [prefs, setPrefs] = usePrefs();
  const roots = meta.roots.data ?? [];
  const profiles = meta.profiles.data ?? [];
  if (meta.roots.configured === false)
    return <section className="card p-4 text-sm text-muted">{t.settings.movieDefaultsNeedRadarr}</section>;
  if (meta.roots.isLoading || meta.profiles.isLoading) return <Loading />;
  if (!roots.length || !profiles.length) return null;
  const d = movieDefaultsFor(roots, profiles, prefs.movieDefaults);
  const name = t.nav.movies;
  return (
    <div className="flex flex-col gap-3" role="group" aria-label={t.settings.movieDefaults}>
      <AddDefaultsCard name={name} roots={roots} profiles={profiles} value={d} onChange={(patch) => setPrefs({ movieDefaults: { ...d, ...patch } })}>
        <label>
          <span className="label">{t.editMedia.minimumAvailability}</span>
          <select
            className="input"
            aria-label={`${t.editMedia.minimumAvailability} ${name}`}
            value={d.minimumAvailability}
            onChange={(e) => setPrefs({ movieDefaults: { ...d, minimumAvailability: e.target.value as MinimumAvailability } })}
          >
            {AVAILABILITIES.map((a) => (
              <option key={a} value={a}>
                {t.editMedia.availability[a]}
              </option>
            ))}
          </select>
        </label>
      </AddDefaultsCard>
    </div>
  );
}

function SeriesDefaults() {
  const meta = useSonarrMeta();
  const [prefs, setPrefs] = usePrefs();
  const roots = meta.roots.data ?? [];
  const profiles = meta.profiles.data ?? [];
  if (meta.roots.configured === false)
    return <section className="card p-4 text-sm text-muted">{t.settings.seriesDefaultsNeedSonarr}</section>;
  if (meta.roots.isLoading || meta.profiles.isLoading) return <Loading />;
  if (!roots.length || !profiles.length) return null;
  const set = (kind: SeriesKind, patch: Partial<LibraryDefaults>) =>
    setPrefs({
      seriesDefaults: {
        ...prefs.seriesDefaults,
        [kind]: { ...defaultsFor(kind, roots, profiles, prefs.seriesDefaults[kind]), ...patch },
      },
    });
  return (
    <div className="grid gap-3 lg:grid-cols-2" role="group" aria-label={t.settings.seriesDefaults}>
      {(["series", "anime"] as const).map((kind) => {
        const d = defaultsFor(kind, roots, profiles, prefs.seriesDefaults[kind]);
        const name = kind === "anime" ? t.nav.anime : t.nav.series;
        return (
          <AddDefaultsCard key={kind} name={name} roots={roots} profiles={profiles} value={d} onChange={(patch) => set(kind, patch)}>
            <label>
              <span className="label">{t.library.monitor}</span>
              <select
                className="input"
                aria-label={`${t.library.monitor} ${name}`}
                value={d.monitor}
                onChange={(e) => set(kind, { monitor: e.target.value as MonitorOption })}
              >
                <option value="all">{t.library.monitorAll}</option>
                <option value="future">{t.library.monitorFuture}</option>
                <option value="latestSeason">{t.library.monitorLatest}</option>
              </select>
            </label>
          </AddDefaultsCard>
        );
      })}
    </div>
  );
}

function MovieReleasesSettings() {
  const qc = useQueryClient();
  const [prefs, setPrefs] = usePrefs();
  const hasKey = useTmdbHasKey().data === true;
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(value: string) {
    setBusy(true);
    try {
      await tmdbSaveKey(value);
      setKey("");
      await qc.invalidateQueries({ queryKey: ["tmdb"] });
      toast.success(value ? t.premieres.tmdbSaved : t.premieres.tmdbRemoved);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card divide-y divide-border" aria-label={t.premieres.title}>
      <label className="flex flex-wrap items-center justify-between gap-4 p-4">
        <span>
          <span className="block text-sm">{t.premieres.country}</span>
          <span className="block text-xs text-muted">{t.premieres.countryHint}</span>
        </span>
        <select className="input w-56" value={prefs.releaseCountry} onChange={(e) => setPrefs({ releaseCountry: e.target.value })}>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <form
        className="flex flex-col gap-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (key.trim()) save(key.trim());
        }}
      >
        <span className="label">{t.premieres.tmdbKey}</span>
        <div className="flex gap-2">
          <input
            className="input flex-1"
            type="password"
            aria-label={t.premieres.tmdbKey}
            placeholder={hasKey ? t.settings.savedSecret : ""}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button className="btn-primary" type="submit" disabled={busy || !key.trim()}>
            {t.premieres.save}
          </button>
          {hasKey && (
            <button className="btn-outline" type="button" disabled={busy} onClick={() => save("")}>
              {t.premieres.tmdbRemove}
            </button>
          )}
        </div>
        <span className="text-xs text-muted">
          {t.premieres.tmdbKeyHint}{" "}
          <button
            type="button"
            className="text-accent hover:underline"
            onClick={() => openExternal("https://www.themoviedb.org/settings/api")}
          >
            {t.premieres.tmdbGetKey}
          </button>
        </span>
      </form>
    </section>
  );
}

function Updates() {
  const [prefs, setPrefs] = usePrefs();
  const { available, checking, installing, progress, upToDate } = useUpdateState();
  return (
    <section className="card divide-y divide-border" aria-label={t.updates.title}>
      <div className="flex items-center justify-between gap-4 p-4">
        <div className="text-sm">
          Dasharr {versionLabel()}
          {upToDate && <span className="ml-3 text-muted">{t.updates.upToDate}</span>}
        </div>
        <button className="btn-outline" onClick={() => void runUpdateCheck({ manual: true })} disabled={checking || installing}>
          {checking ? t.updates.checking : t.updates.check}
        </button>
      </div>
      {available && (
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-accent">{t.updates.newVersion(available.version)}</span>
            <button className="btn-primary" onClick={() => void startUpdate(available)} disabled={installing}>
              {installing
                ? isMobile()
                  ? t.updates.mobileDownloading(available.version, progress)
                  : t.updates.installing(available.version)
                : t.updates.installNow}
            </button>
          </div>
          {available.notes.trim() && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted hover:text-fg">{t.updates.notes}</summary>
              <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-muted">{available.notes.trim()}</pre>
            </details>
          )}
        </div>
      )}
      {isMobile() ? (
        <p className="p-4 text-xs text-muted">{t.updates.mobileHint}</p>
      ) : (
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm">{t.updates.auto}</span>
            <span className="text-xs text-muted">{t.updates.autoHint}</span>
          </div>
          <Toggle label={t.updates.auto} checked={prefs.autoUpdate} onChange={(v) => setPrefs({ autoUpdate: v })} />
        </div>
      )}
    </section>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

const serviceLogos: Record<ServiceKind, string> = {
  radarr: radarrLogo,
  sonarr: sonarrLogo,
  prowlarr: prowlarrLogo,
  bazarr: bazarrLogo,
  qbittorrent: qbittorrentLogo,
  tracearr: tracearrLogo,
  plex: plexLogo,
  seerr: seerrLogo,
  beszel: beszelLogo,
  amule: amuleLogo,
};

const serviceTabs = SERVICE_KINDS.map((s) => ({ id: s, label: t.services[s], logo: serviceLogos[s] }));
const SERVICES_BASE = SERVICES_SETTINGS_PATH;
const CONNECTION = "conexion";

/** Ajustes → Servicios: una subpestaña por servicio; Radarr y Sonarr suman sus menús de gestión tras la conexión. */
function Services() {
  const { service: param = SERVICE_KINDS[0], section } = useParams();
  const service = SERVICE_KINDS.find((s) => s === param);
  const { data, isLoading } = useSettings();
  const { data: routes } = useConnectionStates();
  const configured = useIsConfigured(service ?? SERVICE_KINDS[0]);
  const [generation, setGeneration] = useState(0);
  if (!service) return <Navigate to={SERVICES_BASE} replace />;

  const manageable = isManageable(service);
  const manageList = manageable ? manageTabsFor(service) : [];
  const manage = section ? manageList.find((x) => x.id === section) : undefined;
  // Secciones que no existen, o gestión de un servicio sin configurar: a su pestaña de conexión.
  if (section && (!manageable || !manage || configured === false)) return <Navigate to={serviceSettingsPath(service)} replace />;
  const subTabs = manageable && configured ? [{ id: CONNECTION, label: t.manage.tabs.connection, icon: Plug }, ...manageList] : [];

  return (
    <Section title={t.settings.servicesTitle} hint={t.settings.autoSwitch}>
      <div>
        <ImportButton onImported={() => setGeneration((g) => g + 1)} />
      </div>
      <TabNav tabs={serviceTabs} current={service} base={SERVICES_BASE} label={t.settings.serviceTabsLabel} />
      {subTabs.length > 0 && (
        <TabNav
          tabs={subTabs}
          current={manage?.id ?? CONNECTION}
          base={serviceSettingsPath(service)}
          label={t.manage.tabsLabel(t.services[service])}
        />
      )}
      {manage && manageable ? (
        configured ? manage.render(service) : <Loading />
      ) : isLoading ? (
        <Loading />
      ) : (
        <>
          <ServiceForm key={`${service}-${generation}`} service={service} view={data?.[service]} route={routes?.[service]} />
          {service === "beszel" && <ServerFieldsSettings />}
        </>
      )}
    </Section>
  );
}

const tabs: { id: string; label: string; icon: LucideIcon; wide?: boolean; render: () => ReactNode }[] = [
  { id: "servicios", label: t.settings.tabs.services, icon: Server, render: () => <Services /> },
  {
    id: "contenido",
    label: t.settings.tabs.content,
    icon: Library,
    render: () => (
      <div className="flex flex-col gap-8">
        <Section title={t.myWatch.settingsTitle} hint={t.myWatch.settingsHint}>
          <MyPlexUser />
        </Section>
        <Section title={t.settings.seriesDefaults} hint={`${t.settings.seriesAddHint} ${t.settings.addDefaultsFreeleech}`}>
          <SeriesDefaults />
        </Section>
        <Section title={t.settings.movieDefaults} hint={`${t.settings.movieAddHint} ${t.settings.addDefaultsFreeleech}`}>
          <MovieDefaults />
        </Section>
        <Section title={t.settings.ratings} hint={t.settings.ratingsHint}>
          <RatingsSettings />
        </Section>
        <Section title={t.premieres.title}>
          <MovieReleasesSettings />
        </Section>
      </div>
    ),
  },
  {
    id: "aspecto",
    label: t.settings.tabs.appearance,
    icon: Palette,
    render: () => (
      <Section title={t.settings.tabs.appearance}>
        <Appearance />
      </Section>
    ),
  },
  {
    id: "notificaciones",
    label: t.settings.tabs.notifications,
    icon: Bell,
    render: () => (
      <Section title={t.settings.tabs.notifications}>
        <Notifications />
      </Section>
    ),
  },
  {
    id: "sistema",
    label: t.settings.tabs.system,
    icon: Cpu,
    render: () => (
      <div className="flex flex-col gap-8">
        <Section title={t.settings.tabs.system}>
          <Autostart />
          <Updates />
        </Section>
        <Section title={t.google.title} hint={t.google.hint}>
          <GoogleSync />
        </Section>
      </div>
    ),
  },
  { id: "registro", label: t.nav.logs, icon: ScrollText, wide: true, render: () => <LogsPanel /> },
];

export default function SettingsPage() {
  const { tab = tabs[0].id } = useParams();
  // La sincronización con Google tuvo su propia pestaña: ahora está en Sistema.
  if (tab === "google") return <Navigate to="/ajustes/sistema" replace />;
  const current = tabs.find((x) => x.id === tab);
  if (!current) return <Navigate to="/ajustes" replace />;
  return (
    <Page title={t.nav.settings}>
      <TabNav tabs={tabs} current={current.id} base="/ajustes" label={t.settings.tabs.label} />
      <div className={cn("flex flex-col gap-4", !current.wide && "max-w-4xl")}>{current.render()}</div>
    </Page>
  );
}
