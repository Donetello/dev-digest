import { describe, it, expect } from "vitest";
import { checkImportFile, freeSkillName, resolveTab } from "./helpers";
import { SKILL_TABS } from "./constants";

describe("resolveTab", () => {
  it("accepts context, which stands right after config", () => {
    expect(resolveTab("context")).toBe("context");
    expect(resolveTab("nope")).toBe("config");
    expect(SKILL_TABS.indexOf("context")).toBe(SKILL_TABS.indexOf("config") + 1);
  });
});

describe("freeSkillName", () => {
  it("returns the name when it is free", () => {
    expect(freeSkillName("edge-cases", new Set())).toBe("edge-cases");
  });

  it("picks the first free numeric suffix", () => {
    expect(freeSkillName("edge-cases", new Set(["edge-cases", "edge-cases-2"]))).toBe("edge-cases-3");
  });

  it("cuts the base so the result stays within 64 characters", () => {
    const name = "a".repeat(64);
    const out = freeSkillName(name, new Set([name]));
    expect(out.length).toBeLessThanOrEqual(64);
    expect(out).toBe(`${"a".repeat(62)}-2`);
  });

  it("does not leave a double dash after cutting", () => {
    const name = `${"a".repeat(61)}-bb`;
    const out = freeSkillName(name, new Set([name]));
    expect(out.length).toBeLessThanOrEqual(64);
    expect(out).not.toContain("--");
  });
});

describe("checkImportFile", () => {
  it("accepts .md and .zip case-insensitively", () => {
    expect(checkImportFile({ name: "A.ZIP", size: 10 })).toBeNull();
    expect(checkImportFile({ name: "skill.md", size: 10 })).toBeNull();
  });

  it("rejects other extensions", () => {
    expect(checkImportFile({ name: "notes.txt", size: 10 })).toBe("unsupported_type");
  });

  it("rejects empty and oversized files", () => {
    expect(checkImportFile({ name: "a.md", size: 0 })).toBe("empty");
    expect(checkImportFile({ name: "a.md", size: 1_048_576 })).toBeNull();
    expect(checkImportFile({ name: "a.md", size: 1_048_577 })).toBe("too_large");
  });

  it("checks the type before size", () => {
    expect(checkImportFile({ name: "a.txt", size: 0 })).toBe("unsupported_type");
  });
});
