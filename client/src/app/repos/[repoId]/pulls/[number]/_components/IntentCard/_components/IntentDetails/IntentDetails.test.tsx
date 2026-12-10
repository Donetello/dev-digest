import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrIntentRecord } from "@devdigest/shared";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import { IntentDetails } from "./IntentDetails";

afterEach(cleanup);

function record(over: Partial<PrIntentRecord> = {}): PrIntentRecord {
  return {
    intent: "Add a token-bucket rate limiter to the payments API.",
    in_scope: ["Limiter middleware", "Config flag"],
    out_of_scope: ["Per-user quotas"],
    confidence: "high",
    sources: [
      { kind: "doc", ref: "specs/x/plan.md", status: "read", chars: 900 },
      { kind: "doc", ref: "https://example.com/design", status: "skipped_external", chars: 0 },
    ],
    pr_id: "p1",
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    head_sha: "abc123",
    stale: false,
    updated_at: "2026-12-10T10:00:00Z",
    cost_usd: 0.0004,
    ...over,
  };
}

function renderDetails(rec: PrIntentRecord, props: { onRecompute?: () => void; pending?: boolean } = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview }}>
      <IntentDetails record={rec} onRecompute={props.onRecompute ?? (() => {})} pending={props.pending ?? false} />
    </NextIntlClientProvider>,
  );
}

describe("IntentDetails", () => {
  it("shows the intent, both scope columns and the confidence badge", () => {
    renderDetails(record());
    expect(screen.getByText(/Add a token-bucket rate limiter/)).toBeInTheDocument();
    expect(screen.getByText("In scope")).toBeInTheDocument();
    expect(screen.getByText("Out of scope")).toBeInTheDocument();
    expect(screen.getByText("Limiter middleware")).toBeInTheDocument();
    expect(screen.getByText("Config flag")).toBeInTheDocument();
    expect(screen.getByText("Per-user quotas")).toBeInTheDocument();
    expect(screen.getByText("High confidence")).toBeInTheDocument();
  });

  it("keeps the card compact: sources, model and Recompute stay behind a collapsed row", () => {
    renderDetails(record());
    const toggle = screen.getByRole("button", { name: /Sources/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("specs/x/plan.md")).not.toBeInTheDocument();
    expect(screen.queryByText(/openrouter\/deepseek\/deepseek-v4-flash/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recompute" })).not.toBeInTheDocument();
  });

  it("the Sources row expands to the sources with their state and the model", () => {
    renderDetails(record());
    fireEvent.click(screen.getByRole("button", { name: /Sources/ }));
    expect(screen.getByRole("button", { name: /Sources/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("specs/x/plan.md")).toBeInTheDocument();
    expect(screen.getByText("read")).toBeInTheDocument();
    expect(screen.getByText("https://example.com/design")).toBeInTheDocument();
    expect(screen.getByText("mentioned, not read")).toBeInTheDocument();
    expect(screen.getByText(/openrouter\/deepseek\/deepseek-v4-flash/)).toBeInTheDocument();
  });

  it("warns on the collapsed row when a linked document or ticket could not be read", () => {
    renderDetails(
      record({
        sources: [
          { kind: "doc", ref: "specs/x/plan.md", status: "not_found", chars: 0 },
          { kind: "commits", ref: "", status: "read", chars: 40 },
        ],
      }),
    );
    expect(screen.getByText("1 not found")).toBeInTheDocument();
    cleanup();
    renderDetails(record());
    expect(screen.queryByText(/not found/)).not.toBeInTheDocument();
  });

  it("labels a low-confidence intent as a weak hint", () => {
    renderDetails(record({ confidence: "low" }));
    expect(screen.getByText("Weak hint")).toBeInTheDocument();
  });

  it("flags a stale intent as outdated, and only then", () => {
    renderDetails(record({ stale: true }));
    expect(screen.getByText("Outdated — PR head changed")).toBeInTheDocument();
    cleanup();
    renderDetails(record({ stale: false }));
    expect(screen.queryByText("Outdated — PR head changed")).not.toBeInTheDocument();
  });

  it("Recompute calls onRecompute; while pending the button is disabled and says Deriving", () => {
    const onRecompute = vi.fn();
    renderDetails(record(), { onRecompute });
    fireEvent.click(screen.getByRole("button", { name: /Sources/ }));
    fireEvent.click(screen.getByRole("button", { name: "Recompute" }));
    expect(onRecompute).toHaveBeenCalledTimes(1);
    cleanup();
    renderDetails(record(), { onRecompute, pending: true });
    fireEvent.click(screen.getByRole("button", { name: /Sources/ }));
    expect(screen.getByRole("button", { name: "Deriving…" })).toBeDisabled();
  });
});
