import { describe, it, expect } from "vitest";
import { filterAgents, resolveAgentTab } from "./helpers";

describe("resolveAgentTab", () => {
  it("keeps a known tab and falls back to config", () => {
    expect(resolveAgentTab("skills")).toBe("skills");
    expect(resolveAgentTab("context")).toBe("context");
    expect(resolveAgentTab("evals")).toBe("evals");
    expect(resolveAgentTab("stats")).toBe("stats");
    expect(resolveAgentTab("nonsense")).toBe("config");
    expect(resolveAgentTab(null)).toBe("config");
  });
});

describe("filterAgents", () => {
  it("matches name or description, ignoring case and spaces", () => {
    const agents = [
      { name: "Security Reviewer", description: "Flags secrets" },
      { name: "Mentor", description: "Gentle review" },
    ];
    expect(filterAgents(agents, "  SECRET ")).toEqual([agents[0]]);
    expect(filterAgents(agents, "")).toEqual(agents);
    expect(filterAgents(agents, "nothing")).toEqual([]);
  });
});
