/**
 * Intent layer — the confidence rule is code, not the model's say-so: the model
 * can only lower the level the sources actually read allow.
 */
import { describe, it, expect } from 'vitest';
import {
  confidenceFromSources,
  isSubstantiveDescription,
  lowerConfidence,
} from '../src/intent/confidence.js';

const PROSE =
  'This change adds rate limiting to the public API endpoints so that a single client cannot exhaust the pool.';

describe('isSubstantiveDescription', () => {
  it('is false for null, empty and a bare template (headings, empty checkboxes, comments)', () => {
    const template = [
      '<!-- Describe your change here, at length please, so that reviewers understand it fully -->',
      '## Summary',
      '## Testing',
      '- [ ] Tests added for the new behaviour of the module in question here',
      '- [ ] Documentation updated where it was necessary to do so for this change',
    ].join('\n');
    expect(isSubstantiveDescription(null)).toBe(false);
    expect(isSubstantiveDescription(undefined)).toBe(false);
    expect(isSubstantiveDescription('')).toBe(false);
    expect(isSubstantiveDescription(template)).toBe(false);
  });

  it('is true for about a hundred characters of prose, even under a heading', () => {
    expect(PROSE.length).toBeGreaterThanOrEqual(100);
    expect(isSubstantiveDescription(PROSE)).toBe(true);
    expect(isSubstantiveDescription(`## Why\n${PROSE}\n- [ ] tests`)).toBe(true);
  });

  it('is false for a short description', () => {
    expect(isSubstantiveDescription('Fix typo')).toBe(false);
  });
});

describe('confidenceFromSources', () => {
  it('is high when the issue or at least one document was read', () => {
    expect(confidenceFromSources({ issueRead: true, docsRead: 0, description: null })).toBe('high');
    expect(confidenceFromSources({ issueRead: false, docsRead: 1, description: null })).toBe('high');
  });

  it('is medium when only a substantive description is available', () => {
    expect(confidenceFromSources({ issueRead: false, docsRead: 0, description: PROSE })).toBe('medium');
  });

  it('is low otherwise', () => {
    expect(confidenceFromSources({ issueRead: false, docsRead: 0, description: 'Fix typo' })).toBe('low');
    expect(confidenceFromSources({ issueRead: false, docsRead: 0, description: undefined })).toBe('low');
  });
});

describe('lowerConfidence', () => {
  it('returns the lower of two levels, in either order', () => {
    expect(lowerConfidence('high', 'low')).toBe('low');
    expect(lowerConfidence('low', 'high')).toBe('low');
    expect(lowerConfidence('high', 'medium')).toBe('medium');
    expect(lowerConfidence('medium', 'high')).toBe('medium');
    expect(lowerConfidence('medium', 'medium')).toBe('medium');
  });
});
