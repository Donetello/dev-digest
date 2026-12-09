import { describe, it, expect, beforeEach } from 'vitest';
import { SkillsService } from '../src/modules/skills/service.js';
import type { SkillsRepo } from '../src/modules/skills/ports.js';
import {
  SkillNameTakenError,
  type NewSkill,
  type SkillWithUsage,
  type SkillChange,
  type SkillRecord,
  type SkillVersionRecord,
} from '../src/modules/skills/domain.js';
import { AppError, NotFoundError, ValidationError } from '../src/platform/errors.js';
import { buildZip } from './helpers/zip-builder.js';
import type { UrlFetcher } from '../src/platform/ports.js';

/** In-memory SkillsRepo built from domain types only. */
class MemorySkillsRepo implements SkillsRepo {
  skills = new Map<string, SkillRecord>();
  versions = new Map<string, SkillVersionRecord[]>();
  links = new Map<string, { id: string; name: string }[]>();
  private seq = 0;

  private nameTaken(ws: string, name: string, exceptId?: string) {
    return [...this.skills.values()].some((s) => s.workspaceId === ws && s.name === name && s.id !== exceptId);
  }
  async list(ws: string): Promise<SkillWithUsage[]> {
    return [...this.skills.values()]
      .filter((s) => s.workspaceId === ws)
      .map((s) => ({ ...s, agentCount: this.links.get(s.id)?.length ?? 0 }));
  }
  async get(ws: string, id: string) {
    const s = this.skills.get(id);
    return s && s.workspaceId === ws ? { ...s } : undefined;
  }
  async agentsUsing(skillId: string) {
    return this.links.get(skillId) ?? [];
  }
  async insert(ws: string, input: NewSkill, note: string) {
    if (this.nameTaken(ws, input.name)) throw new SkillNameTakenError(input.name);
    const rec: SkillRecord = { ...input, id: `s${++this.seq}`, workspaceId: ws, version: 1, createdAt: new Date() };
    this.skills.set(rec.id, rec);
    this.versions.set(rec.id, [{ version: 1, note, body: rec.body, createdAt: new Date() }]);
    return { ...rec };
  }
  async update(ws: string, id: string, decide: (c: SkillRecord) => SkillChange) {
    const cur = await this.get(ws, id);
    if (!cur) return undefined;
    const change = decide(cur);
    if (change.patch.name && this.nameTaken(ws, change.patch.name, id)) throw new SkillNameTakenError(change.patch.name);
    const next: SkillRecord = { ...cur, ...change.patch, version: cur.version + (change.bumpVersion ? 1 : 0) };
    this.skills.set(id, next);
    if (change.bumpVersion) {
      this.versions.get(id)!.push({ version: next.version, note: change.newVersionNote, body: next.body, createdAt: new Date() });
    }
    return { ...next };
  }
  async delete(ws: string, id: string) {
    if (!(await this.get(ws, id))) return false;
    this.skills.delete(id);
    this.versions.delete(id);
    return true;
  }
  async listVersions(skillId: string) {
    return [...(this.versions.get(skillId) ?? [])]
      .sort((a, b) => b.version - a.version)
      .map(({ version, note, createdAt }) => ({ version, note, createdAt }));
  }
  async getVersion(skillId: string, version: number) {
    return this.versions.get(skillId)?.find((v) => v.version === version);
  }
}

/** These tests never import by URL. */
const noFetch: UrlFetcher = { fetch: async () => ({ ok: false, reason: 'network' }) };

const WS = 'w1';
const base = { name: 'pr-quality-rubric', description: 'Rubric', type: 'rubric' as const, body: '# v1', enabled: true };

