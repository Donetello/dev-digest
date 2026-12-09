/* NewSkillView — /skills/new: the skill form in create mode. */
"use client";

import React from "react";
import { ConfigTab } from "../ConfigTab";

const pad: React.CSSProperties = { flex: 1, overflow: "auto", padding: 28 };

export function NewSkillView() {
  return (
    <div style={pad}>
      <ConfigTab />
    </div>
  );
}
