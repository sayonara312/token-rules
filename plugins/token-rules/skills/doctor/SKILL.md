---
name: doctor
description: Check that the token-rules plugin works — node, plugin enabled, which keys are on, hooks seen in the transcript, old versions (nura-setup-ide, model-selection-rule, sayonara-setup) or duplicate hooks/subagents, where the rules come from, models by tier. Use when the ↳ or → lines are missing, the rules are not loaded, after installing/updating/migrating the plugin, or when the user calls /token-rules:doctor.
disable-model-invocation: true
---

# doctor

Answer in the language the user writes in.

Run the check script (read-only, changes nothing), passing the current project directory:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/doctor.mjs" --cwd "<current working directory, absolute path>"
```

Then tell the user:
- Paste the whole result table (each line `OK` / `WARN` / `FAIL`) in a code block.
- For each `WARN` / `FAIL` line: say briefly what it breaks and how to fix it (the script's `→` line).
- Do not edit config files (`settings.json`, `CLAUDE.md`, `~/.claude/agents/`) or remove plugins yourself: propose it and
  wait for approval. To clean up old versions, suggest `/token-rules:setup-ide user`.

Reading the result:
- The "features" line shows which keys are on. `routing`, `showModel`, `nudge` are off by default: no `→` or `↳` line
  while the key is off is correct. Turn them on with `/plugin configure token-rules@token-rules`,
  `~/.token-rules/config.json` or the project's `.claude/token-rules.json`.
- The "hooks firing" line reads the newest transcript of this directory. A new session with no message sent yet has no
  `UserPromptSubmit` / `Stop` record: run doctor again after one reply.
