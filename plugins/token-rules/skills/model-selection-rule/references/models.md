<!-- Generated from rules/source.en.md, models.json and config/routing.json by scripts/build.mjs, do not edit. -->

# Models and prices

## Model of each tier by tool
Checked 2026-12-04. The table lists model families, not version numbers: pick the newest version of the family in the model picker.

| Tier | Claude Code | Codex | Cursor | Antigravity |
| --- | --- | --- | --- | --- |
| Light | Haiku | GPT Luna | Composer or Haiku | Gemini Hydrogen |
| Standard | Sonnet | GPT Sol | Grok or Sonnet | Orchestrator or Claude Sonnet |
| Deep | Opus | GPT Astra | Opus | Gemini Carbon or Claude Opus |
| Top | Fable | GPT Astra with Extra High or Max reasoning | Fable | Gemini Neon with High or Extra thinking |

When the table no longer matches:
- **A newer version of the same family:** use it; the skill needs no change.
- **A family is gone, or a new one appeared:** pick a model of the same tier for now, say it is a substitute, and suggest updating the skill. Which tier a new family belongs to needs human approval.
- **Table older than 30 days, or the user names a model not in it:** if you can search the web, re-read the sources at the end of this file; state the check date and the differences. If not, say it was not re-checked.
- **Today's date unknown:** state the table's check date.

## Model + effort by kind of work (Claude Code)
Each subagent's default and the keywords that change it (`config/routing.json`; profiles and machine or project settings can override).

| Role | Default | Changed by keyword |
| --- | --- | --- |
| code-finder | haiku/low | sonnet/medium: long log, many files, cross-check, compare several places |
| implementer | sonnet/medium | haiku/low: rename, format, typo, fix spelling, add comment, one-line fix, few-line fix, bump version, update README · sonnet/high: bug with unknown cause, race condition, concurrency, synchronization, security, migration, many files, performance, algorithm · opus/high: major refactor |
| architect | opus/high | opus/xhigh: large architecture, audit, security, fixed twice, hard debug, system design · opus/high: business analysis, root cause, find root cause |
| reviewer | opus/high | sonnet/medium: small diff, small fix, quick review, docs, documentation · opus/xhigh: security, audit, before release, payment, architecture |

## How each tool charges
- **Claude Code:** by subscription plan, or per token with an API key.
- **Codex:** signed in with ChatGPT, usage is counted in credits. Sol costs fewer credits per token than Astra; Luna is the cheapest. Higher reasoning effort uses more tokens.
- **Cursor:** Cursor's own models and Auto (individual plans) count against the weekly limit; third-party models are billed at API prices. Each subagent uses its own tokens.
- **Antigravity:** limits depend on the plan, per week and per 5 hours, separately for Gemini models and for Claude/GPT models. See `/usage`.

### Claude model prices (USD / 1M tokens)
Checked 2026-12-04. Prices belong to the exact version in the table. If older than 30 days or a newer version exists, check the pricing page before quoting a number.

| Model | Input | Output | Cache hit |
| --- | --- | --- | --- |
| Fable 5.2 | 8 USD | 40 USD | 0.20 USD |
| Opus 5.5 | 4 USD | 20 USD | 0.20 USD |
| Sonnet 5.5 | 2 USD | 10 USD | 0.10 USD |
| Haiku 5.5 (prompt ≤100K) | 0.10 USD | 0.50 USD | 0.01 USD |
| Haiku 5.5 (prompt >100K) | 0.50 USD | 2.50 USD | 0.05 USD |

- Fable, Opus, Sonnet: no long-context surcharge.
- Batch API: 50% off both input and output.
- Prompt caching: 5-minute cache write = 1.25x input, 1-hour = 2x input.

### Two price traps
These apply when you pay per token for Claude models.
- **The 100K cliff of Haiku:** once a prompt exceeds 100K tokens (cache reads and writes included) the whole request costs 5x. A router on Haiku must keep the total prompt under 100K.
- **Cache hits of Fable and Opus:** 0.20 USD and 0.20 USD. For an agent with a large cached context the two differ mainly on output (40 USD against 20 USD): compare by output volume, not input price.

## Sources
- Claude: https://platform.claude.com/docs/en/about-claude/pricing
- Codex: https://developers.openai.com/codex/models
- Cursor: https://cursor.com/docs/models-and-pricing
- Antigravity: https://antigravity.google/docs/models
