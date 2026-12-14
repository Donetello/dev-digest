import { parse } from 'yaml';

/** One service of a compose file, as far as the onboarding tour needs it. */
export interface ComposeService {
  name: string;
  hasImage: boolean;
  hasBuild: boolean;
  dependsOn: string[];
}

/** More aliases than this is an alias bomb: the file is treated as unreadable. */
const MAX_ALIASES = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function dependsOnNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  if (isRecord(value)) return Object.keys(value);
  return [];
}

/**
 * The services of a compose file, in file order; `[]` for anything unreadable (broken YAML, an alias
 * bomb, no `services`). `<<` merge keys are resolved. Only data is read: nothing is executed.
 */
export function parseComposeServices(text: string): ComposeService[] {
  let doc: unknown;
  try {
    doc = parse(text, { merge: true, maxAliasCount: MAX_ALIASES });
  } catch {
    return [];
  }
  if (!isRecord(doc) || !isRecord(doc.services)) return [];
  const services: ComposeService[] = [];
  for (const [name, def] of Object.entries(doc.services)) {
    const body = isRecord(def) ? def : {};
    services.push({
      name,
      hasImage: typeof body.image === 'string' && body.image.length > 0,
      hasBuild: body.build !== undefined && body.build !== null && body.build !== false,
      dependsOn: dependsOnNames(body.depends_on),
    });
  }
  return services;
}
