/* Pure helpers of the Project Context screens (page, Context tabs, preview). */
import type { AttachedDocument, ContextDocument, ContextSource } from "@devdigest/shared";

/** The soft cap above which a total is flagged (ui.md section 2). */
export const TOKEN_SOFT_CAP = 4000;

/** "—" without a number, as is below 1,000, then `1.2K` / `4K`. */
export function formatTokens(tokens: number | null | undefined): string {
  if (tokens == null) return "—";
  if (tokens < 1000) return String(tokens);
  return `${(tokens / 1000).toFixed(1).replace(/\.0$/, "")}K`;
}

export function fileNameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The folder with its trailing slash (`specs/`, `docs/api/`); empty at the root. */
export function folderOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i + 1);
}

/** The catalogue folder a path lives in; folder names are case-sensitive. */
export function sourceOf(path: string): ContextSource | null {
  const top = path.split("/")[0];
  return top === "specs" || top === "docs" || top === "insights" ? top : null;
}

/** Items whose path contains the query (case-insensitive); an empty query keeps all. */
export function filterByPath<T extends { path: string }>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((i) => i.path.toLowerCase().includes(q));
}

/** One row of a Context tab. */
export interface ContextRow {
  path: string;
  attached: boolean;
  state: AttachedDocument["state"];
  tokens: number | null;
}

/** Attached documents first in prompt order (also those gone from the list), then the others in list order. */
export function toRows(list: readonly ContextDocument[], attached: readonly AttachedDocument[]): ContextRow[] {
  const own = new Set(attached.map((a) => a.path));
  return [
    ...attached.map((a) => ({ path: a.path, attached: true, state: a.state, tokens: a.tokens })),
    ...list
      .filter((d) => !own.has(d.path))
      .map((d) => ({ path: d.path, attached: false, state: d.state, tokens: d.tokens })),
  ];
}
