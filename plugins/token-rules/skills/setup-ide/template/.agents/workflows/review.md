---
description: "Review changes before merge (recommended: Claude Opus or Gemini Carbon)"
---
0. **Choose the model first — required, do not skip this step.** Ask the user exactly this question (in the user's language):
   `Review needs a strong model. Choose: (1) switch the picker to Gemini Carbon / Claude Opus, or (2) move to Claude Code?`
   then STOP and wait for the answer.
   - (1): wait until the user says the picker is switched, then give the steps below to the `reviewer` subagent (`invoke_subagent`,
     Model `inherit`). When done, write: `→ Switch the picker back to a Standard-tier model`.
   - (2): write a handoff in a code block (goal, related files, what is known, work to do, done condition)
     for the user to paste into Claude Code, then stop. Do not do the steps below.
1. Look at the diff of the current branch against the base branch.
2. Look for: bugs and edge cases, security risks, drift from the API contract or architecture, missing tests.
3. For each issue write: file:line, description, severity (high/medium/low), suggested fix.
4. Verdict: OK TO MERGE or NEEDS CHANGES.
Answer in the language the user writes in.
