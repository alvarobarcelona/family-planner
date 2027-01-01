import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useTaskStore, type Assignee } from "../store/useTaskStore";
import { createMember, deleteMember, updateMember } from "../api/membersApi";
import { logout } from "../api/tasksApi";
import { useModal } from "../context/ModalContext";
import { Button } from "../components/Button";
import { ColorPicker } from "../components/ColorPicker";
import { EmptyState } from "../components/EmptyState";
import { fieldClass } from "../components/fieldClass";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { PullToRefresh } from "../components/PullToRefresh";
import { ScreenHeader } from "../components/ScreenHeader";
import { colorStyle } from "../utils/contrast";
import { usePushNotifications } from "../hooks/usePushNotifications";

const MEMBER_COLORS = [
  { value: "#f87171", label: "Rojo" },
  { value: "#fb923c", label: "Naranja" },
  { value: "#facc15", label: "Amarillo" },
  { value: "#a3e635", label: "Lima" },
  { value: "#22c55e", label: "Verde" },
  { value: "#2dd4bf", label: "Turquesa" },
  { value: "#38bdf8", label: "Celeste" },
  { value: "#60a5fa", label: "Azul" },
  { value: "#818cf8", label: "Índigo" },
  { value: "#c084fc", label: "Violeta" },
  { value: "#f472b6", label: "Rosa" },
  { value: "#fb7185", label: "Coral" },
  { value: "#94a3b8", label: "Gris" },
];

const CARD = "bg-surface rounded-2xl shadow-card";

interface MemberFormProps {
  initialName?: string;
  initialColor?: string;
  submitLabel: string;
  /** Resolves to false if it could not be saved */
  onSubmit: (name: string, color: string) => Promise<boolean>;
  onCancel: () => void;
}

function MemberForm({ initialName = "", initialColor = MEMBER_COLORS[0].value, submitLabel, onSubmit, onCancel }: MemberFormProps) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    // On success the parent closes the form
    if (!(await onSubmit(name.trim(), color))) setIsSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 space-y-4">
      <input
        type="text"
        autoFocus
        aria-label="Nombre"
        placeholder="Nombre, ej.: Mamá"
        className={`w-full ${fieldClass}`}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <ColorPicker options={MEMBER_COLORS} value={color} onChange={setColor} />
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onCancel} className="flex-1">
          Cancelar
        </Button>
        <Button type="submit" disabled={!name.trim() || isSaving} className="flex-1">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function MembersScreen() {
  const navigate = useNavigate();
  const { familyMembers, isLoading, refreshTasks } = useTaskStore();
  const { confirm, toast } = useModal();
  /** Member being edited, or "new" */
  const [editing, setEditing] = useState<string | null>(null);

  const save = async (action: Promise<unknown>) => {
    try {
      await action;
    } catch {
      toast("No se ha podido guardar. Inténtalo de nuevo.");
      return false;
    }
    await refreshTasks();
    setEditing(null);
    return true;
  };

  const handleDelete = async (member: Assignee) => {
    const ok = await confirm("Sus tareas no se borrarán, pero tendrás que asignarlas a otra persona.", {
      title: `¿Borrar a ${member.name}?`,
      confirmText: "Borrar",
      confirmVariant: "danger",
    });
    if (!ok) return;
    try {
      await deleteMember(member.id);
      await refreshTasks();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se ha podido borrar. Inténtalo de nuevo.");
    }
  };

  return (
    <PullToRefresh onRefresh={refreshTasks} className="min-h-[80vh]">
      <div className="max-w-2xl mx-auto space-y-8">
        <ScreenHeader title="Familia" onBack={() => navigate("/")} />

        <section aria-labelledby="members-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="members-heading" className="text-lg font-bold text-content">
              Miembros
            </h2>
            <Button variant="secondary" onClick={() => setEditing("new")} className="inline-flex items-center gap-1.5">
              <Icon name="plus" className="w-5 h-5" />
              Añadir
            </Button>
          </div>

          {editing === "new" && (
            <div className={CARD}>
              <MemberForm
                submitLabel="Añadir"
                onSubmit={(name, color) => save(createMember(name, color))}
                onCancel={() => setEditing(null)}
              />
            </div>
          )}

          {familyMembers.length === 0 ? (
            isLoading ? (
              <p className="py-10 text-center text-content-muted">Cargando…</p>
            ) : (
              <EmptyState message="Todavía no hay miembros." />
            )
          ) : (
            <ul className={`${CARD} divide-y divide-line`}>
              {familyMembers.map((m) => (
                <li key={m.id}>
                  {editing === m.id ? (
                    <MemberForm
                      initialName={m.name}
                      initialColor={m.color}
                      submitLabel="Guardar"
                      onSubmit={(name, color) => save(updateMember(m.id, name, color))}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <div className="flex items-center gap-2 pl-3 pr-1 py-2 sm:gap-3 sm:pl-4 sm:pr-2">
                      <span
                        aria-hidden="true"
                        className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-bold text-lg"
                        style={colorStyle(m.color)}
                      >
                        {m.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="flex-1 min-w-0 text-base font-semibold text-content break-words">{m.name}</span>
                      <div className="flex shrink-0">
                        <IconButton icon="edit" label={`Editar a ${m.name}`} onClick={() => setEditing(m.id)} />
                        <IconButton icon="trash" label={`Borrar a ${m.name}`} onClick={() => handleDelete(m)} />
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <NotificationSettings members={familyMembers} />

        <div className="flex justify-center">
          <Button variant="secondary" onClick={logout} className="inline-flex items-center gap-2">
            <Icon name="logout" className="w-5 h-5" />
            Cerrar sesión
          </Button>
        </div>
      </div>
    </PullToRefresh>
  );
}

function NotificationSettings({ members }: { members: Assignee[] }) {
  const { permission, isSubscribed, subscribeToPush, unsubscribeFromPush, loading } = usePushNotifications();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggle = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));

  return (
    <section aria-labelledby="notifications-heading" className="space-y-3">
      <h2 id="notifications-heading" className="text-lg font-bold text-content">
        Avisos en este dispositivo
      </h2>
      <div className={`${CARD} p-4 space-y-4`}>
        {isSubscribed ? (
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-base font-semibold text-success">
              <Icon name="check" className="w-5 h-5" />
              Activados
            </p>
            <Button variant="secondary" onClick={() => unsubscribeFromPush()} disabled={loading}>
              {loading ? "Desactivando…" : "Desactivar"}
            </Button>
          </div>
        ) : permission === "denied" ? (
          <p className="text-base text-content-muted">
            Este navegador los tiene bloqueados o no los admite. Revisa sus ajustes; en iPhone, instala antes la app en la
            pantalla de inicio.
          </p>
        ) : (
          <>
            <p className="text-base text-content-muted">Elige de quién quieres recibir los recordatorios.</p>
            <div role="group" aria-label="Recibir avisos de" className="flex flex-wrap gap-2">
              {members.map((m) => {
                const isSelected = selectedIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggle(m.id)}
                    className={`min-h-11 px-3.5 inline-flex items-center gap-2 rounded-full border text-sm font-semibold transition-colors ${
                      isSelected ? "bg-slate-800 border-slate-800 text-white" : "bg-surface border-line-field text-content hover:bg-surface-muted"
                    }`}
                  >
                    <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                    {m.name}
                  </button>
                );
              })}
            </div>
            <Button onClick={() => subscribeToPush(selectedIds)} disabled={loading || selectedIds.length === 0} className="w-full">
              {loading ? "Activando…" : "Activar avisos"}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
