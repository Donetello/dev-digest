/**
 * Skills — use cases: CRUD, body versions, restore and import preview.
 * Returns domain types; `schemas.ts` maps them to the API shape.
 */
import type { ImportErrorReason } from '@devdigest/shared';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { listZipEntries, readZipEntry, ZipError } from '../../platform/zip-reader.js';
import { COMMUNITY_SKILLS } from './community-catalog.js';
import {
  filterCommunitySkills,
  INITIAL_VERSION_NOTE,
  newSkill,
  parseSkillMarkdown,
  pickSkillEntry,
  resolveSkillUrl,
  SkillNameTakenError,
  planSkillRestore,
  planSkillUpdate,
  type CommunitySkillFilter,
  type CommunitySkillRecord,
  type ImportedSource,
  type NewSkill,
  type SkillImportDraft,
  type SkillPatch,
  type SkillRecord,
  type SkillVersionRecord,
  type SkillVersionSummary,
  type SkillWithUsage,
} from './domain.js';
import type { SkillsDeps } from './ports.js';

export type CreateSkill = Omit<NewSkill, 'source' | 'enabled' | 'vetted'> & {
  enabled?: boolean;
  source?: ImportedSource;
  note?: string;
};
export type UpdateSkill = SkillPatch & { note?: string };

const MAX_IMPORT_BYTES = 1_048_576;
const URL_IMPORT_TIMEOUT_MS = 10_000;
const importFailed = (reason: ImportErrorReason) => new ValidationError('Import failed', { reason });

/** Bytes to text, or `not_utf8`. */
function decodeUtf8(bytes: Buffer): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw importFailed('not_utf8');
  }
  // U+0000 is valid UTF-8 but Postgres `text` rejects it; it also means the file is not text.
  if (text.includes('\u0000')) throw importFailed('not_utf8');
  return text;
}

/** Pick and unpack the one markdown entry of a zip; every other entry is only listed. */
function readSkillFromZip(content: Buffer): { text: string; ignored: string[] } {
  const entries = listZipEntries(content);
  const picked = pickSkillEntry(entries.map((e) => e.name));
  if ('error' in picked) throw importFailed(picked.error);
  const entry = entries.find((e) => e.name === picked.pick && !e.isDir);
  if (!entry) throw importFailed('no_markdown');
  const text = decodeUtf8(readZipEntry(content, entry, MAX_IMPORT_BYTES));
  return { text, ignored: [...picked.ignored].sort() };
}

export class SkillsService {
  constructor(private deps: SkillsDeps) {}

  list(workspaceId: string): Promise<SkillWithUsage[]> {
    return this.deps.skills.list(workspaceId);
  }

  /** The curated community catalog, filtered, most starred first. Static data: no I/O. */
  listCommunity(filter: CommunitySkillFilter): CommunitySkillRecord[] {
    return filterCommunitySkills(COMMUNITY_SKILLS, filter);
  }

  /** Turn an uploaded .md or .zip into skill fields. Stores nothing and never touches the disk. */
  previewImport(input: { fileName: string; content: Buffer }): SkillImportDraft {
    const { fileName, content } = input;
    if (content.length === 0) throw importFailed('empty');
    if (content.length > MAX_IMPORT_BYTES) throw importFailed('too_large');
    const ext = /\.(md|zip)$/i.exec(fileName)?.[1]?.toLowerCase();
    if (ext !== 'md' && ext !== 'zip') throw importFailed('unsupported_type');
    return this.parseImport(ext, content);
  }

