/* pr-context.tsx — facts about the open pull request that leaf components of
   the PR detail route need (today: FindingCard, to deep-link file:line to
   GitHub). Provided once by PrDetailView so they are not threaded as props
   through FindingsTab → ReviewRunAccordion → FindingsPanel. Route-private. */
"use client";

import React from "react";

export interface PrContextValue {
  /** "owner/repo"; null until the repo is loaded. */
  repoFullName: string | null;
  /** Head commit of the PR; null when unknown. */
  headSha: string | null;
}

const PrCtx = React.createContext<PrContextValue>({ repoFullName: null, headSha: null });

export function PrContextProvider({
  repoFullName,
  headSha,
  children,
}: {
  repoFullName: string | null | undefined;
  headSha: string | null | undefined;
  children: React.ReactNode;
}) {
  const value = React.useMemo(
    () => ({ repoFullName: repoFullName ?? null, headSha: headSha ?? null }),
    [repoFullName, headSha],
  );
  return <PrCtx.Provider value={value}>{children}</PrCtx.Provider>;
}

/** Outside a provider (e.g. an isolated test) both values are null: no deep-links. */
export function usePrContext(): PrContextValue {
  return React.useContext(PrCtx);
}
