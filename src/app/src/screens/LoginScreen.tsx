import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { login } from "../api/tasksApi";
import { Button } from "../components/Button";
import { fieldClass } from "../components/fieldClass";

interface LoginScreenProps {
  onLoginSuccess?: () => void;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      await login(name, password);
      onLoginSuccess?.();
      navigate("/");
    } catch (err) {
      console.error("Login error:", err);
      setError((err instanceof Error && err.message) || "Error al iniciar sesión");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-4">
      <main className="w-full max-w-sm bg-surface rounded-2xl shadow-float p-6 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-content">Family Planner</h1>
          <p className="text-base text-content-muted">
            Tareas, notas y lista de la compra de toda la familia en un solo lugar.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="family-name" className="block text-sm font-semibold text-content">
              Nombre de la familia
            </label>
            <input
              id="family-name"
              type="text"
              autoComplete="username"
              className={`w-full ${fieldClass}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="family-password" className="block text-sm font-semibold text-content">
              Contraseña
            </label>
            <input
              id="family-password"
              type="password"
              autoComplete="current-password"
              className={`w-full ${fieldClass}`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="text-base font-semibold text-danger-hover">
              {error}
            </p>
          )}

          <Button type="submit" disabled={loading || !password} className="w-full">
            {loading ? "Entrando…" : "Entrar"}
          </Button>
        </form>

        <p className="text-sm text-content-muted text-center">
          By Alvaro Barcelona Peralta ·{" "}
          <a href="/admin" className="inline-flex items-center min-h-11 px-1 underline hover:text-content">
            Admin
          </a>
        </p>
      </main>
    </div>
  );
}
