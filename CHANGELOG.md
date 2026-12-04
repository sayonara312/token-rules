# Changelog

All notable changes to the `token-rules` plugin. Versions follow [Semantic Versioning](https://semver.org/).

## [2.1.0] - Unreleased

### Upgrading from 2.0
English is now the default language. Vietnamese users set `"language": "vi"` in `~/.token-rules/config.json`, or the
variable `TOKEN_RULES_LANG=vi`. `migrate --from nura` writes it for you; no other upgrade step does, so token-rules 2.0.x
users get English unless they set it.

### Added
- **Language setting.** User-facing text from hooks, `doctor`, `migrate`, `build` and the audit/usage reports now
  comes from locale files (`plugins/token-rules/locales/en.json`, `vi.json`). Choose the language with
  `TOKEN_RULES_LANG`, the plugin option `language`, or `"language"` in `~/.token-rules/config.json`.
  Supported: `en`, `vi`.
- `doctor` shows the active language and where it was set (environment, config or default).
- Tests for locale parity (same keys and placeholders in every language), language resolution order, and English
  hook output.
- Plugin option `language` (`auto`, `en`, `vi`) in the plugin settings.
- Vietnamese READMEs (`README.vi.md`, `plugins/token-rules/README.vi.md`) and a translation glossary
  (`docs/i18n/glossary.md`).
- `migrate --from nura` also writes `language: vi`, because `nura-setup-ide` was Vietnamese only. A language you
  already set is kept.

### Changed
- **English is now the default language.** Before 2.1.0 all output was Vietnamese. To keep Vietnamese, set
  `"language": "vi"` in `~/.token-rules/config.json` or `TOKEN_RULES_LANG=vi`.
- Rules, agents, skills, `setup-ide` templates, plugin manifests and READMEs are now written in English. The
  Vietnamese rules are still available: `rules/source.md` is split into `rules/source.en.md` (source of truth) and
  `rules/source.vi.md`. A block missing from a language falls back to English.
- Detection of your own routing section now looks for `## Automatic model selection` or
  `## Delegation (token-rules)` (and the Vietnamese headings), no longer a bare `## Delegation` or
  `## Model selection`.
- `setup-ide` still recognizes sections installed with the older Vietnamese templates, so running it again does
  not add them twice.
- Code comments are in English.
- `models.json`: `tierNames` replaced by `tiers`; tier display names live in the locale files.
- `config/routing.json`: keyword lists are in English and each rule has an `id`; Vietnamese keyword lists moved to
  `locales/routing.vi.json`. Keyword hints match prompts in **every** supported language, whatever the display
  language, so Vietnamese prompts still get tier and effort hints with the English default.
- Light-tier keywords `classify`, `tag`, `extract` narrowed to phrases (`classify these`, `add tags`,
  `extract fields`), so prompts like "tag this release" are no longer sent to the light tier.
- Prices and tiers in `models.json` re-checked on 2026-12-04.
- `doctor` and `setup-ide` set `disable-model-invocation: true`: run them with `/token-rules:doctor` and
  `/token-rules:setup-ide`. In Claude Code they no longer start from a plain sentence.
- Shorter text loaded into sessions: the `model-selection-rule` description, the role list and intro line of the
  session-start rules, and the `token-guard` note to the agent. Tests set character ceilings for them.
- Version 2.1.0 in the three plugin manifests; descriptions read "token-rules by Nura" (plugin name, commands and
  config keys are unchanged). The Claude Code manifest adds `homepage` and more keywords.

### Documentation
- `SECURITY.md` and `SECURITY.vi.md`: what the plugin reads, writes and sends.
- README: upgrade note, compatibility table that marks features without a 2.x real-session check as untested,
  "Principles", "How token-rules is different" and "Built-in features and alternatives".

### Fixed
- The "missing block" error names the rules file that opens the broken block instead of always `source.en.md`.
- Quoted the `description` in the Antigravity workflow templates, which was not valid YAML.

### Cache, repeated text and preload (also new in 2.1.0)
- **Cold-cache warning** (Claude Code, `guard`): when a prompt comes after the prompt cache has expired (5 minutes or
  1 hour, read from the transcript) and the context is 50K or more, one line shown to you only, with the context size and,
  for a priced model, the estimated rewrite cost. It appears after the prompt is sent, so stopping the turn may not avoid the cost: its use is for the next time.
  Not yet checked in a live session, including whether the desktop app shows it.
- With `routing` on, the model/effort line is added when the model or effort changes, when there is a hint, after a
  compaction, or every 10th prompt, instead of on every prompt; the sentence is also shorter.
- `audit.mjs` ends with a "Preloaded text" section (memory files and `@import`s, memory index, skill/command/agent
  descriptions per plugin, SessionStart hook text read from transcripts, declared MCP servers; unmeasurable parts are marked as such) and takes `--cwd DIR`.

## [2.0.1]

Earlier versions were released without a changelog. See the commit history:
`git log --oneline` (version commits start with `token-rules <version>:`). Highlights:

- 2.0.1: `doctor` no longer reports duplicate hooks that the plugin already silences.
- 2.0.0: `model-selection-rule` and `nura-setup-ide` merged into one `token-rules` plugin.
- 1.3.0: Antigravity: reads the conversation database, converts tokens to cost, cross-checks token counts.
- 1.2.0: model data moved to `models.json`; unknown models no longer break the hooks.
- 1.1.0: hooks and token measurement for Codex and Antigravity; rules loading for Cursor.
