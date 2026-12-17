/* overview — the small parser of the model's overview (A-15, AC-39): paragraphs, bold, inline code; the rest is literal. */
import { describe, it, expect } from "vitest";
import { parseOverview } from "./overview";

const flat = (text: string) => parseOverview(text).map((p) => p.map((s) => `${s.kind}:${s.text}`));

describe("parseOverview", () => {
  it("splits paragraphs at an empty line and joins single line breaks with a space", () => {
    expect(flat("one\ntwo\n\nthree\n  \nfour")).toEqual([["text:one two"], ["text:three"], ["text:four"]]);
  });

  it("knows bold and inline code", () => {
    expect(flat("**app** runs `src/server.ts` now")).toEqual([
      ["bold:app", "text: runs ", "code:src/server.ts", "text: now"],
    ]);
  });

  it("keeps links, images, HTML and headings as literal text", () => {
    for (const raw of ["[x](https://evil.example)", "![i](https://evil.example/a.png)", "<img src=x onerror=y>", "# a"]) {
      expect(flat(raw)).toEqual([[`text:${raw}`]]);
    }
  });

  it("keeps an unclosed ** and an unclosed backtick literal", () => {
    expect(flat("a **b c")).toEqual([["text:a **b c"]]);
    expect(flat("a `b c")).toEqual([["text:a `b c"]]);
    expect(flat("```")).toEqual([["text:```"]]);
  });

  it("does not make bold or code of nothing", () => {
    expect(flat("a **** b `` c")).toEqual([["text:a **** b `` c"]]);
  });

  it("matches a run of backticks with a run of the same length", () => {
    expect(flat("see ``a`b`` ok")).toEqual([["text:see ", "code:a`b", "text: ok"]]);
  });

  it("returns nothing for an empty text", () => {
    expect(parseOverview("")).toEqual([]);
    expect(parseOverview(" \n\n ")).toEqual([]);
  });
});
