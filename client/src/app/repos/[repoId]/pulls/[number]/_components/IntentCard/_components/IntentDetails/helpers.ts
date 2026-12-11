import type { PrIntentRecord } from "@devdigest/shared";

type Confidence = PrIntentRecord["confidence"];
type SourceStatus = PrIntentRecord["sources"][number]["status"];

/** Confidence level → confidence badge colours (never colour alone: the label is always shown). */
export const CONFIDENCE_COLORS: Record<Confidence, { color: string; bg: string }> = {
  high: { color: "var(--ok)", bg: "var(--ok-bg)" },
  medium: { color: "var(--warn)", bg: "var(--warn-bg)" },
  low: { color: "var(--text-muted)", bg: "var(--bg-hover)" },
};

/** Source state → the colour of its label. */
export const SOURCE_STATUS_COLORS: Record<SourceStatus, string> = {
  read: "var(--ok)",
  not_found: "var(--warn)",
  skipped_external: "var(--text-muted)",
};

/** "provider/model" of the derivation; null when neither was recorded. */
export function modelLabel(record: Pick<PrIntentRecord, "provider" | "model">): string | null {
  const parts = [record.provider, record.model].filter((p): p is string => !!p);
  return parts.length > 0 ? parts.join("/") : null;
}
