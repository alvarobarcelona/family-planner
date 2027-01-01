import type { Task } from "../store/useTaskStore";
import { Icon } from "./Icon";

interface TaskCardProps {
  task: Task;
  onOpen: () => void;
  /** Without it the card has no checkbox */
  onToggle?: () => void;
  /** Just marked as done: plays the animation while the server answers */
  isCompleting?: boolean;
}

export function TaskCard({ task, onOpen, onToggle, isCompleting = false }: TaskCardProps) {
  const done = !!task.isCompleted || isCompleting;

  return (
    <li
      className={`relative flex bg-surface rounded-2xl shadow-card overflow-hidden hover:shadow-md transition-shadow ${isCompleting ? "animate-pop" : ""}`}
    >
      <span
        className={`w-1.5 shrink-0 ${done ? "opacity-40" : ""}`}
        style={{ backgroundColor: task.color || task.assignees[0]?.color || "#94a3b8" }}
      />

      {onToggle && (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`«${task.title}» hecha`}
          onClick={onToggle}
          className="w-12 min-h-12 shrink-0 flex items-start justify-center pt-3.5 rounded-xl"
        >
          <span
            className={`relative w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-colors ${
              done ? "bg-success border-success text-white" : "border-line-field bg-surface"
            }`}
          >
            {done && <Icon name="check" className="w-4 h-4" />}
            {isCompleting && (
              <span className="absolute -inset-2 rounded-full border-green-400 animate-burst pointer-events-none" />
            )}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={onOpen}
        className={`flex-1 min-w-0 py-3 pr-4 text-left rounded-xl ${onToggle ? "" : "pl-4"}`}
      >
        <span
          className={`text-base font-semibold leading-snug line-clamp-2 break-words ${
            done ? "line-through text-content-muted" : "text-content"
          }`}
        >
          {task.title}
        </span>

        {task.description && (
          <span className="block mt-0.5 text-sm text-content-muted truncate">{task.description}</span>
        )}

        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-content-muted">
          {task.timeLabel && (
            <span className="font-semibold text-content tabular-nums">
              {task.timeLabel}
              {task.endTime && ` – ${task.endTime}`}
            </span>
          )}
          {task.assignees.map((a) => (
            <span key={a.id} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: a.color }} />
              {a.name}
            </span>
          ))}
          {task.priority === "HIGH" && !done && (
            <span className="px-2 rounded-full bg-red-50 text-danger-hover text-xs font-semibold leading-5">
              Prioridad alta
            </span>
          )}
          {task.notificationTime != null && (
            <span title="Con aviso">
              <Icon name="bell" className="w-4 h-4" />
              <span className="sr-only">Con aviso</span>
            </span>
          )}
          {task.isPrivate && (
            <span title="Privada">
              <Icon name="lock" className="w-4 h-4" />
              <span className="sr-only">Privada</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
