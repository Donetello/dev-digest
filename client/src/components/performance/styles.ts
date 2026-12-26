import type React from "react";

const panel: React.CSSProperties = {
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--bg-elevated)",
};
const label: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: 0.6,
  textTransform: "uppercase",
  color: "var(--text-secondary)",
};

export const s = {
  picker: { display: "grid", gap: 8, justifyItems: "end" },
  pickerRow: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" },
  range: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" },
  segments: { display: "inline-flex", border: "1px solid var(--border-strong)", borderRadius: 7, overflow: "hidden" },
  segment: { padding: "6px 12px", fontSize: 13, fontWeight: 500, border: "none", background: "transparent", color: "var(--text-secondary)", cursor: "pointer" },
  segmentOn: { background: "var(--accent-bg)", color: "var(--accent-text)", fontWeight: 600 },
  dayLabel: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--text-secondary)" },
  day: { padding: "5px 8px", fontSize: 13, borderRadius: 7, border: "1px solid var(--border-strong)", background: "var(--bg-elevated)", color: "var(--text-primary)", colorScheme: "inherit" },
  invalid: { fontSize: 12.5, color: "var(--crit)" },
  tiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 16 },
  tile: { ...panel, padding: "16px 18px", minWidth: 0 },
  tileLabel: label,
  tileValue: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, minHeight: 36, marginTop: 8, fontSize: 26, fontWeight: 700 },
  notes: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 6, fontSize: 12.5, color: "var(--text-secondary)" },
  inline: { display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  muted: { fontSize: 12.5, color: "var(--text-secondary)" },
  costNote: { marginTop: 12, fontSize: 12.5, lineHeight: 1.5, color: "var(--text-secondary)", maxWidth: 820 },
  panel: { ...panel, padding: 16, minWidth: 0 },
  panelTitle: { ...label, marginBottom: 12 },
  tableWrap: { ...panel, overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { ...label, padding: "10px 14px", textAlign: "left", whiteSpace: "nowrap" },
  td: { padding: "11px 14px", borderTop: "1px solid var(--border)", whiteSpace: "nowrap" },
  link: { color: "var(--accent-text)" },
} satisfies Record<string, React.CSSProperties>;
