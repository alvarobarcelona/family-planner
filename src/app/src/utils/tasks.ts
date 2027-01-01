import type { Task } from "../store/useTaskStore";
import { addDays, parseDateStr, toLocalDateStr } from "./date";

/**
 * Pending first, then by time (tasks without time go before).
 * Those in `completingIds` still count as pending, so they keep their place.
 */
export function byPendingThenTime(completingIds: ReadonlySet<string>) {
  const isDone = (t: Task) => !!t.isCompleted && !completingIds.has(t.id);
  return (a: Task, b: Task) =>
    Number(isDone(a)) - Number(isDone(b)) || (a.timeLabel ?? "").localeCompare(b.timeLabel ?? "");
}

/**
 * Tasks by day (YYYY-MM-DD), in order, between `from` and `to` (both included).
 * An event of several days appears in each of them, also when it started before `from`.
 */
export function groupByDay(
  tasks: Task[],
  completingIds: ReadonlySet<string>,
  from: string,
  to = "9999-12-31"
): Map<string, Task[]> {
  const byDate = new Map<string, Task[]>();

  for (const task of tasks) {
    const taskEnd = task.endDate?.slice(0, 10) || task.date;
    const end = taskEnd < to ? taskEnd : to;
    let day = task.date < from ? from : task.date;
    while (day <= end) {
      const list = byDate.get(day);
      if (list) list.push(task);
      else byDate.set(day, [task]);
      day = toLocalDateStr(addDays(parseDateStr(day), 1));
    }
  }

  for (const list of byDate.values()) list.sort(byPendingThenTime(completingIds));
  return new Map([...byDate].sort(([a], [b]) => a.localeCompare(b)));
}
