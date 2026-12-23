import { describe, it, expect } from "vitest";
import shell from "../../../messages/en/shell.json";
import { NAV } from "@devdigest/ui";
import { activeKeyFor, syncedLabelFor } from "./helpers";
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
      ["GLOBAL", ["ci-runs"]],
    ]);
  });

  it("highlights the regrouped nav items", () => {
    expect(activeKeyFor("/repos/r1/pulls")).toBe("pulls");
    expect(activeKeyFor("/skills")).toBe("skills");
    expect(activeKeyFor("/agents")).toBe("agents");
    expect(activeKeyFor("/repos/r1/conventions")).toBe("conventions");
    expect(activeKeyFor("/repos/r1/context")).toBe("context");
  });

  it("marks the Onboarding Tour page, and not the onboarding wizard (AC-2)", () => {
    expect(activeKeyFor("/repos/r1/onboarding-tour")).toBe("onboarding-tour");
    expect(activeKeyFor("/onboarding")).toBe("");
  });
});
