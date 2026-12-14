/* tour-markdown.ts — the document "Copy as Markdown" puts on the clipboard (ui.md section 4).
   Every text of the model or the repository goes through rule T (prose), C (code: paths, scopes, names)
   or L (diagram), so that it can add no heading, list item, link, image, HTML, code block or diagram
   line of its own (AC-49). */
import type { OnboardingTour, OnboardingTourState } from "@devdigest/shared";
import { diagramSource } from "./tour-diagram";
import { parseOverview, type OverviewParagraph } from "./overview";
import { tourFactNotices, type Translate } from "./tour-texts";

/** Control characters (C0, C1) and the line and paragraph separators, by Unicode property. */
const CONTROL_RUN = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;

/** Line breaks and control characters become one space. */
function flatten(text: string): string {
  return text.replace(CONTROL_RUN, " ");
}

/** Rule C: between two equal rows of backticks, one longer than the longest row inside. */
export function codeSpan(text: string): string {
  const s = flatten(text);
  let longest = 0;
  for (const run of s.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  const fence = "`".repeat(longest + 1);
  if (s === "") return `${fence} ${fence}`;
  const pad = s.startsWith("`") || s.endsWith("`") ? " " : "";
  return `${fence}${pad}${s}${pad}${fence}`;
}

const ESCAPED = new Set(["\\", "`", "*", "_", "[", "]", "<", ">", "#", "|", "~", "&"]);

function escapeChars(s: string): string {
  let out = "";
  for (const ch of s) out += ESCAPED.has(ch) ? `\\${ch}` : ch;
  return out;
}

/** A run of characters without spaces that is a link, an address or a name with `@`. */
function looksLikeAddress(word: string): boolean {
  return word.includes("://") || word.includes("@") || word.startsWith("www.");
}

/** At the start of a text a `\` also stands before `-`, `+`, `=` and before the `.` or `)` after leading digits. */
function escapeStart(s: string): string {
  if (/^[-+=]/.test(s)) return `\\${s}`;
  return s.replace(/^(\d+)([.)])/, "$1\\$2");
}

/** Rule T for the text of one piece; `start` is true when the piece begins a text or a paragraph. */
function proseSegment(text: string, start: boolean): string {
  const words = flatten(text).split(" ");
  const out = words.map((w) => (looksLikeAddress(w) ? codeSpan(w) : escapeChars(w))).join(" ");
  return start ? escapeStart(out) : out;
}

/** Rule T for a whole text (a title, an explanation, a stack entry). */
export function prose(text: string): string {
  return proseSegment(flatten(text).trim(), true);
}

function paragraph(p: OverviewParagraph): string {
  return p
    .map((seg, i) => {
      if (seg.kind === "code") return codeSpan(seg.text);
      if (seg.kind === "bold") return `**${proseSegment(seg.text.trim(), false)}**`;
      return proseSegment(i === 0 ? seg.text.trimStart() : seg.text, i === 0);
    })
    .join("");
}

/** A fence one backtick longer than any row inside, at least three. */
function fenced(lang: string, lines: string[]): string {
  let longest = 0;
  for (const run of lines.join("\n").match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  const fence = "`".repeat(Math.max(3, longest + 1));
  return [`${fence}${lang}`, ...lines, fence].join("\n");
}

function utcDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? prose(iso) : d.toISOString().slice(0, 10);
}

function architecture(tour: OnboardingTour, t: Translate): string[] {
  const { overview, stack, nodes, edges } = tour.architecture;
  const blocks = [`## ${t("cards.architecture")}`];
  if (overview) for (const p of parseOverview(overview)) blocks.push(paragraph(p));
  if (stack.length > 0) blocks.push(`${t("architecture.stack")} ${stack.map(prose).join(", ")}`);
  const source = diagramSource(nodes, edges);
  if (source) blocks.push(fenced("mermaid", source.split("\n")));
  return blocks;
}

function rows(heading: string, lines: string[], empty: string): string[] {
  return [heading, lines.length > 0 ? lines.join("\n") : empty];
}

function runSteps(tour: OnboardingTour, t: Translate): string[] {
  const heading = `## ${t("cards.run")}`;
  if (tour.run_steps.length === 0) return [heading, t("run.empty")];
  const lines = tour.run_steps.map((s) => {
    const command = flatten(s.command).trim();
    const comment = s.comment === null ? "" : flatten(s.comment).trim();
    return comment ? `${command}  # ${comment}` : command;
  });
  return [heading, fenced("sh", lines), t("run.warning")];
}

function tasks(tour: OnboardingTour, t: Translate): string[] {
  const lines = tour.first_tasks.map((task) => {
    const scope = codeSpan(task.line === null ? task.path : `${task.path}:${task.line}`);
    const label = task.complexity === null ? scope : `${scope}, ${t(`tasks.${task.complexity}`)}`;
    return `- ${prose(task.title)} (${label})`;
  });
  return rows(`## ${t("cards.tasks")}`, lines, t("tasks.empty"));
}

/**
 * The document of the tour on the screen. The notices are those of ui.md section 3 that describe the
 * tour; the failure, the usage line and the state of the clone are not part of it. An empty string
 * when there is no tour.
 */
export function buildTourMarkdown(
  { state, repoFullName }: { state: OnboardingTourState; repoFullName: string },
  t: Translate,
): string {
  const tour = state.tour;
  if (!tour) return "";
  const notices = tourFactNotices(tour, state.outdated, t).map((n) =>
    n.badge ? `> **${n.badge}.** ${n.text}` : `> ${n.text}`,
  );
  const parts = [
    `# ${t("title", { name: codeSpan(repoFullName) })}`,
    t("markdown.origin", { commit: prose(tour.commit.slice(0, 7)), date: utcDay(tour.generated_at) }),
    ...notices,
    ...architecture(tour, t),
    ...rows(
      `## ${t("cards.criticalPaths")}`,
      tour.critical_paths.map((p) => `- ${codeSpan(p.path)} — ${prose(p.why)}`),
      t("criticalPaths.empty"),
    ),
    ...runSteps(tour, t),
    ...rows(
      `## ${t("cards.reading")}`,
      tour.reading_path.map((p, i) => `${i + 1}. ${codeSpan(p.path)} — ${prose(p.why)}`),
      t("reading.empty"),
    ),
    ...tasks(tour, t),
  ];
  return `${parts.join("\n\n")}\n`;
}
