import type { ReactNode } from "react";
import { Button } from "../components/Button";

interface InstallGuideScreenProps {
  onContinue: () => void;
}

const STEPS: Record<"ios" | "android", ReactNode[]> = {
  ios: [
    <>
      En Safari, toca el botón de los tres puntos y luego <strong>Compartir</strong>.
    </>,
    <>
      Elige <strong>«Añadir a la pantalla de inicio»</strong>.
    </>,
  ],
  android: [
    <>En Chrome, toca el menú de los tres puntos.</>,
    <>
      Elige <strong>«Instalar aplicación»</strong> o «Añadir a la pantalla principal».
    </>,
  ],
};

function detectOs(): "ios" | "android" | null {
  const userAgent = window.navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(userAgent)) return "ios";
  if (/android/.test(userAgent)) return "android";
  return null;
}

export function InstallGuideScreen({ onContinue }: InstallGuideScreenProps) {
  const os = detectOs();

  return (
    <div className="min-h-dvh flex items-center justify-center p-4">
      <main className="w-full max-w-sm bg-surface rounded-2xl shadow-float p-6 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-content">Mejor como app</h1>
          <p className="text-base text-content-muted">
            Instala Family Planner para abrirla desde la pantalla de inicio y recibir avisos.
          </p>
        </div>

        {os ? (
          <ol className="space-y-3">
            {STEPS[os].map((step, index) => (
              <li key={index} className="flex gap-3 text-base text-content">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 shrink-0 rounded-full bg-slate-800 text-white text-sm font-bold flex items-center justify-center"
                >
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-base text-content">
            Busca <strong>«Instalar»</strong> o <strong>«Añadir a la pantalla de inicio»</strong> en el menú de tu navegador.
          </p>
        )}

        <Button onClick={onContinue} className="w-full">
          Ya la he instalado / Iniciar sesión
        </Button>
      </main>
    </div>
  );
}
