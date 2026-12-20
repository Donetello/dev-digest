/* useDialogA11y — what the vendored Modal lacks, as in DocumentPreview: names the dialog, moves focus inside,
   keeps Tab inside, closes on Escape and gives the focus back to the opener. Dialogs can stack (Promote
   confirmation over Compare): only the top-most one answers Escape and Tab. Used by the dialogs of /eval. */
"use client";

import React from "react";

const FOCUSABLE =
  'button:not([disabled]):not([aria-hidden="true"]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const stack: symbol[] = [];

export function useDialogA11y(
  root: React.RefObject<HTMLElement | null>,
  titleId: string,
  onEscape: () => void,
  focusSelector = "button[data-autofocus]",
) {
  const escapeRef = React.useRef(onEscape);
  React.useEffect(() => {
    escapeRef.current = onEscape;
  });
  React.useEffect(() => {
    const el = root.current;
    const dialog = el?.querySelector<HTMLElement>('[role="dialog"]') ?? null;
    dialog?.setAttribute("aria-labelledby", titleId);
    const opener = document.activeElement as HTMLElement | null;
    const id = Symbol("dialog");
    stack.push(id);
    (dialog?.querySelector<HTMLElement>(focusSelector) ?? dialog?.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === "Escape") {
        e.preventDefault();
        escapeRef.current();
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
      const at = stack.indexOf(id);
      if (at >= 0) stack.splice(at, 1);
      opener?.focus?.();
    };
  }, [root, titleId, focusSelector]);
}
