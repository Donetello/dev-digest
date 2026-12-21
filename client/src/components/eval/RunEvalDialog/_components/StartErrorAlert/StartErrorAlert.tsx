/* StartErrorAlert — why the run did not start, as text in the dialog; a missing key links to Settings. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

export function StartErrorAlert({ text, missingKey }: { text: string; missingKey: boolean }) {
  const t = useTranslations("eval");
  return (
    <div role="alert" style={{ fontSize: 13, color: "var(--text-primary)" }}>
      {text}
      {missingKey && (
        <>
          {" "}
          <Link href="/settings/api-keys" style={{ color: "var(--accent-text)", textDecoration: "underline" }}>
            {t("runDialog.addKey")}
          </Link>
        </>
      )}
    </div>
  );
}
