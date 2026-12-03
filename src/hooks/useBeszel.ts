import { beszel } from "@/api/beszel";
import { fetchContainerHistory, fetchContainers, fetchHistory, type RangeId } from "@/api/beszelHistory";
import { useServiceQuery } from "./useServiceQuery";

/** Equipos de Beszel con sus medidas: el agente manda datos cada minuto, así que basta con refrescar cada 30 s. */
export function useServerSystems() {
  return useServiceQuery("beszel", ["systems"], beszel.systems, { refetchInterval: 30_000 });
}

/** Historial del equipo en el rango elegido. Los registros nuevos llegan cada minuto como mucho, así que basta con refrescar cada minuto. */
export function useServerHistory(systemId: string | undefined, range: RangeId) {
  return useServiceQuery("beszel", ["history", systemId, range], () => fetchHistory(systemId!, range), {
    enabled: !!systemId,
    refetchInterval: 60_000,
    keepPrevious: true,
  });
}

/** Contenedores del equipo con sus medidas actuales. */
export function useServerContainers(systemId: string | undefined) {
  return useServiceQuery("beszel", ["containers", systemId], () => fetchContainers(systemId!), {
    enabled: !!systemId,
    refetchInterval: 30_000,
  });
}

/** Historial de los contenedores; solo se pide cuando hay algún gráfico a la vista. */
export function useContainerHistory(systemId: string | undefined, range: RangeId, enabled: boolean) {
  return useServiceQuery("beszel", ["containerHistory", systemId, range], () => fetchContainerHistory(systemId!, range), {
    enabled: !!systemId && enabled,
    refetchInterval: 60_000,
    keepPrevious: true,
  });
}
