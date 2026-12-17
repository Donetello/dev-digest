import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DocumentMarkdown } from "./DocumentMarkdown";

afterEach(cleanup);

describe("DocumentMarkdown", () => {
  it("keeps relative links, anchors and protocol-relative links as text", () => {
    render(<DocumentMarkdown text={"[API](../docs/api.md) [x](#x) [h](//host/x)"} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("API")).toBeInTheDocument();
    expect(screen.getByText("x")).toBeInTheDocument();
    expect(screen.getByText("h")).toBeInTheDocument();
  });

  it("makes https and mailto links, opened safely", () => {
    render(<DocumentMarkdown text={"[a](https://example.com/a) [m](mailto:a@b.co) [j](javascript:alert(1))"} />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["https://example.com/a", "mailto:a@b.co"]);
    expect(links[0]).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("shows an image as text and renders no img", () => {
    const { container } = render(<DocumentMarkdown text={"![diagram](https://evil.example/x.png)"} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("[image: diagram]")).toBeInTheDocument();
  });

  it("wraps a wide table in a scrolling box and does not render raw html", () => {
    const { container } = render(<DocumentMarkdown text={"| a | b |\n|---|---|\n| 1 | 2 |\n\n<script>x</script>"} />);
    expect(container.querySelector(".project-doc-scroll > table")).not.toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });
});
