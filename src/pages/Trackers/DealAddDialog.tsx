import { useMemo } from "react";
import { AddOptionsDialog } from "@/components/media/AddOptionsDialog";
import { posterUrl } from "@/api/arr";
import type { DealChoice, DealPlan } from "@/api/trackerGrab";
import { t } from "@/i18n/es";

type NewPlan = Extract<DealPlan, { status: "new" }>;

/** Antes de añadir un freeleech a Radarr/Sonarr: carpeta y perfil de calidad, como al añadir desde Películas o Series. */
export function DealAddDialog({
  plan,
  fallbackPoster,
  busy,
  onCancel,
  onConfirm,
}: {
  plan: NewPlan | null;
  fallbackPoster?: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (c: DealChoice) => void;
}) {
  const defaults = useMemo(
    () =>
      plan
        ? {
            qualityProfileId: plan.defaults.qualityProfileId,
            rootFolderPath: plan.defaults.rootFolderPath,
            ...(plan.service === "sonarr"
              ? { seriesType: plan.seriesType, monitor: plan.defaults.monitor ?? ("all" as const) }
              : { minimumAvailability: plan.defaults.minimumAvailability }),
          }
        : {},
    [plan],
  );
  const arr = plan ? t.services[plan.service] : "";
  const item = plan?.item;
  return (
    <AddOptionsDialog
      open={!!plan}
      service={plan?.service ?? "radarr"}
      dialogTitle={t.trackers.deals.addTitle(arr)}
      itemTitle={item?.title ?? ""}
      year={item?.year}
      poster={(plan && posterUrl(plan.service, { images: plan.item.images })) ?? fallbackPoster ?? undefined}
      hint={t.trackers.deals.addHint(arr)}
      profiles={plan?.profiles ?? []}
      roots={plan?.roots ?? []}
      defaults={defaults}
      withAvailability={plan?.service === "radarr"}
      confirmLabel={t.trackers.deals.addAndSend}
      busy={busy}
      onCancel={onCancel}
      onConfirm={({ qualityProfileId, rootFolderPath, seriesType, monitor, minimumAvailability }) =>
        onConfirm({
          qualityProfileId,
          rootFolderPath,
          ...(plan?.service === "sonarr" ? { seriesType, monitor } : { minimumAvailability }),
        })
      }
    />
  );
}
