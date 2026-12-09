"use client";

import React from "react";
import { CreateAgentModal } from "./CreateAgentModal";

/** State for the create-agent modal: `open(name?)` shows it (a template passes its name),
    `modal` is the element to render (null while closed). */
export function useCreateAgentModal() {
  const [draftName, setDraftName] = React.useState<string | null>(null);
  const open = React.useCallback((name = "") => setDraftName(name), []);
  const modal =
    draftName === null ? null : <CreateAgentModal initialName={draftName} onClose={() => setDraftName(null)} />;
  return { open, modal };
}
