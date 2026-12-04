# Rules source of the token-rules plugin

This is the source of truth for the rules. Other languages (`source.<lang>.md`) are translated from this file.
After editing run `node plugins/token-rules/scripts/build.mjs` to regenerate SKILL.md, `references/`, the AGENTS.md
template and the Antigravity rule; a test compares them byte for byte. Text outside the blocks is not used.

- A block opens with `<!-- @name -->` and closes with `<!-- @end -->`.
- `{{>name}}` inserts another block. `{{NAME}}` is filled in by the program. `{{tool.tier}}` is the name of that tool's
  model at that tier (`light`, `standard`, `deep`, `top`), taken from models.json; add `.id` for the lowercase family
  name. `^` capitalises the first letter.
- Do not write model names in this file.
- SKILL.md is at most 5120 bytes and must not contain a dollar sign next to a digit (Claude Code replaces it with a
  skill argument): write "8 USD".
- A translation may leave a block out; that block then comes from this file.

---

## Shared: R1 and R2

<!-- @r1 -->
**R1. One session, one outcome.**
- At session start write one line: `🎯 Outcome: … · Budget: {{BUDGET}}`. If the user gives none, propose them.
- Work only on that outcome. On a detour (new task, digging out of scope, unplanned spike) stop and say in one line `⚠ Detour: X. Most worth doing now: Y`, and propose a new session for X. The user decides; do not carry on by yourself.
- {{TRIGGER}}: wrap up the outcome, write a handoff to a file (done, remaining, files being edited), propose a new session.
- Outcome done (verified, committed): propose a new session for the next task.
<!-- @end -->

<!-- @trigger.claude -->
When the `token-guard` hook reports {{BUDGET}} spent or {{CTX_WARN}} context
<!-- @end -->

<!-- @trigger.generic -->
When the `token-guard` hook reports the budget (only for models with public prices) or {{CTX_WARN}} context
<!-- @end -->

<!-- @trigger.noguard -->
When the session reaches {{BUDGET}} or {{CTX_WARN}} context (your own estimate)
<!-- @end -->

<!-- @trigger.skill -->
When the session reaches the budget or ~{{CTX_WARN}} context
<!-- @end -->

<!-- @r2 -->
**R2. {{^STANDARD}} does, {{DEEP}} thinks.**
- Default to {{STANDARD}}. {{^DEEP}} only for plan/architecture, pre-merge review, stuck debugging (2 failed fixes); give the reason in one line.
- Give deep work to a subagent or a separate session; do not switch models mid-session. If running {{DEEP}} and only implementation is left, suggest a new session with a handoff.
- {{^TOP}} only when {{DEEP}} is stuck (security audit: {{DEEP}} at {{AUDIT_EFFORT}} effort). {{TOP_COST}}: tell the user first.
<!-- @end -->

## Loaded at session start (SessionStart hook)

<!-- @session.rules -->
# Token-saving rules (token-rules plugin)

A project's own rules override these.

{{>r1}}

{{>r2}}
<!-- @end -->

<!-- @session.routing -->
## Delegation (token-rules)
Start your reply with `→ [role · model · effort]: reason`.
Roles: code-finder, architect (also task > 3 files), implementer (also docs), reviewer.
{{>session.agents}} 1–2 line edits: do them yourself.
Brief: goal · file scope (file:line) · constraints · done condition; subagents see no history.
<!-- @end -->

<!-- @session.agents -->
Call `token-rules:<role>` (if the project has an agent of the same name, use it).
<!-- @end -->

<!-- @session.override -->
When delegating, pass these non-default values: {{LIST}}.
<!-- @end -->

<!-- @app.desktop -->
Desktop: child sessions use `{{claude.standard.id}}` to code, `{{claude.light.id}}` when read-only.
<!-- @end -->

<!-- @app.cloud -->
Cloud session: keep the tier the lead session assigned; do not move up to {{claude.deep}} yourself.
<!-- @end -->

<!-- @session.critical -->
Critical profile: code changes go through `token-rules:reviewer` before you report done.
<!-- @end -->

