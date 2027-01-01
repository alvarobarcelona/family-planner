import { colorStyle } from "../utils/contrast";
import { Icon } from "./Icon";

interface ColorPickerProps<T extends string | undefined> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function ColorPicker<T extends string | undefined>({ options, value, onChange }: ColorPickerProps<T>) {
  return (
    <div role="group" aria-label="Color" className="flex flex-wrap gap-2">
      {options.map((c) => (
        <button
          key={c.value ?? "default"}
          type="button"
          aria-pressed={value === c.value}
          aria-label={c.label}
          title={c.label}
          onClick={() => onChange(c.value)}
          className={`w-11 h-11 rounded-full border-4 border-white flex items-center justify-center ${
            value === c.value ? "ring-2 ring-slate-800" : "ring-1 ring-line"
          }`}
          style={colorStyle(c.value || "#e2e8f0")}
        >
          {value === c.value && <Icon name="check" className="w-5 h-5" />}
        </button>
      ))}
    </div>
  );
}
