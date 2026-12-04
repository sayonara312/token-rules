@AGENTS.md

## Claude Code only

- The token-rules plugin handles session-start rules, subagents and hooks: do not copy `.claude/agents/`, hooks or the session model into the project.
- Parallel runs: in the CLI use `claude --worktree`, one per terminal; in the desktop app ask the lead session to create child sessions, with one worktree per coding session.
- Check your remaining quota with `/usage`.
