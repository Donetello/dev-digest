/* overview.ts — the small parser of the overview text of the model (A-15), shared by the page and the
   Markdown document. It knows paragraphs (an empty line), **bold** and `inline code`; everything else,
   links, images, HTML, headings, an unclosed ** or backtick, stays literal text. */

export type OverviewSegment = { kind: "text" | "bold" | "code"; text: string };

/** A paragraph is a list of segments. */
export type OverviewParagraph = OverviewSegment[];

/** An empty line, with or without spaces, ends a paragraph. */
const PARAGRAPH_BREAK = /\r?\n[ \t]*\r?\n/;
const LINE_BREAKS = /[\r\n]+/g;

function push(out: OverviewSegment[], kind: OverviewSegment["kind"], text: string): void {
  if (text === "") return;
  const last = out[out.length - 1];
  if (kind === "text" && last?.kind === "text") last.text += text;
  else out.push({ kind, text });
}

/** The length of the run of backticks that starts at `from`. */
function tickRun(s: string, from: number): number {
  let n = 0;
  while (s[from + n] === "`") n++;
  return n;
}

/** Index of the next run of exactly `n` backticks at or after `from`, or -1. */
function closingRun(s: string, n: number, from: number): number {
  let i = from;
  while (i < s.length) {
    if (s[i] !== "`") {
      i++;
      continue;
    }
    const run = tickRun(s, i);
    if (run === n) return i;
    i += run;
  }
  return -1;
}

function parseParagraph(source: string): OverviewParagraph {
  const s = source.replace(LINE_BREAKS, " ").trim();
  const out: OverviewSegment[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s.charAt(i);
    if (ch === "`") {
      const n = tickRun(s, i);
      const close = closingRun(s, n, i + n);
      if (close > i + n) {
        let code = s.slice(i + n, close);
        if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim() !== "") code = code.slice(1, -1);
        push(out, "code", code);
        i = close + n;
        continue;
      }
      push(out, "text", s.slice(i, i + n));
      i += n;
      continue;
    }
    if (ch === "*" && s[i + 1] === "*") {
      const close = s.indexOf("**", i + 2);
      const inner = close > i + 2 ? s.slice(i + 2, close) : "";
      if (inner.trim() !== "") {
        push(out, "bold", inner);
        i = close + 2;
        continue;
      }
    }
    push(out, "text", ch);
    i++;
  }
  return out;
}

/** The overview as paragraphs of segments; blank paragraphs are dropped. */
export function parseOverview(text: string): OverviewParagraph[] {
  return text
    .split(PARAGRAPH_BREAK)
    .map(parseParagraph)
    .filter((p) => p.length > 0);
}
