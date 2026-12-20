/* useRunEvalDialogA11y — NFR-6 for the Run eval dialog: it is named by its title, the focus goes to the
   first field (or the first button), Tab stays inside, Escape closes and the focus returns to what opened
   it. The kit's Modal does none of this. */
"use client";

import React from "react";

const FOCUSABLE =
  'button:not([disabled]):not([aria-hidden="true"]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useRunEvalDialogA11y(
  root: React.RefObject<HTMLDivElement | null>,
  titleId: string,
  onClose: () => void,
) {
  const closeRef = React.useRef(onClose);
  React.useEffect(() => {
    closeRef.current = onClose;
  });
  React.useEffect(() => {
    const el = root.current;
    const dialog = el?.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.setAttribute("aria-labelledby", titleId);
    const opener = document.activeElement as HTMLElement | null;
    (dialog?.querySelector<HTMLElement>("input, select") ?? el?.querySelector<HTMLElement>("button"))?.focus();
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
  }, [root, titleId]);
}
