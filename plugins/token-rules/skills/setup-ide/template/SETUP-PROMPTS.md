# Prompts that let the AI in your IDE do the setup

Open **the project to set up** in your IDE, then paste a prompt into the agent's chat box (Codex, Cursor, Copilot, Windsurf,
Gemini CLI, Antigravity). Replace `<TEMPLATE_DIR>` with the absolute path to the `template` folder of the setup-ide skill.

**Claude Code** needs no prompt to get the rules, subagents and hooks: the token-rules plugin handles them. Use
`/token-rules:setup-ide` to add the "This project" section or to clean up old hand-made copies.

> If the agent cannot read outside the project folder: copy the template set into the project root as `_setup-ide/`, then replace
> `<TEMPLATE_DIR>` in the prompt with `_setup-ide`. Delete `_setup-ide/` after setup.

---

## 1. Prompt to run every time (for every IDE)

Use this prompt **both the first time and later**: to set up a new project, after the template set in `<TEMPLATE_DIR>` has been
edited, or after the project's build/test commands have changed. Running it again does not duplicate content; it only updates what differs.

```text
Set up or update the model and subagent configuration for this project from the template set <TEMPLATE_DIR>.
This prompt can be run again: install what is missing; where it exists, only update what the template set or the project has changed.
Answer me in my own language: use the language of my other messages, not the language of this prompt.

1. Read <TEMPLATE_DIR>\README.md and <TEMPLATE_DIR>\AGENTS.md. Also read the project's existing AGENTS.md, CLAUDE.md
   and rules. If the project has its own rules about instruction files (protected files, a process for changing rules,
   a required diff review...), follow the project.
2. Find out which tool you are running in, then take only that tool's part:
   - Always take: AGENTS.md
   - Claude Code: only CLAUDE.md (the @AGENTS.md line). The token-rules plugin handles rules, subagents and hooks.
   - Codex: .codex/config.toml, .codex/agents/
   - Cursor: .cursor/rules/agents.mdc, .cursor/agents/
   - GitHub Copilot: .github/copilot-instructions.md, .github/agents/
   - Windsurf: .windsurf/rules/, .windsurf/workflows/
   - Gemini CLI: .gemini/settings.json, .gemini/agents/
   - Antigravity: .agents/rules/, .agents/workflows/
3. Compare each template file with the file in the project:
   - Missing → create it.
   - Already has a part taken from the template set (a previous run; recognize it by the sections "This project",
     "Model tiers", "Automatic model selection", "<Tool> only", the same headings in another language from an older
     template version, or a subagent file with the same name) → update exactly that part to match the current template set,
     do not add a second copy.
   - Exists but is the project's own content → do NOT overwrite and do NOT insert in the middle: append the new content
     at the end of the file.
   - JSON/TOML config file → merge by key and keep all existing keys. Point out any key that would change current behavior
     (for example a main session model that overrides the user-level model).
   Show me the diff of all files before saving and wait for my approval.
4. AGENTS.md has a "This project" section: language/framework, build, test and lint commands, taken from
   package.json / pyproject / *.csproj / Makefile... If the section exists, update it from the current config files.
   Where the old AGENTS.md says something different from the source (runtime version, package list...), report it;
   do not edit the old part yourself.
   Antigravity: copy the "This project" section into .agents/rules/agents.md.
5. Models: check that the model names in the subagent files exist in this tool. Change any name that does not exist to
   the closest model of the same tier (Deep / Standard / Light). Change models only in the tool's own config files;
   do NOT write account-specific model names into AGENTS.md.
   Cursor: check the model IDs in .cursor/agents/; change any ID that is not in Settings > Models to one of the same tier.
6. Report:
   - Files created / updated / appended to.
   - The model of each subagent (code-finder, architect, implementer, reviewer) and the main chat model; which ones changed.
   - What I need to do by hand. Always include: open a NEW session/chat so the tool loads the changed subagents and rules
     (an open session does not see them), then run the check prompt in section 4 of SETUP-PROMPTS.md.
     Add per tool: turn on the Always On rule, switch the model in the dropdown, /agents reload (Gemini CLI)...

Do not commit. Do not edit the project's code.
```

