<!-- Generated from rules/source.en.md by scripts/build.mjs, do not edit. -->

# Tools and sessions

## Notes per tool
- **Claude Code:** switch models with `/model`.
- **Codex:** switch models with `/model`, reasoning effort with `/model --reasoning=<level>` (Low, Medium, High, Extra High). Max gives the model more time to think. Ultra splits work across parallel subagents; it is not a higher reasoning level.
- **Cursor:** Composer and Grok are Cursor's own models and count against the weekly limit. Claude models are third-party: available from the Premium plan, hidden by default. Use Auto for Light and Standard work; pick a specific model for Deep work.
- **Antigravity:** Orchestrator pairs a planning model (default Gemini Neon; Carbon or Claude Opus selectable) with an execution model (default Gemini Hydrogen; Claude Sonnet selectable). Switch models with `/model`, effort with `/effort`. Free and Plus plans have only Hydrogen among the models in the table.

## Changing phase
- **Claude Code:** plan in plan mode, write the plan to a file, open a new session to implement.
- **Codex:** `/plan`, then choose "Yes, clear context and implement". `/review` uses the session model unless `review_model` is set.
- **Cursor:** Plan Mode (Shift+Tab), press "Save to workspace" to keep the plan as a handoff file.
- **Antigravity:** `/plan` creates an Implementation Plan for approval. Orchestrator switches between the planning and execution models by itself, so plan → code needs no new session.

## Multi-tier agent systems
1. Light tier classifies intent and picks tools.
2. Standard tier handles ordinary tasks.
3. Deep tier handles reasoning, complex code, review.
4. Top tier only for the hardest cases.

Agents with many tools (for example many MCP servers):
- Every tool definition is in the prompt on every turn. Use tool search or code mode to keep the router's prompt small. If the router is Haiku, keep the prompt under the price cliff (see models.md).
- Writing code that orchestrates many tools is implementation work: Standard tier.
- Code mode needs an isolated sandbox and makes each write hard to approve. An agent with a few tools does not need it.

## Managing sessions and context
Every turn sends the whole conversation again: the longer the session, the more each turn costs and the easier the model gets distracted.

| Situation | Action | Notes |
|---|---|---|
| Same task, context still useful | Continue | Rebuilding context costs time and tokens |
| The model just took a wrong turn | Rewind to before the failed attempt, prompt again with what you learned | Do not patch on top of the failure |
| Mid-task but full of logs and stale exploration | Compact (summarise) | Lossy; do it at a natural break |
| New, unrelated task | New chat | First write plan, decisions and remaining work to a file |
| Changing phase and model | New chat that reads the handoff file | Do not switch models mid-session, except Orchestrator |
| A step with lots of intermediate output where only the conclusion matters | Give it to a subagent | It has its own context and model |
| Large data, only the numbers matter | Write a script, print only the result | Raw data stays out of the context |
| Running in parallel, or trying another approach | Parallel session or fork | — |
| Finished, the result is in a commit or document | Delete the session | Delete at once if a secret was pasted; keep it if it is the only record of a decision |

| Action | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Rewind | `/rewind` or Esc twice | Esc twice with an empty input | `/rewind` | `/rewind` (`/undo`) |
| Compact | `/compact <instructions>` | `/compact` | `/summarize` (`/compress`) | `/compact` |
| New chat | `/clear` | `/new` or `/clear` | `/clear` (`/new`) | `/clear` (`/new`) |
| Fork | `/fork` | `/fork` | `/fork` | `/fork` (`/branch`) |
| Reopen an old session | `/resume` | `/resume` | `/resume` | `/resume` (`/switch`) |
| Subagent definitions | `.claude/agents/` | `.codex/agents/` | `.cursor/agents/` | `.agents/agents/` |

- The commands are those of the CLI; an IDE or app may lack some, so use the matching action in its interface.
- Only Claude Code takes "what to keep" instructions in the compact command. In other tools, have the agent write decisions and remaining work to a file first.
- Subagents: Claude Code and Cursor set `model` in the definition file; Codex sets `model` and `model_reasoning_effort` in TOML. Codex and Cursor use the parent session's model when it is empty.
- Deleting a session: Codex has `/delete` (permanent) and `/archive`; in other tools delete from the interface if possible.
- Claude Code: each model has its own cache, so after switching models mid-session the next turn re-reads the conversation without cache; `/rewind` keeps the cache. The cache expires after a pause (5 minutes or 1 hour): if you only need a few conclusions from an old session, a new session with handoff notes is cheaper.

## token-rules plugin only
Claude Code has checkers: `node lib/audit.mjs --days 14`, `node lib/simulate.mjs` (run in the plugin directory). Thresholds: `TOKEN_RULES_BUDGET`, `TOKEN_RULES_CTX_WARN`, `TOKEN_RULES_CTX_HARD`.

## Sources
- Claude Code: https://code.claude.com/docs/en/prompt-caching and https://claude.com/blog/using-claude-code-session-management-and-1m-context
- Codex: https://developers.openai.com/codex/cli/slash-commands
- Cursor: https://cursor.com/docs/cli/reference/slash-commands.md
- Antigravity: https://www.antigravity.google/docs/cli/reference
