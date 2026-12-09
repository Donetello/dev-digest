/** 0.736 → "74%"; null → null (shown as a dash). */
export function formatRate(rate: number | null): string | null {
  return rate == null ? null : `${Math.round(rate * 100)}%`;
}

/** Accept rate colour: ok from 60%, warn below; no colour without a rate. */
export function acceptStyle(rate: number | null): { color: string } | undefined {
  if (rate == null) return undefined;
  return { color: rate >= 0.6 ? "var(--ok)" : "var(--warn)" };
}
