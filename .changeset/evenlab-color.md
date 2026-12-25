---
"@cssints/evenlab": minor
---

`@cssints/evenlab/color`: the JavaScript half of Evenlab 0.1 as build-time colour maths — `parse`, `toHex`, `toCss`,
`textOn`, `contrast`, `shades`, `gradient`, `scale`, `mix`, `chartColors`, `deltaE`, `gamutMap`, `maxChroma`,
`randomColor`, `labToLch`/`lchToLab`, `labToUniform`/`uniformToLab`, `simulateColorBlindness` and the conversions —
ported from `evenlab.js` (MIT, Copyright (c) 2026 The Evenlab authors) with the same formulas and constants. Colours go
in as CSS colour text or `[L, a, b]` triples, so tokens and themes can be computed from them: `shades()` gives 11 steps
with the colour itself among them, `chartColors()` `n` colours kept apart (also for colour blindness) and `on` a
background, `gradient()`/`scale()` equal `deltaE()` steps, `gamutMap()` keeps the lightness so the contrast does not
change. `scale()` returns Evenlab triples; the WebAssembly pixel-buffer kernels, `randomPalette`, `spreadColors`,
`cssGradient` and `hexForContrast` of the original are not ported.