---

## 2. Short prompts by tool

Use these when you know which tool you are in.

**Codex**
```text
Copy from <TEMPLATE_DIR> into this project: AGENTS.md, .codex/config.toml, .codex/agents/.
If a file already exists, merge; do not overwrite. Add the project's build/test/lint commands to AGENTS.md.
Compare the model names in .codex/ with the /model list; change any name that does not exist and tell me.
Answer me in my own language: use the language of my other messages, not the language of this prompt.
```

**Cursor**
```text
Copy from <TEMPLATE_DIR> into this project: AGENTS.md, .cursor/rules/agents.mdc, .cursor/agents/.
If a file already exists, merge; do not overwrite. Add the project's build/test/lint commands to AGENTS.md.
Check that the model IDs in .cursor/agents/ are in Settings > Models; change any missing ID to one of the same tier.
List the IDs you chose.
Answer me in my own language: use the language of my other messages, not the language of this prompt.
```

**GitHub Copilot**
```text
Copy from <TEMPLATE_DIR> into this project: AGENTS.md, .github/copilot-instructions.md, .github/agents/.
If a file already exists, merge; do not overwrite. Add the project's build/test/lint commands to AGENTS.md.
Edit the model field in .github/agents/*.agent.md to match the names in my model picker.
Answer me in my own language: use the language of my other messages, not the language of this prompt.
```

**Windsurf**
```text
Copy from <TEMPLATE_DIR> into this project: AGENTS.md, .windsurf/rules/, .windsurf/workflows/.
If a file already exists, merge; do not overwrite. Add the project's build/test/lint commands to AGENTS.md.
Confirm that /plan, /implement and /review appear in the workflow list.
Answer me in my own language: use the language of my other messages, not the language of this prompt.
```

**Gemini CLI**
```text
Copy from <TEMPLATE_DIR> into this project: AGENTS.md, .gemini/settings.json, .gemini/agents/.
If a file already exists, merge; do not overwrite. Add the project's build/test/lint commands to AGENTS.md.
If subagents are not enabled, add "experimental": {"enableAgents": true} to .gemini/settings.json.
Then run /agents reload and list the available agents.
Answer me in my own language: use the language of my other messages, not the language of this prompt.
```

**Antigravity**
```text
Copy from <TEMPLATE_DIR> into this project: AGENTS.md, .agents/rules/, .agents/workflows/.
If a file already exists, merge; do not overwrite. Add the project's build/test/lint commands to AGENTS.md
and copy that section into .agents/rules/agents.md.
The agents.md rule already has trigger: always_on. Remind me to open a new conversation to check it.
Answer me in my own language: use the language of my other messages, not the language of this prompt.
```

---

## 3. One-time setup for all projects (user level)

Install once per machine and it applies to **all projects**, with no copying into each repo. A project with its own
rules/subagents wins. You can run it again when the template set changes. Claude Code: just install the token-rules plugin.

