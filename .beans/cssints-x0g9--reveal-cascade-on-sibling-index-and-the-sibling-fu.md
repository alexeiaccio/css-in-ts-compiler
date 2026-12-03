---
# cssints-x0g9
title: 'reveal: cascade() on sibling-index(), and the sibling functions in the grammar'
status: completed
type: feature
priority: normal
created_at: 2026-12-03T11:19:46Z
updated_at: 2026-12-03T11:20:33Z
---

The one idea of morello.dev/blog/rewriting-awesome-reveal worth porting (the rest is a verdict in cssints-pmt4).

- [x] css-grammar: sibling-index() and sibling-count() as math functions (integers, no arguments), type-level and twin
- [x] cases.ts: four values and one runtime-only rejection; the shared table drives both twins
- [x] reveal: cascade(<time>) on reveal() and appear(), the delay from sibling-index() with no script
- [x] docs: README (a rule for cascade()), docs/API.md row, the member JSDoc
- [x] checks: css-grammar test + bench, reveal test (4 target sets), typecheck, docs.mjs

## Summary of Changes

`packages/css-grammar/src/twin-core.ts`: `sibling-index` and `sibling-count` join the `MATH` set, and `call()` answers
`takes no arguments` for anything but `)` — they return a number (an integer, and a calc type has no integer).
`src/css.ts`: the `MathFn` union carries both names, so the type-level twin accepts them.
`test/cases.ts`: four accepted values (`calc((sibling-index() - 1) * 50ms)`, `calc(sibling-count() * 50ms)`, a
`z-index` and a length) and one runtime-only rejection, `calc(sibling-index(1) * 50ms)`, because the types read a call's
arguments as balanced tokens.

`packages/reveal/src/index.ts`: `cascade(<time>)` on `reveal()` and `appear()`. The kernel declares
`animation-delay: var(--_c)` after the `animation` shorthand and the method writes
`calc((sibling-index() - 1) * <time>)` into `--_c`; a method may not set a property its kernel sets, so the declaration
had to move into the kernel.

Checks: `bun run test` in css-grammar (350 shared cases, 85 runtime-only, tsc 5.9) and its `bench`; `node test/reveal.mjs`
in all four target sets, including the new `list` fixture and the two conflict messages; `node ../../scripts/typecheck.mjs`;
`node test/docs.mjs` in cssints.
