# token-rules by Nura

**English** · [Tiếng Việt](README.vi.md)

Two rules, with hooks, a skill and scripts around them, to keep token use down when you work with AI coding agents
(Claude Code, Codex, Cursor, Antigravity). How far each tool is covered, and what has been tested, is in
[What works in which tool](#what-works-in-which-tool).

- **R1. One session, one outcome.** The longer a session, the more each turn costs, because the whole conversation is sent again.
- **R2. A cheap model does the work; a strong model only thinks.**

## Upgrading from 2.0

English is now the default language. Vietnamese users set `"language": "vi"` in `~/.token-rules/config.json`, or the
variable `TOKEN_RULES_LANG=vi`. `migrate --from nura` writes it for you; no other upgrade step does, so token-rules 2.0.x
users get English unless they set it.

## Principles

token-rules by Nura follows a few rules of its own. Every feature has to respect them.

1. **One session, one outcome (R1).** Long sessions resend the whole conversation on every turn, so the plugin
   nudges you to finish one outcome and start fresh with a handoff.
2. **Standard models do the work, deep models do the thinking (R2).**
3. **Nudge, never block.** Hooks add a short reminder. They never refuse a tool call, rewrite a command or approve
   anything on your behalf.
4. **Local.** No network calls, no telemetry. See [SECURITY.md](SECURITY.md).
5. **Measure before you trust.** No savings percentage is promised. Scripts measure your own sessions
   ([Measure before you trust it](#measure-before-you-trust-it)).
6. **Short rules.** Text loaded into every session costs tokens in every session, so it stays small. With default
   settings the text token-rules loads is about 1,700 characters in English (descriptions 534, session-start text
   1,168), measured 2026-12-04.
7. **One rule set for every tool.** The same R1/R2 source file feeds Claude Code, Codex, Cursor and Antigravity. How
   much each tool supports differs ([table](#what-works-in-which-tool)).

## How token-rules is different

As of 2026-12-04 we have not found these elsewhere. This is what we found, not a proof that none exists.

- **Six parts in one plugin:** rules loaded at session start, in-session budget and context reminders, tiered
  subagents, display of the real model and effort, a cost audit from local logs, and setup for other tools. The closest
  project found, [ECC](https://github.com/affaan-m/ECC), has the other five: session-start hooks
  ([hooks.json](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/hooks/hooks.json#L137)), cost and context warnings
  ([token-optimization.md](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L37)), a subagent model setting
  ([line 36](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L36)), a local cost report ([cost-report.md](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/commands/cost-report.md))
  and setup for other tools ([Antigravity guide](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/ANTIGRAVITY-GUIDE.md)). Its optional status line shows the main
  model ([statusline.json](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/examples/statusline.json#L9)), but it has no subagent-stop hook, so it does not show the
  model a subagent actually ran on. Checked at commit `4adeee6` on 2026-12-04.
- **Claude Code, Codex and Antigravity each with in-session reminders and cost reports.**

Tested state: on 2.x, no real session has checked the session-start rules, the reminders, the subagents or the model
display in any tool. Subagents and model display are for Claude Code. The cost scripts read local logs on 2026-12-04
(footnote ⁶ under the table).

How some design choices compare. Links checked 2026-12-04.

| token-rules | Other projects |
|---|---|
| No network access, no telemetry | codeburn's desktop, menu bar and tray apps have telemetry on by default (its CLI sends nothing) ([README](https://github.com/getagentseal/codeburn/blob/88054de3c1aefd6b46c6e83cb4f50becee3db5c1/README.md#L508)); caveman's CLI sends usage stats by default ([README](https://github.com/JuliusBrussee/caveman/blob/41d4d9afb04a62a4ced3285326998b44895493b1/README.md#L364)) |
| Reminds, never blocks | claude-code-budget denies a subagent without a model, except allowlisted roles ([require_model.py](https://github.com/Vgccorner/claude-code-budget/blob/71c98709bd82963000a3ba18bf848508e507216d/hooks/require_model.py#L40)); token-saver-kit blocks large file reads ([block-big-reads.sh](https://github.com/brianweerasinghe/token-saver-kit/blob/5e3fa539c4f331ad74eaae0b84193312d6b8b561/claude-code/hooks/block-big-reads.sh#L23)); model-citizen denies foreground sleeps over 300s ([steer-polling.py](https://github.com/JakeSelby/model-citizen/blob/53831eb6c83e93bd0ab4db274bf82cb3e07d5294/policy/hooks/steer-polling.py#L43)) |
| Never approves commands for you | token-saver-kit rewrites test commands and auto-approves them ([filter-test-output.sh](https://github.com/brianweerasinghe/token-saver-kit/blob/5e3fa539c4f331ad74eaae0b84193312d6b8b561/claude-code/hooks/filter-test-output.sh#L18)) |
| No savings percentage without a measurement | SuperClaude states "30-50%", attributed to optional MCP servers ([README](https://github.com/SuperClaude-Org/SuperClaude_Framework/blob/ad307ed7640ea8a70a973a97343a766afe711154/README.md#L170)); ECC states "~60%" and "~80%" ([token-optimization.md](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L34), [line 36](https://github.com/affaan-m/ECC/blob/4adeee6732a12d1540f49a4d50a38ce8c97f9a53/docs/token-optimization.md#L36)). [caveman](https://github.com/JuliusBrussee/caveman) publishes its own benchmark |

Blocking, auto-approval and telemetry are legitimate design choices for those projects. token-rules chose otherwise.

## Built-in features and alternatives

**Use the built-in features first.** From each tool's documentation, 2026-12-04:

- **Claude Code:** `/usage` (`/cost` is an alias), `/context`, `/compact` and auto-compaction, a `model` field per
  subagent ([costs](https://code.claude.com/docs/en/costs), [commands](https://code.claude.com/docs/en/commands),
  [sub-agents](https://code.claude.com/docs/en/sub-agents)).
- **Codex:** `/status`, `/usage`, `/compact`, a subagent model in TOML agent files
  ([commands](https://learn.chatgpt.com/docs/developer-commands?surface=cli),
  [subagents](https://learn.chatgpt.com/codex/agent-configuration/subagents)).
- **Cursor:** a `model` field per subagent in `.cursor/agents/`
  ([subagents](https://cursor.com/docs/subagents), which redirects to another documentation domain today).
- **Antigravity:** `/usage` (model quota), `/context`, `/compact`, `model` in `.agents/agents/`
  ([CLI reference](https://antigravity.google/docs/cli/reference), [subagents](https://antigravity.google/docs/subagents/)).

**Free alternatives worth a look** (all MIT):

- [ECC](https://github.com/affaan-m/ECC): a large collection of agents, skills, hooks and rules.
- [model-citizen](https://github.com/JakeSelby/model-citizen): policy hooks for Claude Code and Codex that steer and can block; no native Windows.
- [codeburn](https://github.com/getagentseal/codeburn): cost tracking; opt-in guard hooks that warn and can stop at a limit.
- [claude-for-poor-folks](https://github.com/thanhpt1110/claude-for-poor-folks): loads no text by default; its budget hook counts subagent cost and warns without blocking.

Pick what matches how you work. If you want blocking rules, look at model-citizen or
[token-saver-kit](https://github.com/brianweerasinghe/token-saver-kit). If you want the smallest footprint,
claude-for-poor-folks loads less by default.

## What works in which tool

"yes" means checked on 2.x on a real machine, with the date in a footnote. "untested" means the feature is written for
that tool but has not been checked that way. "no" means it is not provided.

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Skill `model-selection-rule`: R1/R2, model choice, session management | untested (⁰) | untested (⁰) | untested (⁰) | untested (⁰) |
| Hook that loads the rules at session start | yes (⁷) | untested (¹) | untested, experimental (²) | untested (³) |
| Hook that warns when a session gets expensive | yes (⁷) | untested (¹) | no | untested (³) |
| Delegation to 4 subagents, real model and effort display, self-work reminder (off by default) | untested (⁰) | no | no | no |
| Token measurement from local logs | untested (⁶) | yes (⁶) | no | yes (⁴ ⁶) |
| Conversion to money | untested (⁶) | yes, models with public prices (⁶) | no | yes, models with public prices (⁵ ⁶) |

0. No real session on 2.x has checked these. Version 2.0.0 merged three old plugins into one and rewrote the
   session-start hook. The hooks are covered by tests (the real hook run in a child process). Footnotes 1 and 3 describe
   what was observed in 1.x versions.
1. Observed in 1.x, not on 2.x: both hooks (session start, before prompt) in a real session on Windows, Codex CLI 0.167
   alpha (with a stub model running locally, skipping the trust step with a test-only flag). Not tried: the Codex app,
   approving hooks through `/hooks`, and the Codex R2 reminder.
2. Written from the documentation, not tried in Cursor.
3. Observed in 1.x, not on 2.x, in real sessions on Windows. CLI 1.5.23: loads the rules, warns for R1 (context and
   money) and R2, does not load when `~/.gemini/GEMINI.md` already has the rules, does not load again when a
   conversation is resumed. App: loads the rules, warns for R1 and R2. IDE: loads the rules; the hook before each model
   call runs and can read context and money. The IDE reminder was not confirmed because the test conversation there never
   reached a threshold. Not loading the rules twice has been observed in the CLI, not in the app or IDE.
4. Reads the conversation database `~/.gemini/<app>/conversations/<id>.db`. Newer IDE versions run the agent through `agy` and store
   data with the app (`antigravity`); conversations of the earlier IDE are in `antigravity-ide`, whose transcript has no token counts
   but whose database does. Needs Node 22.13 or later. Old conversations (encrypted `.pb` files, `overview.txt` logs) have no readable token counts.
5. Public API prices of Google and Anthropic. No money figure for: calls under the combined name of the planner + executor mode, calls
   where the database has no display name for the model, and calls that exist only in the transcript. No price list names those.
6. Run on 2026-12-04, Windows 11, Node v22.21.1, on one machine. `usage.mjs --tool codex --days 14` and
   `usage.mjs --tool antigravity` read local data and printed token counts and money per model (the Antigravity run did
   not separate app, CLI and IDE). For Claude Code, `audit.mjs --days 7` read local logs and printed cost, sessions and
   calls, but no token totals, so those cells stay "untested".
7. Run on 2026-12-04, Windows 11, Claude Code CLI 2.1.334, token-rules 2.1.0, headless `claude -p` with a temporary
   config folder and a real model. Session start: the hook loaded the rules, in Vietnamese with
   `"language": "vi"`, also after updating from 2.0.1. Warning: after a 7-minute pause on 73K of context (5-minute
   cache), one cold-cache line for the user, not added to the context and not repeated on the next prompt. The context
   reminder (R1) appeared the same day in a real Claude desktop app session on 2.0.1. Not checked: the money reminder on
   2.1.0, an interactive CLI session, and the 1-hour cache.


## Plugins

The repository is a marketplace with one main plugin and one optional skill.

| Plugin | What it does | Tools |
|---|---|---|
| `token-rules` | loads R1/R2, warns when a session gets expensive, skill `model-selection-rule`; optionally delegation to subagents and real model display ([details](plugins/token-rules/README.md)) | Claude Code, Codex, Antigravity, Cursor (table above) |
| `be-delusional` | type `/be-delusional <request>`: rewrites the request with a target one order of magnitude bigger, with constraints and a way to verify, then stops for approval. By Dan McAteer ([DannyMac180/skills](https://github.com/DannyMac180/skills/tree/main/be-delusional), MIT), copied unchanged | Claude Code; other tools copy the skill folder |

`model-selection-rule` and `nura-setup-ide` were merged into `token-rules`: those two names stay in the marketplace only so that
installed machines can move over (see [Upgrading from old versions](#upgrading-from-old-versions)). Do not install them new.

Claude Code:

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install token-rules@token-rules
```

When `be-delusional` is installed as a plugin, the command has a prefix: `/be-delusional:be-delusional`. For other tools, copy
`plugins/be-delusional/skills/be-delusional/` (keep `LICENSE`) into the skill folder listed below.

## Upgrading from old versions

First refresh the list: `claude plugin marketplace update token-rules`. Remove by the exact installed name (`claude plugin list`).

| Installed | Do |
|---|---|
| `token-rules@token-rules` 1.x | `claude plugin update token-rules@token-rules` |
| `nura-setup-ide@token-rules` | `claude plugin install token-rules@token-rules`, `claude plugin uninstall nura-setup-ide@token-rules`, then turn delegation back on (below) |
| `model-selection-rule@token-rules` | `claude plugin install token-rules@token-rules`, `claude plugin uninstall model-selection-rule@token-rules` |
| `token-rules@sayonara-setup` | `claude plugin uninstall token-rules@sayonara-setup`, then the two install commands above |
| `nura-setup-ide@sayonara-setup` | `claude plugin uninstall nura-setup-ide@sayonara-setup`, the two install commands above, then turn delegation back on (below) |
| `model-selection-rule@sayonara-setup` | `claude plugin uninstall model-selection-rule@sayonara-setup`, then the two install commands above |

**Turning delegation back on** (if you used `nura-setup-ide`; `token-rules` has it off by default): in a new session type
`/token-rules:setup-ide user`, or run from a clone:

```bash
node plugins/token-rules/scripts/migrate.mjs --from nura
```

The command writes `routing`, `showModel`, `nudge` = `true` and `language` = `vi` to `~/.token-rules/config.json`, without
overwriting keys you already set. `language` is `vi` because the old plugin was Vietnamese only; change it to `en` if you want
English. Per-tier models chosen in the old plugin must be set again with `/plugin configure token-rules@token-rules`. Subagents
are renamed to `token-rules:<role>`. A project's `.claude/nura-setup-ide.json` is still read when there is no
`.claude/token-rules.json`, but only for `profile`, `tiers`, `nudge` thresholds, `requireReview`, `effortDefaults`: it switches no key on or off.

While an old version still runs in the open directory (enabled; installed at user level or for this project), `token-rules` turns
off the duplicate parts and shows the removal command. Check with `/token-rules:doctor`.

`doctor` and `setup-ide` are run by command (`/token-rules:doctor`, `/token-rules:setup-ide`). In Claude Code they no
longer start from a plain sentence.

Codex: update the plugin, then open `/hooks` to check and trust the hooks again (not tried; see [Codex hooks](#codex-hooks)).
Antigravity: `git pull` in your clone, then run `agy plugin install ./token-rules/plugins/token-rules` again (not tried on 2.x).

## Installing the skill (any tool)

If you installed the `token-rules` plugin, the skill comes with it; skip this section. To install only the skill, use the
[`skills`](https://github.com/vercel-labs/skills) CLI (needs Node) and choose `model-selection-rule`:

```bash
npx skills add sayonara312/token-rules -g
```

The CLI asks which tools to install for. Update later with `npx skills update -g`. This command has not been re-tried since the
skill moved inside the repository; its list may also show `setup-ide` and `doctor`, which only work when the plugin is installed.

Or copy the whole folder `plugins/token-rules/skills/model-selection-rule/` (`SKILL.md` and `references/`) into your tool's skill folder:

| Tool | Folder |
|---|---|
| Claude Code | `~/.claude/skills/model-selection-rule/` |
| Codex | `~/.codex/skills/model-selection-rule/` |
| Cursor | `~/.cursor/skills/model-selection-rule/` |
| Antigravity | `~/.agents/skills/model-selection-rule/` |

Example for all four (drop the folders of tools you do not use):

```bash
git clone https://github.com/sayonara312/token-rules
for d in ~/.claude ~/.codex ~/.cursor ~/.agents; do
  mkdir -p $d/skills
  cp -r token-rules/plugins/token-rules/skills/model-selection-rule $d/skills/
done
```

PowerShell:

```powershell
git clone https://github.com/sayonara312/token-rules
foreach ($d in '.claude', '.codex', '.cursor', '.agents') {
  $to = Join-Path $HOME "$d/skills"
  New-Item -ItemType Directory -Force $to | Out-Null
  Copy-Item -Recurse -Force token-rules/plugins/token-rules/skills/model-selection-rule $to
}
```

## Claude Code hooks

All hooks need Node 20.11 or later in PATH.

```bash
claude plugin marketplace add sayonara312/token-rules
claude plugin install token-rules@token-rules
```

The `token-rules` plugin loads R1/R2 at the start of every session and warns when a session reaches its budget, has a large
context or is running an expensive model. It only warns, never blocks. Open a new session for the hooks to take effect. If
`~/.claude/CLAUDE.md` already has R1/R2, or `settings.json` already registers `~/.claude/hooks/token-guard.mjs`, the plugin
drops the duplicate part by itself.

## Codex hooks

```bash
codex plugin marketplace add sayonara312/token-rules
codex plugin add token-rules@token-rules
```

Codex ignores hooks that are not approved: open `/hooks` (or Settings > Hooks in the app) and trust the plugin's hooks.
Codex shares the hook file with Claude Code; hooks meant only for Claude Code (delegation, model display) return `{}` in Codex
(checked by tests, not tried in real Codex). If `~/.codex/AGENTS.md` already has R1/R2, the plugin does not load them again.

After updating, open `/hooks`, check and trust again (not tried). Compared with 1.x, the hook file adds `SubagentStop`, `Stop`,
`PostToolUse` and a `model-context` hook on `UserPromptSubmit`; according to the Codex documentation, new or changed hooks are
ignored until approved. The added hooks do nothing in Codex, so not trusting them is fine too.

## Antigravity hooks

```bash
git clone https://github.com/sayonara312/token-rules
agy plugin install ./token-rules/plugins/token-rules
```

One install serves the app, the CLI and the IDE (seen in 1.x, untested on 2.x); quit the app and IDE completely and reopen them so the hooks load.

The database is written after each turn, so the hook sees up to the previous call. The reminder is inserted into the model's
context (the model tells you). Money includes child conversations (subagents). When the database cannot be read, the hook warns
about context only, from the transcript.

`agy plugin validate` warns that `hooks/hooks.json` is not read: that file is for Claude Code and Codex; Antigravity uses
`hooks.json` at the plugin root. If `~/.gemini/GEMINI.md`, `~/.gemini/AGENTS.md` or `~/.gemini/config/rules/` already has
R1/R2, the plugin does not load them again.

## Cursor

The plugin only loads the rules at session start; Cursor lets no hook insert a reminder before each prompt, and its local logs have no token counts.
Copy `plugins/token-rules` to `~/.cursor/plugins/local/token-rules` (not tried). According to the Cursor documentation, the
plugin's `agents/` folder is also picked up; those 4 subagents are written for Claude Code and have not been tried in Cursor.
The Cursor documentation records a bug where `sessionStart` context is lost on the first message, so the safer way is to paste
the "Two core rules" section of [`SKILL.md`](plugins/token-rules/skills/model-selection-rule/SKILL.md) into `AGENTS.md` or User Rules.
If you already installed the plugin for Claude Code, Cursor may import that hook by itself: do not install it again.

## Configuration

A later layer overrides an earlier one: defaults → `~/.token-rules/config.json` → environment variables → plugin userConfig
(`/plugin configure token-rules@token-rules`, `auto` = not set) → `<project>/.claude/token-rules.json`. Values that cannot be
understood are ignored. If a project file turns off `rules` or `guard`, or raises `budget`, `ctxWarn` or `ctxHard`, you get one
line about it at session start (Claude Code, Codex; not added to context).

| Key | Default | Meaning | Environment variable | userConfig |
|---|---|---|---|---|
| `language` | `en` | language of the injected rules and the messages: `en`, `vi` | `TOKEN_RULES_LANG` | `language` |
| `rules` | on | load R1/R2 at session start | `TOKEN_RULES_RULES` | `rules` |
| `guard` | on | warn when a session gets expensive; on Claude Code, also one line for you when a prompt comes after the prompt cache expired on 50K+ of context (it appears after you send the prompt) | `TOKEN_RULES_GUARD` | `guard` |
| `routing` | off | the "Delegation" block, tier and effort hints per prompt (Claude Code only) | `TOKEN_RULES_ROUTING` | `routing` |
| `showModel` | off | a `↳` line with the real model and effort after each turn and subagent (Claude Code only) | `TOKEN_RULES_SHOW_MODEL` | `show_model` |
| `nudge` | off | remind when an expensive model edits or searches too much itself (Claude Code only); also accepts `{"maxSelfEdits": 3, "maxSelfSearches": 8}`: in the machine-level `config.json` this turns it on and sets thresholds, in a project file it only sets thresholds | `TOKEN_RULES_NUDGE` | `nudge` |
| `budget` | `10` | budget per session (USD at API prices); warns each time another budget is spent | `TOKEN_RULES_BUDGET` | |
| `ctxWarn` | `150K` | context size of the first warning | `TOKEN_RULES_CTX_WARN` | |
| `ctxHard` | `250K` | context size of the second warning | `TOKEN_RULES_CTX_HARD` | |
| `profile` | `default` | `small` · `default` · `critical` (tiers, reminder thresholds, effort; `critical` requires the reviewer) | | |
| `tiers` | from `models.json` | model of each tier: `{"light": …, "standard": …, "deep": …, "top": …}`; values are model names or tier names. The old keys `cheap` / `mid` / `strong` still work | | `model_cheap`, `model_mid`, `model_strong` |
| `requireReview` | by profile | code changes must go through the reviewer | | |
| `effortDefaults` | by profile | `{"implementer": "low"}`: default effort of each role | | |

**Language.** To use Vietnamese, set `{"language": "vi"}` in `~/.token-rules/config.json`, the variable `TOKEN_RULES_LANG=vi`,
or the userConfig `language`. `TOKEN_RULES_LANG` wins over the others; `language` is not read from a project file. Skills,
subagents and templates are English only; they answer in the language you write in.

`profile`, `tiers`, `requireReview`, `effortDefaults` only affect delegation and are set in a JSON file. Antigravity does not
give hooks the project directory, so project files are not read there.

```json
{ "budget": 20, "ctxWarn": "200K", "routing": true }
```

## New models

Model families, tiers, display names, switch commands, prices and the date the prices were checked are all in
[`models.json`](plugins/token-rules/models.json). A model is recognised by the **family name** inside its model name.

| Case | What happens | What to do |
|---|---|---|
| A newer version of a known family | Right tier, correct R2 warning. No money figure until there is a price (the old version's price is not borrowed) | Nothing for the tier; add a price if you want money figures |
| A new family | Context warnings only, until declared | Add 1 line |
| An unknown model | Context warnings only; no guessed tier or price; the checker lists "unknown models" | — |

Declare it yourself without waiting for a release: the file `~/.token-rules/models.json`, or the variable `TOKEN_RULES_MODELS`
(inline JSON or a file path; the variable wins over the file). Tools: `claude`, `codex`, `cursor`, `antigravity`.
Tiers: `light`, `standard`, `deep`, `top`.

```json
{ "claude": { "families": { "newfamily": "deep" },
              "prices": { "claude-newfamily-1": [4, 20, 0.2] },
              "longPrompt": { "claude-newfamily-1": { "over": 100000, "prices": [8, 30, 0.4] } } } }
```

Prices are USD per 1M tokens, in the column order given by `priceColumns`. Families you declare are checked before built-in ones
and are named in the rules and warnings for their tier.
`longPrompt` (`claude` and `antigravity`, optional): a call whose prompt is longer than `over` tokens, cache reads and writes
included, is priced entirely at these prices. Redeclaring a built-in model's price drops its built-in long-prompt tier; declare it
again if needed. A wrong declaration is skipped; the checker prints why.

Antigravity prices match by display name, ignoring the part in parentheses (reasoning level); Anthropic models take their price
from the `claude` section. `priceChanges` in `models.json` holds announced price changes from a given date: calls from that date use the new price.

Limits:

- Prices match the exact model name: each new version (including names with a date) needs a new price line.
- If a tool changes its naming so much that the family name no longer stands alone (joined words, different capitals, internal codes),
  the model becomes "unknown" until declared.
- The reference model used to compute the R2 difference (`claude.reference`) does not move to a new version by itself.
- How money is calculated (cache write factor, Codex long-context surcharge) is in the code: if a tool changes it, the code must change.
- Plugin descriptions and the tables in the `model-selection-rule` skill are static text (generated from `models.json` at release);
  they do not read your own declarations.
- With delegation on, a Claude family you declare first in a tier is also the model name suggested for that tier's subagent.

## Measure before you trust it

How much the two rules save depends on how you work, so measure on your own data.
The scripts only read logs on your machine and only print to your screen; nothing is sent anywhere.

```bash
git clone https://github.com/sayonara312/token-rules && cd token-rules
node plugins/token-rules/lib/audit.mjs --days 14                  # Claude Code: where the money goes
node plugins/token-rules/lib/simulate.mjs                         # Claude Code: estimate if R1 + R2 were applied
node plugins/token-rules/lib/usage.mjs --tool codex --days 14     # tokens per model, checked against Codex's counter
node plugins/token-rules/lib/usage.mjs --tool antigravity         # tokens and money per model, database checked against transcript
```

`audit` ends with the text loaded before the first prompt, for the folder you run it in (or `--cwd DIR`): memory files and
their imports, the memory index, skill and agent descriptions and SessionStart hook text (from transcripts) and declared MCP servers, as estimates; what it cannot measure
says `unmeasured`.

Reading compressed Codex logs (`.zst`) needs Node 22.15 or later. Codex and Antigravity do not promise a stable log format:
lines that are not recognised are skipped.

For Antigravity, each transcript line with tokens is compared with the database (written separately, not built from the
transcript, but by the same program: this is not a server-side bill). The checker reports calls where all three numbers match,
calls of steps that were rewritten (the database keeps only the later one; they are still added), calls it cannot explain, the
difference, and conversations that could not be compared because they have only one source or none. It also lists every line
shape it met, whether it was read or skipped and why; `transcript_full.jsonl` and `chunks/` repeat the transcript, so they are not read.

1. Run it before installing to get a baseline.
2. Install and use it for about two weeks.
3. Run it again with `--since <install date>` and compare money per session and the number of sessions over the cap.

`simulate.mjs` is a simulation (it assumes the number of calls and the output stay the same), not a real measurement.
Money is converted at API prices, not your subscription fee. The price table is in `models.json`; models not in it get no money
figure (the hooks still warn about context).

## Development

```bash
node plugins/token-rules/scripts/build.mjs        # after editing rules/source.en.md, models.json or config/routing.json
node --test "plugins/token-rules/tests/*.test.mjs"
claude plugin validate .
claude plugin validate ./plugins/token-rules
```

Release: bump `version` in the `plugin.json` files of `plugins/token-rules`, commit, push; on user machines:
`claude plugin marketplace update token-rules`, then `claude plugin update token-rules@token-rules`.

## Security

What the plugin reads, writes and sends: [SECURITY.md](SECURITY.md).

## License

MIT