  /**
   * Download the file behind a URL and turn it into skill fields, like a file
   * import. Stores nothing. Anything that is not a zip is read as markdown/text;
   * an HTML page means the user pasted a web page instead of the file.
   */
  async previewImportFromUrl(rawUrl: string): Promise<SkillImportDraft> {
    const target = resolveSkillUrl(rawUrl);
    if (!target) throw importFailed('invalid_url');
    const res = await this.deps.urlFetcher.fetch(target.url, {
      maxBytes: MAX_IMPORT_BYTES,
      timeoutMs: URL_IMPORT_TIMEOUT_MS,
    });
    if (!res.ok) throw importFailed(res.reason === 'too_large' ? 'too_large' : 'fetch_failed');
    const type = res.contentType?.toLowerCase() ?? '';
    if (type.includes('text/html') || type.includes('application/xhtml')) throw importFailed('html_page');
    const zip = target.kind === 'zip' || type.includes('zip');
    return this.parseImport(zip ? 'zip' : 'md', res.bytes);
  }

  private parseImport(ext: 'md' | 'zip', content: Buffer): SkillImportDraft {
    if (content.length === 0) throw importFailed('empty');
    if (content.length > MAX_IMPORT_BYTES) throw importFailed('too_large');
    try {
      if (ext === 'md') return { ...parseSkillMarkdown(decodeUtf8(content)), ignoredFiles: [] };
      const { text, ignored } = readSkillFromZip(content);
      return { ...parseSkillMarkdown(text), ignoredFiles: ignored };
    } catch (err) {
      if (err instanceof ZipError) throw importFailed(err.reason);
      throw err;
    }
  }

  async get(workspaceId: string, id: string): Promise<{ skill: SkillRecord; agents: { id: string; name: string }[] }> {
    const skill = await this.require(workspaceId, id);
    return { skill, agents: await this.deps.skills.agentsUsing(id) };
  }

  create(workspaceId: string, input: CreateSkill): Promise<SkillRecord> {
    const { note, ...fields } = input;
    return this.nameGuard(this.deps.skills.insert(workspaceId, newSkill(fields), note || INITIAL_VERSION_NOTE));
  }

  async update(workspaceId: string, id: string, input: UpdateSkill): Promise<SkillRecord> {
    const updated = await this.nameGuard(
      this.deps.skills.update(workspaceId, id, (current) => planSkillUpdate(current, input)),
    );
    if (!updated) throw new NotFoundError('Skill not found');
    return updated;
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    if (!(await this.deps.skills.delete(workspaceId, id))) throw new NotFoundError('Skill not found');
  }

  async listVersions(workspaceId: string, id: string): Promise<{ current: number; versions: SkillVersionSummary[] }> {
    const skill = await this.require(workspaceId, id);
    return { current: skill.version, versions: await this.deps.skills.listVersions(id) };
  }

  /** One version with its body, and which version is current. */
  async getVersion(
    workspaceId: string,
    id: string,
    version: number,
  ): Promise<{ current: number; version: SkillVersionRecord }> {
    const skill = await this.require(workspaceId, id);
    return { current: skill.version, version: await this.requireVersion(id, version) };
  }

  /** A different old body becomes a new version; the current body is a no-op. */
  async restore(workspaceId: string, id: string, version: number): Promise<SkillRecord> {
    await this.require(workspaceId, id);
    const old = await this.requireVersion(id, version);
    const updated = await this.deps.skills.update(workspaceId, id, (current) => planSkillRestore(current, old));
    if (!updated) throw new NotFoundError('Skill not found');
    return updated;
  }

  private async requireVersion(id: string, version: number): Promise<SkillVersionRecord> {
    const found = await this.deps.skills.getVersion(id, version);
    if (!found) throw new NotFoundError('Skill version not found');
    return found;
  }

  private async require(workspaceId: string, id: string): Promise<SkillRecord> {
    const skill = await this.deps.skills.get(workspaceId, id);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  }

  private async nameGuard<T>(p: Promise<T>): Promise<T> {
    try {
      return await p;
    } catch (err) {
      if (err instanceof SkillNameTakenError) {
        throw new AppError('conflict', 'A skill with this name already exists', 409, { field: 'name' });
      }
      throw err;
    }
  }
}
