import type { ButtonHTMLAttributes } from "react";
import { Icon, type IconName } from "./Icon";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> {
  icon: IconName;
  /** Required: an icon alone says nothing to a screen reader */
  label: string;
}

export function IconButton({ icon, label, type = "button", className = "", ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-full text-content-muted hover:bg-slate-900/5 transition-colors ${className}`}
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}
