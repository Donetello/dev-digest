/* test-fixtures.ts — the tour of the example in ui.md section 4, the state around it and the translator
   of the real messages; shared by the tests of this route. */
import { createTranslator } from "next-intl";
import type { OnboardingTour, OnboardingTourState } from "@devdigest/shared";
import onboardingTour from "../../../../../messages/en/onboardingTour.json";
import type { Translate } from "./tour-texts";

export const messages = { onboardingTour };

/** The translator of the page, for pure functions. */
export function translator(): Translate {
  const t = createTranslator({ locale: "en", messages, namespace: "onboardingTour" });
  return (key, values) => (t as unknown as Translate)(key, values);
}

/** The full tour of `acme/payments-api` with an incomplete index (ui.md section 4). */
export function exampleTour(over: Partial<OnboardingTour> = {}): OnboardingTour {
  return {
    kind: "full",
    skeleton_reason: null,
    basis: "import_graph",
    main_language: "JavaScript/TypeScript",
    commit: "807353b1c0ffee807353b1c0ffee807353b1c0ff",
    generated_at: "2026-12-14T09:30:00.000Z",
    files_indexed: 5000,
    files_total: 12450,
    tree_files: 12450,
    architecture: {
      overview: "**payments-api** is a Node service. Requests enter through `src/server.ts`.",
      stack: ["JavaScript/TypeScript", "pnpm", "Fastify", "redis"],
      nodes: [
        { id: "a", label: "src/api", kind: "area" },
        { id: "b", label: "src/lib", kind: "area" },
        { id: "c", label: "redis", kind: "service" },
      ],
      edges: [{ from: "a", to: "b" }],
      linked_paths: ["src/server.ts"],
    },
    critical_paths: [
      { path: "src/server.ts", why: "Starts the application" },
      { path: "src/api/auth.ts", why: "Declares 3 routes" },
    ],
    reading_path: [
      { path: "src/server.ts", why: "See the whole request in one file" },
      { path: "src/lib/redis.ts", why: "Imported by 23 files" },
    ],
    run_steps: [
      { command: "pnpm install", comment: null },
      { command: "cp .env.example .env", comment: "set API_KEY" },
      { command: "docker compose up -d redis", comment: null },
      { command: "pnpm dev", comment: null },
    ],
    readme_path: "README.md",
    first_tasks: [
      { title: "Add tests for the rate limiter", path: "src/lib/limit.ts", line: null, complexity: "medium" },
      { title: "Resolve the TODO in auth.ts", path: "src/api/auth.ts", line: 42, complexity: "low" },
    ],
    ...over,
  };
}

/** A state with a tour, a ready clone and nothing else going on. */
export function tourState(over: Partial<OnboardingTourState> = {}): OnboardingTourState {
  return {
    repo_state: "ready",
    generating: false,
    outdated: false,
    last_failure: null,
    last_generation: { at: "2026-12-14T09:30:00.000Z", model_requests: 1, tokens_in: 4000, tokens_out: 310, cost_usd: 0.0013 },
    tour: exampleTour(),
    ...over,
  };
}

/** A skeleton: the facts without a model call. */
export function skeletonTour(reason: NonNullable<OnboardingTour["skeleton_reason"]>, over: Partial<OnboardingTour> = {}) {
  const base = exampleTour();
  return exampleTour({
    kind: "skeleton",
    skeleton_reason: reason,
    architecture: { ...base.architecture, overview: null, linked_paths: [] },
    first_tasks: base.first_tasks.map((t) => ({ ...t, complexity: null })),
    ...over,
  });
}
