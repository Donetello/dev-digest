import { describe, it, expect } from 'vitest';
import {
  filterCommunitySkills,
  newSkill,
  planSkillRestore,
  planSkillUpdate,
  restoreNote,
  type SkillRecord,
} from '../src/modules/skills/domain.js';
import { COMMUNITY_SKILLS } from '../src/modules/skills/community-catalog.js';
import { CreateSkillBody } from '../src/modules/skills/schemas.js';

const current: SkillRecord = {
  id: 's1',
  workspaceId: 'w1',
  name: 'pr-quality-rubric',
  description: 'Rubric',
  type: 'rubric',
  source: 'manual',
  body: '# Rubric\n',
  enabled: true,
  vetted: true,
  version: 4,
  createdAt: new Date('2026-03-02T00:00:00Z'),
};

describe('planSkillUpdate', () => {
  it('a description-only edit does not bump the version', () => {
    const change = planSkillUpdate(current, { description: 'New' });
    expect(change).toEqual({ patch: { description: 'New' }, bumpVersion: false, newVersionNote: null });
  });

  it('the same body does not bump the version', () => {
    const change = planSkillUpdate(current, { body: '# Rubric\n', note: 'nothing' });
    expect(change.bumpVersion).toBe(false);
    expect(change.patch).not.toHaveProperty('body');
    expect(change.newVersionNote).toBeNull();
  });

  it('a new body bumps the version with the note', () => {
    const change = planSkillUpdate(current, { body: '# Rubric v5\n', note: 'Tightened scope' });
    expect(change).toEqual({
      patch: { body: '# Rubric v5\n' },
      bumpVersion: true,
      newVersionNote: 'Tightened scope',
    });
  });

  it('a new body without a note gets a null note', () => {
    expect(planSkillUpdate(current, { body: 'x', note: '' }).newVersionNote).toBeNull();
    expect(planSkillUpdate(current, { body: 'x' }).newVersionNote).toBeNull();
  });

  it('keeps the other changed fields in the patch', () => {
    const change = planSkillUpdate(current, { name: 'rubric-2', enabled: false, type: 'custom' });
    expect(change.patch).toEqual({ name: 'rubric-2', enabled: false, type: 'custom' });
  });

  it('copies only the editable fields, whatever else the caller passes', () => {
    const input = { description: 'New', version: 99, workspaceId: 'w2', source: 'community' };
    expect(planSkillUpdate(current, input).patch).toEqual({ description: 'New' });
  });
});

describe('planSkillUpdate vetting', () => {
  it('the first enable of an unvetted skill marks it vetted', () => {
    expect(planSkillUpdate({ ...current, vetted: false }, { enabled: true }).patch).toEqual({ enabled: true, vetted: true });
  });

  it('enabling an already vetted skill does not touch vetted', () => {
    expect(planSkillUpdate(current, { enabled: true }).patch).toEqual({ enabled: true });
  });

  it('disabling an unvetted skill keeps it unvetted', () => {
    expect(planSkillUpdate({ ...current, vetted: false }, { enabled: false }).patch).toEqual({ enabled: false });
  });
});

describe('newSkill', () => {
  const fields = { name: 'n', description: 'd', type: 'rubric' as const, body: 'b' };

  it('an imported skill starts disabled and unvetted, even when enabled was asked', () => {
    expect(newSkill({ ...fields, enabled: true, source: 'community' })).toMatchObject({
      enabled: false,
      vetted: false,
      source: 'community',
    });
    expect(newSkill({ ...fields, source: 'imported_file' })).toMatchObject({ enabled: false, vetted: false });
  });

  it('an extracted skill is always a convention; enabled on create means vetted', () => {
    expect(newSkill({ ...fields, type: 'custom', source: 'extracted', enabled: true })).toMatchObject({
      type: 'convention',
      source: 'extracted',
      enabled: true,
      vetted: true,
    });
    expect(newSkill({ ...fields, source: 'extracted', enabled: false })).toMatchObject({ enabled: false, vetted: false });
    expect(newSkill({ ...fields, source: 'extracted' })).toMatchObject({ type: 'convention', enabled: false, vetted: false });
  });

  it('a manual skill is vetted and enabled by default', () => {
    expect(newSkill(fields)).toMatchObject({ source: 'manual', vetted: true, enabled: true });
    expect(newSkill({ ...fields, enabled: false })).toMatchObject({ source: 'manual', vetted: true, enabled: false });
  });
});

describe('planSkillRestore', () => {
  it('an older, different body becomes a new version noting where it came from', () => {
    const from = { version: 2, note: null, body: '# Old', createdAt: new Date() };
    expect(planSkillRestore(current, from)).toEqual({
      patch: { body: '# Old' },
      bumpVersion: true,
      newVersionNote: 'Restored from v2',
    });
  });

  it('restoring the body the skill already has changes nothing', () => {
    const from = { version: 1, note: null, body: current.body, createdAt: new Date() };
    expect(planSkillRestore(current, from)).toEqual({ patch: {}, bumpVersion: false, newVersionNote: null });
  });
});

describe('restoreNote', () => {
  it('names the restored version', () => {
    expect(restoreNote(3)).toBe('Restored from v3');
  });
});

describe('filterCommunitySkills', () => {
  const names = (l: { name: string }[]) => l.map((s) => s.name);

  it('no filter returns all 6 records by stars, descending', () => {
    const all = filterCommunitySkills(COMMUNITY_SKILLS, {});
    expect(all).toHaveLength(6);
    const stars = all.map((s) => s.stars);
    expect(stars).toEqual([...stars].sort((a, b) => b - a));
  });

  it('lang is case-insensitive and Any matches every language', () => {
    const ts = filterCommunitySkills(COMMUNITY_SKILLS, { lang: 'typescript' });
    expect(ts).toHaveLength(5);
    expect(ts.every((s) => s.lang === 'TypeScript' || s.lang === 'Any')).toBe(true);
  });

  it('tag must be one of the tags', () => {
    expect(names(filterCommunitySkills(COMMUNITY_SKILLS, { tag: 'security' }))).toHaveLength(2);
  });

  it('q matches name, desc, repo and tags without case', () => {
    expect(names(filterCommunitySkills(COMMUNITY_SKILLS, { q: 'N+1' }))).toEqual(['n-plus-one-queries']);
    expect(filterCommunitySkills(COMMUNITY_SKILLS, { q: 'PYTHON-PACK' })).toHaveLength(1);
  });

  it('empty strings count as absent', () => {
    expect(filterCommunitySkills(COMMUNITY_SKILLS, { q: '', lang: '', tag: '' })).toHaveLength(6);
  });
});

describe('COMMUNITY_SKILLS', () => {
  it.each(COMMUNITY_SKILLS.map((s) => [s.name, s] as const))('%s passes CreateSkillBody', (_n, s) => {
    const r = CreateSkillBody.safeParse({ name: s.name, description: s.desc, type: s.type, body: s.body, source: 'community' });
    expect(r.success).toBe(true);
    const lines = s.body.trim().split('\n').length;
    expect(lines).toBeGreaterThanOrEqual(10);
    expect(lines).toBeLessThanOrEqual(25);
  });
});
