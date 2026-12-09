/** Mutation `meta` that the global error toast reads. */
export interface MutationErrorMeta {
  /** The screen shows this mutation's error in place (e.g. under a field): no global toast. */
  inlineError?: boolean;
}

export const INLINE_ERROR_META: MutationErrorMeta = { inlineError: true };

/** Whether a failed mutation gets the global error toast. */
export function toastsMutationError(meta: Record<string, unknown> | undefined): boolean {
  return meta?.inlineError !== true;
}
