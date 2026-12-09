import type { ImportErrorReason } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { SKILL_LIMITS } from "@/lib/skill-rules";
import { DEFAULT_SKILL_TAB, SKILL_TABS, type SkillTab } from "./constants";

export { isValidSkillForm, freeSkillName } from "@/lib/skill-rules";

/** The ?tab= value, or Config when missing or unknown. */
export function resolveTab(raw: string | null): SkillTab {
  return (SKILL_TABS as readonly string[]).includes(raw ?? "") ? (raw as SkillTab) : DEFAULT_SKILL_TAB;
}

/** Client-side pre-check of a picked file; the server re-validates. */
export function checkImportFile(file: { name: string; size: number }): ImportErrorReason | null {
  if (!/\.(md|zip)$/i.test(file.name)) return "unsupported_type";
  if (file.size === 0) return "empty";
  if (file.size > SKILL_LIMITS.importBytes) return "too_large";
  return null;
}

/** The 422 `details.reason` code of a failed import, if the error carries one. */
export function importReasonOf(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null;
  const reason = (err.details as { reason?: unknown } | undefined)?.reason;
  return typeof reason === "string" ? reason : null;
}
