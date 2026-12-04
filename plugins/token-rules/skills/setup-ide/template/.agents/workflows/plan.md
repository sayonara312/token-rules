---
description: "Plan and split the work before coding (recommended: Claude Opus or Gemini Carbon)"
---
0. **Choose the model first — required, do not skip this step.** Ask the user exactly this question (in the user's language):
   `Planning needs a strong model. Choose: (1) switch the picker to Gemini Carbon / Claude Opus, or (2) move to Claude Code?`
   then STOP and wait for the answer.
   - (1): wait until the user says the picker is switched, then give the steps below to the `architect` subagent (`invoke_subagent`,
     Model `inherit`). When done, write: `→ Switch the picker back to a Standard-tier model`.
   - (2): write a handoff in a code block (goal, related files, what is known, work to do, done condition)
     for the user to paste into Claude Code, then stop. Do not do the steps below.
1. Read the user's request and the related files (only the parts you need).
2. Propose an approach, state the main risks and the architecture choices.
3. Split into small tasks. For each task write: goal, file scope, constraints, done condition.
4. Mark which tasks can run in parallel (no shared files, no dependency on each other).
5. Stop and wait for the user to approve the plan.
Answer in the language the user writes in.
