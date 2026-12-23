/** Agent colours by column order (ui.md, section 8). They only decorate: the agent is always named. */
export const AGENT_COLORS = ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#10b981"] as const;

/** Order of the findings of a column. */
export const SEVERITY_RANK = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 } as const;
