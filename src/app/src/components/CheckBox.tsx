import { Icon } from "./Icon";

interface CheckBoxProps {
  checked: boolean;
  label: string;
  onToggle: () => void;
  /** Plays the animation of having just been marked */
  isCompleting?: boolean;
}

export function CheckBox({ checked, label, onToggle, isCompleting = false }: CheckBoxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className="w-12 min-h-12 shrink-0 flex items-start justify-center pt-3.5 rounded-xl"
    >
      <span
        className={`relative w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-colors ${
          checked ? "bg-success border-success text-white" : "border-line-field bg-surface"
        }`}
      >
        {checked && <Icon name="check" className={`w-4 h-4 ${isCompleting ? "animate-check" : ""}`} />}
        {isCompleting && (
          <span className="absolute -inset-2 rounded-full border-green-400 animate-burst pointer-events-none" />
        )}
      </span>
    </button>
  );
}