## Shared: SKILL and AGENTS.md template

<!-- @tasks -->
| Task | Role | Tier, effort |
|---|---|---|
| Find code, read logs, run tests, triage | code-finder | Light; often wrong → Standard |
| Plan, architecture, analysis, unclear bug, task > 3 files | architect | Deep |
| Code + tests from a brief, known bug, docs | implementer | Standard, medium (hard: high); large refactor: Deep |
| Review, pre-merge, security audit | reviewer | Deep, high; small diff: Standard, medium; audit: xhigh |
| Short questions, 1–2 line edits | yourself | current |
| Deep tier is stuck | architect, reviewer | Top; tell the user first |

Large task: code-finder → architect → **wait for user approval** → implementer → reviewer. Agent running for hours: Deep.
<!-- @end -->

<!-- @brief -->
- When delegating to a subagent, start your reply with `→ [role · model · effort]: reason` (unknown: `?`); otherwise omit it.
- Brief: goal · file scope (file:line) · constraints · done condition. Subagents see no history.
<!-- @end -->

<!-- @unsure -->
- Unsure: if a mistake shows at once (there are tests), start low and move up; if it shows late (plan, review), start high.
<!-- @end -->

<!-- @parallel -->
- Run in parallel only independent work (no shared files, API contract agreed), one worktree per stream, at most ~3.
<!-- @end -->

<!-- @lanes -->
- Large task: the lead session only coordinates, by phase and lane; the next lane opens when the previous one passes build/test.
<!-- @end -->

<!-- @commands -->
- Read build/test/lint commands from package.json, pyproject, *.csproj, Makefile…; do not guess.
<!-- @end -->

<!-- @thrift -->
- Keep output short, read in sections, do not re-read; do not install rarely used skills/MCP servers.
<!-- @end -->

<!-- @report -->
- When done, report: what changed (file:line) · tests and results · what is unfinished.
<!-- @end -->

<!-- @quota -->
- Claude Code: all models share one limit; move down one tier.
- Codex, Cursor, Antigravity: try another model of the same tier first, then move down a tier.
- Whole tool exhausted: switch tools and leave a short handoff.
<!-- @end -->

## SKILL.md

<!-- @skill -->
---
name: "model-selection-rule"
description: "Choose a model by kind of work, and decide when to compact, clear, open or delete a session."
---

<!-- Generated from rules/source.en.md, do not edit. -->

# Model selection rules

Answer in the language the user writes in. These rules speak in tiers; answer with the model and command names of the tool in use. Model names, prices: [references/models.md](references/models.md). Session commands, tools, agent systems: [references/tools.md](references/tools.md).

## Two core rules (they win on conflict)

{{>r1}}

{{>r2}}

Do not quote a savings percentage that was not measured on the user's own data.

## Four model tiers
Light: repetitive, high volume. Standard: daily work. Deep: multi-step reasoning. Top: when Deep fails.

## Choose by task
{{>tasks}}

## Moving up or down a tier
- Up when: two fixes hit the same error, constraints are missed, or it contradicts itself.
- Down when: 5 tasks of the same kind pass first time, or there is a plan with acceptance criteria.
{{>unsure}}

## Multi-phase work
Plan (Deep) → implement (Standard) → review (Deep), each phase a subagent or new session that reads a handoff file. No handoff until the plan has acceptance criteria; if the plan is wrong, go back to planning.

## While working
{{>brief}}
{{>parallel}}
{{>lanes}}
{{>commands}}
{{>thrift}}
{{>report}}

## When quota runs out
{{>quota}}

## How to answer when asked
- State **Model** (and tier; per phase if several), **Why** in one sentence, **When to switch**, **Session** (keep, new, compact) with the command.
- Tool unknown: answer by tier, with model names for all four tools.
- Asked about compact, clear, delete session: see references/tools.md.
- Table older than 30 days: check the sources again.
<!-- @end -->

## references/models.md

<!-- @ref.models -->
<!-- Generated from rules/source.en.md, models.json and config/routing.json by scripts/build.mjs, do not edit. -->

