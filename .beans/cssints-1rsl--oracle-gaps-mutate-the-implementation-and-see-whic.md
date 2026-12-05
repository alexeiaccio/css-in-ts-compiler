---
# cssints-1rsl
title: 'oracle-gaps: mutate the implementation and see which checks stay green'
status: in-progress
type: feature
priority: high
created_at: 2026-12-05T10:22:54Z
updated_at: 2026-12-05T10:22:54Z
---

The second verification loop we do not have: nothing today asks whether a mutated widget would still pass. Add a runner with a table of {file, find, replace, suite}: apply one textual mutant at a time, run that suite, restore the file in a finally, and report the survivors. A survivor is a hole in a spec (or a lawful alternative that must be written down).

- [ ] script at scripts/oracle-gaps.mjs: table, one mutant at a time, restore in finally, exit 1 on survivors
- [ ] the runner's own check (`--self-check`: every find occurs exactly once, restores cleanly, no git dirt)
- [ ] mutants for packages/headless (tabs: roving/tabindex/firstEnabled) and packages/graph-layout (minimizeCrossings rounds/final guard)
- [ ] run it, record survivors and their verdicts (spec bug vs lawful) in docs/wayfinder.md
- [ ] npm script + a line in AGENTS.md Commands
