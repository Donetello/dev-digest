/* useFromFindingA11y — dialog behaviour of "Add to eval": name, focus in, Escape closes, Tab trap,
   focus back to the opener. */
import React from "react";
import { FOCUSABLE } from "./constants";

export function useFromFindingA11y(titleId: string, onClose: () => void) {
  const root = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(onClose);
  React.useEffect(() => {
    closeRef.current = onClose;
  });
  React.useEffect(() => {
    const el = root.current;
    const dialog = el?.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.setAttribute("aria-labelledby", titleId);
    const opener = document.activeElement as HTMLElement | null;
    el?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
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
