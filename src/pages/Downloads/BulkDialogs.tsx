import { useState } from "react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/Dialog";
import { parseTags, qbit, SHARE_GLOBAL, SHARE_NONE, type QbitClient, type Torrent } from "@/api/qbit";
import { t } from "@/i18n/es";
import { errorMessage } from "@/lib/errors";

const KIB = 1024;

function Actions({ busy, onCancel, onApply }: { busy: boolean; onCancel: () => void; onApply: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      <button className="btn-ghost" onClick={onCancel}>
        {t.common.cancel}
      </button>
      <button className="btn-primary" disabled={busy} onClick={onApply}>
        {t.downloads.apply}
      </button>
    </div>
  );
}

async function apply(
  fn: () => Promise<unknown>,
  ok: string,
  done: () => void,
  setBusy: (b: boolean) => void,
  service: QbitClient["service"] = "qbittorrent",
) {
  setBusy(true);
  try {
    await fn();
    toast.success(ok);
    done();
  } catch (e) {
    toast.error(errorMessage(e, service));
  } finally {
    setBusy(false);
  }
}

/** Cambiar la categoría de uno o varios torrents (vacía = sin categoría). */
export function CategoryDialog({
  torrents,
  categories,
  onDone,
  onClose,
  client = qbit,
}: {
  torrents: Torrent[];
  categories: string[];
  onDone: () => void;
  onClose: () => void;
  client?: QbitClient;
}) {
  // Mularr no deja vaciar la categoría: sin esa opción, se parte de la actual o de la primera.
  const canClear = client.caps.clearCategory;
  const initial = torrents.length === 1 ? torrents[0].category : "";
  const [category, setCategory] = useState(canClear || categories.includes(initial) ? initial : (categories[0] ?? ""));
  const [busy, setBusy] = useState(false);
  const hashes = torrents.map((x) => x.hash);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.downloads.setCategoryTitle(torrents.length)}>
      <div className="flex flex-col gap-4">
        <label>
          <span className="label">{t.downloads.category}</span>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {canClear && <option value="">{t.downloads.noCategory}</option>}
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {!canClear && <span className="mt-1 block text-xs text-muted">{t.downloads.amule.onlyCategories}</span>}
        </label>
        <Actions
          busy={busy}
          onCancel={onClose}
          onApply={() =>
            apply(
              () => client.setCategory(hashes, category),
              t.downloads.categoryChanged,
              () => (onDone(), onClose()),
              setBusy,
              client.service,
            )
          }
        />
      </div>
    </Dialog>
  );
}

const toKib = (bytes?: number) => (bytes && bytes > 0 ? String(Math.round(bytes / KIB)) : "0");

/** Límite de bajada y subida de uno o varios torrents, en KiB/s como en qBittorrent (0 = sin límite). */
export function LimitsDialog({ torrents, onDone, onClose }: { torrents: Torrent[]; onDone: () => void; onClose: () => void }) {
  const one = torrents.length === 1 ? torrents[0] : undefined;
  const [dl, setDl] = useState(toKib(one?.dl_limit));
  const [up, setUp] = useState(toKib(one?.up_limit));
  const [busy, setBusy] = useState(false);
  const hashes = torrents.map((x) => x.hash);
  const bytes = (v: string) => Math.max(0, Math.round(Number(v) || 0)) * KIB;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.downloads.setLimitsTitle(torrents.length)}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="label">{t.downloads.dlLimit}</span>
            <input className="input" type="number" min={0} value={dl} onChange={(e) => setDl(e.target.value)} />
          </label>
          <label>
            <span className="label">{t.downloads.upLimit}</span>
            <input className="input" type="number" min={0} value={up} onChange={(e) => setUp(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-muted">{t.downloads.limitHint}</p>
        <Actions
          busy={busy}
          onCancel={onClose}
          onApply={() =>
            apply(
              () => Promise.all([qbit.setDownloadLimit(hashes, bytes(dl)), qbit.setUploadLimit(hashes, bytes(up))]),
              t.downloads.limitsChanged,
              () => (onDone(), onClose()),
              setBusy,
            )
          }
        />
      </div>
    </Dialog>
  );
}

