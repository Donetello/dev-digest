/* ConfirmDialog — a small named confirmation (Cancel / Confirm) of the eval screens and the Evals tab: Run all
   agents, Cancel run, Promote, Delete case. Portalled to document.body so a parent with opacity < 1 cannot dim it;
   Escape = Cancel. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { Button, Modal } from "@devdigest/ui";
import { useDialogA11y } from "../useDialogA11y";

export function ConfirmDialog({
  title,
  body,
  cancelLabel,
  confirmLabel,
  danger,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  useDialogA11y(root, titleId, onCancel);
  return createPortal(
    <div ref={root}>
      <Modal
        width={460}
        title={<span id={titleId}>{title}</span>}
        onClose={onCancel}
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Button kind="secondary" data-autofocus onClick={onCancel}>
              {cancelLabel}
            </Button>
            <Button kind={danger ? "danger" : "primary"} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        }
      >
        <p style={{ margin: 0, padding: "16px 24px", color: "var(--text-primary)", fontSize: 14 }}>{body}</p>
      </Modal>
    </div>,
    document.body,
  );
}
