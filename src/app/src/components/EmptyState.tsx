import type { ReactNode } from "react";

export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-400 px-4 py-6 flex flex-col items-center gap-3 text-center">
      <p className="text-base text-content-muted">{message}</p>
      {action}
    </div>
  );
}
