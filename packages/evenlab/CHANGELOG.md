# @cssints/evenlab

## 0.55.0

### Minor Changes

- ca1939b: `@cssints/evenlab/color`: the JavaScript half of Evenlab 0.1 as build-time colour maths — `parse`, `toHex`, `toCss`,
  `textOn`, `contrast`, `shades`, `gradient`, `scale`, `mix`, `chartColors`, `deltaE`, `gamutMap`, `maxChroma`,
  `randomColor`, `labToLch`/`lchToLab`, `labToUniform`/`uniformToLab`, `simulateColorBlindness` and the conversions —
  ported from `evenlab.js` (MIT, Copyright (c) 2026 The Evenlab authors) with the same formulas and constants. Colours go
  in as CSS colour text or `[L, a, b]` triples, so tokens and themes can be computed from them: `shades()` gives 11 steps
  with the colour itself among them, `chartColors()` `n` colours kept apart (also for colour blindness) and `on` a
  background, `gradient()`/`scale()` equal `deltaE()` steps, `gamutMap()` keeps the lightness so the contrast does not
  change. `scale()` returns Evenlab triples; the WebAssembly pixel-buffer kernels, `randomPalette`, `spreadColors`,
  `cssGradient` and `hexForContrast` of the original are not ported.

### Patch Changes

- cssints@0.55.0

## 0.54.0

### Minor Changes

- 473ec97: `evenlch()`: Evenlab 0.1 in CSS only, a chain member of `cssints/plugin` `scope()`. The kernel is 23 `@property`
  numbers and `calc()`s (the original `evenlab.css`, MIT, Copyright (c) 2026 The Evenlab authors, ported and namespaced)
  and computes `--evenlab-color` (a `color(srgb-linear … / alpha)`, fitted at the same luminance; Display P3's limits on a
  wide-gamut screen) and `--evenlab-text` (white below lightness .4937 and black above, at least 4.5 : 1). `l`, `c`, `h`
  and `alpha` set the four numbers, each once, in any order; they inherit, so a parent's hue reaches everything inside
  and a method goes inside a condition. Chrome 120, Safari 16.4, Firefox 128 and later (`requires` warns for the six
  features). No JavaScript.

### Patch Changes

- cssints@0.54.0
