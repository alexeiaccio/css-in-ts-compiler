---
# cssints-po60
title: The cssints bench harness declares neither node types nor a target
status: todo
type: bug
priority: normal
created_at: 2026-12-05T12:43:17Z
updated_at: 2026-12-05T12:43:17Z
---

`node ../css-grammar/bench/budget.mjs bench` fails before any budget comparison: the shared flags pass no `--types node` and no `--target`, so on `frame.ts`, `surface.ts`, `plugins.ts` and `plugins-defs.ts` tsc 5.9 reports **15** `TS2802` errors (ES5 default, `for…of` over Sets/iterators) and the native compiler **2** (`process` is not declared; css-grammar's `browsers.ts`/`support.ts` since `6a381e2fc`). The recorded numbers in `packages/cssints/bench/budget.json` were never produced by a clean run of the current sources.

- [ ] measure first: instantiations per file with `--types node`, with `--target esnext`, and with both, for tsc 5.9 and native 7.0.2 — the numbers before touching the flags
- [ ] add the flags the files actually need; a `--target` changes which lib files load, so decide it once for both directories
- [ ] rebaseline `packages/cssints/bench/budget.json` and `packages/css-grammar/bench/budget.json` with `--update` in one deliberate commit, numbers in docs/wayfinder.md
- [ ] check the `expectedErrors` map still describes what the files are: `err.ts` 3 and `errors.ts` 12 are fixtures, the rest must be 0
- [ ] a CI job or a note: `bench` runs nowhere today, which is how this stayed unseen
