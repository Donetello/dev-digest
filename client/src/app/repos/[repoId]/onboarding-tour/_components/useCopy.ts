/* useCopy — one copy to the clipboard for a button of the page. `state` is "copied" or "failed" for
   `resetMs` after the press, then "idle" again. The clipboard may be missing or may refuse (AC-50). */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CopyState = "idle" | "copied" | "failed";

export function useCopy(resetMs: number): { copy: (text: string) => Promise<void>; state: CopyState } {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(
    async (text: string) => {
      clearTimeout(timer.current);
      let next: CopyState = "copied";
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // A missing clipboard throws a TypeError, a refused one rejects: both are "failed".
        next = "failed";
      }
      setState(next);
      timer.current = setTimeout(() => setState("idle"), resetMs);
    },
    [resetMs],
  );

  return { copy, state };
}
