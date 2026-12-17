/* brief-texts.ts — the texts of the block that are built from the state: the notices (ui.md section 3), the
   source line (section 2) and the age. Pure functions over a translator of the `brief` messages. */
import type { BriefGap, PrBrief, PrBriefState } from "@devdigest/shared";
import { compactAge } from "@/lib/format-date";
import { formatCost } from "@/lib/format-cost";

/** What `useTranslations("brief")` and `createTranslator` give. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

export type BriefNoticeId =
  | "failure"
  | "new_commits"
  | "new_intent"
  | "new_review"
  | "no_intent"
  | "blast_incomplete"
  | "files_not_refreshed"
  | "files_cut"
  | "findings_outdated";

export interface BriefNotice {
  id: BriefNoticeId;
  text: string;
  action?: "settings";
}

/** `4,310` in every browser language. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** "2h ago", "just now"; null when the time does not parse. */
export function ageText(iso: string | null | undefined, t: Translate, now: number = Date.now()): string | null {
  const age = compactAge(iso, now);
  return age === null ? null : t("age", { age });
}

/** "Generated 2h ago" / "Generated just now"; empty when the time does not parse. */
export function generatedLabel(iso: string, t: Translate, now: number = Date.now()): string {
  const when = ageText(iso, t, now);
  return when === null ? "" : t("generated", { when });
}

/** The last line of the block: what the brief was made from and what it cost (AC-52). */
export function sourceLine(brief: PrBrief, t: Translate): string {
  const facts = [
    ...(brief.based_on.intent ? [t("source.intent")] : []),
    t("source.blast"),
    t("source.files", { count: brief.based_on.files }),
    t("source.findings", { count: brief.based_on.findings }),
  ].join(", ");
  const reported = brief.tokens_in !== null || brief.tokens_out !== null;
  const tokens = reported
    ? t("source.tokens", { count: formatCount((brief.tokens_in ?? 0) + (brief.tokens_out ?? 0)) })
    : t("source.tokensUnknown");
  const cost = brief.cost_usd === null ? t("source.costUnknown") : formatCost(brief.cost_usd, { digits: 4 });
  return t("source.line", { facts, model: brief.model, tokens, cost });
}

function gapNotice(gap: BriefGap, t: Translate): BriefNotice {
  switch (gap.kind) {
    case "no_intent":
      return { id: "no_intent", text: t("notices.noIntent") };
    case "blast_incomplete":
      return { id: "blast_incomplete", text: t("notices.blastIncomplete") };
    case "files_not_refreshed":
      return { id: "files_not_refreshed", text: t("notices.filesNotRefreshed") };
    case "files_cut":
      return {
        id: "files_cut",
        text: t("notices.filesCut", { given: formatCount(gap.given), total: formatCount(gap.total) }),
      };
    case "findings_outdated":
      return {
        id: "findings_outdated",
        text:
          gap.total === 1
            ? t("notices.findingsOutdatedOne")
            : t("notices.findingsOutdated", { outdated: formatCount(gap.outdated), total: formatCount(gap.total) }),
      };
  }
}

/** Table order of the gaps in ui.md section 3 (not the order the server stored them in). */
const GAP_ORDER: BriefGap["kind"][] = [
  "no_intent",
  "blast_incomplete",
  "files_not_refreshed",
  "files_cut",
  "findings_outdated",
];

/** The notices of ui.md section 3, in the order of its table. Several can stand at once. */
export function briefNotices(state: PrBriefState, t: Translate, now: number = Date.now()): BriefNotice[] {
  const out: BriefNotice[] = [];
  const failure = state.last_failure;
  if (failure) {
    out.push({
      id: "failure",
      text: t(state.brief ? "notices.failureRegeneration" : "notices.failureGeneration", {
        when: ageText(failure.at, t, now) ?? "",
        reason: t(`notices.reasons.${failure.reason}`),
      }),
      ...(failure.reason === "no_key" ? { action: "settings" as const } : {}),
    });
  }
  const outdated = state.outdated_reasons;
  if (outdated.includes("new_commits")) {
    out.push({ id: "new_commits", text: t("notices.newCommits") });
  } else {
    if (outdated.includes("new_intent")) out.push({ id: "new_intent", text: t("notices.newIntent") });
    if (outdated.includes("new_review")) out.push({ id: "new_review", text: t("notices.newReview") });
  }
  if (state.brief) {
    for (const kind of GAP_ORDER) {
      for (const gap of state.brief.gaps) if (gap.kind === kind) out.push(gapNotice(gap, t));
    }
  }
  return out;
}
