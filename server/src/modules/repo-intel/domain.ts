/**
 * repo-intel domain — pure rules, no I/O, no imports.
 */

/** Keeps the first `max` rows of each `viaSymbol`, preserving input order (input is already rank-sorted). */
export function capCallersPerSymbol<T extends { viaSymbol: string }>(
  rows: readonly T[],
  max: number,
): T[] {
  const taken = new Map<string, number>();
  const out: T[] = [];
  for (const row of rows) {
    const n = taken.get(row.viaSymbol) ?? 0;
    if (n >= max) continue;
    taken.set(row.viaSymbol, n + 1);
    out.push(row);
  }
  return out;
}
