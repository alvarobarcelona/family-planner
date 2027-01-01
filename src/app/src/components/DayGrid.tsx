import type { Task } from "../store/useTaskStore";
import { formatDayTitle, toLocalDateStr } from "../utils/date";
import { colorStyle } from "../utils/contrast";

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];
const MAX_DOTS = 6;
const MAX_TITLES = 3;

const taskColor = (t: Task) => t.color || t.assignees[0]?.color || "#94a3b8";

interface DayGridProps {
  /** Whole weeks, starting on Monday */
  days: Date[];
  tasksByDay: Map<string, Task[]>;
  /** YYYY-MM-DD */
  selected: string;
  onSelect: (date: string) => void;
  /** Days of other months are dimmed */
  month?: number;
}

/** Days with their tasks: dots on a phone, where titles don't fit, and titles on wider screens. */
export function DayGrid({ days, tasksByDay, selected, onSelect, month }: DayGridProps) {
  const today = toLocalDateStr(new Date());

  return (
    <div className="bg-white/70 rounded-2xl shadow-card p-2">
      <div aria-hidden="true" className="grid grid-cols-7 gap-1 mb-1">
        {WEEKDAYS.map((d) => (
          <span key={d} className="text-center text-sm font-semibold text-content-muted">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const date = toLocalDateStr(day);
          const tasks = tasksByDay.get(date) ?? [];
          const isSelected = date === selected;
          const isOtherMonth = month !== undefined && day.getMonth() !== month;
          const count = tasks.length === 0 ? "sin tareas" : tasks.length === 1 ? "1 tarea" : `${tasks.length} tareas`;

          return (
            <button
              key={date}
              type="button"
              onClick={() => onSelect(date)}
              aria-label={`${formatDayTitle(day)}, ${count}`}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={isSelected}
              className={`min-w-0 min-h-14 md:min-h-28 p-1 flex flex-col items-center gap-1 rounded-xl transition-colors ${
                isSelected ? "bg-surface ring-2 ring-accent" : "hover:bg-surface"
              }`}
            >
              <span
                className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-base font-semibold ${
                  date === today ? "bg-accent text-white" : isOtherMonth ? "text-slate-500 font-normal" : "text-content"
                }`}
              >
                {day.getDate()}
              </span>

              <span className={`md:hidden flex flex-wrap justify-center gap-[3px] max-w-7 ${isOtherMonth ? "opacity-50" : ""}`}>
                {tasks.slice(0, MAX_DOTS).map((t) => (
                  <span
                    key={t.id}
                    className={`w-[7px] h-[7px] rounded-full ${t.isCompleted ? "opacity-40" : ""}`}
                    style={{ backgroundColor: taskColor(t) }}
                  />
                ))}
              </span>

              <span className={`hidden md:flex flex-col gap-1 w-full ${isOtherMonth ? "opacity-70" : ""}`}>
                {tasks.slice(0, MAX_TITLES).map((t) => (
                  <span
                    key={t.id}
                    className={`px-1.5 rounded text-xs leading-5 text-left truncate ${t.isCompleted ? "line-through" : ""}`}
                    style={colorStyle(taskColor(t))}
                  >
                    {t.title}
                  </span>
                ))}
                {tasks.length > MAX_TITLES && (
                  <span className="text-xs font-semibold text-content-muted">+{tasks.length - MAX_TITLES} más</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
