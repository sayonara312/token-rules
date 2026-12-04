---
name: setup-ide
description: Install or update the model-split + subagent configuration set (SetupIDE) — clean up old hand-copied versions at user level, add a "This project" section to the project's AGENTS.md, and install for other tools (Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity). Use when the user says "setup ide", "install SetupIDE", "set up model routing rules for this project", "update the config from the template set", "cài SetupIDE", "cài luật chia model cho dự án này", "cập nhật cấu hình từ bộ mẫu", or calls /setup-ide. Safe to run again; content is not duplicated.
argument-hint: "[project|user|check] [tool...]"
disable-model-invocation: true
---

# setup-ide

Answer in the language the user writes in.

The template set ships with the plugin in `${CLAUDE_PLUGIN_ROOT}/skills/setup-ide/template` (called `$SRC` below). Details:
`$SRC/README.md`, `$SRC/SETUP-PROMPTS.md`; there `<TEMPLATE_DIR>` means `$SRC`.

## For Claude Code the plugin already does everything

Installing the plugin is enough; copy nothing:
- **Features**: delegation (`routing`), showing the real model (`showModel`) and the self-work nudge (`nudge`) are off by
  default; turn them on in `/plugin configure token-rules@token-rules`, `~/.token-rules/config.json` or the project's
  `.claude/token-rules.json`.
- **Rules**: the `SessionStart` hook loads R1/R2, plus the "Delegation" block when `routing` is on. If the project or
  `~/.claude/CLAUDE.md` already has its own delegation section ("## Automatic model selection" or "## Delegation (token-rules)";
  in Vietnamese "## Tự chọn model" or "## Giao việc"), the plugin does not load its role table.
- **Subagents**: `token-rules:code-finder` / `:architect` / `:implementer` / `:reviewer`.
- **Hooks** that show model + effort: SubagentStop, UserPromptSubmit, Stop; PostToolUse reminds to delegate when an expensive model does too much itself.
- **Model per tier**: `userConfig` (`/plugin configure token-rules@token-rules`).
- Check: `/token-rules:doctor`.

So this skill does **not** copy `.claude/agents/`, `.claude/hooks/`, `.claude/settings.local.json` or the shared rules into
`CLAUDE.md` for Claude Code — that would create two copies (hooks shown twice, editing the plugin rules has no effect).

## Choose the mode

Take it from the arguments; otherwise infer it from the user's words; if still unclear, ask one question.

| Mode | When | Follow |
|---|---|---|
| `project` (default) | Add project facts / install for other tools in the open repo | Section **A** |
| `user` | Clean up old user-level versions; user-level install for other tools | Section **B** |
| `check` | Verify after installing | Section **C** |

Install other tools (Codex, Cursor, Copilot, Windsurf, Gemini CLI, Antigravity) only when the user names them: take that
tool's part from `$SRC/SETUP-PROMPTS.md` section 1 step 2 (project) or section 3 step 3 (user).

## Common rules (every mode that writes files)

1. Read `$SRC/README.md`, `$SRC/AGENTS.md` and the existing target file before comparing.
2. Compare each template file with the target:
   - Missing → create it.
   - Already has a part taken from the template set (sections "Model tiers", "Automatic model selection", "<Tool> only",
     "This project", or a subagent file of the same name) → update that part only; do not add a second copy.
     Older Vietnamese installs use these headings for the same sections; treat them the same:
     "Phân tầng model", "Tự chọn model", "Riêng cho <công cụ>", "Dự án này".
   - Exists but is the project's/user's own content → do not overwrite or insert in the middle: append at the end.
   - JSON/TOML → merge by key and keep every old key; if a key changes current behaviour (e.g. `model`), say so and ask.
3. Do not delete: move what must go into `~/.claude/backup-setup-ide-<date>/` (user level) or `<file>.bak` (project).
4. Show the user a diff/summary of all changes and **wait for approval** before writing.
5. Do not commit or edit project code. If the project has its own rules about instruction files, follow them.
6. Editing `~/.claude/settings.json` or `~/.claude/CLAUDE.md` may be blocked by auto mode (Self-Modification):
   do not work around it; tell the user and give them the text to paste or to allow.
7. If the agent cannot read outside the project folder → copy `$SRC` to `_setup-ide/` at the project root, delete it after installing.

## A. Project (`project`)

