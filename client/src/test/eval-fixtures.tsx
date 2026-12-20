/* Fixtures and a fetch stub for the eval components' tests (a real QueryClient, only fetch is faked). */
import React from "react";
import { vi } from "vitest";
import { render, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCase, EvalRun } from "@devdigest/shared";
import evalMessages from "../../messages/en/eval.json";
import agentsMessages from "../../messages/en/agents.json";
import skillsMessages from "../../messages/en/skills.json";
import prReviewMessages from "../../messages/en/prReview.json";

export const DIFF = [
  "diff --git a/src/config.ts b/src/config.ts",
  "--- a/src/config.ts",
  "+++ b/src/config.ts",
  "@@ -10,3 +10,4 @@",
  " const a = 1;",
  "+const stripeKey = 'sk_live_x';",
  " const b = 2;",
  " const c = 3;",
  "",
].join("\n");

export const EXPECTATION = {
  id: "22222222-2222-4222-8222-222222222222",
  kind: "must_find" as const,
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  severity: "CRITICAL" as const,
  category: "security" as const,
  title: "Hardcoded Stripe key",
};

export function evalCase(over: Partial<EvalCase> = {}): EvalCase {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    owner_kind: "agent",
    owner_id: "a1",
    name: "stripe-key-leak",
    input_diff: DIFF,
    pr_meta: { title: "Add Stripe", description: null },
    expectations: [EXPECTATION],
    source: { kind: "manual", available: true },
    last_result: {
      status: "never_run",
      expected: 1,
      got: 0,
      ran_at: null,
      duration_ms: null,
      cost_usd: null,
      error: null,
    },
    created_at: "2026-05-29T09:00:00Z",
    updated_at: "2026-05-29T09:00:00Z",
    ...over,
  };
}

export function evalRun(over: Partial<EvalRun> = {}): EvalRun {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    owner_kind: "agent",
    owner_id: "a1",
    owner_name: "Security Reviewer",
    scope: "full",
    case_id: null,
    status: "done",
    error: null,
    started_at: "2026-05-29T09:14:00Z",
    finished_at: "2026-05-29T09:20:00Z",
    trials: 2,
    agent_version: 7,
    provider: "openai",
    model: "gpt-4.1",
    strategy: "single-pass",
    dataset_version: 7,
    case_trials_total: 8,
    case_trials_completed: 8,
    recall: 0.82,
    precision: 0.91,
    grounding_pass_rate: 0.95,
    invalid_citations: 2,
    unlabelled: 4,
    cases_total: 4,
    cases_passed: 3,
    cases_error: 0,
    cost_usd: 0.24,
    duration_ms: 60000,
    ...over,
  };
}

export interface Call {
  method: string;
  path: string;
  search: string;
  body: unknown;
}
export type Route = (call: Call) => unknown | Response;

/** Answers `fetch` by "METHOD /path"; JSON out. A route may return a Response for an error status. */
export function stubFetch(routes: Record<string, Route>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const call: Call = {
        method: init?.method ?? "GET",
        path: u.pathname,
        search: u.search,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const route = routes[`${call.method} ${call.path}`];
      if (!route) return new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
      const out = route(call);
      if (out instanceof Response) return out;
      if (out === undefined) return new Response(null, { status: 204 });
      return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

export function apiError(status: number, code: string, message = code, details?: unknown): Response {
  return new Response(JSON.stringify({ error: { code, message, details } }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const ALL_MESSAGES = {
  eval: evalMessages,
  agents: agentsMessages,
  skills: skillsMessages,
  prReview: prReviewMessages,
};

/** The marked lines of a diff preview as the user reads them: new-side line number -> mark label. */
export function markedLines(region: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of within(region).queryAllByRole("row")) {
    const cells = within(row).queryAllByRole("cell");
    const label = cells[2]?.textContent ?? "";
    if (label !== "") out[cells[0]?.textContent ?? "?"] = label;
  }
  return out;
}

/** Renders with a fresh QueryClient and every namespace the eval tree reads. */
export function renderEval(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (node: React.ReactElement) => (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={ALL_MESSAGES}>
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const view = render(wrap(ui));
  return { ...view, qc, rerenderEval: (node: React.ReactElement) => view.rerender(wrap(node)) };
}
