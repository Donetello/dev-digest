import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import common from "../../../../../../../messages/en/common.json";
import multiAgent from "../../../../../../../messages/en/multiAgent.json";
import { Providers } from "@/lib/providers";

const m = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => m,
  usePathname: () => "/repos/r1/multi-agent",
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

import { MultiAgentEntry } from "./MultiAgentEntry";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let runs: () => Response;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/repos")) return json([{ id: "r1", full_name: "acme/api" }]);
      if (url.endsWith("/multi-agent-runs")) return runs();
      return json([]);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const show = (repoId = "r1") =>
  render(
    <Providers>
      <NextIntlClientProvider locale="en" messages={{ common, multiAgent }}>
        <MultiAgentEntry repoId={repoId} />
      </NextIntlClientProvider>
    </Providers>,
  );

describe("MultiAgentEntry (AC-14, AC-77)", () => {
  it("goes on to the newest run, also while it runs", async () => {
    runs = () => json([{ id: "m2", status: "running" }, { id: "m1", status: "finished" }]);
    show();
    expect(screen.getByText("Loading the multi-agent run…")).toHaveAttribute("role", "status");
    await waitFor(() => expect(m.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/m2"));
    expect(m.push).not.toHaveBeenCalled();
  });

  it("goes on to Configure run when the repository has none", async () => {
    runs = () => json([]);
    show();
    await waitFor(() => expect(m.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/new"));
    expect(m.push).not.toHaveBeenCalled();
  });

  it("shows the error with Retry and Start new review, and changes no page", async () => {
    runs = () => json({ error: { code: "bad", message: "bad" } }, 400);
    show();
    expect(await screen.findByText("Couldn't load the multi-agent runs", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start new review" })).toHaveAttribute("href", "/repos/r1/multi-agent/new");
    expect(m.replace).not.toHaveBeenCalled();
    runs = () => json([{ id: "m1", status: "finished" }]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(m.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/m1"));
  });

  it("shows the repository-not-found state for an unknown repository", async () => {
    runs = () => json({ error: { code: "not_found", message: "no" } }, 404);
    show("nope");
    expect(await screen.findByText("No repo selected")).toBeInTheDocument();
    expect(m.replace).not.toHaveBeenCalled();
  });
});
