import { useState } from "react";
import { Play } from "lucide-react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { Empty, Loading, Spinner } from "@/components/ui";
import { commandSucceeded, type ArrService } from "@/api/arr";
import { arrManage, parseTimeSpan, taskDate, type ScheduledTask } from "@/api/arrManage";
import { useRun, useTasks } from "@/hooks/useArrManage";
import { t } from "@/i18n/es";
import { formatAge } from "@/lib/format";

const nf1 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });

/** Nombre en español de la tarea; si no está traducida, el que da el servicio. */
export const taskLabel = (task: Pick<ScheduledTask, "name" | "taskName">) => t.manage.tasks.names[task.taskName] ?? task.name;

/** "hace 3 h" / "en 20 min"; "Nunca" si no hay fecha (la tarea no se ha ejecutado todavía). */
export function relativeTime(d: Date | null, now = new Date()): string {
  if (!d) return t.manage.tasks.never;
  return d.getTime() <= now.getTime() ? t.manage.tasks.ago(formatAge(d, now)) : t.manage.tasks.inTime(formatAge(now, d));
}

export function formatTaskDuration(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return "—";
  if (seconds < 1) return t.manage.tasks.lessThanSecond;
  if (seconds < 60) return `${nf1.format(seconds)} s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return s ? `${m} min ${s} s` : `${m} min`;
}

export function Tasks({ service }: { service: ArrService }) {
  const api = arrManage(service);
  const q = useTasks(service);
  const run = useRun(service);
  const [running, setRunning] = useState<ReadonlySet<string>>(new Set());
  const list = [...(q.data ?? [])].sort((a, b) => taskLabel(a).localeCompare(taskLabel(b)));
  const now = new Date();

  async function launch(task: ScheduledTask) {
    const label = taskLabel(task);
    setRunning((s) => new Set(s).add(task.taskName));
    await run(
      async () => {
        const c = await api.runTask(task.taskName);
        if (c.status === "queued" || c.status === "started") throw new Error(t.manage.tasks.unfinished(label));
        if (!commandSucceeded(c)) throw new Error(t.manage.tasks.failed(label, c.message));
      },
      t.manage.tasks.done(label),
      [[service, "tasks"]],
    );
    setRunning((s) => {
      const n = new Set(s);
      n.delete(task.taskName);
      return n;
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-2xl text-sm text-muted">{t.manage.tasks.hint}</p>
      {q.isLoading || q.configured === undefined ? (
        <Loading />
      ) : q.isError ? (
        <ErrorPanel service={service} error={q.error} onRetry={() => q.refetch()} />
      ) : !list.length ? (
        <Empty>{t.manage.tasks.empty}</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm" aria-label={t.manage.tabs.tasks}>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-2 font-medium">{t.manage.tasks.name}</th>
                <th className="px-3 py-2 font-medium">{t.manage.tasks.interval}</th>
                <th className="px-3 py-2 font-medium">{t.manage.tasks.last}</th>
                <th className="px-3 py-2 font-medium">{t.manage.tasks.next}</th>
                <th className="px-3 py-2 font-medium">{t.manage.tasks.duration}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.map((task) => {
                const label = taskLabel(task);
                const busy = running.has(task.taskName);
                const last = taskDate(task.lastExecution);
                const next = task.interval > 0 ? taskDate(task.nextExecution) : null;
                return (
                  <tr key={task.id}>
                    <td className="px-4 py-2.5 font-medium">{label}</td>
                    <td className="px-3 py-2.5 text-muted">{t.manage.tasks.minutes(task.interval)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted" title={last?.toLocaleString("es-ES")}>
                      {relativeTime(last, now)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted" title={next?.toLocaleString("es-ES")}>
                      {task.interval <= 0 ? "—" : next && next.getTime() > now.getTime() ? relativeTime(next, now) : t.manage.tasks.overdue}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted">{last ? formatTaskDuration(parseTimeSpan(task.lastDuration)) : "—"}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button className="btn-outline" disabled={busy} aria-label={t.manage.tasks.runLabel(label)} onClick={() => launch(task)}>
                        {busy ? <Spinner className="h-4 w-4" /> : <Play className="h-4 w-4" aria-hidden />}
                        {busy ? t.manage.tasks.running : t.manage.tasks.run}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
