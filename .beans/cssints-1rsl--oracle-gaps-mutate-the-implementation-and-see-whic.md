---
# cssints-1rsl
title: 'oracle-gaps: mutate the implementation and see which checks stay green'
status: completed
type: feature
priority: high
created_at: 2026-12-05T10:22:54Z
updated_at: 2026-12-05T10:39:45Z
---

The second verification loop we do not have: nothing today asks whether a mutated widget would still pass. Add a runner with a table of {file, find, replace, suite}: apply one textual mutant at a time, run that suite, restore the file in a finally, and report the survivors. A survivor is a hole in a spec (or a lawful alternative that must be written down).

- [ ] script at scripts/oracle-gaps.mjs: table, one mutant at a time, restore in finally, exit 1 on survivors
- [ ] the runner's own check (`--self-check`: every find occurs exactly once, restores cleanly, no git dirt)
- [ ] mutants for packages/headless (tabs: roving/tabindex/firstEnabled) and packages/graph-layout (minimizeCrossings rounds/final guard)
- [ ] run it, record survivors and their verdicts (spec bug vs lawful) in docs/wayfinder.md
- [x] npm script `oracle:gaps` + a line in AGENTS.md Commands

## Summary of Changes

`scripts/oracle-gaps.mjs` (commit `6dd4d048`, `bun run oracle:gaps`): one textual mutant at a
time over a table of `{file, find, replace, suite, expected, why}`, every suite calibrated on
the clean tree first (a red suite cannot judge a mutant), the file restored in a `finally`,
`--self-check` for the table itself (5/5, no browser), `--only <id>` and `--list`.

First run, five mutants over two suites — 3 killed, 1 hole, 1 equivalence:

- `tabs/roving` **survived all 45 tests** of `tabs.browser.test.tsx`: `roving()` returning
  `selected()` leaves a *controlled* selection pointing at a disabled tab on the tab stop.
  The rule was written in `src/tabs.ts` ("a disabled tab never takes the tab stop", base-ui's)
  and only arrow navigation was checked. One test added (`value: 1, disabled: [1]` →
  `focusgroupstart` on tab 0) and the mutant dies. `tabs/tabindex` — killed.
- `graph-layout/no-guard` — killed. `single-sweep` — lawful: the contract is the direction,
  not the depth (bench: 23 681 crossings in four rounds, 26 367 in one, over 1000 graphs; no
  test pins the number, deliberately). `no-tie-break` — lawful: the sort is stable and the
  blocks arrive in model order.

Cost: 1 m 51 s for the two tabs mutants plus calibration (37 s a run), 0.7 s for graph-layout.

Gates: `bun run lint` 0/0, `lint:flakes` 0/0, `lint:comments` 6 874 unchanged, `fmt:check`,
`diff:check` clean, `@cssints/headless` **1 509 passed / 85 files** (one more than before),
`packages/headless` tsc 5.9 clean, `graph-layout` properties on 400 graphs and 8 shapes.

Not covered, and left as it should be: a mutant's kill is judged by exit status, so a suite
that crashes for an unrelated reason reads as killed — the calibration run is what makes that
visible, and a per-mutant baseline would be the next step if it ever misleads. The tool also
cannot find a missing test for behaviour that no mutant in the table touches; the table is
the judgement, which is why every lawful survivor has to say why.
