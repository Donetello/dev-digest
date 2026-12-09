/** Wizard step keys, in order. Labels live in messages/en/onboarding.json (wizard.steps.*). */
export const STEPS = ["openai", "github", "repo"] as const;
export type StepKey = (typeof STEPS)[number];

/** Where to get each key (opened in a new tab). */
export const KEY_LINKS = {
  openai: "https://platform.openai.com/api-keys",
  github: "https://github.com/settings/personal-access-tokens/new",
} as const;
