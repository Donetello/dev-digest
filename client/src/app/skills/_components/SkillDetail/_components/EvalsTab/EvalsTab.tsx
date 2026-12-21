/* EvalsTab — the skill's eval cases and metrics (the shared Evals panel, owned by the skill). */
"use client";

import React from "react";
import type { SkillDetail } from "@devdigest/shared";
import { EvalsPanel } from "@/components/eval/EvalsPanel/EvalsPanel";

export function EvalsTab({ skill }: { skill: SkillDetail }) {
  return (
    <EvalsPanel
      key={skill.id}
      owner={{ kind: "skill", id: skill.id, name: skill.name, version: skill.version }}
    />
  );
}
