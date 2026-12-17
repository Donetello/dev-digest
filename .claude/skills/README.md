# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Where backend code lives (`server/`, `reviewer-core/`): domain / application / infrastructure / presentation files of a module, inward-only imports, ports and the composition root; checked by `node .claude/skills/onion-architecture/scripts/check-layers.mjs` (new violations fail, old ones frozen in `known-violations.json`; sources in its [references](onion-architecture/references/sources.md)) |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [frontend-ui-architecture](frontend-ui-architecture/SKILL.md) | Frontend | Where React / Next.js code lives and how to split it: placement by scope, import direction, component and logic boundaries, server/client and data-access boundaries (v1.0.0; sources in its [README](frontend-ui-architecture/README.md)) |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [ux-states-a11y](ux-states-a11y/SKILL.md) | Frontend | Requirements for a screen before it is built: which states it needs, accessibility with numbers (WCAG 2.2 A/AA), what the DevDigest UI kit already does and where it falls short. Read by the `spec-creator` agent; not a review skill |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [pr-self-review](pr-self-review/SKILL.md) | Shared | Manual-only (`/pr-self-review`), read-only review of all local changes before a PR: routes changed files to the matching skills above via [routing.json](pr-self-review/routing.json), one confirmed critical = `BLOCKED`; enforced by `.claude/hooks/pr-review-gate.mjs` |
| [implement](implement/SKILL.md) | Shared | `/implement <plan.md>`: the main session's procedure for an approved Implementation Plan - implementer passes, one check run, parallel reviews, up to three fix rounds with re-review. Not a review skill |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Records dead ends, recurring errors, quirks and open questions into the module's `INSIGHTS.md` |
| [workflow-retro](workflow-retro/SKILL.md) | Shared | Manual-only (`/workflow-retro`, `/workflow-retro deep [<session-id> ...]`): looks back at how the work went - agents, skills, hand-overs, wasted steps, cost - and proposes changes; report in the chat plus an entry in [docs/retro/ledger.md](../../docs/retro/ledger.md). Changes nothing else without the owner's yes. Not a review skill |

## What Are Skills?

Skills are modular packages that extend the AI agent with specialized knowledge and workflows. Unlike rules (always applied) or agents (invoked for specific tasks), skills are loaded on-demand when the agent determines they're relevant.

### Skills vs Rules vs Commands vs Agents

| Type | Scope | Loaded | Purpose |
|------|-------|--------|---------|
| **Rules** (`.mdc`) | Project conventions | Always or by file pattern | Persistent guardrails |
| **Commands** (`.md`) | User actions | On `/command` invocation | Slash commands |
| **Skills** (`.md`) | Domain knowledge | On-demand by agent | Specialized knowledge |
| **Agents** (`.md`) | Workflows | Via Task tool | Subagent orchestration |

## Creating New Skills

Each skill has:

- `SKILL.md` — Main skill file with rules and conventions (required)
- `examples.md` — Code examples showing good/bad patterns (recommended)
- `references.md` — Sources and rationale (optional)
