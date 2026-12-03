import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ConfirmDialog, Dialog } from "@/components/Dialog";
import { ErrorPanel } from "@/components/ErrorPanel";
import { Empty, Loading, Toggle } from "@/components/ui";
import { TagPicker } from "@/components/media/TagPicker";
import type { ArrService } from "@/api/arr";
import { arrManage, termsToText, textToTerms, type ReleaseProfile, type ReleaseProfileDraft } from "@/api/arrManage";
import { useArrIndexers, useReleaseProfiles, useRun, useTags } from "@/hooks/useArrManage";
import { t } from "@/i18n/es";
import { cn } from "@/lib/cn";

const NEW: ReleaseProfileDraft = { name: "", enabled: true, required: [], ignored: [], indexerId: 0, tags: [] };

function ReleaseDialog({ service, initial, onClose }: { service: ArrService; initial: ReleaseProfile | null; onClose: () => void }) {
  const api = arrManage(service);
  const run = useRun(service);
  const tags = useTags(service);
  const indexers = useArrIndexers(service);
  const [p, setP] = useState<ReleaseProfileDraft>(initial ?? NEW);
  const [required, setRequired] = useState(termsToText(p.required));
  const [ignored, setIgnored] = useState(termsToText(p.ignored));
  const [busy, setBusy] = useState(false);
  const requiredTerms = textToTerms(required);
  const ignoredTerms = textToTerms(ignored);
  // Sonarr rechaza un perfil sin ningún término, salvo que use otra regla (fecha de emisión, packs de temporada).
  const needTerms = !requiredTerms.length && !ignoredTerms.length && !p.airDateRestriction && !p.allowSeasonPackWithoutAllEpisodesAired;
  const indexerList = indexers.data ?? [];
  const unknownIndexer = p.indexerId !== 0 && !indexerList.some((i) => i.id === p.indexerId);

  async function save() {
    setBusy(true);
    const body = { ...p, name: p.name.trim(), required: requiredTerms, ignored: ignoredTerms };
    const ok = await run(
      () => (initial ? api.updateReleaseProfile({ ...body, id: initial.id }) : api.createReleaseProfile(body)),
      initial ? t.manage.release.saved : t.manage.release.created,
      [[service, "releaseprofiles"], [service, "tags"]],
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={initial ? t.manage.release.edit : t.manage.release.add} wide>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <label className="min-w-0 flex-1">
            <span className="label">{t.manage.release.name}</span>
            <input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={p.enabled} onChange={(e) => setP({ ...p, enabled: e.target.checked })} />
            {t.manage.release.enabled}
          </label>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label>
            <span className="label">{t.manage.release.required}</span>
            <textarea
              className="input h-40 font-mono text-xs"
              value={required}
              spellCheck={false}
              placeholder={"SubsPlease\n/\\bv2\\b/i"}
              onChange={(e) => setRequired(e.target.value)}
            />
            <span className="mt-1 block text-xs text-muted">{t.manage.release.requiredHint}</span>
          </label>
          <label>
            <span className="label">{t.manage.release.ignored}</span>
            <textarea
              className="input h-40 font-mono text-xs"
              value={ignored}
              spellCheck={false}
              placeholder={"x265\n/\\bRAW\\b/i"}
              onChange={(e) => setIgnored(e.target.value)}
            />
            <span className="mt-1 block text-xs text-muted">{t.manage.release.ignoredHint}</span>
          </label>
        </div>
        {needTerms && <p className="text-xs text-warning">{t.manage.release.needTerms}</p>}
        <label>
          <span className="label">{t.manage.release.indexer}</span>
          <select className="input" value={p.indexerId} onChange={(e) => setP({ ...p, indexerId: Number(e.target.value) })}>
            <option value={0}>{t.manage.release.allIndexers}</option>
            {unknownIndexer && <option value={p.indexerId}>{`#${p.indexerId}`}</option>}
            {[...indexerList]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
          </select>
        </label>
        <div>
          <span className="label">{t.manage.release.tags}</span>
          <TagPicker tags={tags.data ?? []} value={p.tags} onChange={(v) => setP({ ...p, tags: v })} />
          <p className="mt-1 text-xs text-muted">{t.manage.release.tagsHint}</p>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button className="btn-primary" disabled={busy || needTerms} onClick={save}>
            {t.common.save}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export function ReleaseProfiles({ service }: { service: ArrService }) {
  const api = arrManage(service);
  const q = useReleaseProfiles(service);
  const tags = useTags(service);
  const indexers = useArrIndexers(service);
  const run = useRun(service);
  const [editing, setEditing] = useState<ReleaseProfile | "new" | null>(null);
  const [deleting, setDeleting] = useState<ReleaseProfile | null>(null);
  const tagName = new Map((tags.data ?? []).map((x) => [x.id, x.label]));
  const indexerName = new Map((indexers.data ?? []).map((x) => [x.id, x.name]));
  const list = [...(q.data ?? [])].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  const keys = [[service, "releaseprofiles"]];
  const nameOf = (p: ReleaseProfile) => p.name || t.manage.release.unnamed;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted">{t.manage.release.hint}</p>
        <button className="btn-primary" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" aria-hidden /> {t.manage.release.add}
        </button>
      </div>
      {q.isLoading || q.configured === undefined ? (
        <Loading />
      ) : q.isError ? (
        <ErrorPanel service={service} error={q.error} onRetry={() => q.refetch()} />
      ) : !list.length ? (
        <Empty>{t.manage.release.empty}</Empty>
      ) : (
        <ul className="card divide-y divide-border" aria-label={t.manage.tabs.release}>
          {list.map((p) => {
            const name = nameOf(p);
            const scope = [
              p.indexerId ? (indexerName.get(p.indexerId) ?? `#${p.indexerId}`) : t.manage.release.allIndexers,
              p.tags.length ? p.tags.map((id) => tagName.get(id) ?? `#${id}`).join(", ") : t.manage.release.allSeries,
            ].join(" · ");
            return (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Toggle checked={p.enabled} label={t.manage.release.toggle(name, !p.enabled)} onChange={(v) => run(() => api.updateReleaseProfile({ ...p, enabled: v }), t.manage.release.toggled(name, v), keys)} />
                <div className="min-w-0 flex-1">
                  <div className={cn("truncate font-medium", !p.enabled && "text-muted")}>{name}</div>
                  <div className="truncate text-xs text-muted" title={[...p.required, ...p.ignored].join(", ")}>
                    {[t.manage.release.requiredCount(p.required.length), t.manage.release.ignoredCount(p.ignored.length), scope].join(" · ")}
                  </div>
                </div>
                <button className="btn-ghost p-1.5" aria-label={`${t.manage.release.edit}: ${name}`} title={t.common.edit} onClick={() => setEditing(p)}>
                  <Pencil className="h-4 w-4" aria-hidden />
                </button>
                <button
                  className="btn-ghost p-1.5 text-muted hover:text-danger"
                  aria-label={`${t.common.delete}: ${name}`}
                  title={t.common.delete}
                  onClick={() => setDeleting(p)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <ReleaseDialog service={service} initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t.manage.release.deleteTitle}
        message={deleting ? t.manage.release.deleteMessage(nameOf(deleting)) : ""}
        onConfirm={() => deleting && run(() => api.deleteReleaseProfile(deleting.id), t.manage.release.deleted, keys)}
      />
    </div>
  );
}
