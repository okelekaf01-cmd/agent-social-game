import type { ReactNode } from "react";
import { useGamePreferences } from "../preferences.js";
import "../scene-shell.css";

export function SceneFrame({ children, className = "", label }: { children: ReactNode; className?: string; label: string }) {
  const { settings } = useGamePreferences();
  return <main aria-label={label} className={`gs-scene ${className} ${settings.largeText ? "gs-large-text" : ""} ${settings.reducedMotion ? "gs-still" : ""}`}>{children}</main>;
}
