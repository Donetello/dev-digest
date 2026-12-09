/**
 * Identity of the rows every install has: the default workspace and the system
 * user. Written by `seed.ts`, looked up by the no-auth provider — kept apart
 * from `seed.ts` so reading them does not load the seed script (dotenv, seed
 * prompts).
 */
export const DEFAULT_WORKSPACE_NAME = 'default';
export const SYSTEM_USER_EMAIL = 'you@local';
