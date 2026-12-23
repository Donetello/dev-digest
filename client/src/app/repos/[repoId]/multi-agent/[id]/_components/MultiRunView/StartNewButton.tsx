"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";

export function StartNewButton({ href }: { href: string }) {
  const t = useTranslations("multiAgent");
  const router = useRouter();
  return (
    <Button kind="primary" icon="Play" onClick={() => router.push(href)}>
      {t("results.startNew")}
    </Button>
  );
}
