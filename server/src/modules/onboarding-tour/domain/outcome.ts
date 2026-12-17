import type { OnboardingReason } from '@devdigest/shared';

/** What the generation knows about the use of the model. */
export interface Usage {
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

/** Usage absent or 0/0 means "the provider reported none" (A-6). */
export function reported(usage: Usage | null): Usage | null {
  if (usage === null || (usage.tokensIn === 0 && usage.tokensOut === 0)) return null;
  return usage;
}

/**
 * The reason of a skeleton after a failed model call. `unusable` is the usage of an answer that came but
 * could not be used (null when no answer came at all).
 */
export function failureReason(err: unknown, unusable: Usage | null): OnboardingReason {
  if (unusable !== null) return 'invalid_output';
  return err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'model_error';
}
