/* useDiscardA11y — dialog behaviour of the "Discard changes?" question: name, focus on Keep editing,
   Escape keeps editing, Tab trap, focus back to the opener. */
import React from "react";
import { FOCUSABLE } from "./constants";

export function useDiscardA11y(titleId: string, onKeep: () => void) {
  const root = React.useRef<HTMLDivElement>(null);
  const keepRef = React.useRef(onKeep);
  React.useEffect(() => {
    keepRef.current = onKeep;
  });
  React.useEffect(() => {
    const el = root.current;
    const dialog = el?.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.setAttribute("aria-labelledby", titleId);
    const opener = document.activeElement as HTMLElement | null;
    el?.querySelector<HTMLElement>("button[data-keep]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        keepRef.current();
        return;
      }
      if (e.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [titleId]);
  return root;
}
