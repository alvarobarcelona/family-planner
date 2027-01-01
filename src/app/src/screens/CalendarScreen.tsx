import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTaskStore } from "../store/useTaskStore";
import { useToggleTask } from "../hooks/useToggleTask";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { MemberFilter } from "../components/MemberFilter";
import { PullToRefresh } from "../components/PullToRefresh";
import { ScreenHeader } from "../components/ScreenHeader";
import { TaskCard } from "../components/TaskCard";
import { capitalizeFirst, formatDayTitle, toLocalDateStr } from "../utils/date";
import { groupByDayFrom } from "../utils/tasks";

type FilterAssigneeId = "all" | string;

export function CalendarScreen() {
  const navigate = useNavigate();
  const { toggleTask, completingId } = useToggleTask();
  const { tasks, familyMembers, isLoading, refreshTasks } = useTaskStore();
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<FilterAssigneeId>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isTopVisible, setIsTopVisible] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const today = toLocalDateStr(new Date());
  const query = searchQuery.trim().toLowerCase();
  const isFiltering = query !== "" || selectedAssigneeId !== "all";

  const days = useMemo(() => {
    const visible = tasks.filter(
      (t) =>
        (selectedAssigneeId === "all" || t.assignees.some((a) => a.id === selectedAssigneeId)) &&
        (!query || t.title.toLowerCase().includes(query) || !!t.description?.toLowerCase().includes(query))
    );
    return groupByDayFrom(visible, today);
  }, [tasks, selectedAssigneeId, query, today]);

  // The list starts today, so "back to today" is the top of the page
  useEffect(() => {
    if (!topRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setIsTopVisible(entry.isIntersecting));
    observer.observe(topRef.current);
    return () => observer.disconnect();
  }, []);

  const handleTaskClick = (taskId: string) => {
    const target = `/edit/${taskId}`;
    if ('startViewTransition' in document) {
      (document as any).startViewTransition(() => navigate(target));
    } else {
      navigate(target);
    }
  };

  return (
    <PullToRefresh onRefresh={refreshTasks} className="space-y-3 min-h-[80vh]">
      <div ref={topRef}>
        <ScreenHeader title="Agenda" />
      </div>

      <div className="relative">
        <Icon name="search" className="w-5 h-5 absolute left-3 top-3 text-content-muted pointer-events-none" />
        <input
          ref={searchRef}
          type="text"
          enterKeyHint="search"
          aria-label="Buscar por título o notas"
          placeholder="Buscar por título o notas"
          className="w-full min-h-11 pl-10 pr-12 py-2 rounded-xl border border-line-field bg-surface text-base text-content"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <IconButton
            icon="close"
            label="Borrar búsqueda"
            className="absolute right-0 top-0"
            onClick={() => {
              setSearchQuery("");
              searchRef.current?.focus();
            }}
          />
        )}
      </div>

      <MemberFilter members={familyMembers} value={selectedAssigneeId} onChange={setSelectedAssigneeId} />

      {days.length === 0 &&
        (isLoading ? (
          <p className="py-10 text-center text-content-muted">Cargando tareas…</p>
        ) : isFiltering ? (
          <EmptyState
            message="Ninguna tarea coincide con la búsqueda."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedAssigneeId("all");
                }}
              >
                Ver todas
              </Button>
            }
          />
        ) : (
          <EmptyState
            message="No hay nada en la agenda."
            action={<Button onClick={() => navigate("/new")}>Añadir tarea</Button>}
          />
        ))}

      <div className="space-y-5 pt-2">
        {days.map(({ date, tasks: dayTasks }, index) => {
          const day = new Date(`${date}T00:00:00`);
          const isToday = date === today;
          const isNewMonth = index === 0 || days[index - 1].date.slice(0, 7) !== date.slice(0, 7);

          return (
            <div key={date}>
              {isNewMonth && (
                <p className={`mb-3 text-lg font-bold text-content ${index > 0 ? "pt-4" : ""}`}>
                  {capitalizeFirst(day.toLocaleDateString("es-ES", { month: "long", year: "numeric" }))}
                </p>
              )}
              <section aria-label={isToday ? `Hoy, ${formatDayTitle(day)}` : formatDayTitle(day)} className="flex gap-3">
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
                  {index < days.length - 1 && <span className="flex-1 w-px mt-2 bg-slate-300" />}
                </div>

                <ul className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
                  {dayTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onOpen={() => handleTaskClick(task.id)}
                      onToggle={() => toggleTask(task)}
                      isCompleting={completingId === task.id}
                    />
                  ))}
                </ul>
              </section>
            </div>
          );
        })}
      </div>

      {!isTopVisible && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="fixed bottom-24 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] right-4 md:right-8 z-30 min-h-11 pl-3 pr-4 inline-flex items-center gap-1.5 rounded-full bg-slate-800 text-white text-base font-semibold shadow-float hover:bg-slate-700 transition-colors"
        >
          <Icon name="up" className="w-5 h-5" />
          Hoy
        </button>
      )}
    </PullToRefresh>
  );
}