- `AGENTS.md` at the project root: add/update the section **"This project"** — language/framework, build/test/lint commands
  read from package.json / pyproject / *.csproj / Makefile… (do not guess). Where the old AGENTS.md disagrees with the
  source, report it; do not fix the old part yourself.
  - Claude Code only project: AGENTS.md needs only "This project" (R1/R2 come from the plugin, the role table from `routing`).
    Add `CLAUDE.md` with the line `@AGENTS.md` if missing.
  - Project that also uses other tools (Codex, Cursor… read AGENTS.md): copy all of `$SRC/AGENTS.md` plus "This project". The
    plugin then sees the project's "Automatic model selection" section and no longer loads its role table; R1/R2 still load.
- `.claude/token-rules.json`: ask the user which profile the project uses (`small` = small project, strong tier uses a
  Standard-tier model · `default` · `critical` = every change goes through reviewer, mid/strong tiers use Deep-tier models),
  then create `{"profile": "<chosen>"}` (create if missing; if present update only the `profile` key). Wait for approval as
  for other files. To override models/thresholds add `tiers`, `nudge`, `requireReview`; to turn features on for the whole
  project add `routing`, `showModel` (`nudge` in a project file: `true` turns it on, an object only sets thresholds). If the
  project still has `.claude/nura-setup-ide.json` (old name, read only when the new file is missing, switches no key) →
  suggest copying it to `token-rules.json` and renaming the old file to `.bak`.
- Other tools' parts: SETUP-PROMPTS section 1 step 2.
- If the project has `.claude/agents/{code-finder,architect,implementer,reviewer}.md` or hooks in
  `.claude/settings*.json` from an old version → suggest moving them to `.bak` (project subagents override the plugin's).

## B. User level (`user`)

Clean up old Claude Code versions (run `/token-rules:doctor` first to see what is left):
- If the user once installed `nura-setup-ide` (ask if unsure): after approval run
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/migrate.mjs" --from nura` — it turns on `routing`, `showModel`, `nudge` and sets
  `language` to `vi` in `~/.token-rules/config.json`, without overwriting keys already set; remind them to set models again in
  `/plugin configure token-rules@token-rules`.
- Old plugin still installed: give the user the command `claude plugin uninstall <name>@<marketplace>`.
- `~/.claude/agents/{code-finder,architect,implementer,reviewer}.md` → move to backup.
- Hooks `subagent-model.mjs` / `main-model.mjs` / `model-context.mjs` in `~/.claude/settings.json` → remove from the `hooks`
  block (keep other hooks); if `~/.claude/hooks/` holds only those 3 scripts → move it to backup.
- `~/.claude/CLAUDE.md` with a copy of the shared rules (sections "Model tiers", "Automatic model selection"; old Vietnamese
  copies use "Phân tầng model", "Tự chọn model") → move the old copy to backup and keep only the user's own part (if any)
  plus one line: "Model routing rules are loaded by the token-rules plugin." To get a role table in place of what was
  removed, turn on `routing` (off by default).
  Ask first: the user may want to keep their copy to override the plugin's rules.
- Do not change `model` in settings.json unless the user asks.

Other tools: follow `$SRC/SETUP-PROMPTS.md` section 3 for the chosen tools (Codex, Cursor, Antigravity).

## C. Verify (`check`)

1. Run `/token-rules:doctor` (or `node "${CLAUDE_PLUGIN_ROOT}/scripts/doctor.mjs" --cwd "<cwd>"`). Doctor shows which keys
   are on; check only the behaviour of keys that are on. A missing line for an off key is correct.
2. The session used to install/update the plugin has not loaded the new hooks: ask to open a new session, send one message,
   run doctor again.
3. In the new session:
   - Always: it can list R1/R2 (key `rules`) and the subagents `token-rules:<role>`; delegate to `token-rules:code-finder`
     "find the project's build config file"; the last line shows the model ID, correct when it is a Light-tier model.
   - With `routing` on: there is a "Delegation" block (if the project has its own delegation rules, only the line calling
     `token-rules:<role>`), and a reply that delegates starts with `→ [... · model · effort]`.
   - With `showModel` on: `↳ token-rules:code-finder · …` and `↳ main session · …`, each exactly once.
4. Do not turn on any key for the user: if they want it, tell them how.

## Report

- Files created / updated / moved to backup (paths).
- Doctor result afterwards.
- What the user must do by hand: open a new session, paste User Rules (Cursor), allow editing settings if blocked…
