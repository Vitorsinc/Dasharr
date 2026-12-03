import { useState } from "react";
import { Flag, Send } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { Spinner } from "@/components/ui";
import { IssueType, type MediaType, type NewIssue, type TvDetails } from "@/api/seerr";
import { useSeerrMedia, useSeerrReportIssue } from "@/hooks/useSeerr";
import { t } from "@/i18n/es";

/**
 * «Reportar problema» en la ficha de una película o serie: abre un formulario que crea una incidencia en Seerr.
 * No sale sin Seerr, sin TMDB id o si Seerr no conoce ese título (la incidencia necesita su id interno).
 */
export function ReportIssueButton({ type, tmdbId, title }: { type: MediaType; tmdbId: number | undefined | null; title: string }) {
  const q = useSeerrMedia(type, tmdbId || undefined);
  const [open, setOpen] = useState(false);
  const mediaId = q.data?.mediaInfo?.id;
  if (q.configured !== true || !tmdbId || !mediaId) return null;
  return (
    <>
      <button className="btn-outline w-fit" onClick={() => setOpen(true)}>
        <Flag className="h-4 w-4" aria-hidden /> {t.seerr.reportIssue}
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={t.seerr.reportTitle(title)}>
        {open && <IssueForm type={type} mediaId={mediaId} title={title} tv={type === "tv" ? (q.data as TvDetails) : null} onDone={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}

function IssueForm({ type, mediaId, title, tv, onDone }: { type: MediaType; mediaId: number; title: string; tv: TvDetails | null; onDone: () => void }) {
  const report = useSeerrReportIssue();
  const [issueType, setIssueType] = useState<number>(IssueType.Video);
  const [message, setMessage] = useState("");
  const [season, setSeason] = useState(0);
  const [episode, setEpisode] = useState(0);
  const seasons = (tv?.seasons ?? []).filter((s) => s.seasonNumber > 0);
  const episodes = seasons.find((s) => s.seasonNumber === season)?.episodeCount ?? 0;

  function submit() {
    const issue: NewIssue = { issueType, message: message.trim(), mediaId };
    // 0 = todas las temporadas / episodios: Seerr lo guarda igual que si no se manda.
    if (type === "tv" && season > 0) {
      issue.problemSeason = season;
      if (episode > 0) issue.problemEpisode = episode;
    }
    report.mutate({ issue, title }, { onSuccess: onDone });
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="block">
        <span className="label">{t.seerr.issueTypeLabel}</span>
        <select className="input" value={issueType} onChange={(e) => setIssueType(Number(e.target.value))}>
          {Object.values(IssueType).map((v) => (
            <option key={v} value={v}>
              {t.seerr.issueType[v]}
            </option>
          ))}
        </select>
      </label>

      {tv && seasons.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">{t.seerr.issueSeason}</span>
            <select
              className="input"
              value={season}
              onChange={(e) => {
                setSeason(Number(e.target.value));
                setEpisode(0);
              }}
            >
              <option value={0}>{t.seerr.issueAllSeasons}</option>
              {seasons.map((s) => (
                <option key={s.seasonNumber} value={s.seasonNumber}>
                  {t.seerr.seasonLabel(s.seasonNumber, s.episodeCount)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">{t.seerr.issueEpisode}</span>
            <select className="input" value={episode} onChange={(e) => setEpisode(Number(e.target.value))} disabled={season === 0}>
              <option value={0}>{t.seerr.issueAllEpisodes}</option>
              {Array.from({ length: episodes }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <label className="block">
        <span className="label">{t.seerr.issueMessageLabel}</span>
        <textarea
          className="input min-h-28"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t.seerr.issueMessagePlaceholder}
          required
        />
      </label>

      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        <button className="btn-ghost" onClick={onDone}>
          {t.common.cancel}
        </button>
        <button className="btn-primary" disabled={report.isPending || !message.trim()} onClick={submit}>
          {report.isPending ? <Spinner className="h-4 w-4 text-accent-fg" /> : <Send className="h-4 w-4" aria-hidden />}
          {t.seerr.issueSend}
        </button>
      </div>
    </div>
  );
}
