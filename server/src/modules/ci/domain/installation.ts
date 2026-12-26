import type { CiInstallation } from '@devdigest/shared';

/** With no run yet, only the database knows how the export was delivered. */
export function installationStatus(hasRun: boolean, prUrl: string | null): CiInstallation['status'] {
  if (hasRun) return 'active';
  return prUrl ? 'pr_open' : 'manual';
}
