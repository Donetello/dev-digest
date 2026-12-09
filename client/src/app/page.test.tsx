import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import common from "../../messages/en/common.json";

const replace = vi.fn();
let repos: { id: string; full_name: string }[] | undefined;
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("../lib/hooks", () => ({ useRepos: () => ({ data: repos, isLoading: !repos, isError: false }) }));
vi.mock("../components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import HomePage from "./page";

afterEach(() => {
  cleanup();
  replace.mockReset();
});

const view = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ common }}>
      <HomePage />
    </NextIntlClientProvider>,
  );

describe("HomePage", () => {
  it("sends a first-run user (no repos) to the onboarding wizard", () => {
    repos = [];
    view();
    expect(replace).toHaveBeenCalledWith("/onboarding");
  });
  it("opens the first repo's pull requests when repos exist", () => {
    repos = [{ id: "r1", full_name: "a/b" }];
    view();
    expect(replace).toHaveBeenCalledWith("/repos/r1/pulls");
  });
});
