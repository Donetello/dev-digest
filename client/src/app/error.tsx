/* Root error boundary — catches a render error in any route below the root
   layout and offers a retry. Rendered without the app shell on purpose: the
   shell itself may be what failed. Must be a Client Component (Next.js). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ErrorState } from "@devdigest/ui";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("common");

  React.useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      fullScreen
      title={t("states.error")}
      body={t("routeError.body")}
      onRetry={reset}
    />
  );
}
