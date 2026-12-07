---
# cssints-5qom
title: 'values: progress() and random() as numeric functions (css-values-5)'
status: completed
type: feature
priority: normal
created_at: 2026-12-07T12:15:47Z
updated_at: 2026-12-07T12:41:45Z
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
- [x] decide whether `random()` may return a `<color>` (css-values-5 §random: `<random()>` yields a number unless the
      arguments are colours); if yes, the twin's kind is not a single one
- [x] `MathFn` + `MathCall`, and the twin's scan, with webref's argument grammars in `syntaxes`
- [x] `bun run extract` if `syntaxes` changes, then `bench` (a widened math family is paid by every value that uses math)
- [x] cases in `test/cases.ts` for both twins, and a support check (`support("opacity", "random(0.2, 0.8)")` names
      `css.types.random` on chrome 154)

## Summary of Changes

**`random()` stays numeric.** Took webref's grammar as the source (`random( <random-key>? , <calc-sum>, <calc-sum>,
<calc-sum>? )`): a `--seed` first, at least two sums, at most three, and the result has the kind of the arguments —
`random(10px, 20px)` is a length, `random(1, 10px)` is an error. The spec's colour form is not in webref and is not
added; if it ships, it is a new decision, because a colour-producing `random()` is a second kind in the twin.

**What went where.** Both are math calls, not types of their own: `MATH` in `twin-core.ts` names them and its `call()`
knows the shapes (`progress()`: the optional leading `no-clamp`, three sums of one type, a `<number>`;
`random()`: the optional `--seed`, two or three sums of one type, their kind); `MathFn` in `css.ts` makes the call
stand where a numeric does. `syntaxes` needed nothing — a math call is read by the scan, not by a grammar — so no
`extract` run.

**Known and pre-existing:** a unitless `0` does not mix with lengths in the twin (`calc(0 + 10px)` and
`min(0, 10px)` already failed), so `progress(0, 10px, 100px)` does too; `progress(0px, 10px, 100px)` is fine.

Measured: 372 shared cases (366), 90 runtime-only (86), the four negatives arity/kind are runtime-only (the types take a
math call as a number); `empty.ts` 26 747 -> 26 755, `math.ts` 20 381 -> 20 499 (+0.6 %), all fifteen in the band; end to
end `opacity:random(0.2, 0.8)` and `width:calc(progress(0px, 10px, 100px) * 100px)` reach the sheet, and
`support("opacity", "random(0.2, 0.8)")` names `css.types.random` on chrome 154 and safari 26.
