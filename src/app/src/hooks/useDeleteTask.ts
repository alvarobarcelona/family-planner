import { useModal } from "../context/ModalContext";
import { useTaskStore, type Task } from "../store/useTaskStore";

/** Asks for confirmation and deletes a task, or its whole series if the user chooses so. */
export function useDeleteTask() {
  const { choose, confirm, toast } = useModal();
  const { removeTask } = useTaskStore();

  return async (task: Task) => {
    let deleteAll = false;

    if (task.seriesId) {
      const choice = await choose(
        `«${task.title}» forma parte de una serie.\n\nSi borras toda la serie, se eliminan también sus eventos pasados. No se puede deshacer.`,
        {
          title: "¿Qué quieres borrar?",
          options: [
            { value: "single", label: "Solo este evento", variant: "secondary" },
            { value: "series", label: "Toda la serie", variant: "danger" },
          ],
        },
      );
      if (!choice) return;
      deleteAll = choice === "series";
    } else {
      const ok = await confirm(`Se borrará «${task.title}».`, {
        title: "¿Borrar tarea?",
        confirmText: "Borrar",
        confirmVariant: "danger",
      });
      if (!ok) return;
    }

    try {
      await removeTask(task.id, deleteAll);
    } catch {
      toast("No se ha podido borrar. Inténtalo de nuevo.");
    }
  };
}
