"use client";

import React from "react";
import { formatWholeSeconds } from "@/lib/format-run";

/** The time since the start of a run. It ticks on its own, so the page does not re-render. */
export function Elapsed({ since }: { since: string }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const ms = now - new Date(since).getTime();
  return <span>{formatWholeSeconds(Number.isNaN(ms) ? null : Math.max(0, ms))}</span>;
}
