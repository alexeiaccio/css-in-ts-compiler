# @cssints/evenlab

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
