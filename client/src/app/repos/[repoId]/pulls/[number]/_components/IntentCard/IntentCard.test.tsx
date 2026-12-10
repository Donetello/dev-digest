import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrIntentRecord } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import { IntentCard } from "./IntentCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FRESH: PrIntentRecord = {
  intent: "Add a token-bucket rate limiter.",
  in_scope: ["Limiter middleware"],
  out_of_scope: [],
  confidence: "medium",
  sources: [{ kind: "description", ref: "PR description", status: "read", chars: 80 }],
  pr_id: "p1",
  provider: "openrouter",
  model: "m",
  head_sha: "abc",
  stale: false,
  updated_at: "2026-12-10T10:00:00Z",
  cost_usd: null,
};

function stubFetch(get: () => Response) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push(key);
      if (key === "GET /pulls/p1/intent") return get();
      if (key === "POST /pulls/p1/intent") return Response.json(FRESH);
      return new Response("{}", { status: 404 });
    }),
  );
  return calls;
}

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ prReview }}>
        <IntentCard prId="p1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("IntentCard", () => {
  it("shows an empty state for a null intent; Derive now POSTs and renders the result", async () => {
    const calls = stubFetch(() => Response.json(null));
    renderCard();
    expect(await screen.findByText("Intent is derived when a review runs")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Derive now" }));
    expect(await screen.findByText(/Add a token-bucket rate limiter/)).toBeInTheDocument();
    expect(calls).toContain("POST /pulls/p1/intent");
    expect(calls.filter((c) => c === "GET /pulls/p1/intent")).toHaveLength(1);
  });

  it("renders a stored intent", async () => {
    stubFetch(() => Response.json(FRESH));
    renderCard();
    expect(await screen.findByText(/Add a token-bucket rate limiter/)).toBeInTheDocument();
    expect(screen.getByText("Medium confidence")).toBeInTheDocument();
  });

  it("shows a short message when the intent cannot be loaded", async () => {
    stubFetch(() => Response.json({ error: { message: "boom" } }, { status: 500 }));
    renderCard();
    await waitFor(() =>
      expect(screen.getByText("Couldn't load the intent for this pull request.")).toBeInTheDocument(),
    );
  });
});