```text
Install the model and subagent configuration at USER LEVEL (applies to all projects) from the template set <TEMPLATE_DIR>,
for these tools: [Codex, Cursor, Antigravity — delete the ones you do not use].
Answer me in my own language: use the language of my other messages, not the language of this prompt.

1. Read <TEMPLATE_DIR>\README.md, <TEMPLATE_DIR>\AGENTS.md and each tool's part of the template set.
2. Shared rules = the template set's AGENTS.md + a "Scope of this file" section:
   - These are user-level rules; if a project has its own AGENTS.md / rules / subagents, the project rules win,
     and a project-level subagent overrides the user-level one with the same name.
   - If a project has no "This project" section yet, then before running tests / reporting done, read package.json /
     pyproject / *.csproj / Makefile… yourself to get the correct build/test/lint commands; do not guess.
3. Write to the right place for each tool:
   - Codex: ~/.codex/AGENTS.md (shared rules + a "Codex only" section), ~/.codex/agents/*.toml;
     in ~/.codex/config.toml only add [agents] max_threads = 3 if it is missing; do not change my model/effort.
   - Cursor: ~/.cursor/agents/*.md. Cursor has no user-level rule file → write the content for me to paste into
     Settings > Rules > User Rules.
   - Antigravity: ~/.gemini/AGENTS.md = the shared rules from step 2 + everything from the "Model per tier in Antigravity"
     heading to the end of the template set's .agents/rules/agents.md, without the note that points to AGENTS.md;
     subagents in ~/.gemini/config/agents/: code-finder (model: flash), architect +
     reviewer (model: inherit — the pro tier actually resolves to Flash; the rule reminds you to pick a Deep-tier model
     in the picker). For tools, use only names that appear in the docs (view_file, grep_search, run_command); a wrong
     tool name can make a subagent hang. Do not create implementer if you are not sure of the file-writing tool name.
     Workflows /plan, /review (step 0 asks: change the picker or move to Claude Code): copy .agents/workflows/plan.md, review.md
     → ~/.gemini/config/global_workflows/ (ask me if a file with the same name exists).
     Strong-model reminder hook: copy .agents/hooks/strong-model-hint.mjs + strong-model-hint.json → ~/.gemini/config/hooks/,
     register PreInvocation "strong-model-hint" in hooks.json (edit keywords in the .json file, not in the code).
     Real-model log hook: copy .agents/hooks/model-log.mjs → ~/.gemini/config/hooks/, register PostInvocation in
     ~/.gemini/config/hooks.json (merge if it exists) with an absolute path; the log is ~/.gemini/config/hooks/model-log.jsonl.
     Format: for events without a matcher, handlers go directly in the array, NOT wrapped in "hooks": [...]:
     {"model-log": {"PostInvocation": [{"type": "command", "command": "node <path>/model-log.mjs", "timeout": 10}]}}
     Antigravity does NOT run commands through a shell: do not put the path in double quotes (the " characters are kept);
     if the path contains spaces, use a .cmd wrapper file. Format / run errors only show up in %APPDATA%\Antigravity\logs\language_server.log ("Failed to parse hooks file").
4. Existing files: do not overwrite. Merge JSON/TOML files by key and keep all existing keys and hooks. Back up each file
   you will edit before writing. Show me the diff of all files and wait for my approval.
5. If a project already registers the same hook at project level → tell me to remove it, so messages do not show twice.
6. Report: files created / edited, model + effort of each subagent per tool, what I need to do by hand
   (paste the Cursor User Rules, open a new session/chat, run the check prompt in section 4).
```

> Copilot and Windsurf have no equivalent user-level subagent folder. Use the section 1 prompt for each project.

---

## 4. Check after setup

Run this in a **new session/chat** opened after setup. Subagents and rules are only loaded when a session starts,
so the session used for setup cannot call the new subagents.

```text
List the rules you are applying from AGENTS.md and the subagents you have, with each one's model.
Then give code-finder this task: "find the project's build config file", with the model ID it is running on in the last line.
If you cannot call code-finder, say why; do not use another agent instead.
Answer me in my own language: use the language of my other messages, not the language of this prompt.
```

If it works, you see the line `→ [code-finder · …]: ...` at the start of the answer, and code-finder's model is in the Light tier.
Claude Code: call `token-rules:code-finder` and run `/token-rules:doctor`. The `→` line only appears when `routing` is on; the
lines `↳ token-rules:code-finder · …` and `↳ main session · …` (real model read from the transcript) only appear when `showModel` is on.
If the agent does not mention AGENTS.md, says it has no code-finder, or the subagent runs on the wrong model → see
**Notes by tool** in [README.md](README.md).
