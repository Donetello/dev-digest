"use client";

import React from "react";
import type { AgentColumn } from "@devdigest/shared";

/** Calls `onChange` once per answer in which some agents have another status than before. */
export function useStatusChanges(
  columns: AgentColumn[] | undefined,
  onChange: (changed: AgentColumn[], before: Map<string, AgentColumn["status"]>) => void,
) {
  const previous = React.useRef<Map<string, AgentColumn["status"]>>(new Map());
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  });
  React.useEffect(() => {
    if (!columns) return;
    const before = previous.current;
    previous.current = new Map(columns.map((c) => [c.run_id, c.status]));
    const changed = columns.filter((c) => before.has(c.run_id) && before.get(c.run_id) !== c.status);
    if (changed.length > 0) onChangeRef.current(changed, before);
  }, [columns]);
}
