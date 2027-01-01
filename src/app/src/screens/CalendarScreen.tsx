import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTaskStore } from "../store/useTaskStore";
import { useToggleTask } from "../hooks/useToggleTask";
import { BackToTop } from "../components/BackToTop";
import { Button } from "../components/Button";
import { DayRow } from "../components/DayRow";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { MemberFilter } from "../components/MemberFilter";
import { PullToRefresh } from "../components/PullToRefresh";
import { ScreenHeader } from "../components/ScreenHeader";
import { capitalizeFirst, parseDateStr, toLocalDateStr } from "../utils/date";
import { groupByDay } from "../utils/tasks";

type FilterAssigneeId = "all" | string;

export function CalendarScreen() {
  const navigate = useNavigate();
  const { toggleTask, completingId } = useToggleTask();
  const { tasks, familyMembers, isLoading, refreshTasks } = useTaskStore();
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<FilterAssigneeId>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const today = toLocalDateStr(new Date());
  const query = searchQuery.trim().toLowerCase();
  const isFiltering = query !== "" || selectedAssigneeId !== "all";

  const days = useMemo(() => {
    const visible = tasks.filter(
      (t) =>
        (selectedAssigneeId === "all" || t.assignees.some((a) => a.id === selectedAssigneeId)) &&
        (!query || t.title.toLowerCase().includes(query) || !!t.description?.toLowerCase().includes(query))
    );
    return [...groupByDay(visible, today)];
  }, [tasks, selectedAssigneeId, query, today]);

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
      <ScreenHeader title="Agenda" />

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
        {days.map(([date, dayTasks], index) => {
          const isNewMonth = index === 0 || days[index - 1][0].slice(0, 7) !== date.slice(0, 7);

          return (
            <div key={date}>
              {isNewMonth && (
                <h2 className={`mb-3 text-lg font-bold text-content ${index > 0 ? "pt-4" : ""}`}>
                  {capitalizeFirst(parseDateStr(date).toLocaleDateString("es-ES", { month: "long", year: "numeric" }))}
                </h2>
              )}
              <DayRow
                date={date}
                tasks={dayTasks}
                onOpen={(task) => handleTaskClick(task.id)}
                onToggle={toggleTask}
                completingId={completingId}
                hasNext={index < days.length - 1}
              />
            </div>
          );
        })}
      </div>

      {/* The list starts today, so the top is today */}
      <BackToTop label="Hoy" />
    </PullToRefresh>
  );
}
