import { describe, it, expect } from "vitest";
import shell from "../../../messages/en/shell.json";
import { NAV, resolveHref } from "@devdigest/ui";
import { activeKeyFor, isActiveNavHref, syncedLabelFor } from "./helpers";
import type { Repo } from "../../lib/types";

const t = (key: "repo.synced" | "repo.notSynced", v?: { ago: string }) =>
  key === "repo.synced" ? shell.repo.synced.replace("{ago}", v!.ago) : shell.repo.notSynced;
const tAgo = (_k: "time.ago", v: { age: string }) => `${v.age} ago`;
const repo = (last_polled_at: string | null) => ({ last_polled_at }) as Repo;

describe("syncedLabelFor", () => {
  it("formats last_polled_at as 'synced 2m ago'", () => {
    const iso = new Date(Date.now() - 2 * 60_000).toISOString();
    expect(syncedLabelFor(repo(iso), t, tAgo)).toBe("synced 2m ago");
  });
  it("says 'not synced' when never polled", () => {
    expect(syncedLabelFor(repo(null), t, tAgo)).toBe("not synced");
  });
});

describe("activeKeyFor", () => {
  it("groups the nav as in the design: WORKSPACE (Pull Requests), SKILLS LAB (Skills, Agents, Conventions)", () => {
    expect(NAV.map((g) => [g.section, g.items.map((i) => i.key)])).toEqual([
      ["WORKSPACE", ["pulls", "onboarding-tour", "context"]],
      ["SKILLS LAB", ["skills", "agents", "conventions", "eval"]],
      ["GLOBAL", ["multi-agent", "agent-performance", "ci-runs"]],
    ]);
  });

  it("marks only Multi-Agent Review on Configure run and on the results page (AC-76)", () => {
    for (const pathname of ["/repos/r1/multi-agent/new", "/repos/r1/multi-agent/x"]) {
      const current = NAV.flatMap((g) => g.items).filter((i) =>
        isActiveNavHref(resolveHref(i.href, "r1"), pathname, "r1"),
      );
      expect(current.map((i) => i.key)).toEqual(["multi-agent"]);
    }
  });

  it("highlights the regrouped nav items", () => {
    expect(activeKeyFor("/repos/r1/pulls")).toBe("pulls");
    expect(activeKeyFor("/skills")).toBe("skills");
    expect(activeKeyFor("/agents")).toBe("agents");
    expect(activeKeyFor("/agent-performance")).toBe("agent-performance");
    expect(activeKeyFor("/repos/r1/conventions")).toBe("conventions");
    expect(activeKeyFor("/repos/r1/context")).toBe("context");
  });

  it("marks the Onboarding Tour page, and not the onboarding wizard (AC-2)", () => {
    expect(activeKeyFor("/repos/r1/onboarding-tour")).toBe("onboarding-tour");
    expect(activeKeyFor("/onboarding")).toBe("");
  });
});
