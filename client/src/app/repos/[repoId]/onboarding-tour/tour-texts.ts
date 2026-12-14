/* tour-texts.ts — the texts of the page that are built from the state: the notices (ui.md section 3), the
   usage line and the file counts (section 1). Pure functions over a translator of the `onboardingTour`
   messages; the page and the Markdown document use the same ones. */
import type { OnboardingGeneration, OnboardingTour, OnboardingTourState } from "@devdigest/shared";
import { compactAge } from "@/lib/format-date";
import { formatCost } from "@/lib/format-cost";

/** What `useTranslations("onboardingTour")` and `createTranslator` give. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

export type NoticeId = "failure" | "skeleton" | "outdated" | "coverage" | "basis";
export type NoticeAction = "resync" | "settings";

export interface TourNotice {
  id: NoticeId;
  badge?: string;
  text: string;
  action?: NoticeAction;
}

/** `12,450` in every browser language. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** "2h ago", "just now"; null when the time does not parse. */
export function ageText(iso: string | null | undefined, t: Translate, now: number = Date.now()): string | null {
  const age = compactAge(iso, now);
  return age === null ? null : t("age", { age });
}

/** The line under the title: where the facts came from and how old the tour is. */
export function sourceLine(tour: OnboardingTour, t: Translate, now: number = Date.now()): string {
  const useIndex = tour.basis === "import_graph";
  const age = ageText(tour.generated_at, t, now) ?? "";
  return t(useIndex ? "header.fromIndex" : "header.fromTree", {
    count: formatCount(useIndex ? tour.files_indexed : tour.tree_files),
    age,
  });
}

/** The usage line of the last generation (AC-47): tokens are input plus output, the cost has four decimals. */
export function usageLine(generation: OnboardingGeneration, t: Translate): string {
  if (generation.model_requests === 0) return t("usage.none");
  const reported = generation.tokens_in !== null || generation.tokens_out !== null;
  const tokens = reported
    ? t("usage.tokens", { count: formatCount((generation.tokens_in ?? 0) + (generation.tokens_out ?? 0)) })
    : t("usage.tokensUnknown");
  const cost = generation.cost_usd === null ? t("usage.costUnknown") : formatCost(generation.cost_usd, { digits: 4 });
  return t("usage.line", { tokens, cost });
}

type Reason = NonNullable<OnboardingTourState["last_failure"]>["reason"];

export function reasonText(reason: Reason, t: Translate): string {
  return t(`notices.reasons.${reason}`);
}

function failureNotice(state: OnboardingTourState, t: Translate, now: number): TourNotice | null {
  const failure = state.last_failure;
  if (!failure) return null;
  return {
    id: "failure",
    text: t(state.tour ? "notices.failureRegeneration" : "notices.failureGeneration", {
      age: ageText(failure.at, t, now) ?? "",
      reason: reasonText(failure.reason, t),
    }),
  };
}

function skeletonNotice(tour: OnboardingTour, t: Translate): TourNotice | null {
  if (tour.kind !== "skeleton") return null;
  const reason = tour.skeleton_reason;
  return {
    id: "skeleton",
    badge: t("notices.factsOnly"),
    text: t("notices.skeleton", { reason: reason ? reasonText(reason, t) : "" }),
    ...(reason === "no_index" ? { action: "resync" as const } : {}),
    ...(reason === "no_key" ? { action: "settings" as const } : {}),
  };
}

/** The notices that describe the tour itself; the Markdown document keeps these. */
export function tourFactNotices(tour: OnboardingTour, outdated: boolean, t: Translate): TourNotice[] {
  const out: TourNotice[] = [];
  const skeleton = skeletonNotice(tour, t);
  if (skeleton) out.push(skeleton);
  if (outdated) out.push({ id: "outdated", text: t("notices.outdated") });
  if (tour.basis === "import_graph" && tour.files_indexed < tour.files_total) {
    out.push({
      id: "coverage",
      text: t("notices.coverage", { indexed: formatCount(tour.files_indexed), total: formatCount(tour.files_total) }),
    });
  }
  if (tour.basis === "file_names") {
    out.push({
      id: "basis",
      text: tour.main_language
        ? t("notices.basisLanguage", { language: tour.main_language })
        : t("notices.basisNone"),
    });
  }
  return out;
}

/** Every row of ui.md section 3 except the state of the clone, in the order of the table. */
export function tourNotices(state: OnboardingTourState, t: Translate, now: number = Date.now()): TourNotice[] {
  const failure = failureNotice(state, t, now);
  return [...(failure ? [failure] : []), ...(state.tour ? tourFactNotices(state.tour, state.outdated, t) : [])];
}
