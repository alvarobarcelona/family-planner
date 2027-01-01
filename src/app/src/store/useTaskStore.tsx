import {
  createContext,
  useContext,
  useMemo,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";

// API Imports
import { getTasks, createTasks, deleteTask, updateTask as apiUpdateTask, selectMemberApi, clearMemberApi } from "../api/tasksApi";
import { getMembers } from "../api/membersApi";



export type Priority = "LOW" | "MEDIUM" | "HIGH";
export type Recurrence = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY" | "CUSTOM_WEEKLY" | "YEARLY";

export interface Assignee {
  id: string;
  name: string;
  color: string;
}
export interface CreatedBy {
  id: string;
  name: string;
}

export interface Task {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD (start date)
  endDate?: string; // YYYY-MM-DD (end date for multi-day events)
  timeLabel?: string;
  endTime?: string;
  assignees: Assignee[];
  priority: Priority;
  recurrence?: Recurrence;
  description?: string;
  seriesId?: string;
  daysOfWeek?: number[];
  durationWeeks?: number;
  notificationTime?: number; // minutes before event
  color?: string;
  isCompleted?: boolean; // whether task is marked as done
  createdBy?: string;
  createdAt?: string;
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
  recurrenceCount?: number;
  isPrivate?: boolean;         // whether the task is private to its creator
  createdByMemberId?: string;  // ID del miembro que creó la tarea
}

export interface CreateTaskInput {
  title: string;
  date: string;
  endDate?: string;
  time?: string;
  endTime?: string;
  assigneeId: string;
  priority: Priority;
  recurrence: Recurrence;
  description?: string;
  daysOfWeek?: number[];
  durationWeeks?: number;
  notificationTime?: number;
  color?: string;
  createdBy: string;
  createdAt?: string;
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
  recurrenceCount?: number;
  isPrivate?: boolean;
}

interface TaskContextValue {
  tasks: Task[];
  tasksToday: Task[];
  tasksTomorrow: Task[];
  addTask: (input: CreateTaskInput) => Promise<Task[]>;
  familyMembers: Assignee[];
  removeTask: (id: string, deleteAll?: boolean) => Promise<void>;
  updateTask: (id: string, input: CreateTaskInput, updateAll?: boolean) => Promise<void>;
  toggleTaskCompletion: (id: string) => Promise<void>;
  isLoading: boolean;
  /** Resolves to false on failure */
  refreshTasks: () => Promise<boolean>;
  createdBy: CreatedBy[];
  // Member profile
  currentMemberId: string | null;
  currentMemberName: string | null;
  currentMemberColor: string | null;
  selectMember: (memberId: string) => Promise<void>;
  clearMember: () => void;
}

function todayStr(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function tomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeDate(dateStr: string): string {
  if (!dateStr) return "";
  // Take only the first 10 characters (YYYY-MM-DD)
  return dateStr.slice(0, 10);
}


const TaskContext = createContext<TaskContextValue | undefined>(undefined);

export function TaskProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Assignee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [, setError] = useState<string | null>(null);

  // Member profile state — persisted in localStorage
  const [currentMemberId, setCurrentMemberId] = useState<string | null>(
    () => localStorage.getItem("current_member_id")
  );
  const [currentMemberName, setCurrentMemberName] = useState<string | null>(
    () => localStorage.getItem("current_member_name")
  );
  const [currentMemberColor, setCurrentMemberColor] = useState<string | null>(
    () => localStorage.getItem("current_member_color")
  );

  // showSpinner=false refreshes in the background, keeping the current list on screen.
  // Only the initial load and profile switches (different visible tasks) show the spinner.
  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    setError(null);
    try {
      const [loadedTasks, loadedMembers] = await Promise.all([
        getTasks(),
        getMembers()
      ]);
      // Normalize dates
      const normalized = loadedTasks.map(t => ({ ...t, date: normalizeDate(t.date) }));
      setTasks(normalized);
      setMembers(loadedMembers);
      return true;
    } catch (err) {
      console.error("Error cargando tareas", err);
      setError("No se han podido cargar las tareas");
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshTasks = useCallback(() => load(false), [load]);

  // Carga inicial
  useEffect(() => {
    load(true);
  }, [load]);

  const addTask = async (input: CreateTaskInput): Promise<Task[]> => {
    const member = members.find(m => m.id === input.assigneeId);
    if (!member) return [];
    // createdByMap removed, assuming input.createdBy is just a string name now, or we find member
    const createdByMember = members.find(m => m.id === input.createdBy || m.name === input.createdBy);

    try {
      const created = await createTasks({
        ...input,
        ...input,
        createdBy: createdByMember?.name || input.createdBy
      });
      const normalized = created.map(t => ({ ...t, date: normalizeDate(t.date) }));
      setTasks((prev) => [...prev, ...normalized]);
      return normalized;
    } catch (err) {
      console.error("Error creando tarea(s)", err);
      throw err;
    }
  };

  const removeTask = async (id: string, deleteAll?: boolean) => {
    try {
      await deleteTask(id, deleteAll);
      setTasks((prev) => {
        const target = prev.find((t) => t.id === id);
        if (!target) return prev;
        if (deleteAll && target.seriesId) {
          return prev.filter((t) => t.seriesId !== target.seriesId);
        }
        return prev.filter((t) => t.id !== id);
      });
    } catch (err) {
      console.error("Error borrando tarea", err);
      throw err;
    }
  };

  const updateTask = async (id: string, input: CreateTaskInput, updateAll?: boolean) => {
    const member = members.find(m => m.id === input.assigneeId);
    if (!member) return;

    // createdBy validation removed to allow names
    // const createdBy = createdByMap[input.createdBy];
    // if (!createdBy) return;

    try {
      const result = await apiUpdateTask(id, input, updateAll);

      if (updateAll) {
        const allTasks = await getTasks();
        const normalized = allTasks.map(t => ({ ...t, date: normalizeDate(t.date) }));
        setTasks(normalized);
      } else {
        setTasks((prev) => prev.map((t) => {
          if (t.id === id) {
            const updated = result as Task;
            return { ...updated, date: normalizeDate(updated.date) };
          }
          return t;
        }));
      }
    } catch (err) {
      console.error("Error actualizando tarea", err);
      throw err;
    }
  };

  const toggleTaskCompletion = async (id: string) => {
    try {
      const task = tasks.find((t) => t.id === id);
      if (!task) return;

      // Manually call the API with isCompleted toggled
      const token = localStorage.getItem("auth_token");
      const res = await fetch(`${import.meta.env.VITE_API_URL || ""}/api/tasks/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          title: task.title,
          date: task.date,
          endDate: task.endDate,
          time: task.timeLabel,
          endTime: task.endTime,
          assigneeId: task.assignees[0]?.id || "familia",
          priority: task.priority,
          recurrence: task.recurrence || "NONE",
          description: task.description,
          daysOfWeek: task.daysOfWeek,
          durationWeeks: task.durationWeeks,
          notificationTime: task.notificationTime,
          color: task.color,
          isCompleted: !task.isCompleted,
          createdBy: task.createdBy,
          isPrivate: task.isPrivate,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to toggle completion");
      }

      // Update local state
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id === id) {
            return { ...t, isCompleted: !t.isCompleted };
          }
          return t;
        })
      );
    } catch (err) {
      console.error("Error toggling task completion", err);
      throw err;
    }
  };

  const tasksToday = useMemo(
    () => tasks.filter((t) => t.date === todayStr()),
    [tasks]
  );

  const tasksTomorrow = useMemo(
    () => tasks.filter((t) => t.date === tomorrowStr()),
    [tasks]
  );

  return (
    <TaskContext.Provider
      value={{
        tasks,
        tasksToday,
        tasksTomorrow,
        addTask,
        familyMembers: members,
        removeTask,
        updateTask,
        toggleTaskCompletion,
        isLoading,
        refreshTasks,
        createdBy: members, // Reusing members as createdBy list for now
        // Member profile
        currentMemberId,
        currentMemberName,
        currentMemberColor,
        selectMember: async (memberId: string) => {
          const data = await selectMemberApi(memberId);
          setCurrentMemberId(data.memberId);
          setCurrentMemberName(data.memberName);
          setCurrentMemberColor(data.memberColor);
          // Reload tasks with the new member-scoped token
          await load(true);
        },
        clearMember: () => {
          clearMemberApi();
          setCurrentMemberId(null);
          setCurrentMemberName(null);
          setCurrentMemberColor(null);
          // Reload tasks without member token (only public tasks)
          load(true);
        },
      }}
    >
      {children}
    </TaskContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTaskStore(): TaskContextValue {
  const ctx = useContext(TaskContext);
  if (!ctx)
    throw new Error("useTaskStore debe usarse dentro de <TaskProvider>");
  return ctx;
}