/** Mover los archivos de uno o varios torrents a otra carpeta (ruta del equipo donde corre qBittorrent). */
export function LocationDialog({ torrents, onDone, onClose }: { torrents: Torrent[]; onDone: () => void; onClose: () => void }) {
  const paths = new Set(torrents.map((x) => x.save_path ?? ""));
  const [location, setLocation] = useState(paths.size === 1 ? [...paths][0] : "");
  const [busy, setBusy] = useState(false);
  const hashes = torrents.map((x) => x.hash);
  const value = location.trim();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.downloads.moveTitle(torrents.length)}>
      <div className="flex flex-col gap-4">
        <label>
          <span className="label">{t.downloads.moveFolder}</span>
          <input className="input font-mono text-xs" value={location} onChange={(e) => setLocation(e.target.value)} />
        </label>
        <p className="text-xs text-muted">{t.downloads.moveHint}</p>
        <Actions
          busy={busy || !value}
          onCancel={onClose}
          onApply={() =>
            apply(
              () => qbit.setLocation(hashes, value),
              t.downloads.moved,
              () => (onDone(), onClose()),
              setBusy,
            )
          }
        />
      </div>
    </Dialog>
  );
}

/** Cambiar el nombre de un torrent. */
export function RenameDialog({ torrent, onDone, onClose }: { torrent: Torrent; onDone: () => void; onClose: () => void }) {
  const [name, setName] = useState(torrent.name);
  const [busy, setBusy] = useState(false);
  const value = name.trim();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.downloads.renameTitle}>
      <div className="flex flex-col gap-4">
        <label>
          <span className="label">{t.downloads.renameLabel}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="text-xs text-muted">{t.downloads.renameHint}</p>
        <Actions
          busy={busy || !value}
          onCancel={onClose}
          onApply={() =>
            apply(
              () => qbit.rename(torrent.hash, value),
              t.downloads.renamed,
              () => (onDone(), onClose()),
              setBusy,
            )
          }
        />
      </div>
    </Dialog>
  );
}

/** Estado de una etiqueta entre los torrents elegidos: todos la tienen, ninguno o solo algunos. */
type TagState = boolean | "mixed";

function TagCheckbox({ state, label, onToggle }: { state: TagState; label: string; onToggle: () => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
      <input
        type="checkbox"
        checked={state === true}
        ref={(el) => {
          if (el) el.indeterminate = state === "mixed";
        }}
        onChange={onToggle}
      />
      {label}
    </label>
  );
}

/** Añadir y quitar etiquetas de uno o varios torrents; también se pueden crear etiquetas nuevas. */
export function TagsDialog({
  torrents,
  allTags,
  onDone,
  onClose,
}: {
  torrents: Torrent[];
  allTags: string[];
  onDone: () => void;
  onClose: () => void;
}) {
  const hashes = torrents.map((x) => x.hash);
  const names = [...new Set([...allTags, ...torrents.flatMap((x) => parseTags(x.tags))])].sort((a, b) => a.localeCompare(b, "es"));
  const initial = Object.fromEntries(
    names.map((name): [string, TagState] => {
      const n = torrents.filter((x) => parseTags(x.tags).includes(name)).length;
      return [name, n === 0 ? false : n === torrents.length ? true : "mixed"];
    }),
  );
  const [state, setState] = useState<Record<string, TagState>>(initial);
  const [fresh, setFresh] = useState("");
  const [busy, setBusy] = useState(false);
  const newTags = [...new Set(parseTags(fresh))].filter((x) => !names.includes(x));
  const toAdd = [...names.filter((n) => state[n] === true && initial[n] !== true), ...newTags];
  const toRemove = names.filter((n) => state[n] === false && initial[n] !== false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.downloads.setTagsTitle(torrents.length)}>
      <div className="flex flex-col gap-4">
        <p className="text-xs text-muted">{t.downloads.tagsHint}</p>
        {names.length === 0 ? (
          <p className="text-sm text-muted">{t.downloads.tagsNone}</p>
        ) : (
          <ul className="grid max-h-60 grid-cols-1 gap-x-3 overflow-y-auto sm:grid-cols-2">
            {names.map((name) => (
              <li key={name}>
                <TagCheckbox
                  state={state[name]}
                  label={name}
                  onToggle={() => setState((s) => ({ ...s, [name]: s[name] === true ? false : true }))}
                />
              </li>
            ))}
          </ul>
        )}
        <label>
          <span className="label">{t.downloads.tagsNew}</span>
          <input className="input" value={fresh} onChange={(e) => setFresh(e.target.value)} />
        </label>
        <Actions
          busy={busy}
          onCancel={onClose}
          onApply={() =>
            apply(
              async () => {
                if (toAdd.length) await qbit.addTags(hashes, toAdd);
                if (toRemove.length) await qbit.removeTags(hashes, toRemove);
              },
              t.downloads.tagsChanged,
              () => (onDone(), onClose()),
              setBusy,
            )
          }
        />
      </div>
    </Dialog>
  );
}

