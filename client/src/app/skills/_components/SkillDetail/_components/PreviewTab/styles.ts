import type React from "react";

export const s = {
  wrap: { maxWidth: 900 },
  title: { fontSize: 17, fontWeight: 700 },
  subtitle: { fontSize: 13, color: "var(--text-muted)", margin: "4px 0 16px" },
  page: {
    padding: "20px 24px",
    borderRadius: 10,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    fontSize: 14,
  },
} satisfies Record<string, React.CSSProperties>;
