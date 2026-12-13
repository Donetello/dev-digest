/** How long the card waits for a resync to write a new index row before it gives up. */
export const RESYNC_POLL_LIMIT_MS = 120_000;

/** Reasons for which a resync cannot help (the data is not missing from the index). */
export const NO_RESYNC_REASONS: readonly string[] = ["no_pr_files"];
