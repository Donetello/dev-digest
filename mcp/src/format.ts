/** Hard text limits for tool answers (characters). */
export const TEXT_CAP = { concise: 4_000, detailed: 12_000 } as const;

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

/** Trims, replaces control characters (except \n and \t) with a space, cuts to `max` characters with '…'. */
export function clip(text: string | null | undefined, max: number): string {
  if (!text) return '';
  const clean = text.replace(ANSI, '').replace(CONTROL, ' ').trim();
  return clean.length > max ? `${clean.slice(0, Math.max(0, max - 1))}…` : clean;
}

const fillNote = (note: string, shown: number, total: number): string =>
  note.replace(/<k>/g, String(shown)).replace(/<n>/g, String(total));

/**
 * Serialises `value`, dropping items from the END of `list(value)` until the text is within `cap`. When something
 * was dropped, `truncated` is set, `shown` is the number kept and `note` is filled (`<k>`, `<n>` placeholders).
 * The text never exceeds `cap`; only when even an empty list does not fit is the text cut (no longer valid JSON).
 */
export function fitJson<T extends { truncated: boolean; note?: string; shown: number }>(
  value: T,
  list: (v: T) => unknown[],
  cap: number,
  note: string,
): { value: T; text: string } {
  const whole = JSON.stringify(value);
  if (whole.length <= cap) return { value, text: whole };
  const copy = structuredClone(value);
  const items = list(copy);
  const total = items.length;
  copy.truncated = true;
  for (;;) {
    copy.shown = items.length;
    copy.note = fillNote(note, items.length, total);
    const text = JSON.stringify(copy);
    if (text.length <= cap) return { value: copy, text };
    if (items.length === 0) return { value: copy, text: text.slice(0, cap) };
    items.pop();
  }
}

/** Header plus whole lines; when they do not fit, lines are dropped from the end and `note` is appended. Result ≤ cap. */
export function fitLines(header: string, lines: string[], cap: number, note: string): string {
  const all = [header, ...lines].join('\n');
  if (all.length <= cap) return all;
  const kept = [...lines];
  for (;;) {
    const text = [header, ...kept, fillNote(note, kept.length, lines.length)].join('\n');
    if (text.length <= cap) return text;
    if (kept.length === 0) return text.slice(0, cap);
    kept.pop();
  }
}
