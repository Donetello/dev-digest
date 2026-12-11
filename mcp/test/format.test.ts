import { describe, expect, it } from 'vitest';
import { clip, fitJson, fitLines } from '../src/format.js';

interface Box {
  truncated: boolean;
  note?: string;
  shown: number;
  items: string[];
}
const box = (items: string[]): Box => ({ truncated: false, shown: items.length, items });

describe('clip', () => {
  it('removes control characters but keeps \\n', () => {
    const out = clip('a\u0000b\u001b[31mred\r\nc', 100);
    expect(out).not.toMatch(/[\u0000\u001b\r]/);
    expect(out).toContain('\n');
    expect(out).toContain('red');
  });

  it('cuts with an ellipsis within max', () => {
    const out = clip('x'.repeat(50), 10);
    expect(out).toHaveLength(10);
    expect(out.endsWith('…')).toBe(true);
  });

  it('returns an empty string for null', () => {
    expect(clip(null, 10)).toBe('');
  });
});

describe('fitJson', () => {
  it('drops from the end, flags truncation and keeps the text valid', () => {
    const items = Array.from({ length: 200 }, (_, i) => `${i}:${'x'.repeat(300)}`);
    const { value, text } = fitJson(box(items), (v) => v.items, 4000, 'showing <k> of <n>');
    expect(text.length).toBeLessThanOrEqual(4000);
    expect(value.truncated).toBe(true);
    expect(value.note).toMatch(/^showing \d+ of 200$/);
    expect(value.items[0]).toBe(items[0]);
    expect(JSON.parse(text)).toEqual(value);
    expect(value.shown).toBe(value.items.length);
  });

  it('leaves two small items alone', () => {
    const { value, text } = fitJson(box(['a', 'b']), (v) => v.items, 4000, 'n');
    expect(value.truncated).toBe(false);
    expect(value.note).toBeUndefined();
    expect(text).toBe(JSON.stringify(value));
  });

  it('never exceeds the cap, whatever the sizes', () => {
    for (const size of [1, 7, 50, 333, 1200, 3999, 5000, 20000, 1, 90]) {
      const { text } = fitJson(box([ 'y'.repeat(size), 'z'.repeat(size) ]), (v) => v.items, 300, 'cut <k>/<n>');
      expect(text.length).toBeLessThanOrEqual(300);
    }
  });
});

describe('fitLines', () => {
  it('keeps whole lines and appends the note within the cap', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `- line ${i} ${'q'.repeat(100)}`);
    const out = fitLines('header', lines, 1000, 'Output truncated: showing <k> of <n>.');
    expect(out.length).toBeLessThanOrEqual(1000);
    expect(out.startsWith('header\n- line 0 ')).toBe(true);
    expect(out).toMatch(/Output truncated: showing \d+ of 100\.$/);
  });

  it('returns everything when it fits', () => {
    expect(fitLines('h', ['a', 'b'], 100, 'n')).toBe('h\na\nb');
  });
});
