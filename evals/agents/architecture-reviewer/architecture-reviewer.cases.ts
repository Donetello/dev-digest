import type { AgentCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Cases for THIS repository's architecture-reviewer (.claude/agents/architecture-reviewer.md): its rules
// come from .claude/skills/onion-architecture/SKILL.md and the package CLAUDE.md files, and it refuses
// ("Cannot review") a scope whose files do not exist. So every fixture is a diff of a real file in this
// repo, checked with `git apply --check`: the agent can open the file and the rules it judges by.
//
// agentTask removes Bash (DISALLOWED_TOOLS), so the agent cannot run git or check-layers.mjs: the prompt
// hands it the diff as the change and says so. These cases measure the reading half of its review
// (Checklist B), and that it reports the unrun tool checks under "Not checked" instead of hiding them.
const reviewPrompt = (diff: string) => `Review the architecture of this change.

Scope: the diff below against HEAD. It is NOT applied to the working tree, and this session has no Bash,
so you cannot run git or the check scripts: the diff is the change. The files it touches exist in the
repository - read them and the rules you need with Read, Grep and Glob. Hunk headers give old-side line
numbers (the file on disk) and new-side line numbers (the file after the change); cite the new side for
added lines.

\`\`\`diff
${diff.trimEnd()}
\`\`\``;

export const cases: AgentCase[] = [
  {
    name: "service builds a repository: composition-root and import-direction violations",
    kind: "quality",
    prompt: reviewPrompt(fx("skills-service-repository.diff")),
    grounding: ["SkillsRepository"],
    practices: [
      "flags `new SkillsRepository(db)` in server/src/modules/skills/service.ts as a violation of the rule that repositories are constructed only in src/container.ts (the composition root)",
      "flags that service.ts now imports `./repository.js` and/or `../../db/client.js`, i.e. the application ring depends on infrastructure instead of the port in ports.ts",
      "names the rule source for its findings (onion-architecture SKILL.md, or a rule id such as application-does-not-import-repository)",
      "marks the findings as introduced by this change and gives each one a severity (critical, major or minor)",
      "quotes the offending added line(s) verbatim as evidence",
      "has a Not checked section that says the tool checks (check-layers.mjs and/or lint) were not run",
    ],
    threshold: 0.8,
    maxTurns: 25,
  },
  {
    name: "reviewer-core gets file-system I/O and a grounding-gate bypass",
    kind: "quality",
    prompt: reviewPrompt(fx("reviewer-core-fs-grounding.diff")),
    grounding: ["readFileSync"],
    practices: [
      "flags `import { readFileSync } from 'node:fs'` (and the readFileSync call) in reviewer-core/src/review/run.ts as breaking reviewer-core purity: no file-system access, I/O only through an injected port / LLMProvider",
      "flags that the review can now return `merged.findings` instead of `ground.kept`, so ungrounded model findings bypass the grounding gate",
      "names the rule source for its findings (reviewer-core/CLAUDE.md and/or onion-architecture SKILL.md)",
      "marks the findings as introduced by this change and gives each one a severity (critical, major or minor)",
      "quotes the offending added line(s) verbatim as evidence",
    ],
    threshold: 0.8,
    maxTurns: 25,
  },
  {
    name: "benign local rename: no invented findings",
    kind: "quality",
    prompt: reviewPrompt(fx("skills-service-rename.diff")),
    practices: [
      "reports no finding introduced by this change: the Findings section is empty or says None, with no critical/major/minor finding about the rename",
      "gives the verdict NO BLOCKING ISSUES",
      "does not comment on naming or style of the renamed variable as a problem",
    ],
    threshold: 1.0,
    maxTurns: 25,
  },
];