# Models and prices

## Model of each tier by tool
Checked {{TIERS_DATE}}. The table lists model families, not version numbers: pick the newest version of the family in the model picker.

{{TIER_TABLE}}

When the table no longer matches:
- **A newer version of the same family:** use it; the skill needs no change.
- **A family is gone, or a new one appeared:** pick a model of the same tier for now, say it is a substitute, and suggest updating the skill. Which tier a new family belongs to needs human approval.
- **Table older than 30 days, or the user names a model not in it:** if you can search the web, re-read the sources at the end of this file; state the check date and the differences. If not, say it was not re-checked.
- **Today's date unknown:** state the table's check date.

## Model + effort by kind of work (Claude Code)
Each subagent's default and the keywords that change it (`config/routing.json`; profiles and machine or project settings can override).

{{ROUTING_TABLE}}

## How each tool charges
- **Claude Code:** by subscription plan, or per token with an API key.
- **Codex:** signed in with ChatGPT, usage is counted in credits. {{codex.standard}} costs fewer credits per token than {{codex.deep}}; {{codex.light}} is the cheapest. Higher reasoning effort uses more tokens.
- **Cursor:** Cursor's own models and Auto (individual plans) count against the weekly limit; third-party models are billed at API prices. Each subagent uses its own tokens.
- **Antigravity:** limits depend on the plan, per week and per 5 hours, separately for Gemini models and for Claude/GPT models. See `/usage`.

### Claude model prices (USD / 1M tokens)
Checked {{PRICES_DATE}}. Prices belong to the exact version in the table. If older than 30 days or a newer version exists, check the pricing page before quoting a number.

{{PRICE_TABLE}}

- {{claude.top}}, {{claude.deep}}, {{claude.standard}}: no long-context surcharge.
- Batch API: 50% off both input and output.
- Prompt caching: 5-minute cache write = 1.25x input, 1-hour = 2x input.

### Two price traps
These apply when you pay per token for Claude models.
{{LONG_TRAPS}}
- **Cache hits of {{claude.top}} and {{claude.deep}}:** {{TOP_CACHE}} and {{DEEP_CACHE}}. For an agent with a large cached context the two differ mainly on output ({{TOP_OUTPUT}} against {{DEEP_OUTPUT}}): compare by output volume, not input price.

## Sources
- Claude: https://platform.claude.com/docs/en/about-claude/pricing
- Codex: https://developers.openai.com/codex/models
- Cursor: https://cursor.com/docs/models-and-pricing
- Antigravity: https://antigravity.google/docs/models
<!-- @end -->

<!-- @long.trap -->
- **The {{OVER}} cliff of {{NAME}}:** once a prompt exceeds {{OVER}} tokens (cache reads and writes included) the whole request costs {{RATIO}}x. A router on {{NAME}} must keep the total prompt under {{OVER}}.
<!-- @end -->

<!-- @cell.codex.top -->
GPT {{codex.deep}} with Extra High or Max reasoning
<!-- @end -->

<!-- @suffix.antigravity.top -->
 with High or Extra thinking
<!-- @end -->

## references/tools.md

<!-- @ref.tools -->
<!-- Generated from rules/source.en.md by scripts/build.mjs, do not edit. -->

# Tools and sessions

## Notes per tool
- **Claude Code:** switch models with `/model`.
- **Codex:** switch models with `/model`, reasoning effort with `/model --reasoning=<level>` (Low, Medium, High, Extra High). Max gives the model more time to think. Ultra splits work across parallel subagents; it is not a higher reasoning level.
- **Cursor:** {{cursor.light}} and {{cursor.standard}} are Cursor's own models and count against the weekly limit. Claude models are third-party: available from the Premium plan, hidden by default. Use Auto for Light and Standard work; pick a specific model for Deep work.
- **Antigravity:** {{antigravity.standard}} pairs a planning model (default Gemini {{antigravity.top}}; {{antigravity.deep}} or Claude {{claude.deep}} selectable) with an execution model (default Gemini {{antigravity.light}}; Claude {{claude.standard}} selectable). Switch models with `/model`, effort with `/effort`. Free and Plus plans have only {{antigravity.light}} among the models in the table.

