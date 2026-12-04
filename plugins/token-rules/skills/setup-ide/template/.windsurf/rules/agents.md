---
trigger: always_on
---
Follow all rules in AGENTS.md at the root folder (Windsurf also reads the root AGENTS.md by itself).

Windsurf only:
- Windsurf cannot set a model per agent. When the routing table in AGENTS.md picks a tier different from the current model,
  write `→ Please switch to [tier]: reason` at the start of your reply, then wait for the user to switch in the dropdown under the Cascade chat box.
- Use workflows for repeated processes: /plan, /implement, /review (in .windsurf/workflows/).
