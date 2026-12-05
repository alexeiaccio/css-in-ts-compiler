---
"@cssints/ds": minor
---

`@cssints/ds`: the contrast pairs are data (`contrastPairs` in `src/tokens.ts`, seven pairs with their
floors) and they are checked in **both** modes. `theme.ts` keeps the build-time check for the light theme
with `check.contrast`; `test/contrast.mjs` measures light and dark with the engine's own WCAG maths, so
the dark tokens can no longer drift unseen — a `muted` of `oklch(0.30 0 0)` in the dark theme now fails
with `dark: muted on page is 1.35:1, under 4.5:1`. The list gains `muted` on `surface` at 4.5, which
holds in both modes.
