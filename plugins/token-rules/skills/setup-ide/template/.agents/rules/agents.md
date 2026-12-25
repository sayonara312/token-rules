---
trigger: always_on
---
<!-- Template generated from the token-rules plugin (rules/source.en.md and models.json). -->

# Working rules for AI agents

> Rule file for Antigravity only. The shared rules are in AGENTS.md. Answer the user in the language they write in.

## Model per tier in Antigravity

| Tier | Use for | Pick in the Model Picker |
|---|---|---|
| Light | Find code, read logs, run tests, triage | Gemini Hydrogen |
| Standard | Code + tests from a brief, docs | Orchestrator or Claude Sonnet |
| Deep | Plan, architecture, hard debugging, pre-merge review | Gemini Carbon or Claude Opus |
| Top | Only when the Deep tier is stuck; tell the user first | Gemini Neon with High or Extra thinking |

Checked 2026-12-04: pick the newest version of that family in the model picker. Default chat model: Standard tier.

> Routing, parallel work, sessions/lanes, quota fallback, reporting, and token-saving rules live in `AGENTS.md` (single source of truth). This file keeps only Antigravity-specific model mapping and workflow notes.
- When the model has to change, write `→ Please switch to [model]: reason` at the start of your reply and wait for the user to switch.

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