type ShareMode = "keep" | "global" | "none" | "value";
interface ShareField {
  mode: ShareMode;
  value: string;
}

const shareField = (v: number | undefined): ShareField =>
  v === undefined || v === SHARE_GLOBAL ? { mode: "global", value: "" } : v === SHARE_NONE ? { mode: "none", value: "" } : { mode: "value", value: String(v) };

/** Valor que se manda a qBittorrent para un campo; `undefined` si el valor escrito no vale. */
function shareValue(f: ShareField, current: number | undefined, integer: boolean): number | undefined {
  if (f.mode === "keep") return current ?? SHARE_GLOBAL;
  if (f.mode === "global") return SHARE_GLOBAL;
  if (f.mode === "none") return SHARE_NONE;
  const n = Number(f.value.replace(",", "."));
  if (f.value.trim() === "" || !Number.isFinite(n) || n < 0) return undefined;
  return integer ? Math.round(n) : n;
}

function ShareInput({ label, field, onChange, bulk, step }: { label: string; field: ShareField; onChange: (f: ShareField) => void; bulk: boolean; step: number }) {
  const modes: ShareMode[] = bulk ? ["keep", "global", "none", "value"] : ["global", "none", "value"];
  return (
    <div className="grid grid-cols-2 items-end gap-3">
      <label>
        <span className="label">{label}</span>
        <select className="input" value={field.mode} onChange={(e) => onChange({ ...field, mode: e.target.value as ShareMode })}>
          {modes.map((m) => (
            <option key={m} value={m}>
              {t.downloads.shareMode[m]}
            </option>
          ))}
        </select>
      </label>
      {field.mode === "value" && (
        <input
          className="input"
          inputMode={step < 1 ? "decimal" : "numeric"}
          aria-label={`${label}: ${t.downloads.shareValue}`}
          value={field.value}
          onChange={(e) => onChange({ ...field, value: e.target.value })}
        />
      )}
    </div>
  );
}

/**
 * Ratio y tiempo máximos de siembra de uno o varios torrents: el global, sin límite o uno propio.
 * Con varios torrents, «No cambiar» respeta lo que cada uno tenga ahora (qBittorrent exige mandar los tres valores a la vez).
 */
export function ShareLimitsDialog({ torrents, onDone, onClose }: { torrents: Torrent[]; onDone: () => void; onClose: () => void }) {
  const bulk = torrents.length !== 1;
  const one = torrents.length === 1 ? torrents[0] : undefined;
  const [ratio, setRatio] = useState<ShareField>(bulk ? { mode: "keep", value: "" } : shareField(one?.ratio_limit));
  const [time, setTime] = useState<ShareField>(bulk ? { mode: "keep", value: "" } : shareField(one?.seeding_time_limit));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    // Cada torrent puede acabar con valores distintos: se agrupan los que coinciden para hacer una llamada por grupo.
    const groups = new Map<string, { hashes: string[]; ratioLimit: number; seedingTimeLimit: number; inactiveSeedingTimeLimit: number }>();
    for (const x of torrents) {
      const ratioLimit = shareValue(ratio, x.ratio_limit, false);
      const seedingTimeLimit = shareValue(time, x.seeding_time_limit, true);
      if (ratioLimit === undefined || seedingTimeLimit === undefined) throw new Error(t.downloads.invalidValue);
      const inactiveSeedingTimeLimit = x.inactive_seeding_time_limit ?? SHARE_GLOBAL;
      const key = `${ratioLimit}|${seedingTimeLimit}|${inactiveSeedingTimeLimit}`;
      const g = groups.get(key) ?? { hashes: [], ratioLimit, seedingTimeLimit, inactiveSeedingTimeLimit };
      g.hashes.push(x.hash);
      groups.set(key, g);
    }
    await Promise.all([...groups.values()].map(({ hashes, ...limits }) => qbit.setShareLimits(hashes, limits)));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.downloads.shareTitle(torrents.length)}>
      <div className="flex flex-col gap-4">
        <ShareInput label={t.downloads.shareRatio} field={ratio} onChange={setRatio} bulk={bulk} step={0.1} />
        <ShareInput label={t.downloads.shareTime} field={time} onChange={setTime} bulk={bulk} step={1} />
        <p className="text-xs text-muted">{t.downloads.shareHint}</p>
        <Actions
          busy={busy}
          onCancel={onClose}
          onApply={() =>
            apply(
              save,
              t.downloads.shareChanged,
              () => (onDone(), onClose()),
              setBusy,
            )
          }
        />
      </div>
    </Dialog>
  );
}

