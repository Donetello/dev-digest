import { and, eq } from 'drizzle-orm';
import { FeatureModelChoice, type FeatureModelId } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { FeatureModelSettings } from '../../platform/ports.js';
import type { SettingsRow } from './helpers.js';

/** settings data-access layer: non-secret prefs as key/value rows. */
export class SettingsRepository implements FeatureModelSettings {
  constructor(private db: Db) {}

  async list(workspaceId: string): Promise<SettingsRow[]> {
    return this.db.select().from(t.settings).where(eq(t.settings.workspaceId, workspaceId));
  }

  /** The workspace's chosen provider + model for one system LLM feature, or undefined when unset or malformed. */
  async featureModelOverride(
    workspaceId: string,
    id: FeatureModelId,
  ): Promise<FeatureModelChoice | undefined> {
    const [row] = await this.db
      .select({ value: t.settings.value })
      .from(t.settings)
      .where(and(eq(t.settings.workspaceId, workspaceId), eq(t.settings.key, 'feature_models')));
    const value = row?.value;
    if (!value || typeof value !== 'object') return undefined;
    const parsed = FeatureModelChoice.safeParse((value as Record<string, unknown>)[id]);
    return parsed.success ? parsed.data : undefined;
  }

  /** All keys of one save commit together — never a half-applied settings form. */
  async upsertMany(
    workspaceId: string,
    userId: string,
    entries: Record<string, unknown>,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(entries)) {
        await tx
          .insert(t.settings)
          .values({ workspaceId, userId, key, value })
          .onConflictDoUpdate({
            target: [t.settings.workspaceId, t.settings.userId, t.settings.key],
            set: { value },
          });
      }
    });
  }
}
