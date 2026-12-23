/**
 * The live log of the Agent runs tab (AC-82), with a fake `EventSource` that counts connections.
 * The list of shown runs is built as the PR page builds it.
 */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import messages from "../../../../../../../../messages/en/prReview.json";
import { shownLiveRuns } from "../../helpers";
import { FindingsTab } from "./FindingsTab";

let connections: FakeEventSource[] = [];
class FakeEventSource {
  closed = false;
  onmessage: unknown = null;
  onerror: unknown = null;
  constructor(public url: string) {
    connections.push(this);
  }
  addEventListener() {}
  close() {
    this.closed = true;
  }
}
const open = () => connections.filter((c) => !c.closed).map((c) => c.url.split("/runs/")[1]!.split("/")[0]);

beforeEach(() => {
  connections = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const active = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ run_id: `run-${i}`, ran_at: `2026-12-22T10:00:0${i}Z` }));

function setup(list: ReturnType<typeof active>) {
  const client = new QueryClient();
  const tree = (runs: ReturnType<typeof active>) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <FindingsTab
          repoId="r1"
          prId="p1"
          liveRunIds={runs.map((r) => r.run_id)}
          shownRunIds={shownLiveRuns(runs)}
          runs={[]}
          prRuns={[]}
          prCommits={[]}
          onOpenTrace={() => {}}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const view = render(tree(list));
  return (next: ReturnType<typeof active>) => act(() => view.rerender(tree(next)));
}

describe("FindingsTab live log (AC-82)", () => {
  it("connects 4 of 6 active runs, says so, and connects the next one when a shown run ends", () => {
    const update = setup(active(6));
    expect(open()).toEqual(["run-0", "run-1", "run-2", "run-3"]);
    expect(screen.getByText("Live log of 4 of 6 agents")).toBeInTheDocument();

    // The same runs in another order connect nothing new.
    update([...active(6)].reverse());
    expect(connections).toHaveLength(4);

    update(active(6).filter((r) => r.run_id !== "run-1"));
    expect(open()).toEqual(["run-0", "run-2", "run-3", "run-4"]);
    expect(screen.getByText("Live log of 4 of 5 agents")).toBeInTheDocument();
  });

  it("with 4 active runs connects all of them and shows no caption", () => {
    setup(active(4));
    expect(open()).toHaveLength(4);
    expect(screen.queryByText(/Live log of/)).not.toBeInTheDocument();
  });
});
