import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../messages/en/skills.json";
import { PreviewTab } from "./PreviewTab";

afterEach(cleanup);

function renderTab(body: string) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <PreviewTab body={body} />
    </NextIntlClientProvider>,
  );
}

describe("PreviewTab", () => {
  it("renders the body as markdown under the subtitle", () => {
    renderTab("# PR Quality Rubric\n\n## Correctness\n- Does the change do what it claims?\n\n**worth the author's time**");
    expect(screen.getByText(messages.preview.subtitle)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "PR Quality Rubric" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Correctness" })).toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveTextContent("Does the change do what it claims?");
  });

  it("does not render raw HTML from the body", () => {
    const { container } = renderTab('# Title\n\n<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">');
    expect(screen.queryByRole("img")).toBeNull();
    // <script> has no ARIA role, so no RTL query can see it; look at the DOM.
    expect(container.querySelector("script")).toBeNull();
  });
});
