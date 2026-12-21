/* CaseFromFindingDialog/helpers — the prefilled case name. */

/** A case name from a finding title: lower-case words joined by "-", cut at 60 characters. */
export function kebabName(title: string, max = 60): string {
  const kebab = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return kebab.slice(0, max).replace(/-+$/g, "");
}

export type DraftState = "loading" | "no_diff" | "agent_missing" | "not_decided" | "failed" | "ready";

/** Which screen the draft request is in; the server's error code tells the known failures apart. */
export function draftState(q: { isLoading: boolean; isError: boolean; errorCode: string | undefined }): DraftState {
  if (q.isLoading) return "loading";
  if (!q.isError) return "ready";
  if (q.errorCode === "no_diff") return "no_diff";
  if (q.errorCode === "agent_missing") return "agent_missing";
  if (q.errorCode === "finding_not_decided") return "not_decided";
  return "failed";
}
