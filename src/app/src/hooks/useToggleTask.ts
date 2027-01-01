import { useState } from "react";
import { useModal } from "../context/ModalContext";
import { useTaskStore, type Task } from "../store/useTaskStore";

/** Marks a task as done or pending, with its animation and a message if it can't be saved. */
export function useToggleTask() {
  const { toast } = useModal();
  const { toggleTaskCompletion } = useTaskStore();
  const [completingId, setCompletingId] = useState<string | null>(null);

  const toggleTask = async (task: Task) => {
    if (!task.isCompleted) {
      setCompletingId(task.id);
      setTimeout(() => setCompletingId(null), 1000);
    }
    try {
      await toggleTaskCompletion(task.id);
    } catch {
      setCompletingId(null);
      toast("No se ha podido guardar. Inténtalo de nuevo.");
    }
  };

  return { toggleTask, completingId };
}
