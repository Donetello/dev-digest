/* Root loading state — shown while a route segment is being loaded. Renders
   inside the app shell so the frame stays in place during navigation. */
"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";

const wrap: CSSProperties = {
  padding: "28px 32px",
  display: "flex",
  flexDirection: "column",
  gap: 16,
  maxWidth: 1080,
  margin: "0 auto",
};

export default function RootLoading() {
  const t = useTranslations("common");
  return (
    <AppShell>
      <div role="status" aria-label={t("states.loading")} style={wrap}>
        <Skeleton height={28} width={420} />
        <Skeleton height={16} width={300} />
        <Skeleton height={200} />
      </div>
    </AppShell>
  );
}
