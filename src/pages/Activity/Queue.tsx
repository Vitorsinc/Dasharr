import { ErrorPanel } from "@/components/ErrorPanel";
import { Loading } from "@/components/ui";
import { QueueList } from "@/components/media/QueueList";
import type { ArrService } from "@/api/arr";
import { useRadarrQueue, useSonarrQueue } from "@/hooks/useArr";
import { t } from "@/i18n/es";

/** Cola completa de Radarr/Sonarr (en Series se ve separada por series y anime; aquí va todo junto). */
export function Queue({ service }: { service: ArrService }) {
  const radarrQ = useRadarrQueue(service === "radarr");
  const sonarrQ = useSonarrQueue(service === "sonarr");
  const q = service === "radarr" ? radarrQ : sonarrQ;
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorPanel service={service} error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{t.queue.hint}</p>
      <QueueList service={service} records={q.data ?? []} />
    </div>
  );
}
