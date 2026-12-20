/* DiscardDialog — "Discard changes to this case?": its own small dialog over the editor. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { useDiscardA11y } from "./useDiscardA11y";

export function DiscardDialog({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const t = useTranslations("eval");
  const titleId = React.useId();
  const root = useDiscardA11y(titleId, onKeep);
  return (
    <div ref={root}>
      <Modal
        width={420}
        title={<span id={titleId}>{t("caseEditor.discard.title")}</span>}
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Button kind="secondary" data-keep onClick={onKeep}>
              {t("caseEditor.discard.keep")}
            </Button>
            <Button kind="danger" onClick={onDiscard}>
              {t("caseEditor.discard.confirm")}
            </Button>
          </div>
        }
      />
    </div>
  );
}
