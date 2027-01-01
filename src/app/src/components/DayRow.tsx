import type { Task } from "../store/useTaskStore";
import { capitalizeFirst, formatDayTitle, parseDateStr, toLocalDateStr } from "../utils/date";
import { Icon } from "./Icon";
import { TaskCard } from "./TaskCard";

interface DayRowProps {
  /** YYYY-MM-DD */
  date: string;
  tasks: Task[];
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  completingIds: ReadonlySet<string>;
  /** Line that joins it with the next day */
  hasNext: boolean;
  /** With it, the day ends with a button to add a task */
  onAdd?: () => void;
}

/** One day of a timeline: the date on the left and its tasks. */
export function DayRow({ date, tasks, onOpen, onToggle, completingIds, hasNext, onAdd }: DayRowProps) {
  const day = parseDateStr(date);
  const title = formatDayTitle(day);
  const isToday = date === toLocalDateStr(new Date());

  return (
    <section id={`day-${date}`} aria-label={isToday ? `Hoy, ${title}` : title} className="flex gap-3 scroll-mt-4">
      <div aria-hidden="true" className="w-10 shrink-0 flex flex-col items-center">
        <span className={`text-xs font-semibold leading-5 ${isToday ? "text-accent" : "text-content-muted"}`}>
          {isToday ? "Hoy" : capitalizeFirst(day.toLocaleDateString("es-ES", { weekday: "short" }))}
        </span>
        <span
          className={`w-10 h-10 rounded-full flex items-center justify-center text-base font-bold ${
            isToday ? "bg-accent text-white" : "bg-surface text-content shadow-card"
          }`}
        >
          {day.getDate()}
        </span>
        {hasNext && <span className="flex-1 w-px mt-2 bg-slate-300" />}
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-1 justify-center">
        {tasks.length > 0 && (
          <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
            {tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onOpen={() => onOpen(task)}
                onToggle={() => onToggle(task)}
                isCompleting={completingIds.has(task.id)}
              />
            ))}
          </ul>
        )}
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            aria-label={`Añadir tarea: ${title}`}
            className="self-start min-h-11 pl-2 pr-3 inline-flex items-center gap-1 rounded-xl text-sm font-semibold text-content-muted hover:bg-slate-900/5 transition-colors"
          >
            <Icon name="plus" className="w-4 h-4" />
            Añadir
          </button>
        )}
      </div>
    </section>
  );
}
