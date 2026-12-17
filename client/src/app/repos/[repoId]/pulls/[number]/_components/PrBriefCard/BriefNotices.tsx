/* BriefNotices — the notices between the header and the summary (ui.md section 3). Each has an icon and text,
   never only a colour; the one with the action `settings` links to the page with the keys. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { BriefNotice } from "./brief-texts";
import { s } from "./styles";

export function BriefNotices({ notices }: { notices: BriefNotice[] }) {
  const t = useTranslations("brief");
  if (notices.length === 0) return null;
  return (
    <ul style={s.notices}>
      {notices.map((n) => {
        const NoticeIcon = Icon[n.id === "failure" ? "AlertTriangle" : "Info"];
        return (
          <li key={n.id} style={s.notice}>
            <span aria-hidden="true" style={s.noticeIcon}>
              <NoticeIcon size={16} />
            </span>
            <div style={s.noticeBody}>
              {n.text}
              {n.action === "settings" && (
                <Link href="/settings/api-keys" style={s.link}>
                  {t("notices.openSettings")}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
