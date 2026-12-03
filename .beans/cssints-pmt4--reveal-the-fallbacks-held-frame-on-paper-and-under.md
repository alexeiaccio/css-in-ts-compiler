---
# cssints-pmt4
title: 'reveal: the fallback''s held frame, on paper and under the keyboard'
status: completed
type: bug
priority: normal
created_at: 2026-12-03T11:11:10Z
updated_at: 2026-12-03T11:11:28Z
---

From morello.dev/blog/rewriting-awesome-reveal (the zero-dependency rewrite of react-awesome-reveal).

- [x] @media print drops the fallback animation: an entrance held below the fold printed as an empty block
- [x] :focus-within runs it: a keyboard user tabbing into a held element landed in a box at opacity 0
- [x] test/reveal.mjs asserts both rules in the emitted sheet; test/browsers.mjs asserts the behaviour (print emulation, focus from inside)
- [x] verdict on the rest of the article (SSR hold, adapters, cascade, gzip budget, skills in packages)

## Verdict

The SSR hold the article needed for unattached server markup has nothing to do here: our hiding is opt-in by the script
(`data-reveal` on `<html>`), so markup that never hydrates is never held, and `scripting: none` needs no rule. A package
per framework is not a shape this repository has — the CSS is the feature (`appear()` already equals the fallback's
play-once on the targets that lack triggers).

Not ported, with the reason recorded in `docs/wayfinder.md`: `cascade` needs `sibling-index()` in the value grammar
(today the twin answers `sibling-index() is not a math function`; Baseline 2026-08-18), and a gzip budget beside
`test/perf.mjs`, which measures per-module cost rather than bytes.

## Summary of Changes

`packages/reveal/src/index.ts`: the fallback's rule is one `held` string now — paused until `data-reveal-in`,
`animation: none` under `@media print` (paper cannot scroll into an entrance), and `animation-play-state: running` under
`:focus-within` (a keyboard user tabbing into a held element saw opacity 0). Both kernels use it, so a target that has
the feature carries neither.

`test/reveal.mjs` asserts the emitted sheet exactly, per target set. `test/browsers.mjs` gains the behaviour: opacity 1
under `emulateMedia({ media: "print" })`, back to 0 on screen, and 1 after `focus()` from inside the box (fixture
`test/fixtures/app.js` gained the button). Chrome is not installed on this machine, so the browser run is unverified
here; `bun run test:browsers` on a machine with browsers checks it.
