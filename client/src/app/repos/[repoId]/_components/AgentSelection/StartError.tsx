"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { startErrorOf } from "./helpers";

/** Why a start was rejected, shown next to the Run button. */
export function StartError({ repoId, error }: { repoId: string; error: unknown }) {
  const t = useTranslations("multiAgent");
  if (!error) return null;
  const { kind, runId } = startErrorOf(error);
  const text = {
    no_diff: `${t("noDiff.title")} ${t("noDiff.body")}`,
    in_progress: t("startError.inProgress"),
    gone: t("startError.gone"),
    too_many: t("startError.tooMany"),
    other: t("startError.other"),
  }[kind];
  return (
    <div role="alert" style={{ fontSize: 12.5, color: "var(--crit)" }}>
      {text}
      {runId && (
        <>
          {" "}
          <Link href={`/repos/${repoId}/multi-agent/${runId}`} style={{ textDecoration: "underline" }}>
            {t("startError.viewResults")}
          </Link>
        </>
      )}
    </div>
  );
}
