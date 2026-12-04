---
trigger: always_on
---
<!-- Template generated from the token-rules plugin (rules/source.en.md and models.json). -->

# Working rules for AI agents

> Rule file for Antigravity only. The shared sections match AGENTS.md (same source in the token-rules plugin); no hand copying between the two files. Answer the user in the language they write in.

## Model per tier in Antigravity

| Tier | Use for | Pick in the Model Picker |
|---|---|---|
| Light | Find code, read logs, run tests, triage | Gemini Hydrogen |
| Standard | Code + tests from a brief, docs | Orchestrator or Claude Sonnet |
| Deep | Plan, architecture, hard debugging, pre-merge review | Gemini Carbon or Claude Opus |
| Top | Only when the Deep tier is stuck; tell the user first | Gemini Neon with High or Extra thinking |

Checked 2026-12-04: pick the newest version of that family in the model picker. Default chat model: Standard tier.

## Automatic model selection (routing)

For every request, classify it yourself and give it to the right role. Do not ask the user which model to use.

| Task | Role | Tier, effort |
|---|---|---|
| Find code, read logs, run tests, triage | code-finder | Light; often wrong → Standard |
| Plan, architecture, analysis, unclear bug, task > 3 files | architect | Deep |
| Code + tests from a brief, known bug, docs | implementer | Standard, medium (hard: high); large refactor: Deep |
| Review, pre-merge, security audit | reviewer | Deep, high; small diff: Standard, medium; audit: xhigh |
| Short questions, 1–2 line edits | yourself | current |
| Deep tier is stuck | architect, reviewer | Top; tell the user first |

Large task: code-finder → architect → **wait for user approval** → implementer → reviewer. Agent running for hours: Deep.

- When delegating to a subagent, start your reply with `→ [role · model · effort]: reason` (unknown: `?`); otherwise omit it.
- Brief: goal · file scope (file:line) · constraints · done condition. Subagents see no history.
- Unsure: if a mistake shows at once (there are tests), start low and move up; if it shows late (plan, review), start high.

## Parallel work

- Run in parallel only independent work (no shared files, API contract agreed), one worktree per stream, at most ~3.

## Sessions and lanes (large tasks)

- Large task: the lead session only coordinates, by phase and lane; the next lane opens when the previous one passes build/test.

## When a model's quota runs out

- Claude Code: all models share one limit; move down one tier.
- Codex, Cursor, Antigravity: try another model of the same tier first, then move down a tier.
- Whole tool exhausted: switch tools and leave a short handoff.
- When the model has to change, write `→ Please switch to [model]: reason` at the start of your reply and wait for the user to switch.

## Reporting

- When done, report: what changed (file:line) · tests and results · what is unfinished.

## Commands and token saving

- Read build/test/lint commands from package.json, pyproject, *.csproj, Makefile…; do not guess.
- Keep output short, read in sections, do not re-read; do not install rarely used skills/MCP servers.

## Antigravity only

- Subagents in the project's `.agents/agents/` or the user-level `~/.gemini/config/agents/` (installed with the prompt in section 3 of the template set): `code-finder` (model: flash), `architect` + `reviewer` (model: inherit).
  `architect` + `reviewer` use `model: inherit` (they run on the model selected in the picker): the `pro` tier actually resolves to
  `gemini-3.8-flash-tiered`, and naming a model explicitly makes Antigravity ignore the whole subagent (tested 2026-11-06).
- Work that needs a Deep-tier model (multi-file architecture plan, pre-merge review, audit, hard bug): before starting, let the user
  pick one of two ways:
  1. **Change the picker:** write `→ Please switch the picker to Gemini Carbon (or Claude Opus): reason`, wait, then delegate to
     `architect`/`reviewer`. When done, **always** remind: `→ Switch the picker back to a Standard-tier model`.
  2. **Move to Claude Code** (with the token-rules plugin, `token-rules:architect`/`reviewer` already run at the Deep tier): write a
     short handoff in a code block for the user to paste (goal, files/folders involved, findings so far, work to do,
     done condition), then stop.
- Write `→ [architect / reviewer / code-finder]` only when you really called `invoke_subagent`. If the subagent is not in the
  list or the call fails, write `→ doing it myself (could not call [name])` so the user knows which model is working.
  There is no separate `implementer`: the main agent writes the code.
  The docs say custom subagents run in the App and CLI; the IDE may not support them. If you cannot call a subagent and need
  a different tier from the current model, write `→ Please switch to [model]: reason` and wait for the user to switch.
- Use workflows for repeated processes: `/plan`, `/implement`, `/review` (in `.agents/workflows/`).
