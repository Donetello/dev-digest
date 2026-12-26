/** Slugs name the files of an export (`CiSlug`: latin letters, digits, hyphens, at most 64). */

const MAX_BASE = 60; // leaves room for a `-NN` suffix

/** A name with no latin letter or digit (e.g. Cyrillic) falls back to `<kind>-<8 characters of the id>`. */
export function slugify(name: string, kind: 'agent' | 'skill', id: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_BASE)
    .replace(/-+$/, '');
  return slug || `${kind}-${id.slice(0, 8)}`;
}

/** `base`, or `base-2`, `base-3`, ... - the first one that is not taken. */
export function freeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
