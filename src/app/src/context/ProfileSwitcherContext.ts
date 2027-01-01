import { createContext, useContext } from "react";

/** Opens the profile selector, which lives in App above every screen. */
export const ProfileSwitcherContext = createContext<() => void>(() => {});

export const useProfileSwitcher = () => useContext(ProfileSwitcherContext);
