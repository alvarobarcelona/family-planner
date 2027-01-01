import { IconButton } from "./IconButton";

export function QuantityStepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div role="group" aria-label="Cantidad" className="shrink-0 inline-flex items-center rounded-xl border border-line-field bg-surface">
      <IconButton icon="minus" label="Quitar uno" disabled={value <= 1} onClick={() => onChange(value - 1)} className="disabled:opacity-40" />
      <span aria-live="polite" className="min-w-6 text-center text-base font-semibold text-content tabular-nums">
        {value}
      </span>
      <IconButton icon="plus" label="Añadir uno" onClick={() => onChange(value + 1)} />
    </div>
  );
}
