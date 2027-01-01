import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { fieldClass } from "../components/fieldClass";
import { Modal } from "../components/Modal";

interface Household {
  id: string;
  name: string;
}

type Action = { type: "name" | "password" | "delete"; household: Household };

const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
const labelClass = "block text-sm font-semibold text-content";

const ACTION_TITLES: Record<Action["type"], string> = {
  name: "Cambiar nombre",
  password: "Cambiar contraseña",
  delete: "¿Borrar familia?",
};

export function AdminScreen() {
  const navigate = useNavigate();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [households, setHouseholds] = useState<Household[]>([]);
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const [actionValue, setActionValue] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  /** Resolves to the response data, or to null after showing the error. */
  const request = async (path: string, method = "GET", body?: object) => {
    setError("");
    setMessage("");
    setIsBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/households${path}`, {
        method,
        headers: { "x-admin-password": password, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body && JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;
      setError(data.detail ? `${data.message} (${data.detail})` : data.message || "No se ha podido completar");
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    } finally {
      setIsBusy(false);
    }
    return null;
  };

  const reload = async () => {
    const data = await request("");
    if (data) setHouseholds(data);
    return !!data;
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (await reload()) setIsAuthenticated(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!(await request("", "POST", { name: newName, password: newPassword }))) return;
    setNewName("");
    setNewPassword("");
    await reload();
    setMessage("Familia creada");
  };

  const openAction = (type: Action["type"], household: Household) => {
    setError("");
    setMessage("");
    setActionValue("");
    setAction({ type, household });
  };

  const handleAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!action) return;
    const { type, household } = action;
    const done =
      type === "delete"
        ? await request(`/${household.id}`, "DELETE")
        : await request(`/${household.id}/${type}`, "PUT", { [type]: actionValue });
    if (!done) return;
    setAction(null);
    await reload();
    setMessage(type === "delete" ? "Familia borrada" : type === "name" ? "Nombre cambiado" : "Contraseña cambiada");
  };

  const errorText = error && (
    <p role="alert" className="text-base font-semibold text-danger-hover">
      {error}
    </p>
  );

  if (!isAuthenticated) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-surface rounded-2xl shadow-float p-6 space-y-4">
          <h1 className="text-2xl font-bold text-content">Administración</h1>
          <div className="space-y-1.5">
            <label htmlFor="admin-password" className={labelClass}>
              Contraseña
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              className={`w-full ${fieldClass}`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {errorText}
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => navigate("/login")} className="flex-1">
              Atrás
            </Button>
            <Button type="submit" disabled={!password || isBusy} className="flex-1">
              Entrar
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-4 pb-12 space-y-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-content">Administración</h1>
        <Button variant="text" onClick={() => navigate("/login")}>
          Salir
        </Button>
      </header>

      {!action && errorText}
      {message && (
        <p role="status" className="text-base font-semibold text-success">
          {message}
        </p>
      )}

      <section aria-labelledby="new-heading" className="bg-surface rounded-2xl shadow-card p-4 space-y-4">
        <h2 id="new-heading" className="text-lg font-bold text-content">
          Nueva familia
        </h2>
        <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="space-y-1.5">
            <label htmlFor="new-name" className={labelClass}>
              Nombre
            </label>
            <input
              id="new-name"
              type="text"
              required
              autoComplete="off"
              className={`w-full ${fieldClass}`}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-password" className={labelClass}>
              Contraseña
            </label>
            <input
              id="new-password"
              type="text"
              required
              autoComplete="off"
              className={`w-full ${fieldClass}`}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={isBusy}>
            Crear
          </Button>
        </form>
      </section>

      <section aria-labelledby="list-heading" className="space-y-3">
        <h2 id="list-heading" className="text-lg font-bold text-content">
          Familias ({households.length})
        </h2>
        {households.length > 0 && (
          <ul className="bg-surface rounded-2xl shadow-card divide-y divide-line">
            {households.map((h) => (
              <li key={h.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-content break-words">{h.name}</p>
                  <p className="text-sm text-content-muted break-all">{h.id}</p>
                </div>
                <div role="group" aria-label={h.name} className="flex flex-wrap -mx-4 md:mx-0">
                  <Button variant="text" onClick={() => openAction("name", h)}>
                    Nombre
                  </Button>
                  <Button variant="text" onClick={() => openAction("password", h)}>
                    Contraseña
                  </Button>
                  <Button variant="text" onClick={() => openAction("delete", h)} className="text-danger">
                    Borrar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal isOpen={!!action} onClose={() => setAction(null)} title={action ? ACTION_TITLES[action.type] : undefined}>
        {action && (
          <form onSubmit={handleAction} className="space-y-4">
            {action.type === "delete" ? (
              <p className="text-base">
                Se borrará «{action.household.name}» con <strong>todos sus datos</strong>. No se puede deshacer.
              </p>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="action-value" className={labelClass}>
                  {action.type === "name" ? "Nuevo nombre" : "Nueva contraseña"} de «{action.household.name}»
                </label>
                <input
                  id="action-value"
                  data-autofocus
                  type="text"
                  required
                  autoComplete="off"
                  className={`w-full ${fieldClass}`}
                  value={actionValue}
                  onChange={(e) => setActionValue(e.target.value)}
                />
              </div>
            )}
            {errorText}
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setAction(null)} className="flex-1">
                Cancelar
              </Button>
              <Button type="submit" variant={action.type === "delete" ? "danger" : "primary"} disabled={isBusy} className="flex-1">
                {action.type === "delete" ? "Borrar" : "Guardar"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
