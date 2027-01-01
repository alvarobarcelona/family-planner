import type { Task } from "../store/useTaskStore";
import { addDays, toLocalDateStr } from "./date";

/** Pending first, then by time (tasks without time go before). */
export function byPendingThenTime(a: Task, b: Task): number {
  return (
    Number(!!a.isCompleted) - Number(!!b.isCompleted) || (a.timeLabel ?? "").localeCompare(b.timeLabel ?? "")
  );
}

/**
 * Tasks from `today` (YYYY-MM-DD, local) on, grouped by day. An event of several
 * days appears in each of them, also when it started before today.
 */
export function groupByDayFrom(tasks: Task[], today: string): { date: string; tasks: Task[] }[] {
  const byDate = new Map<string, Task[]>();

  for (const task of tasks) {
    const end = task.endDate?.slice(0, 10) || task.date;
    let day = task.date < today ? today : task.date;
    while (day <= end) {
      const list = byDate.get(day);
      if (list) list.push(task);
      else byDate.set(day, [task]);
      day = toLocalDateStr(addDays(new Date(`${day}T00:00:00`), 1));
    }
  }

  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({ date, tasks: list.sort(byPendingThenTime) }));
}
