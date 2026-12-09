/* AddAgentMenu — "Add Agent ▾": Create from scratch, then the templates (each
   opens the create modal with the template's name filled in). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown } from "@devdigest/ui";
import { useCreateAgentModal } from "../CreateAgentModal";
import { templateItems } from "./helpers";

export function AddAgentMenu() {
  const t = useTranslations("agents");
  const { open, modal } = useCreateAgentModal();
  return (
    <>
      <Dropdown
        width={220}
        align="right"
        trigger={
          <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
            {t("list.addAgent")}
          </Button>
        }
        items={[
          { label: t("list.createFromScratch"), icon: "Edit", onClick: () => open() },
          { divider: true },
          ...templateItems(open),
        ]}
      />
      {modal}
    </>
  );
}
