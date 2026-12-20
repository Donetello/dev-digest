/* useConfirmDialogA11y — NFR-6 for the confirmation: the dialog is named by its title, the focus goes to
   Cancel, Tab stays inside, Escape = Cancel and the focus returns to what opened it. The kit's Modal
   does none of this. */
"use client";

import React from "react";

const FOCUSABLE =
  'button:not([disabled]):not([aria-hidden="true"]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useConfirmDialogA11y(
  root: React.RefObject<HTMLDivElement | null>,
  titleId: string,
  onCancel: () => void,
) {
  const cancelRef = React.useRef(onCancel);
  React.useEffect(() => {
    cancelRef.current = onCancel;
  });
  React.useEffect(() => {
    const el = root.current;
    const dialog = el?.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.setAttribute("aria-labelledby", titleId);
    const opener = document.activeElement as HTMLElement | null;
    el?.querySelector<HTMLElement>("button[data-cancel]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancelRef.current();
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
