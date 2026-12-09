import type { IconName } from "@devdigest/ui";

/** Status badge of a handled finding (design FINDING_STATUS_META); labelKey under `prReview`. */
export const STATUS_BADGE: Record<"accepted" | "dismissed", { c: string; bg: string; icon: IconName; labelKey: string }> = {
  accepted: { c: "var(--ok)", bg: "var(--ok-bg)", icon: "Check", labelKey: "finding.accepted" },
  dismissed: { c: "var(--text-muted)", bg: "var(--bg-hover)", icon: "X", labelKey: "finding.dismissed" },
};

/** Left accent of a dismissed finding (neutral instead of the severity colour). */
export const DISMISSED_ACCENT = "var(--border-strong)";
