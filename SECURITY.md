# Security and privacy

**English** · [Tiếng Việt](SECURITY.vi.md)

token-rules runs locally as hooks, skills and scripts inside your AI coding tool. This page lists what it reads,
writes and sends, so you can check it before installing. It describes the `token-rules` plugin, version 2.1.0,
checked against the code on 2026-12-04.

## Summary

- **No network access.** The plugin makes no network requests: no `fetch`, `http`/`https`, sockets, or child
  processes in `lib/`, `hooks/` or `scripts/`. No telemetry, no analytics, no update checks.
- **Reads local logs only to count tokens and cost.** Transcripts and conversation databases are opened read-only.
- **The hooks write only small state files** (in your temp folder or the plugin data folder). Reports and config
  files are written only when you ask for them.
- **What reaches your AI provider:** the rules and short reminders the hooks add to the agent's context are part of
  the conversation, so your AI tool sends them to its model provider like any other prompt text. The plugin itself
  sends nothing.

## What it reads

| What | Where | Why |
|---|---|---|
| Claude Code transcripts | `~/.claude/projects/**/*.jsonl` and the `*.meta.json` next to subagent transcripts (`audit`, `simulate` take `--root`; hooks use the path the tool gives them) | session cost, context size and model for reminders; `audit` and `simulate` reports |
| Claude Code settings | `~/.claude/settings.json`, `~/.claude/plugins/installed_plugins.json`, `<project>/.claude/settings*.json` (the folder can be moved with `$CLAUDE_CONFIG_DIR`) | detect duplicate hooks, old plugin versions and whether the plugin is enabled |
| Your rules files | `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md` / `AGENTS.override.md`, `~/.gemini/GEMINI.md` / `AGENTS.md` / `config/rules/`, project `AGENTS.md` / `CLAUDE.md` / `.claude/CLAUDE.md` | skip loading rules you already have |
| Preloaded text (`audit` only) | `CLAUDE.md` / `CLAUDE.local.md` / `AGENTS.md` in the folder and its parents, `~/.claude/CLAUDE.md`, `rules/`, files they `@import` (which can be anywhere on your disk), the `MEMORY.md` index, `skills/`, `commands/` and `agents/` of your user, project and enabled plugins; MCP server names from `~/.claude.json` (`$CLAUDE_CONFIG_DIR/.claude.json` when set), `.mcp.json` and plugin manifests; the `.git` file of a worktree, to find the memory folder | sizes only: the report shows counts, estimated tokens and up to five file paths, never file text or server settings |
| Subagent folders (`doctor` only) | `~/.claude/agents/`, `<project>/.claude/agents/` | report duplicate or overriding subagents |
| Codex session logs | `~/.codex/sessions/` and `~/.codex/archived_sessions/` (or `$CODEX_HOME`) | token usage for Codex |
| Antigravity conversations | `~/.gemini/antigravity*/conversations/*.db` (or `$GEMINI_HOME`), opened with `readOnly: true` | token usage for Antigravity |
| token-rules config | `~/.token-rules/config.json`, `~/.token-rules/models.json`, `<project>/.claude/token-rules.json` (or the old name `nura-setup-ide.json`) | your settings and model overrides |

Environment variables used, by name: `HOME`, `USERPROFILE`, `CLAUDE_CONFIG_DIR`, `CLAUDE_PLUGIN_DATA`,
`CLAUDE_PLUGIN_ROOT` (hook commands), `CLAUDECODE`, `CLAUDE_CODE_ENTRYPOINT`, `CLAUDE_CODE_REMOTE`, `CODEX_HOME`,
`GEMINI_HOME`, `PLUGIN_ROOT`, `TOKEN_GUARD_STATE_DIR`, `TOKEN_RULES_BUDGET`, `TOKEN_RULES_CTX_WARN`,
`TOKEN_RULES_CTX_HARD`, `TOKEN_RULES_LANG`, `TOKEN_RULES_MODELS`, the feature switches `TOKEN_RULES_RULES`,
`TOKEN_RULES_GUARD`, `TOKEN_RULES_ROUTING`, `TOKEN_RULES_SHOW_MODEL`, `TOKEN_RULES_NUDGE`, and the plugin options
`CLAUDE_PLUGIN_OPTION_` + `RULES`, `GUARD`, `ROUTING`, `SHOW_MODEL`, `NUDGE`, `LANGUAGE`, `MODEL_CHEAP`,
`MODEL_MID`, `MODEL_STRONG`. No other variable is used, printed or stored.

## What it writes

| What | Where | When |
|---|---|---|
| Guard state (cost, offsets, time and size of the last call; for `routing`, the last model/effort given) | `$TOKEN_GUARD_STATE_DIR`, default `<temp>/token-guard/` | every hook run with `guard` or `routing` on |
| Turn state for routing reminders | `$CLAUDE_PLUGIN_DATA/turns/`, default `<temp>/token-rules/turns/`; files older than 7 days are deleted | with `nudge` on |
| Audit report | the paths you pass to `audit.mjs --out` / `--json` | only when you ask for an output file |
| Config | `~/.token-rules/config.json` | only when you run `migrate` |
| Setup files (`AGENTS.md` section, agent and rule templates; in `user` mode also backups and edits under your home folder) | your project folder or your home folder | only when you run the `setup-ide` skill, which tells the agent to show the changes and wait for your approval |

`doctor` is read-only. State files hold numbers, session ids, model names and local file paths, not conversation
text. `scripts/build.mjs` rewrites generated files inside the plugin folder; it is a development tool and no hook
runs it.

## Reporting a vulnerability

Please report security issues privately, not in a public issue, through
[GitHub private vulnerability reporting](https://github.com/sayonara312/token-rules/security/advisories/new).

Include the plugin version, your OS and tool, and steps to reproduce.
