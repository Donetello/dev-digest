/* usePeriod — the period from the address, and a setter that keeps the other parameters. */
"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { parsePeriod, periodParams, type Period } from "@/lib/period";

export function usePeriod(): [Period, (next: Period) => void] {
  const search = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const set = (next: Period) => {
    const params = new URLSearchParams(search.toString());
    for (const name of ["period", "from", "to"]) params.delete(name);
    for (const [name, value] of new URLSearchParams(periodParams(next))) params.set(name, value);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };
  return [parsePeriod(search), set];
}
