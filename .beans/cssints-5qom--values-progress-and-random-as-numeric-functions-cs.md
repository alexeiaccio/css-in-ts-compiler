---
# cssints-5qom
title: 'values: progress() and random() as numeric functions (css-values-5)'
status: todo
type: feature
priority: normal
created_at: 2026-12-07T12:15:47Z
updated_at: 2026-12-07T12:15:47Z
---

Two numeric functions of css-values-5 that a CSS-written shader harness leans on (the uniforms page computes a phase
and a blend with them). Both fail today:

  width: progress(1, 2, 3)  ->  width: unexpected "progress(1" in "progress(1, 2, 3)", expected auto | <length-percentage> | …
  opacity: random(0.2, 0.8) ->  opacity: unexpected "random(0.2" in "random(0.2, 0.8)", expected <opacity-value>

Neither is a missing grammar string that no one wired up: mdn-data 2.27.1 has no entry for either, and extract.mjs adds
functions from mdn-data's functions.json only (`for (const n of Object.keys(FN)) if (!MATH(n)) addS(n)`), while
`MATH` itself is decided by a `<calc-sum>` in the mdn-data grammar. So nothing in that path ever names them.

What the sources do have (@webref/css 8.7.5, verbatim):

- `progress() => progress(no-clamp? <calc-sum>, <calc-sum>, <calc-sum>)` — a number in 0..1, `no-clamp` keeps it outside.
- `random()   => random( <random-key>? , <calc-sum>, <calc-sum>, <calc-sum>? )` — a seed key, from, to, and an optional step.

BCD 8.1.3: `css.types.progress` chrome 138, firefox 155, safari 26 (shipped); `css.types.random` chrome *preview*,
firefox *preview*, safari 26.2 — so progress() gets a support warning only on old targets, random() on almost every
released one, which is honest (the page's own Chromium is ahead of stable).

Where they go: both are numeric — they stand wherever `<number>` (or a `<calc-sum>`) does, exactly like `calc()`, so the
place is the math family, not a `<progress()>` type in a property grammar:

- `packages/css-grammar/src/css.ts`: `MathFn` (the union `MathCall` tests) and the `Numeric` note beside it.
- `packages/css-grammar/src/twin-core.ts`: the math scan's function set and the kind each returns (a number; `random()`
  over colours, if we take that form too, would be a colour — check the spec before deciding).
- `scripts/extract.mjs`: their grammar into `syntaxes` (webref's, verbatim), so a diagnostic can name the arguments.
- `test/cases.ts`: `opacity("random(0.2, 0.8)")`, `width("calc(progress(0, 10px, 100px) * 1)")`? — the exact asset
  forms from the spec's examples, plus a negative (`progress(1, 2)`).

Do:
- [ ] decide whether `random()` may return a `<color>` (css-values-5 §random: `<random()>` yields a number unless the
      arguments are colours); if yes, the twin's kind is not a single one
- [ ] `MathFn` + `MathCall`, and the twin's scan, with webref's argument grammars in `syntaxes`
- [ ] `bun run extract` if `syntaxes` changes, then `bench` (a widened math family is paid by every value that uses math)
- [ ] cases in `test/cases.ts` for both twins, and a support check (`support("opacity", "random(0.2, 0.8)")` names
      `css.types.random` on chrome 154)
