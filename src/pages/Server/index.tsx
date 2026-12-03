import { useState } from "react";
import { Container, TrendingUp } from "lucide-react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { Page } from "@/components/Page";
import { TabNav, type TabLink } from "@/components/TabNav";
import { ErrorPanel, NotConfigured } from "@/components/ErrorPanel";
import { Empty, Loading, Segmented } from "@/components/ui";
import { useServerSystems } from "@/hooks/useBeszel";
import { useIsConfigured } from "@/hooks/useSettings";
import { oneOf, usePersistedSort } from "@/hooks/usePersistedSort";
import { RANGE_IDS, type RangeId } from "@/api/beszelHistory";
import { t } from "@/i18n/es";
import { ServerContainers } from "./Containers";
import { ServerHistory } from "./History";

export const SERVER_BASE = "/servidor";
const TABS: TabLink[] = [
  { id: "historial", label: t.serverDetail.history, icon: TrendingUp },
  { id: "contenedores", label: t.serverDetail.containers, icon: Container },
];

/** Servidor (Beszel): historial de CPU, memoria, disco, red y temperatura, y los contenedores del equipo. */
export default function ServerPage() {
  const { tab } = useParams();
  const [params] = useSearchParams();
  const configured = useIsConfigured("beszel");
  const systems = useServerSystems();
  const [wanted, setWanted] = useState<string | null>(params.get("equipo"));
  const [range, setRange] = usePersistedSort<RangeId>("servidor:rango", "1h", oneOf(RANGE_IDS));
  const d = t.serverDetail;

  if (tab && !TABS.some((x) => x.id === tab && x.id !== TABS[0].id)) return <Navigate to={SERVER_BASE} replace />;
  const current = tab ?? TABS[0].id;

  if (configured === false) {
    return (
      <Page title={d.title}>
        <NotConfigured service="beszel" />
      </Page>
    );
  }

  const list = systems.data ?? [];
  const selected = list.find((s) => s.id === wanted) ?? list[0];

  return (
    <Page
      title={d.title}
      actions={
        selected && (
          <>
            {list.length > 1 && (
              <Segmented value={selected.id} onChange={setWanted} label={d.system} options={list.map((s) => ({ value: s.id, label: s.name }))} />
            )}
            <Segmented value={range} onChange={setRange} label={d.range} options={RANGE_IDS.map((r) => ({ value: r, label: d.ranges[r] }))} />
          </>
        )
      }
    >
      {systems.isLoading || configured === undefined ? (
        <Loading />
      ) : systems.isError ? (
        <ErrorPanel service="beszel" error={systems.error} onRetry={() => systems.refetch()} />
      ) : !selected ? (
        <Empty>{d.none}</Empty>
      ) : (
        <>
          <TabNav tabs={TABS} current={current} base={SERVER_BASE} label={d.tabsLabel} />
          {list.length === 1 && <p className="-mt-2 text-sm text-muted">{selected.name}</p>}
          {current === "contenedores" ? (
            <ServerContainers key={selected.id} systemId={selected.id} range={range} />
          ) : (
            <ServerHistory key={selected.id} systemId={selected.id} range={range} />
          )}
        </>
      )}
    </Page>
  );
}
