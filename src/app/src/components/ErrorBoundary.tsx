import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./Button";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  componentStack: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { error: null, componentStack: null };

  public static getDerivedStateFromError(error: Error): State {
    return { error, componentStack: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    this.setState({ componentStack: errorInfo.componentStack ?? null });
  }

  public render() {
    const { error, componentStack } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="min-h-dvh flex items-center justify-center p-4">
        <main className="w-full max-w-sm bg-surface rounded-2xl shadow-float p-6 space-y-4">
          <h1 className="text-2xl font-bold text-content">Algo ha salido mal</h1>
          <p className="text-base text-content-muted">
            Prueba a recargar. Si sigue fallando, cierra la sesión en este dispositivo y vuelve a entrar; tus tareas están
            guardadas en el servidor.
          </p>
          <div className="flex flex-col gap-2">
            <Button onClick={() => window.location.reload()}>Recargar</Button>
            <Button
              variant="secondary"
              onClick={() => {
                localStorage.clear();
                window.location.href = "/";
              }}
            >
              Cerrar sesión y empezar de nuevo
            </Button>
          </div>
          <details className="text-sm text-content-muted">
            <summary className="min-h-11 flex items-center cursor-pointer font-semibold">Detalles técnicos</summary>
            <pre className="max-h-48 overflow-auto p-3 rounded-xl bg-surface-muted whitespace-pre-wrap break-words">
              {error.toString()}
              {componentStack}
            </pre>
          </details>
        </main>
      </div>
    );
  }
}
