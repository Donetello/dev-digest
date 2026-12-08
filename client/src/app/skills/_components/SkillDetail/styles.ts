import type React from "react";

export const s = {
  wrap: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" },
  header: { display: "flex", alignItems: "center", gap: 10, padding: "16px 28px 0" },
  name: { fontSize: 17, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 },
  runOnEvals: { marginLeft: "auto" },
  tabs: { marginTop: 10 },
  body: { flex: 1, minHeight: 0, overflow: "auto", padding: 28 },
} satisfies Record<string, React.CSSProperties>;
