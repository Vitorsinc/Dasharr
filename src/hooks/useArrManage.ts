import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import type { ArrService } from "@/api/arr";
import { arrManage } from "@/api/arrManage";
import type { ServiceKind } from "@/lib/types";
import { arrErrorMessage } from "@/lib/errors";
import { REFRESH, useServiceQuery } from "./useServiceQuery";

/** Se usa en la biblioteca: si la respuesta no es una lista (versión rara, proxy), sin etiquetas. */
export const useTags = (service: ArrService) =>
  useServiceQuery(service, ["tags"], async () => {
    const list = await arrManage(service).getTags();
    return Array.isArray(list) ? list : [];
  }, { staleTime: REFRESH.library });
export const useTagDetails = (service: ArrService) => useServiceQuery(service, ["tags", "detail"], arrManage(service).getTagDetails);
/** Misma clave que los perfiles de `useRadarrMeta`/`useSonarrMeta`: al guardar uno se actualizan los dos. */
export const useQualityProfiles = (service: ArrService) =>
  useServiceQuery(service, ["profiles"], arrManage(service).getQualityProfiles, { staleTime: REFRESH.library });
export const useCustomFormats = (service: ArrService) => useServiceQuery(service, ["customformats"], arrManage(service).getCustomFormats);
export const useRootFolders = (service: ArrService) =>
  useServiceQuery(service, ["roots"], arrManage(service).getRootFolders, { staleTime: REFRESH.library });
export const useImportLists = (service: ArrService) => useServiceQuery(service, ["importlists"], arrManage(service).getImportLists);
export const useExclusions = (service: ArrService) => useServiceQuery(service, ["exclusions"], arrManage(service).getExclusions);
export const useDelayProfiles = (service: ArrService) => useServiceQuery(service, ["delayprofiles"], arrManage(service).getDelayProfiles);
export const useTasks = (service: ArrService) => useServiceQuery(service, ["tasks"], arrManage(service).getTasks);
export const useReleaseProfiles = (service: ArrService) => useServiceQuery(service, ["releaseprofiles"], arrManage(service).getReleaseProfiles);
/** Indexadores del propio *arr (los que usa un perfil de release); no confundir con los de Prowlarr. */
export const useArrIndexers = (service: ArrService) =>
  useServiceQuery(service, ["arrindexers"], arrManage(service).getIndexers, { staleTime: REFRESH.library });

/**
 * Ejecuta un cambio en un servicio: avisa del resultado (con el motivo de validación si lo rechaza) y
 * refresca las consultas indicadas (por defecto, todas las del servicio). Devuelve si ha ido bien.
 */
export function useRun(service: ServiceKind) {
  const qc = useQueryClient();
  return useCallback(
    async (fn: () => Promise<unknown>, ok?: string, invalidate: unknown[][] = [[service]]) => {
      try {
        await fn();
        if (ok) toast.success(ok);
        await Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey })));
        return true;
      } catch (e) {
        toast.error(arrErrorMessage(e, service));
        return false;
      }
    },
    [qc, service],
  );
}
