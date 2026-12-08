/** 0.736 → "74%"; null → null (shown as a dash). */
export function formatRate(rate: number | null): string | null {
  return rate == null ? null : `${Math.round(rate * 100)}%`;
}
