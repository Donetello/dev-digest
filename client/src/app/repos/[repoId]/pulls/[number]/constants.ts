/** Constants shared by the PR detail route's components (/repos/:repoId/pulls/:number). */
import type { IconName } from "@devdigest/ui";
import type { Verdict } from "@devdigest/shared";

/** Severity → CSS colour token (FindingCard accent, trace drawer badge). */
export const SEV_COLOR: Record<string, string> = {
  CRITICAL: "var(--crit)",
  WARNING: "var(--warn)",
  SUGGESTION: "var(--sugg)",
  INFO: "var(--info)",
};

/** Fallback colour for an unknown severity. */
export const SEV_COLOR_FALLBACK = "var(--text-muted)";

/** Per-verdict visual meta. `labelKey` resolves under the `verdict` namespace. */
export const VERDICT_META: Record<
  Verdict,
  { c: string; bg: string; icon: IconName; labelKey: string }
> = {
  request_changes: {
    c: "var(--crit)",
    bg: "var(--crit-bg)",
    icon: "XCircle",
    labelKey: "requestChanges",
  },
  approve: { c: "var(--ok)", bg: "var(--ok-bg)", icon: "CheckCircle", labelKey: "approve" },
  comment: { c: "var(--info)", bg: "var(--info-bg)", icon: "MessageSquare", labelKey: "comment" },
};

/**
 * ?tab value of the "Agent runs" tab. Kept as "findings" so existing links and the e2e flow
 * (`tab=findings`) keep working; the design's name "runs" is accepted as an alias.
 */
export const TAB_RUNS = "findings";
export const TAB_DEFAULT = "overview";
export const TAB_DIFF = "diff";
/** Other ?tab values that open an existing tab. */
export const TAB_ALIASES: Record<string, string> = { runs: TAB_RUNS };

/** Score thresholds for the run-card score colour (design: ≥75 ok, ≥50 warn, else crit). */
export const SCORE_OK_MIN = 75;
export const SCORE_WARN_MIN = 50;

/** Colour for a run that has no (or an unknown) verdict. */
export const VERDICT_COLOR_FALLBACK = "var(--text-muted)";
