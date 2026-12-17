/**
 * useBriefJump — the press on a file of the brief (AC-45, AC-53), the way back (AC-54, EC-11).
 * next/navigation is mocked; the toast bridge is spied.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../messages/en/prReview.json";

const m = vi.hoisted(() => ({ push: vi.fn(), warning: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, replace: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({ notify: { warning: m.warning } }));

import { useBriefJump } from "./useBriefJump";

const FILES = [{ path: "src/a b.ts" }, { path: "src/config.ts" }];

const setup = (tab = "overview") =>
  renderHook(({ tab }: { tab: string }) => useBriefJump({ files: FILES, repoId: "r1", number: "12", tab }), {
    initialProps: { tab },
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="en" messages={{ prReview }}>
        {children}
      </NextIntlClientProvider>
    ),
  });

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = "";
});

describe("useBriefJump", () => {
  it("a file of the diff: pushes the address without scrolling and keeps the return state (AC-53)", () => {
    const { result } = setup();
    act(() => result.current.setOpenRisk(1));
    act(() => result.current.open({ path: "src/a b.ts", line: 61, key: "risk-1-file-0" }));
    expect(m.push).toHaveBeenCalledWith("/repos/r1/pulls/12?tab=diff&file=src%2Fa%20b.ts&line=61", { scroll: false });
    expect(result.current.returnState).toMatchObject({ openRisk: 1, key: "risk-1-file-0" });
    expect(m.warning).not.toHaveBeenCalled();
  });

  it("a file that is not in the diff: a warning, no navigation, nothing kept (AC-45)", () => {
    const { result } = setup();
    act(() => result.current.open({ path: "src/gone.ts", line: null, key: "focus-0" }));
    expect(m.warning).toHaveBeenCalledWith("File not in this PR's diff");
    expect(m.push).not.toHaveBeenCalled();
    expect(result.current.returnState).toBeNull();
  });

  it("Back: restores the risk, scrolls, focuses the pressed control, then forgets (AC-54)", async () => {
    document.body.innerHTML = `<button data-brief-key="focus-3">x</button>`;
    const control = document.querySelector("button") as HTMLButtonElement;
    Object.defineProperty(window, "scrollY", { value: 640, configurable: true });
    const { result, rerender } = setup();
    act(() => result.current.setOpenRisk(2));
    act(() => result.current.open({ path: "src/config.ts", line: 12, key: "focus-3" }));
    rerender({ tab: "diff" });
    act(() => result.current.setOpenRisk(null));
    rerender({ tab: "overview" });
    await waitFor(() => expect(result.current.returnState).toBeNull());
    expect(result.current.openRisk).toBe(2);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 640 });
    expect(control).toHaveFocus();
  });

  it("Back: restores the scrollTop of the scrolling container, not the window (AC-54)", async () => {
    document.body.innerHTML = `<main style="overflow-y:auto"><button data-brief-key="focus-3">x</button></main>`;
    const box = document.querySelector("main") as HTMLElement;
    const control = document.querySelector("button") as HTMLButtonElement;
    box.scrollTop = 420;
    const { result, rerender } = setup();
    act(() => result.current.open({ path: "src/config.ts", line: 12, key: "focus-3" }));
    expect(result.current.returnState?.scrollY).toBe(420);
    rerender({ tab: "diff" });
    box.scrollTop = 1500;
    rerender({ tab: "overview" });
    await waitFor(() => expect(result.current.returnState).toBeNull());
    expect(box.scrollTop).toBe(420);
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(control).toHaveFocus();
  });

  it("does not restore before the tab was left, and pressing the same item again jumps again (EC-11)", async () => {
    document.body.innerHTML = `<button data-brief-key="focus-0">x</button>`;
    const { result, rerender } = setup();
    act(() => result.current.open({ path: "src/config.ts", line: 12, key: "focus-0" }));
    expect(result.current.returnState).not.toBeNull();
    expect(window.scrollTo).not.toHaveBeenCalled();
    rerender({ tab: "diff" });
    rerender({ tab: "overview" });
    await waitFor(() => expect(result.current.returnState).toBeNull());
    act(() => result.current.open({ path: "src/config.ts", line: 12, key: "focus-0" }));
    expect(m.push).toHaveBeenCalledTimes(2);
  });

  it("a tab change by the user forgets the way back", () => {
    const { result, rerender } = setup();
    act(() => result.current.open({ path: "src/config.ts", line: null, key: "focus-0" }));
    rerender({ tab: "diff" });
    act(() => result.current.discard());
    rerender({ tab: "overview" });
    expect(result.current.returnState).toBeNull();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});
