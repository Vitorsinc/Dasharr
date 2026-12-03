import { qbitFor, type QbitService } from "@/api/qbit";
import { REFRESH, useServiceQuery } from "./useServiceQuery";

/** Por defecto, qBittorrent; con "amule", la misma API a través de Mularr. */
export const useTorrents = (service: QbitService = "qbittorrent") =>
  useServiceQuery(service, ["torrents"], qbitFor(service).getTorrents, { refetchInterval: REFRESH.torrents });
export const useServerState = (service: QbitService = "qbittorrent") =>
  useServiceQuery(service, ["server-state"], qbitFor(service).getServerState, { refetchInterval: REFRESH.torrents });
/** Mularr no tiene etiquetas ni límites globales: con aMule no se piden. */
export const useTags = (service: QbitService = "qbittorrent") =>
  useServiceQuery(service, ["tags"], qbitFor(service).getTags, { refetchInterval: REFRESH.queue, enabled: qbitFor(service).caps.tags });
export const useGlobalLimits = (service: QbitService = "qbittorrent") =>
  useServiceQuery(service, ["global-limits"], qbitFor(service).getGlobalLimits, {
    refetchInterval: REFRESH.queue,
    enabled: qbitFor(service).caps.speedLimits,
  });
export const useCategories = (service: QbitService = "qbittorrent") =>
  useServiceQuery(service, ["categories"], qbitFor(service).getCategories, { staleTime: REFRESH.library });
