/* SkillsLabContext — state the Skills sidebar and the open skill share across
   route changes (it lives in app/skills/layout.tsx):
   - the enable switch shown before the server confirms it (optimistic, rolled
     back on its own error), so the card and the Config form agree;
   - whether the open form has unsaved edits, so leaving can ask first. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";

interface SkillsLabValue {
  /** The switch state to show: the pending override, else the server value. */
  enabledOf: (id: string, server: boolean) => boolean;
  toggle: (id: string, name: string, enabled: boolean) => void;
  /** Set by the open form (see useUnsavedChangesGuard). */
  setDirty: (dirty: boolean) => void;
  /** True when nothing is unsaved or the user agrees to drop it. */
  confirmLeave: () => boolean;
}

const Ctx = React.createContext<SkillsLabValue | null>(null);

export function SkillsLabProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const update = useUpdateSkill();
  const [optimistic, setOptimistic] = React.useState<Record<string, boolean>>({});
  // A ref, not state: only event handlers read it, nothing renders from it.
  const dirty = React.useRef(false);

  // Each toggle owns its promise, so overlapping toggles roll back on their own.
  // The override is dropped once the save (and the list refetch) settles.
  const { mutateAsync } = update;
  const toggle = React.useCallback(
    (id: string, name: string, enabled: boolean) => {
      setOptimistic((o) => ({ ...o, [id]: enabled }));
      const drop = () => setOptimistic(({ [id]: _dropped, ...rest }) => rest);
      mutateAsync({ id, patch: { enabled } })
        .then(drop)
        .catch(() => {
          drop();
          toast.error(t("card.toggleFailed", { name }));
        });
    },
    [mutateAsync, toast, t],
  );

  const setDirty = React.useCallback((d: boolean) => {
    dirty.current = d;
  }, []);
  const confirmLeave = React.useCallback(
    () => !dirty.current || window.confirm(t("page.unsavedConfirm")),
    [t],
  );

  const value = React.useMemo<SkillsLabValue>(
    () => ({ enabledOf: (id, server) => optimistic[id] ?? server, toggle, setDirty, confirmLeave }),
    [optimistic, toggle, setDirty, confirmLeave],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSkillsLab(): SkillsLabValue {
  const value = React.useContext(Ctx);
  if (!value) throw new Error("useSkillsLab must be used inside SkillsLabProvider");
  return value;
}
