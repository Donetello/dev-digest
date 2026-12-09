import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

let repos: { id: string }[] | undefined;
vi.mock("@/lib/hooks", () => ({ useRepos: () => ({ data: repos, isError: false }) }));
vi.mock("./_components/OnboardingWizard", () => ({ OnboardingWizard: () => <div>wizard</div> }));
vi.mock("./_components/AddRepoView", () => ({ AddRepoView: () => <div>add-repo</div> }));

import OnboardingPage from "./page";

afterEach(cleanup);

describe("OnboardingPage", () => {
  it("shows the first-run wizard when there are no repos", () => {
    repos = [];
    render(<OnboardingPage />);
    expect(screen.getByText("wizard")).toBeTruthy();
  });
  it("shows the plain add-repository screen to a user who already has repos", () => {
    repos = [{ id: "r1" }];
    render(<OnboardingPage />);
    expect(screen.getByText("add-repo")).toBeTruthy();
    expect(screen.queryByText("wizard")).toBeNull();
  });
  it("renders nothing while the repo list loads", () => {
    repos = undefined;
    const { container } = render(<OnboardingPage />);
    expect(container.innerHTML).toBe("");
  });
});
