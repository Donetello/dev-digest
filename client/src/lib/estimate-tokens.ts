/* estimate-tokens.ts — rough token estimate for display (≈ 4 chars per token).
   Exact counts come from the provider; this is only for "how big is this block". */
export function estimateTokens(text: string | null | undefined): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}
