/* Popover — a small panel under its trigger. The kit's Dropdown has no Escape and no focus
   handling, and its items cannot hold checkboxes. Closes on Escape and on a press outside,
   moves the focus inside on open and gives it back to the trigger on close. */
"use client";

import React from "react";

export interface PopoverTriggerProps {
  ref: React.RefObject<HTMLButtonElement | null>;
  onClick: () => void;
  "aria-expanded": boolean;
  "aria-haspopup": "dialog";
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** Free space kept between the panel and the bottom of the window, px. */
const BOTTOM_GAP = 16;

export function Popover({
  label,
  trigger,
  align = "left",
  width = 260,
  onOpenChange,
  children,
}: {
  /** The accessible name of the panel. */
  label: string;
  trigger: (props: PopoverTriggerProps) => React.ReactNode;
  align?: "left" | "right";
  width?: number;
  onOpenChange?: (open: boolean) => void;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [maxHeight, setMaxHeight] = React.useState<string | undefined>(undefined);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  const change = (next: boolean) => {
    if (next) {
      const bottom = triggerRef.current?.getBoundingClientRect().bottom ?? 0;
      setMaxHeight(`calc(100vh - ${Math.round(bottom) + BOTTOM_GAP}px)`);
    }
    setOpen(next);
    onOpenChange?.(next);
  };

  const close = () => {
    change(false);
    triggerRef.current?.focus();
  };
  // The document listeners below call the newest `close` without re-subscribing on every render.
  const closeRef = React.useRef(close);
  React.useEffect(() => {
    closeRef.current = close;
  });

  React.useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>(FOCUSABLE) ?? panel)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      closeRef.current();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      closeRef.current();
      // The browser moves the focus after this handler. If the press landed on nothing
      // focusable, the focus is on the page body by then: give it back to the trigger.
      setTimeout(() => {
        if (document.activeElement === document.body) triggerRef.current?.focus();
      }, 0);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} style={{ position: "relative", display: "inline-block" }}>
      {trigger({
        ref: triggerRef,
        onClick: () => (open ? close() : change(true)),
        "aria-expanded": open,
        "aria-haspopup": "dialog",
      })}
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            [align]: 0,
            width,
            maxHeight,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            textAlign: "left",
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-strong)",
            borderRadius: 9,
            boxShadow: "var(--shadow-modal)",
            padding: 6,
            zIndex: 40,
          }}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
