import React, { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTaskStore, type Task } from "../store/useTaskStore";
import { useOpenTask } from "../hooks/useOpenTask";
import { useToggleTask } from "../hooks/useToggleTask";
import { BackToTop } from "../components/BackToTop";
import { Button } from "../components/Button";
import { DayGrid } from "../components/DayGrid";
import { DayRow } from "../components/DayRow";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { MemberFilter } from "../components/MemberFilter";
import { PullToRefresh } from "../components/PullToRefresh";
import { ScreenHeader } from "../components/ScreenHeader";
import { TaskCard } from "../components/TaskCard";
import {
  addDays,
  addMonths,
  capitalizeFirst,
  formatDayTitle,
  isDateStr,
  parseDateStr,
  startOfWeek,
  toLocalDateStr,
} from "../utils/date";
import { groupByDay } from "../utils/tasks";

type ViewMode = "week" | "month" | "year";
type FilterAssigneeId = "all" | string;

const VIEWS: [ViewMode, string][] = [
  ["week", "Semana"],
  ["month", "Mes"],
  ["year", "Año"],
];
const MIN_SWIPE_DISTANCE = 50;

/** "4 – 10 de enero" or "28 dic – 3 ene" */
function formatWeek(monday: Date): string {
  const sunday = addDays(monday, 6);
  if (monday.getMonth() === sunday.getMonth()) {
    return `${monday.getDate()} – ${sunday.toLocaleDateString("es-ES", { day: "numeric", month: "long" })}`;
  }
  const short = (d: Date) => d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  return `${short(monday)} – ${short(sunday)}`;
}

/** First and last day on screen, as YYYY-MM-DD. */
function visibleRange(view: ViewMode, current: Date, today: string): { from: string; to: string } {
  const year = current.getFullYear();
  const month = current.getMonth();
  if (view === "year") {
    // The current year starts in the current month: what has passed is not needed
    const from = String(year) === today.slice(0, 4) ? `${today.slice(0, 7)}-01` : `${year}-01-01`;
    return { from, to: `${year}-12-31` };
  }
  const first = startOfWeek(view === "week" ? current : new Date(year, month, 1));
  const last = addDays(startOfWeek(view === "week" ? current : new Date(year, month + 1, 0)), 6);
  return { from: toLocalDateStr(first), to: toLocalDateStr(last) };
}

