import type { SkillDetail, SkillType, UpdateSkillInput } from "@devdigest/shared";

export type FormValues = { name: string; description: string; type: SkillType; body: string };

export const EMPTY_FORM: FormValues = { name: "", description: "", type: "rubric", body: "" };

export function formOf(skill: SkillDetail | undefined): FormValues {
  return skill
    ? { name: skill.name, description: skill.description, type: skill.type, body: skill.body }
    : EMPTY_FORM;
}

export function isDirty(initial: FormValues, current: FormValues): boolean {
  return (Object.keys(initial) as (keyof FormValues)[]).some((k) => initial[k] !== current[k]);
}

/** The body's lines, each marked when it is a markdown heading (`#` … `######` and a space). */
export function bodyLines(body: string): { text: string; heading: boolean }[] {
  return body.split("\n").map((text) => ({ text, heading: /^#{1,6}\s/.test(text) }));
}

/** Only the fields that changed; the note goes along only with a changed body. */
export function changedPatch(initial: FormValues, current: FormValues, note: string): UpdateSkillInput {
  const patch: UpdateSkillInput = {};
  for (const k of Object.keys(initial) as (keyof FormValues)[]) {
    if (initial[k] !== current[k]) (patch as Record<string, string>)[k] = current[k];
  }
  if (patch.body !== undefined && note.trim()) patch.note = note.trim();
  return patch;
}
