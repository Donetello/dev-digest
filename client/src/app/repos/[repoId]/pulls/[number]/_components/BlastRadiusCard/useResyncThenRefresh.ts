/* useResyncThenRefresh — "Resync" for the blast card: start the resync, poll the index state until
   it writes a new row (updatedAt changes), then refetch the blast. Gives up after RESYNC_POLL_LIMIT_MS. */
"use client";

import { useEffect, useRef, useState } from "react";
import { useRepoIntelStatus, useResyncRepoIntel } from "@/lib/hooks/repo-intel";
import { RESYNC_POLL_LIMIT_MS } from "./constants";

type Phase = "idle" | "running" | "timeout";

export function useResyncThenRefresh(repoId: string, enabled: boolean, refetchBlast: () => unknown) {
  const [phase, setPhase] = useState<Phase>("idle");
  const baseline = useRef<string | null>(null);
  const resync = useResyncRepoIntel(repoId);
  const { data: state } = useRepoIntelStatus(enabled ? repoId : null, phase === "running");
  const updatedAt = state?.updatedAt ?? null;

  // Completion: the index row was rewritten.
  useEffect(() => {
    if (phase !== "running" || baseline.current === null || updatedAt === null) return;
    if (updatedAt !== baseline.current) {
      setPhase("idle");
      refetchBlast();
    }
  }, [phase, updatedAt, refetchBlast]);

  // Ceiling on the wait.
  useEffect(() => {
    if (phase !== "running") return;
    const timer = setTimeout(() => setPhase("timeout"), RESYNC_POLL_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const start = () => {
    baseline.current = updatedAt;
    setPhase("running");
    resync.mutate(undefined, { onError: () => setPhase("idle") });
  };

  return { start, running: phase === "running", timedOut: phase === "timeout" };
}
