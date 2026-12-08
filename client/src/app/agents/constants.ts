/** Constants shared by the /agents routes (list + editor). */
import type { Provider } from "@devdigest/shared";

/** Selectable providers (create form and the editor's Config tab). */
export const PROVIDER_OPTIONS: readonly Provider[] = ["openai", "anthropic", "openrouter"];
