# SetupIDE — template files for model and session splitting in AI coding

Delegate work by model tier to save tokens: **Deep** (plan, architecture, review), **Standard** (code + tests from a brief),
**Light** (find code, read logs, run tests), and **Top** only when the Deep tier is stuck.

**Claude Code does not need to copy anything from this template set**: the token-rules plugin already provides the
session-start rules, the 4 subagents `token-rules:<role>` and the hooks. The template set is for **OpenAI Codex, Cursor,
GitHub Copilot, Windsurf, Gemini CLI, Google Antigravity**.
The model for each tier is listed in [AGENTS.md](AGENTS.md), generated from the plugin's `models.json`.

## How automatic model selection works

AGENTS.md has a **routing table**: for every request, the main agent classifies it and gives it to a subagent of the right tier:

| Task | Subagent | Tier |
|---|---|---|
| Find code, read logs, run tests | `code-finder` | Light |
| Plan, architecture, business analysis, debugging with unclear cause | `architect` | Deep |
| Code from a brief, write docs | `implementer` | Standard (large refactor → Deep) |
| Review before merge | `reviewer` | Deep (small diff → Standard) |
| Quick questions, 1–2 line edits | does it itself | main chat model |

- **Fully automatic** (each subagent has its own model): Claude Code, Codex, Cursor, Copilot, Gemini CLI.
  The model shown in the UI **does not change**. That is the main chat model; subagents run in the background on their own models.
- **Semi-automatic**: Windsurf cannot set a model per agent → the agent writes `→ Please switch to [tier]` and you switch in the dropdown.
- **Antigravity**: a subagent only accepts `inherit` / `flash` / `pro`; you cannot name a specific model. Log from 2026-11-06: `pro` actually resolved to `gemini-3.8-flash-tiered`, so `architect`/`reviewer` use `inherit` + you pick a Deep-tier model in the picker. Subagents also run in the IDE version. If you write a specific model name in `model:`, Antigravity silently ignores that whole subagent (tested 2026-11-06).
- **Recommended main chat model**: a Standard-tier model (or Auto if the tool has it).

## Structure

```
AGENTS.md                      ← BASE RULES, shared, models listed by tier.

CLAUDE.md                      ← Claude Code: imports @AGENTS.md (the plugin handles the rest)

.codex/config.toml             ← Codex: main session model, at most 3 subagents
.codex/agents/*.toml           ←   4 subagents, each with its own model + reasoning effort + sandbox

.cursor/rules/agents.mdc       ← Cursor: alwaysApply, points to AGENTS.md
.cursor/agents/*.md            ←   4 subagents with a model field

.github/copilot-instructions.md← Copilot: points to AGENTS.md
.github/agents/*.agent.md      ←   4 custom agents with a model field

.windsurf/rules/agents.md      ← Windsurf: always_on rule
.windsurf/workflows/*.md       ←   /plan · /implement · /review

.gemini/settings.json          ← Gemini CLI: reads AGENTS.md as context
.gemini/agents/*.md            ←   4 subagents (implementer uses the session model)

.agents/rules/agents.md        ← Antigravity: models by tier + Antigravity-only notes (generated file)
.agents/workflows/*.md         ←   /plan · /implement · /review
.agents/hooks/model-log.mjs    ←   PostInvocation hook that logs the real modelName (installed at user level, see SETUP-PROMPTS section 3)
.agents/hooks/strong-model-hint.* ← PreInvocation hook: the request looks like plan/architecture/review but the model is below the Deep tier → remind to switch
```

## How to use

> **Fastest way:** open the project in your IDE and paste the section 1 prompt from [SETUP-PROMPTS.md](SETUP-PROMPTS.md) into the chat. The agent copies and adjusts the files itself.
> You can **run that prompt again every time** the template set or the project's build/test commands change: it only updates what differs and does not duplicate content.
> After setup → open a new session/chat → run the check prompt in section 4.

Manual setup:

1. Copy `AGENTS.md` + the folders of the tools you use into the project's **repo root** (Claude Code: only the plugin is needed).
2. Change the model names to match your account (see the table below).
3. Try it: call a subagent and check that it runs on the right model.

If you use several tools, copy everything. The files do not conflict.

## Support by tool

| Tool | Reads AGENTS.md | Subagents with own model | Parallel runs | To do after copying |
|---------|:---:|:---:|:---:|----------|
| Claude Code | via `@AGENTS.md` | ✅ (plugin) | ✅ session / worktree | Install the plugin, open a new session, run `/token-rules:doctor` |
| Codex | ✅ automatically | ✅ `.toml` files | ✅ subagents | Check model names with `/model` |
| Cursor | ✅ | ✅ (has a bug) | ✅ worktree | Check model IDs in Settings > Models |
| Copilot | ✅ | ✅ | cloud agents | Edit `model:` to match the names in the model picker |
| Windsurf | ✅ automatically | ❌ pick in the dropdown | limited | Switch models by hand according to the tier |
| Gemini CLI | via settings | ✅ | ✅ subagents | You may need to enable subagents (see notes) |
| Antigravity | via rules | ✅ `flash`; `inherit` + picker for the Deep tier | ✅ | The rule already has `trigger: always_on`; check it in Customizations |