## Changing phase
- **Claude Code:** plan in plan mode, write the plan to a file, open a new session to implement.
- **Codex:** `/plan`, then choose "Yes, clear context and implement". `/review` uses the session model unless `review_model` is set.
- **Cursor:** Plan Mode (Shift+Tab), press "Save to workspace" to keep the plan as a handoff file.
- **Antigravity:** `/plan` creates an Implementation Plan for approval. {{antigravity.standard}} switches between the planning and execution models by itself, so plan → code needs no new session.

## Multi-tier agent systems
1. Light tier classifies intent and picks tools.
2. Standard tier handles ordinary tasks.
3. Deep tier handles reasoning, complex code, review.
4. Top tier only for the hardest cases.

Agents with many tools (for example many MCP servers):
- Every tool definition is in the prompt on every turn. Use tool search or code mode to keep the router's prompt small. If the router is {{claude.light}}, keep the prompt under the price cliff (see models.md).
- Writing code that orchestrates many tools is implementation work: Standard tier.
- Code mode needs an isolated sandbox and makes each write hard to approve. An agent with a few tools does not need it.

## Managing sessions and context
Every turn sends the whole conversation again: the longer the session, the more each turn costs and the easier the model gets distracted.

| Situation | Action | Notes |
|---|---|---|
| Same task, context still useful | Continue | Rebuilding context costs time and tokens |
| The model just took a wrong turn | Rewind to before the failed attempt, prompt again with what you learned | Do not patch on top of the failure |
| Mid-task but full of logs and stale exploration | Compact (summarise) | Lossy; do it at a natural break |
| New, unrelated task | New chat | First write plan, decisions and remaining work to a file |
| Changing phase and model | New chat that reads the handoff file | Do not switch models mid-session, except {{antigravity.standard}} |
| A step with lots of intermediate output where only the conclusion matters | Give it to a subagent | It has its own context and model |
| Large data, only the numbers matter | Write a script, print only the result | Raw data stays out of the context |
| Running in parallel, or trying another approach | Parallel session or fork | — |
| Finished, the result is in a commit or document | Delete the session | Delete at once if a secret was pasted; keep it if it is the only record of a decision |

| Action | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Rewind | `/rewind` or Esc twice | Esc twice with an empty input | `/rewind` | `/rewind` (`/undo`) |
| Compact | `/compact <instructions>` | `/compact` | `/summarize` (`/compress`) | `/compact` |
| New chat | `/clear` | `/new` or `/clear` | `/clear` (`/new`) | `/clear` (`/new`) |
| Fork | `/fork` | `/fork` | `/fork` | `/fork` (`/branch`) |
| Reopen an old session | `/resume` | `/resume` | `/resume` | `/resume` (`/switch`) |
| Subagent definitions | `.claude/agents/` | `.codex/agents/` | `.cursor/agents/` | `.agents/agents/` |

- The commands are those of the CLI; an IDE or app may lack some, so use the matching action in its interface.
- Only Claude Code takes "what to keep" instructions in the compact command. In other tools, have the agent write decisions and remaining work to a file first.
- Subagents: Claude Code and Cursor set `model` in the definition file; Codex sets `model` and `model_reasoning_effort` in TOML. Codex and Cursor use the parent session's model when it is empty.
- Deleting a session: Codex has `/delete` (permanent) and `/archive`; in other tools delete from the interface if possible.
- Claude Code: each model has its own cache, so after switching models mid-session the next turn re-reads the conversation without cache; `/rewind` keeps the cache. The cache expires after a pause (5 minutes or 1 hour): if you only need a few conclusions from an old session, a new session with handoff notes is cheaper.

## token-rules plugin only
Claude Code has checkers: `node lib/audit.mjs --days 14`, `node lib/simulate.mjs` (run in the plugin directory). Thresholds: `TOKEN_RULES_BUDGET`, `TOKEN_RULES_CTX_WARN`, `TOKEN_RULES_CTX_HARD`.