const MIB = KIB * KIB;
type Unit = "KiB" | "MiB";

/** La unidad en la que se lee mejor un límite: MiB/s si es un número redondo de MiB, KiB/s si no. */
const bestUnit = (bytes: number): Unit => (bytes >= MIB && bytes % MIB === 0 ? "MiB" : "KiB");
const unitSize = (u: Unit) => (u === "MiB" ? MIB : KIB);
const numberIn = (bytes: number, u: Unit) => (bytes > 0 ? String(Math.round((bytes / unitSize(u)) * 100) / 100) : "0");

function SpeedField({ label, value, unit, onValue, onUnit }: { label: string; value: string; unit: Unit; onValue: (v: string) => void; onUnit: (u: Unit) => void }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-2">
        <input className="input" inputMode="decimal" aria-label={label} value={value} onChange={(e) => onValue(e.target.value)} />
        <select className="input w-auto" aria-label={`${label}: ${t.downloads.unit}`} value={unit} onChange={(e) => onUnit(e.target.value as Unit)}>
          <option value="KiB">{t.downloads.unitKiB}</option>
          <option value="MiB">{t.downloads.unitMiB}</option>
        </select>
      </div>
    </div>
  );
}

/** Límites globales de bajada y subida de qBittorrent, en KiB/s o MiB/s (0 = sin límite). */
export function GlobalLimitsDialog({ dl, up, onDone, onClose }: { dl: number; up: number; onDone: () => void; onClose: () => void }) {
  const [dlUnit, setDlUnit] = useState<Unit>(bestUnit(dl));
  const [upUnit, setUpUnit] = useState<Unit>(bestUnit(up));
  const [dlValue, setDlValue] = useState(numberIn(dl, bestUnit(dl)));
  const [upValue, setUpValue] = useState(numberIn(up, bestUnit(up)));
  const [busy, setBusy] = useState(false);
  const bytes = (v: string, u: Unit) => Math.max(0, Math.round((Number(v.replace(",", ".")) || 0) * unitSize(u)));
  // Al cambiar de unidad se conserva la velocidad: 1024 KiB/s pasa a 1 MiB/s.
  const convert = (v: string, from: Unit, to: Unit) => numberIn(bytes(v, from), to);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.downloads.globalLimitsTitle}>
      <div className="flex flex-col gap-4">
        <SpeedField
          label={t.downloads.globalDl}
          value={dlValue}
          unit={dlUnit}
          onValue={setDlValue}
          onUnit={(u) => (setDlValue(convert(dlValue, dlUnit, u)), setDlUnit(u))}
        />
        <SpeedField
          label={t.downloads.globalUp}
          value={upValue}
          unit={upUnit}
          onValue={setUpValue}
          onUnit={(u) => (setUpValue(convert(upValue, upUnit, u)), setUpUnit(u))}
        />
        <p className="text-xs text-muted">{t.downloads.globalHint}</p>
        <Actions
          busy={busy}
          onCancel={onClose}
          onApply={() =>
            apply(
              () => Promise.all([qbit.setGlobalDownloadLimit(bytes(dlValue, dlUnit)), qbit.setGlobalUploadLimit(bytes(upValue, upUnit))]),
              t.downloads.globalSaved,
              () => (onDone(), onClose()),
              setBusy,
            )
          }
        />
      </div>
    </Dialog>
  );
}