function daysBetween(from: string, to: string): Date[] {
  const days: Date[] = [];
  for (let d = parseDateStr(from); toLocalDateStr(d) <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

export function VisualCalendarScreen() {
  const navigate = useNavigate();
  const { tasks, familyMembers, isLoading, refreshTasks } = useTaskStore();
  const { toggleTask, completingIds } = useToggleTask();
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<FilterAssigneeId>("all");
  const [slideDirection, setSlideDirection] = useState<"left" | "right">("left");

  // In the URL, so coming back from a task returns to the same day and view
  const [params, setParams] = useSearchParams();
  const today = toLocalDateStr(new Date());
  const dateParam = params.get("date");
  const selected = isDateStr(dateParam) && toLocalDateStr(parseDateStr(dateParam)) === dateParam ? dateParam : today;
  const view = VIEWS.find(([v]) => v === params.get("view"))?.[0] ?? "month";
  const show = (next: { date?: string; view?: ViewMode }) =>
    setParams({ view: next.view ?? view, date: next.date ?? selected }, { replace: true });

  const current = parseDateStr(selected);
  const year = current.getFullYear();
  const month = current.getMonth();
  const monday = startOfWeek(current);

  const { from, to, tasksByDay } = useMemo(() => {
    const range = visibleRange(view, parseDateStr(selected), today);
    const visible =
      selectedAssigneeId === "all" ? tasks : tasks.filter((t) => t.assignees.some((a) => a.id === selectedAssigneeId));
    return { ...range, tasksByDay: groupByDay(visible, completingIds, range.from, range.to) };
  }, [tasks, selectedAssigneeId, view, selected, today, completingIds]);

  const move = (step: 1 | -1) => {
    setSlideDirection(step === 1 ? "left" : "right");
    const next = view === "week" ? addDays(current, 7 * step) : addMonths(current, view === "month" ? step : 12 * step);
    show({ date: toLocalDateStr(next) });
  };

  const openTask = useOpenTask();
  const addOn = (date: string) => navigate(`/new?date=${date}`);

  // Swipe Logic
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null);
  const [touchEnd, setTouchEnd] = useState<{ x: number; y: number } | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
  };

  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
  };

  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart.x - touchEnd.x;
    // Mostly vertical: scroll or pull to refresh, not a date change
    if (Math.abs(touchStart.y - touchEnd.y) > Math.abs(distance)) return;
    if (Math.abs(distance) > MIN_SWIPE_DISTANCE) move(distance > 0 ? 1 : -1);
  };

  const title =
    view === "year"
      ? String(year)
      : view === "week"
        ? formatWeek(monday)
        : capitalizeFirst(current.toLocaleDateString("es-ES", { month: "long", year: "numeric" }));
  const rowProps = { onOpen: (task: Task) => openTask(task.id), onToggle: toggleTask, completingIds };
  const selectedTasks = tasksByDay.get(selected) ?? [];
  const days = view === "year" ? [] : daysBetween(from, to);
  const yearDays = [...tasksByDay.keys()];

  return (
    <PullToRefresh onRefresh={refreshTasks} className="space-y-3 min-h-[80vh]">
      <ScreenHeader title={title} />

      <div className="flex flex-wrap md:justify-between gap-2">
        <div role="group" aria-label="Vista" className="flex-1 md:flex-none flex bg-surface rounded-xl border border-line">
          {VIEWS.map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => show({ view: v })}
              className={`flex-1 min-h-11 px-3 rounded-xl text-sm font-semibold transition-colors ${
                view === v ? "bg-slate-800 text-white" : "text-content-muted hover:bg-surface-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex-1 md:flex-none flex items-center justify-between bg-surface rounded-xl border border-line">
          <IconButton icon="back" label="Anterior" onClick={() => move(-1)} />
          <button
            type="button"
            onClick={() => show({ date: today })}
            className="min-h-11 min-w-11 px-2 rounded-xl text-sm font-semibold text-content hover:bg-surface-muted transition-colors"
          >
            Hoy
          </button>
          <IconButton icon="forward" label="Siguiente" onClick={() => move(1)} />
        </div>
      </div>

      <MemberFilter members={familyMembers} value={selectedAssigneeId} onChange={setSelectedAssigneeId} />

      <div
        className="touch-pan-y overflow-x-clip"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div
          key={`${view}-${from}`}
          className={`space-y-5 ${slideDirection === "left" ? "animate-slide-in-right" : "animate-slide-in-left"}`}
        >
          {view === "month" && (
            <>
              <DayGrid
                days={days}
                month={month}
                tasksByDay={tasksByDay}
                selected={selected}
                onSelect={(date) => show({ date })}
              />
              <section aria-labelledby="day-heading" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="day-heading" className="text-lg font-bold text-content">
                    {formatDayTitle(current)}
                  </h2>
                  <Button
                    variant="secondary"
                    onClick={() => addOn(selected)}
                    aria-label={`Añadir tarea: ${formatDayTitle(current)}`}
                    className="shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Icon name="plus" className="w-5 h-5" />
                    Añadir
                  </Button>
                </div>
                {selectedTasks.length > 0 ? (
                  <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
                    {selectedTasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        onOpen={() => openTask(task.id)}
                        onToggle={() => toggleTask(task)}
                        isCompleting={completingIds.has(task.id)}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="text-base text-content-muted">{isLoading ? "Cargando tareas…" : "Nada este día."}</p>
                )}
              </section>
            </>
          )}

          {view === "week" && (
            <>
              <DayGrid
                days={days}
                tasksByDay={tasksByDay}
                selected={selected}
                onSelect={(date) => {
                  show({ date });
                  document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              />
              {days.map((day, index) => {
                const date = toLocalDateStr(day);
                return (
                  <DayRow
                    key={date}
                    date={date}
                    tasks={tasksByDay.get(date) ?? []}
                    hasNext={index < days.length - 1}
                    onAdd={() => addOn(date)}
                    {...rowProps}
                  />
                );
              })}
            </>
          )}

          {view === "year" &&
            (yearDays.length === 0 ? (
              isLoading ? (
                <p className="py-10 text-center text-content-muted">Cargando tareas…</p>
              ) : (
                <EmptyState message={`No hay nada en ${year}.`} />
              )
            ) : (
              yearDays.map((date, index) => (
                <div key={date}>
                  {yearDays[index - 1]?.slice(0, 7) !== date.slice(0, 7) && (
                    <h2 className={`mb-3 text-lg font-bold text-content ${index > 0 ? "pt-4" : ""}`}>
                      {capitalizeFirst(parseDateStr(date).toLocaleDateString("es-ES", { month: "long" }))}
                    </h2>
                  )}
                  <DayRow
                    date={date}
                    tasks={tasksByDay.get(date) ?? []}
                    hasNext={index < yearDays.length - 1}
                    {...rowProps}
                  />
                </div>
              ))
            ))}
        </div>
      </div>

      <BackToTop label="Arriba" />
    </PullToRefresh>
  );
}
