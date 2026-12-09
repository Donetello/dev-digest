import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { SKILLS, detailOf } from "@/test/skills-fixtures";

const m = vi.hoisted(() => ({ restore: vi.fn(), versionBody: "", versionError: false, refetchVersion: vi.fn() }));

vi.mock("@/lib/hooks/skills", () => ({
  useSkillVersions: () => ({
    data: [
      { version: 3, note: "Tightened scope rule; cap at 5 high-signal findings", created_at: "2026-05-30T10:00:00.000Z", is_current: true },
      { version: 2, note: null, created_at: "2026-05-09T10:00:00.000Z", is_current: false },
      { version: 1, note: "Initial rubric", created_at: "2026-03-02T10:00:00.000Z", is_current: false },
    ],
    isLoading: false,
    isError: false,
  }),
  useSkillVersion: (_id: string, v: number | null) =>
    m.versionError
      ? { data: undefined, isError: true, refetch: m.refetchVersion }
      : {
          data: v == null ? undefined : { version: v, note: null, created_at: "2026-05-09T10:00:00.000Z", is_current: false, body: m.versionBody },
          isError: false,
        },
  useRestoreSkillVersion: () => ({ mutate: m.restore, isPending: false }),
}));

import { VersionsTab } from "./VersionsTab";

const SKILL = { ...detailOf(SKILLS[0]!), version: 3, body: "# Rubric\n## Tests\n- new" };

beforeEach(() => {
  m.restore.mockReset();
  m.refetchVersion.mockReset();
  m.versionBody = "# Rubric\n- old";
  m.versionError = false;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const rowsOf = () => within(screen.getByRole("list", { name: "Version history" })).getAllByRole("listitem");

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <VersionsTab skill={SKILL} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("VersionsTab", () => {
  it("lists versions newest first; only older ones have Diff and Restore", () => {
    renderTab();
    expect(screen.getByText("3 versions")).toBeInTheDocument();
    const rows = rowsOf();
    expect(rows.map((r) => within(r).getByText(/^v\d+$/).textContent)).toEqual(["v3", "v2", "v1"]);
    expect(rows[0]).toHaveTextContent("2026-05-30");
    expect(rows[1]).toHaveTextContent("No note");
    expect(within(rows[0]!).getByText("Current")).toBeInTheDocument();
    expect(within(rows[0]!).queryByRole("button", { name: /Diff|Restore/ })).toBeNull();
  });

  it("Restore asks first, then restores that version", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderTab();
    fireEvent.click(within(rowsOf()[1]!).getByRole("button", { name: /Restore/ }));
    expect(confirm).toHaveBeenCalledWith("Restore v2? This adds a new version with its body.");
    expect(m.restore).toHaveBeenCalledWith({ id: "s1", version: 2 }, expect.any(Object));
  });

  it("Restore does nothing when not confirmed", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderTab();
    fireEvent.click(within(rowsOf()[2]!).getByRole("button", { name: /Restore/ }));
    expect(m.restore).not.toHaveBeenCalled();
  });

  it("Diff opens a modal with added and removed lines against the current body", () => {
    renderTab();
    fireEvent.click(within(rowsOf()[1]!).getByRole("button", { name: /Diff/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("v2 → current (v3)")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("insertion").map((l) => l.textContent)).toEqual(["+ ## Tests", "+ - new"]);
    expect(within(dialog).getAllByRole("deletion").map((l) => l.textContent)).toEqual(["- - old"]);
  });

  it("a Diff whose version fails to load says so and offers a retry", () => {
    m.versionError = true;
    renderTab();
    fireEvent.click(within(rowsOf()[1]!).getByRole("button", { name: /Diff/ }));
    expect(screen.getByText(messages.versions.diffLoadError)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(m.refetchVersion).toHaveBeenCalled();
  });
});
