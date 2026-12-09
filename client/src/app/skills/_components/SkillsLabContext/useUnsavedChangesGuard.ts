"use client";

import React from "react";
import { useSkillsLab } from "./SkillsLabContext";

/**
 * While `dirty`, leaving asks first: closing or reloading the tab gets the
 * browser prompt, an in-app link (sidebar, breadcrumb) asks before it
 * navigates, and the Skills sidebar asks through `confirmLeave`.
 */
export function useUnsavedChangesGuard(dirty: boolean): void {
  const { setDirty, confirmLeave } = useSkillsLab();

  React.useEffect(() => {
    if (!dirty) return;
    setDirty(true);
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    // Client-side links skip beforeunload; catch them before Next handles the click.
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!link || link.getAttribute("target") === "_blank") return;
      if (!confirmLeave()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      setDirty(false);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, setDirty, confirmLeave]);
}
