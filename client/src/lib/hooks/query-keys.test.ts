import { describe, it, expect } from "vitest";
import { queryKeys } from "./query-keys";

// The values are the cache identity: these literals are what the hooks used
// before the factory existed, so a change here is a behaviour change.
describe("queryKeys", () => {
  it("keeps the exact key values the hooks have always used", () => {
    expect(queryKeys.settings()).toEqual(["settings"]);
    expect(queryKeys.secretsStatus()).toEqual(["secrets-status"]);
    expect(queryKeys.repos()).toEqual(["repos"]);
    expect(queryKeys.pulls("r1")).toEqual(["pulls", "r1"]);
    expect(queryKeys.pull("p1")).toEqual(["pull", "p1"]);
    expect(queryKeys.pull(7)).toEqual(["pull", 7]);
    expect(queryKeys.contextDocuments("r1")).toEqual(["context-documents", "r1"]);
    expect(queryKeys.contextDocument("r1", "specs/a.md")).toEqual(["context-document", "r1", "specs/a.md"]);
    expect(queryKeys.attachedContext("agent", "a1", "r1")).toEqual(["attached-context", "agent", "a1", "r1"]);
    expect(queryKeys.agents()).toEqual(["agents"]);
    expect(queryKeys.agent("a1")).toEqual(["agent", "a1"]);
    expect(queryKeys.agentAll()).toEqual(["agent"]);
    expect(queryKeys.agentSkillsAll()).toEqual(["agent-skills"]);
    expect(queryKeys.skillAll()).toEqual(["skill"]);
    expect(queryKeys.providerModels("openai")).toEqual(["provider-models", "openai"]);
    expect(queryKeys.prActiveRuns("p1")).toEqual(["pr-active-runs", "p1"]);
    expect(queryKeys.prRuns("p1")).toEqual(["pr-runs", "p1"]);
    expect(queryKeys.reviews("p1")).toEqual(["reviews", "p1"]);
    expect(queryKeys.prComments("p1")).toEqual(["pr-comments", "p1"]);
    expect(queryKeys.prSmartDiff("p1")).toEqual(["pr-smart-diff", "p1"]);
    expect(queryKeys.prBlast("p1")).toEqual(["pr-blast", "p1"]);
    expect(queryKeys.runTrace("run1")).toEqual(["run-trace", "run1"]);
    expect(queryKeys.repoIntelState("r1")).toEqual(["repo-intel-state", "r1"]);
  });

  it("keeps a missing id in the key instead of dropping it", () => {
    expect(queryKeys.pulls(null)).toEqual(["pulls", null]);
    expect(queryKeys.agent(undefined)).toEqual(["agent", undefined]);
  });

  it("uses a prefix of the per-provider key to invalidate every provider's models", () => {
    const all = queryKeys.providerModelsAll();
    expect(queryKeys.providerModels("anthropic").slice(0, all.length)).toEqual([...all]);
  });
});
