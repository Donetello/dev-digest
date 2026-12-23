import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrBlastRadius } from "@/lib/hooks/blast";
import blast from "../../../../../../../../messages/en/blast.json";
import { PrContextProvider } from "../../../../_components/pr-context";
import { BlastRadiusCard } from "./BlastRadiusCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DATA: PrBlastRadius = {
  changed_symbols: [
    { name: "rateLimit", file: "src/lib/rate.ts", kind: "function" },
    { name: "bucketKey", file: "src/lib/rate.ts", kind: "function" },
  ],
  downstream: [
    {
      symbol: "rateLimit",
      callers: [{ name: "publicIndex", file: "src/api/public/index.ts", line: 23 }],
      endpoints_affected: ["GET /api/public/items"],
      crons_affected: ["reset-rate-buckets"],
    },
    {
      symbol: "bucketKey",
      callers: [{ name: "other", file: "src/api/other.ts", line: 5 }],
      endpoints_affected: [],
      crons_affected: [],
    },
  ],
  summary: "2 changed symbols, 14 callers, 3 endpoints, 1 cron affected",
  degraded: false,
  reason: null,
  stats: { symbols: 2, callers: 14, endpoints: 3, crons: 1 },
  indexed_sha: "idx111",
};

type Handler = () => Response;

function stubFetch(routes: Record<string, Handler>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push(key);
      const route = routes[key];
      return route ? route() : new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
    }),
  );
  return calls;
}

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ blast }}>
        <PrContextProvider repoFullName="acme/api" headSha="head1">
          <BlastRadiusCard prId="p1" repoId="r1" />
        </PrContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("BlastRadiusCard", () => {
  it("shows the stats row with the server's numbers", async () => {
    stubFetch({ "GET /pulls/p1/blast": () => Response.json(DATA) });
    renderCard();
    expect(await screen.findByText("2 symbols")).toBeInTheDocument();
    expect(screen.getByText("14 callers")).toBeInTheDocument();
    expect(screen.getByText("3 endpoints")).toBeInTheDocument();
    expect(screen.getByText("1 cron")).toBeInTheDocument();
    expect(screen.getByText(blast.title)).toBeInTheDocument();
  });

  it("keeps the server's group order and opens only the first group", async () => {
    stubFetch({ "GET /pulls/p1/blast": () => Response.json(DATA) });
    renderCard();
    const toggles = await screen.findAllByRole("button", { name: /callers of/ });
    expect(toggles.map((b) => b.textContent)).toEqual([
      expect.stringContaining("rateLimit()"),
      expect.stringContaining("bucketKey()"),
    ]);
    expect(toggles[0]).toHaveAttribute("aria-expanded", "true");
    expect(toggles[1]).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggles[1]!);
    expect(toggles[1]).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "src/api/other.ts:5" })).toBeInTheDocument();
  });

  it("links to the indexed sha, falling back to the PR head when there is none", async () => {
    stubFetch({ "GET /pulls/p1/blast": () => Response.json(DATA) });
    renderCard();
    expect(await screen.findByRole("link", { name: "src/api/public/index.ts:23" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/blob/idx111/src/api/public/index.ts#L23",
    );
    cleanup();

    stubFetch({ "GET /pulls/p1/blast": () => Response.json({ ...DATA, indexed_sha: null }) });
    renderCard();
    expect(await screen.findByRole("link", { name: "src/api/public/index.ts:23" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/blob/head1/src/api/public/index.ts#L23",
    );
  });

  it("says so when no downstream callers were found, and when there are no symbols", async () => {
    stubFetch({
      "GET /pulls/p1/blast": () =>
        Response.json({ ...DATA, downstream: [], stats: { symbols: 3, callers: 0, endpoints: 0, crons: 0 } }),
    });
    renderCard();
    expect(await screen.findByText("3 changed symbols, no downstream callers found.")).toBeInTheDocument();
    cleanup();

    stubFetch({
      "GET /pulls/p1/blast": () =>
        Response.json({ ...DATA, changed_symbols: [], downstream: [], stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 } }),
    });
    renderCard();
    expect(await screen.findByText(blast.noSymbols)).toBeInTheDocument();
  });

  it("degraded: shows the reason, and Resync polls the index state then refetches the blast", async () => {
    let resynced = false;
    const calls = stubFetch({
      "GET /pulls/p1/blast": () => Response.json({ ...DATA, degraded: true, reason: "index_partial" }),
      "GET /repos/r1/index-state": () =>
        Response.json({ status: "partial", filesIndexed: 1, filesSkipped: 0, lastIndexedSha: "s", updatedAt: resynced ? "t2" : "t1" }),
      "POST /repos/r1/resync": () => {
        resynced = true;
        return Response.json({ status: "accepted" });
      },
    });
    renderCard();
    expect(await screen.findByText(blast.reason.index_partial)).toBeInTheDocument();
    expect(screen.getByText(blast.degraded.badge)).toBeInTheDocument();

    // The baseline updatedAt must be loaded before the click.
    await waitFor(() => expect(calls).toContain("GET /repos/r1/index-state"));
    await new Promise((r) => setTimeout(r, 50));
    fireEvent.click(screen.getByRole("button", { name: blast.resync }));

    await waitFor(() => expect(calls).toContain("POST /repos/r1/resync"));
    await waitFor(() => expect(calls.filter((c) => c === "GET /pulls/p1/blast")).toHaveLength(2), { timeout: 5000 });
  });

  it("no_pr_files: explains what to do and offers no Resync", async () => {
    stubFetch({ "GET /pulls/p1/blast": () => Response.json({ ...DATA, degraded: true, reason: "no_pr_files" }) });
    renderCard();
    expect(await screen.findByText(blast.reason.no_pr_files)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: blast.resync })).not.toBeInTheDocument();
  });

  it("shows a load error", async () => {
    stubFetch({ "GET /pulls/p1/blast": () => new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 }) });
    renderCard();
    expect(await screen.findByText(blast.loadError)).toBeInTheDocument();
  });
});
