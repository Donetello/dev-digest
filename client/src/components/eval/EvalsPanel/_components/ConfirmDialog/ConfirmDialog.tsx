/* ConfirmDialog — a small confirmation of the Evals tab: Cancel / Confirm, named, Tab kept inside,
   Escape = Cancel, focus back on close (useConfirmDialogA11y). */
"use client";

import React from "react";
import { Button, Modal } from "@devdigest/ui";
import { useConfirmDialogA11y } from "./useConfirmDialogA11y";

export function ConfirmDialog({
  title,
  body,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  useConfirmDialogA11y(root, titleId, onCancel);
  return (
    <div ref={root}>
      <Modal
        width={440}
        title={<span id={titleId}>{title}</span>}
        onClose={onCancel}
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Button kind="secondary" data-cancel onClick={onCancel}>
              {cancelLabel}
            </Button>
            <Button kind="danger" onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        }
      >
        <p style={{ margin: 0, padding: "16px 24px", color: "var(--text-primary)", fontSize: 14 }}>{body}</p>
      </Modal>
    </div>
  );
}
