---
# cssints-po60
title: The cssints bench harness declares neither node types nor a target
status: completed
type: bug
priority: normal
created_at: 2026-12-05T12:43:17Z
updated_at: 2026-12-06T06:17:54Z
---

`node ../css-grammar/bench/budget.mjs bench` fails before any budget comparison: the shared flags pass no `--types node` and no `--target`, so on `frame.ts`, `surface.ts`, `plugins.ts` and `plugins-defs.ts` tsc 5.9 reports **15** `TS2802` errors (ES5 default, `for…of` over Sets/iterators) and the native compiler **2** (`process` is not declared; css-grammar's `browsers.ts`/`support.ts` since `6a381e2fc`). The recorded numbers in `packages/cssints/bench/budget.json` were never produced by a clean run of the current sources.

- [x] measure first: instantiations per file with `--types node`, with `--target es2022`, and with both, for tsc 5.9 and native 7.1.1-rc — the numbers before touching the flags
- [x] add the flags the files actually need; a `--target` changes which lib files load, so decide it once for both directories
- [x] rebaseline `packages/cssints/bench/budget.json` and `packages/css-grammar/bench/budget.json` with `--update` in one deliberate commit, numbers in docs/wayfinder.md
- [x] check the `expectedErrors` map still describes what the files are: `err.ts` 3 and `errors.ts` 12 are fixtures, the rest must be 0
- [x] a CI job or a note: `bench` runs nowhere today, which is how this stayed unseen

## Summary of Changes

The harness passes `--target es2022 --types node`, the values both packages' tsconfigs already declare. Measured on the four failing files, both compilers: tsc 5.9 had 15 TS2802 with no target (0 with `es2022`, still 15 with node types alone); the native compiler had 2 `process` errors with no types (0 with node types, still 2 with `es2022` alone). Both flags: 0 and 0.

Rebaselined with `--update` in both directories: `frame.ts` 199 827 → 211 221 (tsc) and 216 252 → 217 903 (native), `chain.ts` 273 741 → 274 557, `errors.ts` 322 932 → 330 326, css-grammar `wide.ts` 955 747 → 969 834, `b200.ts` 223 983 → 228 816. `expectedErrors` unchanged, `bun run bench` 3/3 green, no OVER and no errors row.

CI: `.github/workflows/bench.yml` runs `bun run bench` when the bench dirs, the engines' sources or `bun.lock` change. Numbers and the four-flag matrix are in `docs/wayfinder.md`.
