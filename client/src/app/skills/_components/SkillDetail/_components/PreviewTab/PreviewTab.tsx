/* PreviewTab — the saved body rendered as markdown, the way the agent gets it.
   Raw HTML in the body is not rendered (react-markdown without rehype-raw). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown } from "@devdigest/ui";
import { s } from "./styles";

export function PreviewTab({ body }: { body: string }) {
  const t = useTranslations("skills");
  return (
    <div style={s.wrap}>
      <h3 style={s.title}>{t("preview.title")}</h3>
      <p style={s.subtitle}>{t("preview.subtitle")}</p>
      <div className="skill-preview" style={s.page}>
        <Markdown>{body}</Markdown>
      </div>
    </div>
  );
}