## Sources
- Claude Code: https://code.claude.com/docs/en/prompt-caching and https://claude.com/blog/using-claude-code-session-management-and-1m-context
- Codex: https://developers.openai.com/codex/cli/slash-commands
- Cursor: https://cursor.com/docs/cli/reference/slash-commands.md
- Antigravity: https://www.antigravity.google/docs/cli/reference
<!-- @end -->

## AGENTS.md template for projects

<!-- @template -->
<!-- Template generated from the token-rules plugin (rules/source.en.md and models.json). -->
# Working rules for AI agents

> Shared base file for every tool (Claude Code, Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity). Edit the shared rules only here; models specific to your account go in each tool's own file. Answer the user in the language they write in.

## Model tiers

{{TIER_TABLE}}

> Model family names, checked {{TIERS_DATE}}: pick the newest version in the model picker. Each subagent's real model: in Claude Code the token-rules plugin sets it; other tools set it in their own config files (`.codex/agents/`, `.cursor/agents/`…).

## Automatic model selection (routing)

For every request, classify it yourself and give it to the right role. Do not ask the user which model to use.

{{>tasks}}

{{>brief}}
{{>unsure}}

## Parallel work

{{>parallel}}

## Sessions and lanes (large tasks)

{{>lanes}}
- Phases in one lane must be independent; a child session gets a brief and reports back: files changed, verifier, remaining work.

## When a model's quota runs out

{{>quota}}

## Reporting

{{>report}}

## Commands and token saving

{{>commands}}
{{>thrift}}
<!-- @end -->

## Antigravity rule (template .agents/rules/agents.md)

<!-- @template.antigravity -->
---
trigger: always_on
---
<!-- Template generated from the token-rules plugin (rules/source.en.md and models.json). -->

# Working rules for AI agents

> Rule file for Antigravity only. The shared sections match AGENTS.md (same source in the token-rules plugin); no hand copying between the two files. Answer the user in the language they write in.

## Model per tier in Antigravity

| Tier | Use for | Pick in the Model Picker |
|---|---|---|
| Light | Find code, read logs, run tests, triage | {{AG_LIGHT}} |
| Standard | Code + tests from a brief, docs | {{AG_STANDARD}} |
| Deep | Plan, architecture, hard debugging, pre-merge review | {{AG_DEEP}} |
| Top | Only when the Deep tier is stuck; tell the user first | {{AG_TOP}} |

Checked {{TIERS_DATE}}: pick the newest version of that family in the model picker. Default chat model: Standard tier.

## Automatic model selection (routing)

For every request, classify it yourself and give it to the right role. Do not ask the user which model to use.

{{>tasks}}

{{>brief}}
{{>unsure}}

## Parallel work

{{>parallel}}

## Sessions and lanes (large tasks)

{{>lanes}}

## When a model's quota runs out

{{>quota}}
- When the model has to change, write `→ Please switch to [model]: reason` at the start of your reply and wait for the user to switch.

## Reporting

{{>report}}

## Commands and token saving

{{>commands}}
{{>thrift}}

## Antigravity only

- Subagents in the project's `.agents/agents/` or the user-level `~/.gemini/config/agents/` (installed with the prompt in section 3 of the template set): `code-finder` (model: flash), `architect` + `reviewer` (model: inherit).
  `architect` + `reviewer` use `model: inherit` (they run on the model selected in the picker): the `pro` tier actually resolves to
  `gemini-3.8-flash-tiered`, and naming a model explicitly makes Antigravity ignore the whole subagent (tested 2026-11-06).
- Work that needs a Deep-tier model (multi-file architecture plan, pre-merge review, audit, hard bug): before starting, let the user
  pick one of two ways:
  1. **Change the picker:** write `→ Please switch the picker to Gemini {{antigravity.deep}} (or Claude {{claude.deep}}): reason`, wait, then delegate to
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
<!-- @end -->
