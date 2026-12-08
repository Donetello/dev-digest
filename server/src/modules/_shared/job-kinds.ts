/**
 * Job kinds that one module registers and another enqueues. A module's private
 * kinds stay in its own `constants.ts`.
 *
 * The repo-intel kinds are registered by `repo-intel/service.ts` and enqueued
 * by `repos/service.ts` (after a clone / on refresh) and `repo-intel/routes.ts`.
 */
export const INDEX_JOB_KIND = 'repo-intel-index';
export const REFRESH_JOB_KIND = 'repo-intel-refresh';
/** Manual "re-analyze": fetch latest from origin + incremental reindex. */
export const RESYNC_JOB_KIND = 'repo-intel-resync';
