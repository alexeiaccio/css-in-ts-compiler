---
# cssints-cfbz
title: The dark theme's contrast pairs were never measured
status: completed
type: bug
priority: normal
created_at: 2026-12-05T13:06:57Z
updated_at: 2026-12-05T13:06:57Z
---

Taken from Argot's token pairs (docs/research/argot-comparison.md): `theme.ts` called `check.contrast` on the light theme's handles only, and `createGlobalTheme` carries no handles, so the dark tokens were never checked.

- [x] `contrastPairs` in `packages/ds/src/tokens.ts` (7 pairs with floors, `satisfies` the colour token names)
- [x] `theme.ts` loops over the list for the light theme at build time
- [x] `packages/ds/test/contrast.mjs` measures light **and** dark with the engine's maths; fails with `dark: muted on page is 1.35:1, under 4.5:1` when a dark token drifts
- [x] the one new pair (`muted` on `surface`, 4.5) holds in both modes
- [x] `packages/ds/vite.config.ts`: `defineConfig` from vite-plus with `PluginOption[]`, so tsc 5.9 stops reporting TS2321/TS2322/TS2353 on it
