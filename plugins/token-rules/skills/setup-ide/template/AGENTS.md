<!-- Template generated from the token-rules plugin (rules/source.en.md and models.json). -->
# Working rules for AI agents

> Shared base file for every tool (Claude Code, Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity). Edit the shared rules only here; models specific to your account go in each tool's own file. Answer the user in the language they write in.

## Model tiers

| Tier | Claude Code | Codex | Cursor | Antigravity |
| --- | --- | --- | --- | --- |
| Light | Haiku | GPT Luna | Composer or Haiku | Gemini Hydrogen |
| Standard | Sonnet | GPT Sol | Grok or Sonnet | Orchestrator or Claude Sonnet |
| Deep | Opus | GPT Astra | Opus | Gemini Carbon or Claude Opus |
| Top | Fable | GPT Astra with Extra High or Max reasoning | Fable | Gemini Neon with High or Extra thinking |

> Model family names, checked 2026-12-04: pick the newest version in the model picker. Each subagent's real model: in Claude Code the token-rules plugin sets it; other tools set it in their own config files (`.codex/agents/`, `.cursor/agents/`…).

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
- Phases in one lane must be independent; a child session gets a brief and reports back: files changed, verifier, remaining work.

## When a model's quota runs out

- Claude Code: all models share one limit; move down one tier.
- Codex, Cursor, Antigravity: try another model of the same tier first, then move down a tier.
- Whole tool exhausted: switch tools and leave a short handoff.

## Reporting

- When done, report: what changed (file:line) · tests and results · what is unfinished.

## Commands and token saving

- Read build/test/lint commands from package.json, pyproject, *.csproj, Makefile…; do not guess.
- Keep output short, read in sections, do not re-read; do not install rarely used skills/MCP servers.
