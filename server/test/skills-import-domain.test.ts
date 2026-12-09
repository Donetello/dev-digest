import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSkillMarkdown, pickSkillEntry, slugifySkillName } from '../src/modules/skills/domain.js';

const edgeCases = readFileSync(resolve(__dirname, '../../docs/skills/test-quality/edge-cases.md'), 'utf8');

describe('parseSkillMarkdown', () => {
  it('reads a full skill file', () => {
    const r = parseSkillMarkdown(edgeCases);
    expect(r.name).toBe('edge-cases');
    expect(r.type).toBe('rubric');
    expect(r.description.length).toBeGreaterThan(0);
    expect(r.body.startsWith('# Missing edge cases')).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it('takes the name from the first heading when there is no frontmatter', () => {
    const r = parseSkillMarkdown('# PR Quality Rubric\n\nCheck the PR.\n');
    expect(r.name).toBe('pr-quality-rubric');
    expect(r.type).toBe('custom');
    expect(r.warnings).toEqual(['name_from_heading', 'description_missing']);
    expect(r.body).toContain('Check the PR.');
  });

  it('reports no name when there is neither frontmatter nor heading', () => {
    const r = parseSkillMarkdown('just text');
    expect(r.name).toBe('');
    expect(r.warnings).toEqual(['name_missing', 'description_missing']);
  });

  it('flags an unclosed frontmatter', () => {
    const r = parseSkillMarkdown('---\nname: x\n# Title\nbody');
    expect(r.name).toBe('');
    expect(r.description).toBe('');
    expect(r.type).toBe('custom');
    expect(r.warnings).toContain('frontmatter_broken');
    expect(r.body).toBe('name: x\n# Title\nbody');
  });

  it('flags a frontmatter line that is not key: value', () => {
    const r = parseSkillMarkdown('---\nname: x\nnonsense\n---\nbody here');
    expect(r.warnings).toContain('frontmatter_broken');
    expect(r.name).toBe('');
    expect(r.body).toBe('body here');
  });

  it('adjusts a name that is not a slug', () => {
    const r = parseSkillMarkdown('---\nname: "My Skill"\ndescription: d\n---\nbody');
    expect(r.name).toBe('my-skill');
    expect(r.warnings).toEqual(['name_adjusted']);
  });

  it('falls back to custom for an unknown type', () => {
    const r = parseSkillMarkdown('---\nname: a\ndescription: d\ntype: weird\n---\nbody');
    expect(r.type).toBe('custom');
    expect(r.warnings).toEqual(['type_unknown']);
  });

  it('warns about long description and body', () => {
    const r = parseSkillMarkdown(`---\nname: a\ndescription: ${'x'.repeat(301)}\n---\n${'y'.repeat(20_001)}`);
    expect(r.warnings).toEqual(['description_too_long', 'body_too_long']);
  });

  it('gives the same result for CRLF and BOM', () => {
    const lf = parseSkillMarkdown(edgeCases.replace(/\r\n/g, '\n'));
    const crlf = parseSkillMarkdown('\uFEFF' + edgeCases.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'));
    expect(crlf).toEqual(lf);
  });
});

describe('parseSkillMarkdown name fallback', () => {
  it('falls back to the heading when the frontmatter name slugifies to nothing', () => {
    const r = parseSkillMarkdown('---\nname: "!!!"\ndescription: d\n---\n# Real Title\n');
    expect(r.name).toBe('real-title');
    expect(r.warnings).toEqual(['name_from_heading']);
  });

  it('reports name_missing when the frontmatter name slugifies to nothing and there is no heading', () => {
    const r = parseSkillMarkdown('---\nname: "!!!"\ndescription: d\n---\ntext\n');
    expect(r.name).toBe('');
    expect(r.warnings).toEqual(['name_missing']);
  });
});

describe('parseSkillMarkdown hidden characters', () => {
  const md = (body: string, description = 'd') => `---\nname: a\ndescription: ${description}\n---\n# A\n${body}\n`;

  it('warns when the body hides text with a zero-width, bidi or tag character', () => {
    for (const ch of ['\u200B', '\u202E', '\u2066', '\u{E0041}', '\u00AD', '\uFEFF']) {
      expect(parseSkillMarkdown(md(`flag this${ch}text`)).warnings).toContain('hidden_characters');
    }
  });

  it('warns when the description hides text', () => {
    expect(parseSkillMarkdown(md('plain', 'use when\u200B x')).warnings).toContain('hidden_characters');
  });

  it('does not warn for plain text or a leading BOM', () => {
    expect(parseSkillMarkdown(md('plain — text, ünïcode ✓')).warnings).not.toContain('hidden_characters');
    expect(parseSkillMarkdown('\uFEFF' + md('plain')).warnings).not.toContain('hidden_characters');
  });
});

describe('slugifySkillName', () => {
  it('lowercases, collapses and trims', () => {
    expect(slugifySkillName('  My  Skill!! ')).toBe('my-skill');
  });
  it('caps at 64 chars without a trailing dash', () => {
    const s = slugifySkillName(`${'a'.repeat(63)} b`);
    expect(s.length).toBeLessThanOrEqual(64);
    expect(s.endsWith('-')).toBe(false);
  });
});

describe('pickSkillEntry', () => {
  it('prefers a root SKILL.md', () => {
    expect(pickSkillEntry(['SKILL.md', 'run.sh', 'lib/x.js'])).toEqual({
      pick: 'SKILL.md',
      ignored: ['run.sh', 'lib/x.js'],
    });
  });
  it('accepts SKILL.md one folder deep', () => {
    expect(pickSkillEntry(['pack/SKILL.md', 'pack/a.md'])).toEqual({ pick: 'pack/SKILL.md', ignored: ['pack/a.md'] });
  });
  it('rejects several markdown files without SKILL.md', () => {
    expect(pickSkillEntry(['a.md', 'b.md'])).toEqual({ error: 'ambiguous_markdown' });
  });
  it('reports no_markdown when the only markdown is a non-SKILL file in a folder', () => {
    expect(pickSkillEntry(['pack/x.md'])).toEqual({ error: 'no_markdown' });
    expect(pickSkillEntry(['pack/x.md', 'run.sh'])).toEqual({ error: 'no_markdown' });
  });
  it('is ambiguous with two candidates in different folders', () => {
    expect(pickSkillEntry(['a/x.md', 'b/y.md'])).toEqual({ error: 'ambiguous_markdown' });
  });
  it('rejects an archive without markdown', () => {
    expect(pickSkillEntry(['run.sh'])).toEqual({ error: 'no_markdown' });
  });
  it('ignores hostile and deep names', () => {
    const names = ['../SKILL.md', '/SKILL.md', 'a/b/SKILL.md', '__MACOSX/._SKILL.md', 'notes.md'];
    expect(pickSkillEntry(names)).toEqual({ pick: 'notes.md', ignored: names.slice(0, 4) });
  });
  it('does not pick a hostile name even when it is the only markdown', () => {
    expect(pickSkillEntry(['../evil.md', '/abs/x.md', 'a/b/c/SKILL.md'])).toEqual({ error: 'no_markdown' });
  });
  it('is ambiguous with two root SKILL.md differing by case', () => {
    expect(pickSkillEntry(['SKILL.md', 'skill.md'])).toEqual({ error: 'ambiguous_markdown' });
  });
  it('falls back to a root md when two folders have SKILL.md', () => {
    expect(pickSkillEntry(['a/SKILL.md', 'b/SKILL.md', 'x.md'])).toEqual({
      pick: 'x.md',
      ignored: ['a/SKILL.md', 'b/SKILL.md'],
    });
  });
});
