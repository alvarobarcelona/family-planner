import type { ReactNode } from "react";
import { useProfileSwitcher } from "../context/ProfileSwitcherContext";
import { useTaskStore } from "../store/useTaskStore";
import { colorStyle } from "../utils/contrast";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

interface ScreenHeaderProps {
  title: string;
  onBack?: () => void;
  /** Buttons between the title and the profile */
  actions?: ReactNode;
  /** Hidden in forms, where switching profile would change what is being saved */
  showProfile?: boolean;
}

export function ScreenHeader({ title, onBack, actions, showProfile = true }: ScreenHeaderProps) {
  return (
    <header className="flex items-center gap-1 min-h-11 mb-4">
      {onBack && <IconButton icon="back" label="Volver" onClick={onBack} className="-ml-2" />}
      <h1 className="flex-1 min-w-0 text-xl sm:text-2xl font-bold text-content leading-tight">{title}</h1>
      {actions}
      {showProfile && <ProfileButton />}
    </header>
  );
}

function ProfileButton() {
  const openSwitcher = useProfileSwitcher();
  const { currentMemberName, currentMemberColor } = useTaskStore();
  const label = currentMemberName ? `Perfil: ${currentMemberName}. Cambiar` : "Elegir perfil";

  return (
    <button
      type="button"
      id="current-member-indicator"
      onClick={openSwitcher}
      aria-label={label}
      title={label}
      className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full"
    >
      <span
        className="w-9 h-9 rounded-full flex items-center justify-center text-base font-bold ring-2 ring-white shadow-card"
        style={colorStyle(currentMemberName ? currentMemberColor || "#6366f1" : "#e2e8f0")}
      >
        {currentMemberName ? currentMemberName.charAt(0).toUpperCase() : <Icon name="user" className="w-5 h-5" />}
      </span>
    </button>
  );
}
