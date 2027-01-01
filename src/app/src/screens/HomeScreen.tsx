import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { buildUrl } from "../api/tasksApi";
import { useTaskStore, type Task } from "../store/useTaskStore";
import { useModal } from "../context/ModalContext";
import { useFamilyWallStore } from "../store/useFamilyWallStore";
import { FamilyWall } from "../components/FamilyWall";
import { PullToRefresh } from "../components/PullToRefresh";
import { MemberFilter } from "../components/MemberFilter";
import { ScreenHeader } from "../components/ScreenHeader";
import { TaskCard } from "../components/TaskCard";
import { EmptyState } from "../components/EmptyState";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { addDays, formatDayTitle, toLocalDateStr } from "../utils/date";
import { DonationScreen } from "./DonationScreen";

type FilterAssigneeId = "all" | string;

const TASK_LIST = "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-start";

export function HomeScreen() {
  const navigate = useNavigate();
  const { toast } = useModal();
  // Destructure refreshTasks
  const { tasksToday, tasksTomorrow, familyMembers, toggleTaskCompletion, isLoading, refreshTasks } = useTaskStore();
  const { refreshNotes } = useFamilyWallStore();
  const [selectedAssigneeId, setSelectedAssigneeId] =
    useState<FilterAssigneeId>("all");
  const [animatingTaskId, setAnimatingTaskId] = useState<string | null>(null);
  const [showDonation, setShowDonation] = useState(false);

  // Check donation status
  useEffect(() => {
    const checkDonation = async () => {
      try {
        const token = localStorage.getItem("auth_token");
        const res = await fetch(buildUrl("/api/household/donation-status"), {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.shouldPrompt) {
            setShowDonation(true);
          }
        }
      } catch (err) {
        console.error("Error checking donation status", err);
      }
    };
    checkDonation();
  }, []);

  // Auto-refresh on visibility change
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshTasks();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshTasks]);

  const handleRefresh = async () => {
    const results = await Promise.all([refreshTasks(), refreshNotes()]);
    return results.every(Boolean);
  };

  // Pending first, then by time (tasks without time go before)
  const todayTasks = useMemo(
    () =>
      tasksToday
        .filter((task) => selectedAssigneeId === "all" || task.assignees.some((a) => a.id === selectedAssigneeId))
        .sort(
          (a, b) =>
            Number(!!a.isCompleted) - Number(!!b.isCompleted) ||
            (a.timeLabel ?? "").localeCompare(b.timeLabel ?? "")
        ),
    [tasksToday, selectedAssigneeId]
  );
  const pendingCount = todayTasks.filter((task) => !task.isCompleted).length;

  const handleToggle = async (task: Task) => {
    if (!task.isCompleted) {
      setAnimatingTaskId(task.id);
      setTimeout(() => setAnimatingTaskId(null), 1000);
    }
    try {
      await toggleTaskCompletion(task.id);
    } catch {
      setAnimatingTaskId(null);
      toast("No se ha podido guardar. Inténtalo de nuevo.");
    }
  };

  // Navigate with View Transition animation if supported
  const handleTaskClick = (taskId: string) => {
    const target = `/edit/${taskId}`;
    if ('startViewTransition' in document) {
      (document as any).startViewTransition(() => navigate(target));
    } else {
      navigate(target);
    }
  };

  return (
    <>
      {showDonation && (
        <DonationScreen onDismiss={() => setShowDonation(false)} />
      )}
      <PullToRefresh onRefresh={handleRefresh} className="space-y-3 min-h-[80vh]">
        <ScreenHeader
          title={formatDayTitle(new Date())}
          actions={
            <>
              <IconButton icon="info" label="Cómo funciona" onClick={() => navigate("/info")} />
              <IconButton icon="settings" label="Familia y ajustes" onClick={() => navigate("/members")} />
            </>
          }
        />

        <section aria-labelledby="today-heading" className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="today-heading" className="text-xl font-bold text-content">Hoy</h2>
            {!isLoading && todayTasks.length > 0 && (
              <p className="text-sm font-medium text-content-muted">
                {pendingCount === 0 ? "Todo hecho" : pendingCount === 1 ? "1 pendiente" : `${pendingCount} pendientes`}
              </p>
            )}
          </div>

          <MemberFilter members={familyMembers} value={selectedAssigneeId} onChange={setSelectedAssigneeId} />

          {isLoading ? (
            <p className="py-10 text-center text-content-muted">Cargando tareas…</p>
          ) : todayTasks.length === 0 ? (
            <EmptyState
              message={selectedAssigneeId === "all" ? "No hay nada para hoy." : "No hay tareas de este miembro para hoy."}
              action={<Button onClick={() => navigate("/new")}>Añadir tarea</Button>}
            />
          ) : (
            <ul className={TASK_LIST}>
              {todayTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  onOpen={() => handleTaskClick(task.id)}
                  onToggle={() => handleToggle(task)}
                  isCompleting={animatingTaskId === task.id}
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="tomorrow-heading" className="space-y-3 pt-6">
          <h2 id="tomorrow-heading" className="text-xl font-bold text-content">Mañana</h2>
          {isLoading ? null : tasksTomorrow.length === 0 ? (
            <EmptyState
              message="No hay nada para mañana."
              action={
                <Button variant="secondary" onClick={() => navigate(`/new?date=${toLocalDateStr(addDays(new Date(), 1))}`)}>
                  Añadir tarea
                </Button>
              }
            />
          ) : (
            <ul className={TASK_LIST}>
              {tasksTomorrow.map((task) => (
                <TaskCard key={task.id} task={task} onOpen={() => handleTaskClick(task.id)} />
              ))}
            </ul>
          )}
        </section>

        <div className="pt-6">
          <FamilyWall />
        </div>
      </PullToRefresh>
    </>

  );
}
