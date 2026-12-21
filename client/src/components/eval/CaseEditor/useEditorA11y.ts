/* useEditorA11y — dialog behaviour of the case editor: name, focus in, Escape, Tab trap, focus back
   to the opener. Escape and the close buttons ask before discarding edits (`requestClose`). */
import React from "react";
import { FOCUSABLE } from "./constants";

export function useEditorA11y({
  titleId,
  initialFocus,
  dirty,
  confirming,
  onClose,
  askDiscard,
}: {
  titleId: string;
  initialFocus: React.RefObject<HTMLElement | null>;
  dirty: boolean;
  /** The discard question is open: it handles its own keys. */
  confirming: boolean;
  onClose: () => void;
  askDiscard: () => void;
}) {
  const root = React.useRef<HTMLDivElement>(null);
  const requestCloseRef = React.useRef<() => void>(() => {});
  const confirmingRef = React.useRef(false);
  React.useEffect(() => {
    requestCloseRef.current = () => (dirty ? askDiscard() : onClose());
    confirmingRef.current = confirming;
  });
  const requestClose = React.useCallback(() => requestCloseRef.current(), []);

  React.useEffect(() => {
    const el = root.current;
    const dialog = el?.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.setAttribute("aria-labelledby", titleId);
    const opener = document.activeElement as HTMLElement | null;
    (initialFocus.current ?? el?.querySelector<HTMLElement>("button"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (confirmingRef.current) return;
      // A dialog opened above the editor (Run eval) has the focus and handles its own keys.
      const target = e.target;
      if (target instanceof Element && target !== document.body && dialog && !dialog.contains(target)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        requestCloseRef.current();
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
  }, [titleId, initialFocus]);

  return { root, requestClose };
}
