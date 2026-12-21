import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import { evalRun, renderEval, stubFetch } from "@/test/eval-fixtures";
import { RecentRunsTable } from "./RecentRunsTable";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const id = (n: number) => `1111111${n}-1111-4111-8111-111111111111`;
const runs = [
  evalRun({ id: id(1), started_at: "2026-05-21T09:00:00Z", agent_version: 5 }),
  evalRun({ id: id(2), started_at: "2026-05-22T09:00:00Z", agent_version: 6 }),
  evalRun({ id: id(3), started_at: "2026-05-23T09:00:00Z", agent_version: 7 }),
  evalRun({ id: id(4), started_at: "2026-05-24T09:00:00Z", status: "running", case_trials_completed: 2, case_trials_total: 8 }),
  evalRun({ id: id(5), started_at: "2026-05-25T09:00:00Z", status: "failed", error: "boom", recall: null }),
  evalRun({ id: id(6), started_at: "2026-05-26T09:00:00Z", status: "cancelled", recall: null }),
];

const boxes = () => screen.getAllByRole("checkbox") as HTMLInputElement[];
const compareBtn = () => screen.getByRole("button", { name: "Compare" });

describe("RecentRunsTable", () => {
  it("enables Compare only with exactly two selected runs (AC-68) and passes them oldest first", () => {
    const onCompare = vi.fn();
    renderEval(<RecentRunsTable runs={runs} onCompare={onCompare} />);
    expect(compareBtn()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Select two runs to compare")).toBeInTheDocument();
    // newest first: the checkboxes are of runs 3, 2, 1
    fireEvent.click(boxes()[0]!);
    expect(compareBtn()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(boxes()[2]!);
    expect(compareBtn()).toHaveAttribute("aria-disabled", "false");
    expect(screen.queryByText("Select two runs to compare")).toBeNull();
    fireEvent.click(boxes()[1]!);
    expect(compareBtn()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(boxes()[1]!);
    fireEvent.click(compareBtn());
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompare.mock.calls[0]![0].id).toBe(id(1));
    expect(onCompare.mock.calls[0]![1].id).toBe(id(3));
  });

  it("does not call onCompare while disabled and offers checkboxes only on done rows", () => {
    const onCompare = vi.fn();
    renderEval(<RecentRunsTable runs={runs} onCompare={onCompare} />);
    expect(boxes()).toHaveLength(3);
    fireEvent.click(compareBtn());
    expect(onCompare).not.toHaveBeenCalled();
  });

  it("shows running, failed and cancelled rows with their status", () => {
    renderEval(<RecentRunsTable runs={runs} onCompare={vi.fn()} />);
    expect(screen.getByText("Running 2/8")).toBeInTheDocument();
    expect(screen.getByText(/failed/)).toHaveAttribute("title", "boom");
    expect(screen.getByText(/cancelled/)).toBeInTheDocument();
  });

  it("cancels a running run after the confirmation", async () => {
    const calls = stubFetch({ [`POST /eval-runs/${id(4)}/cancel`]: () => evalRun({ id: id(4), status: "cancelled" }) });
    renderEval(<RecentRunsTable runs={runs} onCompare={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel run" }));
    const dialog = screen.getByRole("dialog", { name: "Cancel this run?" });
    expect(calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel run" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === `/eval-runs/${id(4)}/cancel`)).toBe(true));
  });
});