## Notes by tool

**Claude Code**
- The token-rules plugin handles the configuration: turn on delegation (`routing`), real model display (`showModel`) and the do-it-yourself reminder (`nudge`) in
  `/plugin configure token-rules@token-rules`, `~/.token-rules/config.json` or `.claude/token-rules.json`.
- Order used to pick a subagent's model: the `model` parameter of the call → `model:` in the frontmatter → `CLAUDE_CODE_SUBAGENT_MODEL`
  (only a default). To force every subagent onto one model, also set `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`.
- Effort: `CLAUDE_CODE_EFFORT_LEVEL` overrides a subagent's `effort:`.
- Subagents in the project's `.claude/agents/` override plugin subagents with the same name.

**Codex**
- Subagents are picked up automatically from `.codex/agents/`. Without `model`, a subagent uses the parent session's model.
- Some keys (`model_provider`, `profile`, `notify`) can only be set in `~/.codex/config.toml`, not in the project.
- Subagents use more tokens than a single agent. Use them only for work that can be separated.

**Cursor**
- There is a confirmed bug: Cursor sometimes ignores `model` and uses the parent agent's model. Run a test to be sure.
- Cursor's own models are in the plan's shared pool; outside models (Claude, GPT) are billed at API prices.
- `code-finder` always sets `[fast=false]`: the Fast version costs much more. The `id[key=value]` syntax follows the Cursor docs (cursor.com/docs/agent/subagents).
- The Claude model IDs in `.cursor/agents/` are inferred from the docs. If one is wrong, Cursor silently uses another model → ask the agent which model it is running.
- See your usage on the Usage page of your account dashboard.

**GitHub Copilot**
- The `model` value is the display name. Type it exactly as in the model picker.
- Choose an agent in the dropdown on the chat box or with `@agent-name`.

**Windsurf**
- No model per agent. Switch the model in the dropdown under the Cascade chat box, following the tier table in AGENTS.md.
- Some newer versions use `.devin/rules/` instead of `.windsurf/rules/`. If the rule is not picked up, move it there.
- Each rule / workflow file can have at most 12,000 characters.

**Gemini CLI**
- Some versions need `"experimental": { "enableAgents": true }` in `.gemini/settings.json`.
- After adding agents: `/agents reload`.

**Antigravity**
- Antigravity has **custom subagents** (`.agents/agents/*.md` or user-level `~/.gemini/config/agents/`, `model: inherit | flash | pro`) and lifecycle hooks (`.agents/hooks.json`). The docs say subagents run in the App and CLI; the IDE version is not certain. User-level rules: `~/.gemini/AGENTS.md`. See section 3 in SETUP-PROMPTS.md.
- Antigravity transcripts do not record the model name; an answer such as "flash = Gemini 3.8 Flash" is only the agent copying the table in the rule. To see the real model, read the log of the `model-log.mjs` hook (`~/.gemini/config/hooks/model-log.jsonl`, field `model`, taken from `modelName`).
- `.agents/rules/agents.md` is generated from the same source as `AGENTS.md`. You only need to copy the "This project" section into it. The section 1 prompt in SETUP-PROMPTS.md does this.
- After setting an Always On rule, open a new conversation to check it (an open conversation may not see the changed rule).
- The docs use `.agents/` (plural); older versions may use `.agent/`.
- According to the Antigravity 2.0 announcement, the Agent Manager in the IDE will move to a separate app.

## ⚠️ Check before use

- **Model names** in each tool's own files come from the plugin's `models.json` and change very fast. Always compare with the model picker.
- Some config fields of Codex (`developer_instructions`, `sandbox_mode`), Gemini CLI (`kind`, `model`) and Copilot (`tools`) come from community documentation. If a tool reports an error, read the official docs:
  - Codex: https://developers.openai.com/codex/subagents
  - Copilot: https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/create-custom-agents
  - Gemini CLI: https://geminicli.com/docs/core/subagents
  - Cursor: https://cursor.com/docs/agent/subagents
  - Antigravity: https://www.antigravity.google/docs/ide/rules

## Customizing

- Add an agent: copy a file in the tool's `agents/` folder, then change `name`, `description`, `model` and the content.
- `description` decides when an agent is called. Write it clearly and do not let agents overlap.
- Project-specific rules → edit the project's `AGENTS.md` (and copy them to `.agents/rules/` for Antigravity). Model changes for your account → edit the tool's own config file, not AGENTS.md.
