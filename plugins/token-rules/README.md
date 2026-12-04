# token-rules (plugin)

**English** · [Tiếng Việt](README.vi.md)

Installation, the configuration table and upgrading from old versions: [root README](../../README.md). This file describes
**delegation** (merged from `nura-setup-ide`), which is for Claude Code only and off by default. In its new place this part
has not yet been run in a real session.

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install token-rules@token-rules
```

## Delegation to subagents

Turn it on with `routing`, `showModel`, `nudge` (see [Configuration](../../README.md#configuration)). Needs `node` 20.11 or later in PATH.

| Part | Key | What it does |
|---|---|---|
| `SessionStart` hook | `routing` | Loads the "Delegation" block (4 roles, how to write a brief) and a per-app line (desktop, cloud); shows a status line `token-rules <ver> · node · rules: … · light/standard/deep` |
| 4 subagents | always present | `token-rules:code-finder` (Light tier) · `:architect` (Deep) · `:implementer` (Standard, effort medium) · `:reviewer` (Deep, effort high) |
| `UserPromptSubmit` hook | `routing` | Puts the real model and effort of the previous turn into context for the `→ [... · model · effort]` line, when they change, with a hint, after a compaction, or every 10th prompt; adds a tier hint / effort hint based on keywords in the task |
| `PostToolUse` hook | `nudge` | Counts the files the main session edits itself and its own searches in a turn; if a Deep-tier model or higher passes the threshold without delegating, reminds once. It only reminds, never blocks |
| `Stop` / `SubagentStop` hooks | `showModel` | Shows `↳ main session · …` / `↳ <agent> · …` with model, effort, tokens |

- Model and effort per kind of work are in [`config/routing.json`](config/routing.json): each role has a default (tier, effort) and
  keyword rules (rename or typo moves down to the Light tier; race condition raises effort to high; audit or security to xhigh). A readable table is in
  [`references/models.md`](skills/model-selection-rule/references/models.md). The model name of each tier comes from [`models.json`](models.json).
- Turning the keys off does not remove the 4 subagents: Claude Code always loads `agents/` of an enabled plugin (no other way has been verified).
- If the project or `~/.claude/CLAUDE.md` already has a `## Automatic model selection` or `## Delegation (token-rules)` section, the plugin
  does not load its role table; if the user-level file already has `R1. One session, one outcome`, it does not load R1/R2.
- If the user-level `settings.json` already registers `hooks/subagent-model.mjs`, the plugin's `SubagentStop` hook stays silent.

## Bundled skills

| Skill | What it does |
|---|---|
| `/token-rules:model-selection-rule` | R1/R2, choosing a model by kind of work, session management |
| `/token-rules:setup-ide` | Adds a "This project" section to AGENTS.md, cleans up old user-level versions, installs the [template set](skills/setup-ide/template/README.md) for other tools |
| `/token-rules:doctor` | Read-only check: node, plugin enabled, keys that are on, hooks firing, duplicate old versions, where the rules come from |

`doctor` and `setup-ide` are run by command; in Claude Code they no longer start from a plain sentence.

## Editing the rules

Edit [`rules/source.en.md`](rules/source.en.md) (the original) and its translations (`rules/source.<lang>.md`), then run
`node scripts/build.mjs` in the plugin directory: SKILL.md, `references/`, the AGENTS.md template and the Antigravity rule are
regenerated, and a test compares them byte for byte. Translating: see [`docs/i18n/glossary.md`](../../docs/i18n/glossary.md).
