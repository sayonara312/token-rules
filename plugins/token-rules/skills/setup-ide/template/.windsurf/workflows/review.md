---
description: Review changes before merge (use the strongest model)
---
1. Look at the diff of the current branch against the base branch.
2. Look for: bugs and edge cases, security risks, drift from the API contract or architecture, missing tests.
3. For each issue write: file:line, description, severity (high/medium/low), suggested fix.
4. Verdict: OK TO MERGE or NEEDS CHANGES.
Answer in the language the user writes in.