describe('SkillsService', () => {
  let repo: MemorySkillsRepo;
  let service: SkillsService;
  beforeEach(() => {
    repo = new MemorySkillsRepo();
    service = new SkillsService({ skills: repo, urlFetcher: noFetch });
  });

  it('create writes version 1 with the default note and manual source', async () => {
    const s = await service.create(WS, base);
    expect(s).toMatchObject({ version: 1, source: 'manual' });
    const { current, versions } = await service.listVersions(WS, s.id);
    expect(current).toBe(1);
    expect(versions.map((v) => v.note)).toEqual(['Initial version']);
  });

  it('create keeps a given note', async () => {
    const s = await service.create(WS, { ...base, note: 'Seed' });
    expect((await service.listVersions(WS, s.id)).versions[0]!.note).toBe('Seed');
  });

  it('a new body adds version 2, newest first', async () => {
    const s = await service.create(WS, base);
    const u = await service.update(WS, s.id, { body: '# v2', note: 'Added Tests' });
    expect(u.version).toBe(2);
    const { versions } = await service.listVersions(WS, s.id);
    expect(versions.map((v) => [v.version, v.note])).toEqual([[2, 'Added Tests'], [1, 'Initial version']]);
  });

  it('toggling enabled keeps the version', async () => {
    const s = await service.create(WS, base);
    expect((await service.update(WS, s.id, { enabled: false })).version).toBe(1);
  });

  it('a taken name is a 409 conflict on the name field', async () => {
    await service.create(WS, base);
    const other = await service.create(WS, { ...base, name: 'other' });
    for (const p of [service.create(WS, base), service.update(WS, other.id, { name: base.name })]) {
      const err = await p.catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({ statusCode: 409, code: 'conflict', details: { field: 'name' } });
    }
  });

  it('restore adds a new version with the old body and keeps history', async () => {
    const s = await service.create(WS, base);
    await service.update(WS, s.id, { body: '# v2' });
    await service.update(WS, s.id, { body: '# v3' });
    const r = await service.restore(WS, s.id, 1);
    expect(r).toMatchObject({ version: 4, body: '# v1' });
    const { current, versions } = await service.listVersions(WS, s.id);
    expect(current).toBe(4);
    expect(versions.map((v) => [v.version, v.note])).toEqual([
      [4, 'Restored from v1'],
      [3, null],
      [2, null],
      [1, 'Initial version'],
    ]);
    expect(await service.getVersion(WS, s.id, 4)).toMatchObject({ current: 4, version: { version: 4, body: '# v1' } });
  });

  it('restoring the current body adds no version', async () => {
    const s = await service.create(WS, base);
    await service.update(WS, s.id, { body: '# v2' });
    await service.restore(WS, s.id, 1);
    const again = await service.restore(WS, s.id, 1);
    expect(again).toMatchObject({ version: 3, body: '# v1' });
    expect((await service.listVersions(WS, s.id)).versions).toHaveLength(3);
  });

  it('get returns the skill with the agents using it', async () => {
    const s = await service.create(WS, base);
    repo.links.set(s.id, [{ id: 'a1', name: 'Security Reviewer' }]);
    const d = await service.get(WS, s.id);
    expect(d.agents).toEqual([{ id: 'a1', name: 'Security Reviewer' }]);
    expect((await service.list(WS))[0]!.agentCount).toBe(1);
  });

  it('unknown skill or version is NotFoundError', async () => {
    const s = await service.create(WS, base);
    await expect(service.restore(WS, s.id, 9)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.getVersion(WS, s.id, 9)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.get(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.update(WS, 'nope', { enabled: false })).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.delete(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.listVersions('w2', s.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('delete removes the skill', async () => {
    const s = await service.create(WS, base);
    await service.delete(WS, s.id);
    expect(await service.list(WS)).toEqual([]);
  });
});

describe('SkillsService.previewImport', () => {
  const service = new SkillsService({ skills: new MemorySkillsRepo(), urlFetcher: noFetch });
  const md = '---\nname: edge-cases\ndescription: Edge case rubric\ntype: rubric\n---\n# Body\n';
  const reasonOf = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).message).toBe('Import failed');
      return ((e as ValidationError).details as { reason: string }).reason;
    }
    throw new Error('expected failure');
  };

  it('parses a .md file (extension is case-insensitive)', () => {
    const d = service.previewImport({ fileName: 'Skill.MD', content: Buffer.from(md) });
    expect(d).toMatchObject({ name: 'edge-cases', description: 'Edge case rubric', type: 'rubric', ignoredFiles: [], warnings: [] });
    expect(d.body).toContain('# Body');
  });

  it('reads the skill from a zip and lists the rest sorted', () => {
    const zip = buildZip([
      { name: 'SKILL.md', data: md },
      { name: 'scripts/run.sh', data: 'echo hi' },
      { name: 'bin/tool.exe', data: Buffer.from([1, 2, 3]) },
    ]);
    const d = service.previewImport({ fileName: 'x.zip', content: zip });
    expect(d.name).toBe('edge-cases');
    expect(d.ignoredFiles).toEqual(['bin/tool.exe', 'scripts/run.sh']);
  });

  it('never decompresses entries other than the chosen markdown', () => {
    const zip = buildZip([
      { name: 'SKILL.md', data: md },
      { name: 'payload.bin', data: 'x', corrupt: true },
    ]);
    const d = service.previewImport({ fileName: 'x.zip', content: zip });
    expect(d.name).toBe('edge-cases');
    expect(d.ignoredFiles).toEqual(['payload.bin']);
  });

  it('treats a NUL byte as not_utf8, in a .md and in a zip entry', () => {
    const nul = Buffer.from('---\nname: a-b\ndescription: d\n---\nbody\u0000more\n');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.md', content: nul }))).toBe('not_utf8');
    const zip = buildZip([{ name: 'SKILL.md', data: nul }]);
    expect(reasonOf(() => service.previewImport({ fileName: 'a.zip', content: zip }))).toBe('not_utf8');
  });

  it('maps failures to reason codes', () => {
    expect(reasonOf(() => service.previewImport({ fileName: 'a.md', content: Buffer.alloc(0) }))).toBe('empty');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.txt', content: Buffer.from('x') }))).toBe('unsupported_type');
    expect(reasonOf(() => service.previewImport({ fileName: 'noext', content: Buffer.from('x') }))).toBe('unsupported_type');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.md', content: Buffer.alloc(1_048_577, 97) }))).toBe('too_large');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.md', content: Buffer.from([0xff, 0xfe, 0x41]) }))).toBe('not_utf8');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.zip', content: Buffer.from('not a zip at all') }))).toBe('not_a_zip');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.zip', content: buildZip([{ name: 'SKILL.md', data: md, encrypted: true }]) }))).toBe('encrypted');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.zip', content: buildZip([{ name: 'notes.txt', data: 'x' }]) }))).toBe('no_markdown');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.zip', content: buildZip([{ name: 'a.md', data: 'x' }, { name: 'b.md', data: 'y' }]) }))).toBe('ambiguous_markdown');
    expect(
      reasonOf(() => service.previewImport({ fileName: 'a.zip', content: buildZip([{ name: 'SKILL.md', data: md, declaredSize: 5_000_000 }]) })),
    ).toBe('entry_too_large');
    expect(reasonOf(() => service.previewImport({ fileName: 'a.zip', content: buildZip([{ name: 'SKILL.md', data: Buffer.from([0xff, 0xfe]) }]) }))).toBe('not_utf8');
  });

  it('a zip that cannot be unpacked is not_a_zip', () => {
    const zip = buildZip([{ name: 'SKILL.md', data: 'x', corrupt: true }]);
    expect(reasonOf(() => service.previewImport({ fileName: 'a.zip', content: zip }))).toBe('not_a_zip');
  });
});
