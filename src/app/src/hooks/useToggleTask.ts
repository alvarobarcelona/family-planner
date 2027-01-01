import { useModal } from "../context/ModalContext";
import { useTaskStore, type Task } from "../store/useTaskStore";
import { useCompleting } from "./useCompleting";

/** Marks a task as done or pending, with its animation and a message if it can't be saved. */
export function useToggleTask() {
  const { toast } = useModal();
  const { toggleTaskCompletion } = useTaskStore();
  const { completingIds, complete } = useCompleting<string>();

  const toggleTask = async (task: Task) => {
    // Still playing its animation: a second tap must not undo it by accident
    if (completingIds.has(task.id)) return;
    const save = () => toggleTaskCompletion(task.id);
    try {
      await (task.isCompleted ? save() : complete(task.id, save));
    } catch {
      toast("No se ha podido guardar. Inténtalo de nuevo.");
    }
  };

  return { toggleTask, completingIds };
}
