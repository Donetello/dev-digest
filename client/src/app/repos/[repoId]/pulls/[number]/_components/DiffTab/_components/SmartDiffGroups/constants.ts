import type { SmartDiffRole } from "@devdigest/shared";

/** i18n key (prReview namespace) of the role's label. */
export const ROLE_LABEL_KEY: Record<SmartDiffRole, string> = {
  core: "smartDiff.coreLabel",
  tests: "smartDiff.testsLabel",
  wiring: "smartDiff.wiringLabel",
  docs: "smartDiff.docsLabel",
  boilerplate: "smartDiff.boilerplateLabel",
};

/** i18n key (prReview namespace) of the role's one-line description. */
export const ROLE_DESCRIPTION_KEY: Record<SmartDiffRole, string> = {
  core: "smartDiff.coreDescription",
  tests: "smartDiff.testsDescription",
  wiring: "smartDiff.wiringDescription",
  docs: "smartDiff.docsDescription",
  boilerplate: "smartDiff.boilerplateDescription",
};

/** Colour of the square before the role label. */
export const ROLE_COLOR: Record<SmartDiffRole, string> = {
  core: "var(--accent)",
  tests: "var(--ok)",
  wiring: "var(--warn)",
  docs: "var(--info)",
  boilerplate: "var(--text-muted)",
};

/** Groups that start collapsed: rarely worth reading line by line. */
export const COLLAPSED_BY_DEFAULT: ReadonlySet<SmartDiffRole> = new Set<SmartDiffRole>(["docs", "boilerplate"]);
