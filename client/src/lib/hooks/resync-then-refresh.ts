/* hooks/resync-then-refresh.ts — "Resync" / "Re-index": start the resync, poll the index state until
   it writes a new row (updatedAt changes), then call `onFinished`. Gives up after RESYNC_POLL_LIMIT_MS
   (calls `onTimeout`, sets `timedOut`). Used by the blast card and the Project Context page. */
"use client";

import { useEffect, useRef, useState } from "react";
import { useRepoIntelStatus, useResyncRepoIntel } from "./repo-intel";

/** How long the screens wait for a resync to write a new index row before they give up. */
export const RESYNC_POLL_LIMIT_MS = 120_000;

type Phase = "idle" | "running" | "timeout";

export function useResyncThenRefresh(
  repoId: string,
  enabled: boolean,
  onFinished: () => unknown,
  options: { onTimeout?: () => unknown } = {},
) {
  const [phase, setPhase] = useState<Phase>("idle");
  // The first updatedAt seen after the start (or the one known at the start) is the baseline.
  const baseline = useRef<string | null>(null);
  const resync = useResyncRepoIntel(repoId);
  const { data: state } = useRepoIntelStatus(enabled ? repoId : null, phase === "running");
  const updatedAt = state?.updatedAt ?? null;

  const onFinishedRef = useRef(onFinished);
  const onTimeoutRef = useRef(options.onTimeout);
  useEffect(() => {
    onFinishedRef.current = onFinished;
    onTimeoutRef.current = options.onTimeout;
  });

  // Completion: the index row was rewritten.
  useEffect(() => {
    if (phase !== "running" || updatedAt === null) return;
    if (baseline.current === null) {
      baseline.current = updatedAt;
      return;
    }
    if (updatedAt !== baseline.current) {
      setPhase("idle");
      onFinishedRef.current();
    }
  }, [phase, updatedAt]);

  // Ceiling on the wait.
  useEffect(() => {
    if (phase !== "running") return;
    const timer = setTimeout(() => {
      setPhase("timeout");
      onTimeoutRef.current?.();
    }, RESYNC_POLL_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const start = () => {
    baseline.current = updatedAt;
    setPhase("running");
    resync.mutate(undefined, { onError: () => setPhase("idle") });
  };

  return { start, running: phase === "running", timedOut: phase === "timeout" };
}
