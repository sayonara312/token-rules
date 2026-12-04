# Translation glossary

The English files are the source of truth. Translate the meaning; keep sentences short and imperative.
To add a language, add files only: `plugins/token-rules/locales/<code>.json`, `plugins/token-rules/rules/source.<code>.md`
and `README.<code>.md`. A rules block that is missing falls back to English. The `language` userConfig options in
`plugins/token-rules/.claude-plugin/plugin.json` list the codes offered in the plugin settings.

| English term | Meaning | Translate? |
|---|---|---|
| session | One conversation with the agent, from start until it is cleared or closed | yes |
| outcome | The one result a session is meant to deliver | yes |
| budget | Spending limit of a session, in USD at API prices | yes |
| context | The text the model re-reads on every turn | yes |
| handoff | Notes that let a new session continue the work | yes |
| subagent | A helper agent with its own context and model | yes |
| tier: Light, Standard, Deep, Top | Model strength levels | yes (`tier.*` keys must match the rules) |
| effort | Reasoning level setting of a model (low … max) | the word yes, the values no |
| hook | Script the tool runs on an event | no |
| skill | Packaged instructions the agent can load | no |
| brief | Task description for a subagent: goal, file scope, constraints, done condition | yes |
| R1, R2 | The two core rules | no |
| architect, code-finder, implementer, reviewer | Role (agent) names | no |

Never translate command names, slash commands, skill names, config keys, environment variables, file names or placeholders
(`{name}`, `{{NAME}}`).

Keep `session.ownMark` (the delegation headings) and `tools.ruleMark` (the R1 line) in step with
`rules/source.<code>.md`: they detect rules a user has already copied.

Size of the injected English session-start rules (default settings): 1219 characters, 1227 bytes, about 305 tokens
(estimate: characters / 4; no tokenizer was available). Keep each translation within 1.3 times this.
