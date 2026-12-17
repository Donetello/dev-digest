import { describe, it, expect } from "vitest";
import type { ContextDocument } from "@devdigest/shared";
import { fileNameOf, filterByPath, folderOf, formatTokens, sourceOf, toRows } from "./helpers";

const doc = (path: string, tokens: number | null = 10, state: ContextDocument["state"] = "ok"): ContextDocument => ({
  path,
  source: "specs",
  state,
  tokens,
  used_by: 0,
});

describe("formatTokens", () => {
  it("writes small numbers as they are and thousands as K", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(1000)).toBe("1K");
    expect(formatTokens(1234)).toBe("1.2K");
    expect(formatTokens(4000)).toBe("4K");
    expect(formatTokens(null)).toBe("—");
  });
});

describe("path helpers", () => {
  it("splits a path into file and folder", () => {
    expect(fileNameOf("docs/api/v1.md")).toBe("v1.md");
    expect(folderOf("docs/api/v1.md")).toBe("docs/api/");
    expect(folderOf("a.md")).toBe("");
  });
  it("knows the three folders, case-sensitively", () => {
    expect(sourceOf("insights/x.md")).toBe("insights");
    expect(sourceOf("Docs/x.md")).toBeNull();
  });
});

describe("filterByPath", () => {
  it("matches any part of the path, ignoring case", () => {
    const items = [doc("specs/Public-API.md"), doc("docs/arch.md")];
    expect(filterByPath(items, " api ")).toEqual([items[0]]);
    expect(filterByPath(items, "")).toEqual(items);
  });
});

describe("toRows", () => {
  it("puts attached first in their order, a missing one included, then the rest in list order", () => {
    const list = [doc("docs/a.md"), doc("specs/b.md", 5), doc("specs/c.md", null, "too_large")];
    const rows = toRows(list, [
      { path: "specs/b.md", state: "ok", tokens: 5 },
      { path: "specs/gone.md", state: "missing", tokens: null },
    ]);
    expect(rows.map((r) => [r.path, r.attached, r.state])).toEqual([
      ["specs/b.md", true, "ok"],
      ["specs/gone.md", true, "missing"],
      ["docs/a.md", false, "ok"],
      ["specs/c.md", false, "too_large"],
    ]);
  });
});
