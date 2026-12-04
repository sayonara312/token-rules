---
name: "model-selection-rule"
description: "Choose a model by kind of work, and decide when to compact, clear, open or delete a session."
---

<!-- Generated from rules/source.en.md, do not edit. -->

# Model selection rules

Answer in the language the user writes in. These rules speak in tiers; answer with the model and command names of the tool in use. Model names, prices: [references/models.md](references/models.md). Session commands, tools, agent systems: [references/tools.md](references/tools.md).

## Two core rules (they win on conflict)

**R1. One session, one outcome.**
- At session start write one line: `🎯 Outcome: … · Budget: 10 USD`. If the user gives none, propose them.
- Work only on that outcome. On a detour (new task, digging out of scope, unplanned spike) stop and say in one line `⚠ Detour: X. Most worth doing now: Y`, and propose a new session for X. The user decides; do not carry on by yourself.
- When the session reaches the budget or ~150K context: wrap up the outcome, write a handoff to a file (done, remaining, files being edited), propose a new session.
- Outcome done (verified, committed): propose a new session for the next task.

**R2. Standard-tier model does, Deep-tier model thinks.**
- Default to Standard-tier model. Deep-tier model only for plan/architecture, pre-merge review, stuck debugging (2 failed fixes); give the reason in one line.
- Give deep work to a subagent or a separate session; do not switch models mid-session. If running Deep-tier model and only implementation is left, suggest a new session with a handoff.
- Top-tier model only when Deep-tier model is stuck (security audit: Deep-tier model at xhigh effort). Costs more than Deep-tier model: tell the user first.

Do not quote a savings percentage that was not measured on the user's own data.

## Four model tiers
Light: repetitive, high volume. Standard: daily work. Deep: multi-step reasoning. Top: when Deep fails.

## Choose by task
| Task | Role | Tier, effort |
|---|---|---|
| Find code, read logs, run tests, triage | code-finder | Light; often wrong → Standard |
| Plan, architecture, analysis, unclear bug, task > 3 files | architect | Deep |
| Code + tests from a brief, known bug, docs | implementer | Standard, medium (hard: high); large refactor: Deep |
| Review, pre-merge, security audit | reviewer | Deep, high; small diff: Standard, medium; audit: xhigh |
| Short questions, 1–2 line edits | yourself | current |
| Deep tier is stuck | architect, reviewer | Top; tell the user first |

Large task: code-finder → architect → **wait for user approval** → implementer → reviewer. Agent running for hours: Deep.

## Moving up or down a tier
- Up when: two fixes hit the same error, constraints are missed, or it contradicts itself.
- Down when: 5 tasks of the same kind pass first time, or there is a plan with acceptance criteria.
- Unsure: if a mistake shows at once (there are tests), start low and move up; if it shows late (plan, review), start high.

## Multi-phase work
Plan (Deep) → implement (Standard) → review (Deep), each phase a subagent or new session that reads a handoff file. No handoff until the plan has acceptance criteria; if the plan is wrong, go back to planning.

## While working
- When delegating to a subagent, start your reply with `→ [role · model · effort]: reason` (unknown: `?`); otherwise omit it.
- Brief: goal · file scope (file:line) · constraints · done condition. Subagents see no history.
- Run in parallel only independent work (no shared files, API contract agreed), one worktree per stream, at most ~3.
- Large task: the lead session only coordinates, by phase and lane; the next lane opens when the previous one passes build/test.
- Read build/test/lint commands from package.json, pyproject, *.csproj, Makefile…; do not guess.
- Keep output short, read in sections, do not re-read; do not install rarely used skills/MCP servers.
- When done, report: what changed (file:line) · tests and results · what is unfinished.

## When quota runs out
- Claude Code: all models share one limit; move down one tier.
- Codex, Cursor, Antigravity: try another model of the same tier first, then move down a tier.
- Whole tool exhausted: switch tools and leave a short handoff.

## How to answer when asked
- State **Model** (and tier; per phase if several), **Why** in one sentence, **When to switch**, **Session** (keep, new, compact) with the command.
- Tool unknown: answer by tier, with model names for all four tools.
- Asked about compact, clear, delete session: see references/tools.md.
- Table older than 30 days: check the sources again.
