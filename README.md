# token-rules by Nura

**English** · [Tiếng Việt](README.vi.md)

Two rules, with hooks, a skill and scripts around them, to keep token use down when you work with AI coding agents
(Claude Code, Codex, Cursor, Antigravity). How far each tool is covered is in
[What works in which tool](#what-works-in-which-tool).

- **R1. One session, one outcome.** The longer a session, the more each turn costs, because the whole conversation is sent again.
- **R2. A cheap model does the work; a strong model only thinks.**

## Upgrading from 2.0

English is now the default language. Vietnamese users set `"language": "vi"` in `~/.token-rules/config.json`, or the
variable `TOKEN_RULES_LANG=vi`. `migrate --from nura` writes it for you; no other upgrade step does, so token-rules 2.0.x
users get English unless they set it.

To update on Claude Code: `claude plugin marketplace update token-rules`, then `claude plugin update token-rules@token-rules`.

## Principles

1. **One session, one outcome (R1):** the plugin nudges you to finish one outcome and start fresh with a handoff.
2. **Standard models do the work, deep models do the thinking (R2).**
3. **Nudge, never block:** hooks only add a short reminder and never refuse, rewrite or approve a command for you.
4. **Local:** no network calls, no telemetry ([SECURITY.md](SECURITY.md)).
5. **Measure before you trust:** no savings percentage is promised, so [measure your own sessions](#measure-before-you-trust-it).
6. **Short rules:** with default settings, the text token-rules loads into each session is about 1,700 characters in English.
7. **One rule set for every tool:** the same R1/R2 source file, with support that [differs by tool](#what-works-in-which-tool).

## What works in which tool

"Tested" means run on 2.x on a real machine, "Untested" means written for that tool but not run that way, "No" means not provided. Details: [docs/TESTING.md](docs/TESTING.md).

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Skill `model-selection-rule`: R1/R2, model choice, session management | Untested | Untested | Untested | Untested |
| Hook that loads the rules at session start | Tested | Untested | Untested | Untested |
| Hook that warns when a session gets expensive | Tested | Untested | No | Untested |
| Delegation to 4 subagents, real model and effort display, self-work reminder (off by default) | Untested | No | No | No |
| Token measurement from local logs | Untested | Tested | No | Tested |
| Conversion to money | Untested | Tested | No | Tested |

Limits:

- Hooks need Node 20.11 or later; measuring Antigravity needs Node 22.13; reading compressed Codex logs (`.zst`) needs Node 22.15.
- Delegation to subagents and real model display are Claude Code only.
- The Cursor hook is experimental.
- On Claude Code, the money reminder, an interactive CLI session and the 1-hour cache are untested.
- Money is only calculated for models with public prices.
- Antigravity gives no money figure for calls under the combined name of the planner + executor mode, calls with no model display name, and calls that exist only in the transcript.
- Old Antigravity conversations (encrypted `.pb` files, `overview.txt` logs) have no readable token counts.
- Codex ignores hooks you have not trusted ([Codex hooks](#codex-hooks)).
- Do not install twice: see [Upgrading from old versions](#upgrading-from-old-versions) and [Cursor](#cursor).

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

Codex: update the plugin, then open `/hooks` to check and trust the hooks again (untested; see [Codex hooks](#codex-hooks)).
Antigravity: `git pull` in your clone, then run `agy plugin install ./token-rules/plugins/token-rules` again (untested on 2.x).

## Installing the skill (any tool)

If you installed the `token-rules` plugin, the skill comes with it; skip this section. To install only the skill, use the
[`skills`](https://github.com/vercel-labs/skills) CLI (needs Node) and choose `model-selection-rule`:

```bash
npx skills add sayonara312/token-rules -g
```

The CLI asks which tools to install for. Update later with `npx skills update -g` (untested). The list may also show `setup-ide`
and `doctor`, which only work when the plugin is installed.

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
Hooks meant only for Claude Code (delegation, model display) do nothing in Codex (untested in real Codex). If `~/.codex/AGENTS.md` already has R1/R2, the plugin does not load them again.

After updating, open `/hooks`, check and trust again (untested): according to the Codex documentation, new or changed hooks are ignored until approved.

## Antigravity hooks

```bash
git clone https://github.com/sayonara312/token-rules
agy plugin install ./token-rules/plugins/token-rules
```

One install serves the app, the CLI and the IDE (untested on 2.x); quit the app and IDE completely and reopen them so the hooks load.

The database is written after each turn, so the hook sees up to the previous call. The reminder is inserted into the model's
context (the model tells you). Money includes child conversations (subagents). When the database cannot be read, the hook warns
about context only, from the transcript.

`agy plugin validate` warns that `hooks/hooks.json` is not read: that file is for Claude Code and Codex; Antigravity uses
`hooks.json` at the plugin root. If `~/.gemini/GEMINI.md`, `~/.gemini/AGENTS.md` or `~/.gemini/config/rules/` already has
R1/R2, the plugin does not load them again.

## Cursor

The plugin only loads the rules at session start; Cursor lets no hook insert a reminder before each prompt, and its local logs have no token counts.
Copy `plugins/token-rules` to `~/.cursor/plugins/local/token-rules` (untested). According to the Cursor documentation, the
plugin's `agents/` folder is also picked up; those 4 subagents are written for Claude Code and are untested in Cursor.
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

## Security

What the plugin reads, writes and sends: [SECURITY.md](SECURITY.md).

## License

MIT
