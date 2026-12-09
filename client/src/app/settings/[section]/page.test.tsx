import { describe, it, expect, vi } from "vitest";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("./_components/SettingsView", () => ({ SettingsView: () => null }));

import SettingsPage from "./page";

describe("SettingsPage", () => {
  it("renders for a known section", async () => {
    await expect(SettingsPage({ params: Promise.resolve({ section: "models" }) })).resolves.toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("404s for an unknown section", async () => {
    await expect(SettingsPage({ params: Promise.resolve({ section: "anything" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
});
