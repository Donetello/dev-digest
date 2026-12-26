/** Constants shared by the /agents routes (sidebar, index, editor). */
import type { Provider } from "@devdigest/shared";

/** Selectable providers (create form and the editor's Config tab). */
export const PROVIDER_OPTIONS: readonly Provider[] = ["openai", "anthropic", "openrouter"];

/** Quick-start templates in the Add Agent / Start from template menus (design data2 order).
    A template only pre-fills the new agent's name. */
export const AGENT_TEMPLATES = [
  "Security Reviewer",
  "Performance Reviewer",
  "Conformance Checker",
  "Mentor",
  "Architecture Reviewer",
] as const;

/** Editor tabs that exist today; any other ?tab= value falls back to the default. */
export const AGENT_TABS = ["config", "skills", "context", "evals", "stats", "ci"] as const;
export type AgentTab = (typeof AGENT_TABS)[number];
export const DEFAULT_AGENT_TAB: AgentTab = "config";
