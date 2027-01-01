import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useModal } from "../context/ModalContext";
import { useTaskStore, type Task } from "../store/useTaskStore";
import { getSeriesCount } from "../api/tasksApi";
import { useGoBack } from "../hooks/useGoBack";
import {
  emptyTaskFormValues,
  formValuesToInput,
  hasAdvancedValues,
  type TaskFormValues,
} from "../components/taskFormValues";
import { TaskForm } from "../components/TaskForm";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { ScreenHeader } from "../components/ScreenHeader";

function taskToFormValues(task: Task, allTasks: Task[]): TaskFormValues {
  let date = task.date;
  let endDate = task.endDate || "";

  // Date-range series: recurrence=NONE with a seriesId. Each day is its own
  // task row with no endDate, so we reconstruct the range from the series.
  if (task.seriesId && (!task.recurrence || task.recurrence === "NONE") && !task.endDate) {
    const sortedDates = allTasks
      .filter((t) => t.seriesId === task.seriesId)
      .map((t) => t.date)
      .sort();
    date = sortedDates[0];
    const lastDate = sortedDates[sortedDates.length - 1];
    endDate = lastDate !== date ? lastDate : "";
  }

  const isWeekly = task.recurrence === "WEEKLY" || task.recurrence === "CUSTOM_WEEKLY";

  return {
    ...emptyTaskFormValues(),
    title: task.title,
    description: task.description || "",
    date,
    endDate,
    time: task.timeLabel || "",
    endTime: task.endTime || "",
    assigneeId: task.assignees[0]?.id || "",
    createdBy: task.createdBy || "",
    priority: task.priority,
    notificationTime: task.notificationTime ?? -1,
    recurrence: task.recurrence || "NONE",
    customDays: isWeekly ? task.daysOfWeek || [] : [],
    recurrenceInterval: task.recurrenceInterval || 1,
    recurrenceEndCondition: task.recurrenceEndDate ? "DATE" : task.recurrenceCount ? "COUNT" : "NEVER",
    recurrenceEndDate: task.recurrenceEndDate ? task.recurrenceEndDate.slice(0, 10) : "",
    recurrenceCount: task.recurrenceCount,
    color: task.color,
    isPrivate: task.isPrivate ?? false,
  };
}

export function EditTaskScreen() {
  const { taskId } = useParams<{ taskId: string }>();
  const goBack = useGoBack();
  const { confirm } = useModal();
  const { tasks, isLoading, updateTask, removeTask, currentMemberId } = useTaskStore();

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [seriesCount, setSeriesCount] = useState<number | null>(null);

  const task = tasks.find((t) => t.id === taskId);

  // Built once per task: background refreshes of `tasks` must not overwrite
  // what the user is typing (the form also only reads initialValues on mount).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialValues = useMemo(() => (task ? taskToFormValues(task, tasks) : null), [task?.id]);

  const seriesId = task?.seriesId;
  useEffect(() => {
    if (!seriesId) return;
    getSeriesCount(seriesId)
      .then(setSeriesCount)
      .catch((err) => console.error("Error fetching series count:", err));
  }, [seriesId]);

  if (!initialValues) {
    return (
      <div className="max-w-xl mx-auto">
        <ScreenHeader title="Editar tarea" onBack={goBack} showProfile={false} />
        {isLoading ? (
          <p className="py-10 text-center text-content-muted">Cargando…</p>
        ) : (
          <EmptyState message="Esta tarea ya no existe." action={<Button onClick={goBack}>Volver</Button>} />
        )}
      </div>
    );
  }

  const toInput = (values: TaskFormValues) => ({
    ...formValuesToInput(values),
    createdAt: task?.createdAt,
  });

  /** Runs a save/delete action with the shared submitting/error handling. */
  const run = async (action: () => Promise<void>, errorMessage: string) => {
    setError(null);
    setIsSubmitting(true);
    try {
      await action();
      goBack();
    } catch (err) {
      console.error(err);
      setError(errorMessage);
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (values: TaskFormValues) =>
    run(() => updateTask(taskId!, toInput(values)), "No se ha podido actualizar la tarea");

  const deleteSingle = async () => {
    const message = seriesId ? "Se borrará solo este evento de la serie." : `Se borrará «${task?.title}».`;
    if (await confirm(message, { title: "¿Borrar tarea?", confirmText: "Borrar", confirmVariant: "danger" })) {
      await run(() => removeTask(taskId!, false), "No se ha podido borrar la tarea");
    }
  };

  const deleteSeries = async () => {
    const message =
      seriesCount !== null
        ? `¿Borrar TODA la serie? Se eliminarán ${seriesCount} eventos de tu calendario.`
        : "¿Borrar TODA la serie?";
    if (await confirm(message, { confirmText: "Borrar Serie", confirmVariant: "danger", title: "Borrar Serie Completa" })) {
      await run(() => removeTask(taskId!, true), "Error al borrar serie");
    }
  };

  const saveSeries = async (values: TaskFormValues) => {
    const ok = await confirm(
      "¿Actualizar toda la serie? Se aplicarán estos cambios a todos los eventos futuros y pasados de esta serie.",
      { confirmText: "Actualizar Serie", title: "Cambio Global" }
    );
    if (ok) await run(() => updateTask(taskId!, toInput(values), true), "Error al actualizar serie");
  };

  return (
    <div className="max-w-xl mx-auto min-h-[calc(100dvh-1rem-env(safe-area-inset-top))] md:min-h-0 flex flex-col">
      <ScreenHeader title="Editar tarea" onBack={goBack} showProfile={false} />

      <TaskForm
        key={taskId}
        initialValues={initialValues}
        submitLabel="Guardar cambios"
        isSubmitting={isSubmitting}
        error={error}
        onSubmit={handleSubmit}
        onCancel={goBack}
        showCreatedBy={false}
        // Only the creator can change visibility
        showPrivateToggle={!!currentMemberId && task?.createdByMemberId === currentMemberId}
        initiallyExpanded={hasAdvancedValues(initialValues)}
        renderExtraActions={(values) => (
          <>
            <Button variant="text" onClick={deleteSingle} disabled={isSubmitting} className="self-center text-danger">
              {seriesId ? "Borrar solo este evento" : "Borrar tarea"}
            </Button>

            {seriesId && (
              <section aria-labelledby="series-heading" className="bg-surface p-4 rounded-2xl border border-line space-y-3">
                <h2 id="series-heading" className="text-base font-semibold text-content">
                  Toda la serie
                  {seriesCount !== null && (
                    <span className="font-medium text-content-muted">
                      {" "}
                      · {seriesCount} {seriesCount === 1 ? "evento" : "eventos"}
                    </span>
                  )}
                </h2>
                <div className="grid grid-cols-2 gap-3">
                  <Button variant="secondary" onClick={deleteSeries} disabled={isSubmitting} className="text-danger">
                    Borrar serie
                  </Button>
                  <Button variant="secondary" onClick={() => saveSeries(values)} disabled={isSubmitting}>
                    Guardar serie
                  </Button>
                </div>
              </section>
            )}
          </>
        )}
      />
    </div>
  );
}
