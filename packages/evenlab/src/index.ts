/**
 * `@cssints/evenlab`: Evenlab 0.1 in CSS only, ported from `evenlab.css` (SPDX-License-Identifier: MIT, Copyright (c)
 * 2026 The Evenlab authors). Evenlab's lightness is CIE L*: one lightness is one luminance and so one contrast, in
 * every hue, and changing the hue at one lightness keeps the contrast. A chroma the screen cannot show is fitted at the
 * same lightness (toward its gray), so it never changes the contrast either.
 *
 * It is one kernel of `@property`-registered numbers and `calc()`s, and one chain member, `evenlch()`, whose methods
 * set the three numbers (`--evenlab-l`, `--evenlab-c`, `--evenlab-h`, and `--evenlab-alpha`); the kernel computes
 * `--evenlab-color` (a `color(srgb-linear …)`, Display P3 on a wide-gamut screen) and `--evenlab-text` (black or white,
 * whichever reads better, at least WCAG 4.5 : 1). The numbers inherit, so a parent's hue reaches everything inside it.
 */
import { scope } from "cssints/plugin";

const AT_PROPERTY = `@property --_l { syntax: "<number>"; inherits: true; initial-value: .5 }
@property --_c { syntax: "<number>"; inherits: true; initial-value: 0 }
@property --_h { syntax: "<number>"; inherits: true; initial-value: 0 }
@property --_alpha { syntax: "<number>"; inherits: true; initial-value: 1 }
@property --_ev-open { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-share { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-cos { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-sin { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-angle { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-a { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-b { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-fl { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-fy { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-fs { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-l { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-y { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-s { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-red { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-green { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-blue { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-high { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-low { syntax: "<number>"; inherits: false; initial-value: 0 }
@property --_ev-fit { syntax: "<number>"; inherits: false; initial-value: 1 }`;

const CORE = `&, &::before, &::after, &::backdrop, & *, & *::before, & *::after { --_ev-open: calc(var(--_c) / max(1.3 - 1.5 * var(--_c), .1)); --_ev-share: calc(var(--_ev-open) / (1 + var(--_ev-open))); --_ev-cos: cos(var(--_h) * 1deg); --_ev-sin: sin(var(--_h) * 1deg); --_ev-angle: calc(var(--_h) * .017453293 - var(--_ev-share) * (-.0292 - .1398 * var(--_ev-cos) - .0754 * var(--_ev-sin)) - (var(--_l) - .5) * (.0557 - .0988 * var(--_ev-cos) - .2376 * var(--_ev-sin)) - exp(-4 - 4 * var(--_ev-sin)) * (.1603 * (var(--_l) - .5) - .5594 * var(--_ev-share))); --_ev-a: calc(var(--_ev-open) * cos(var(--_ev-angle))); --_ev-b: calc(var(--_ev-open) * sin(var(--_ev-angle))); --_ev-fy: calc((var(--_l) + .16) / 1.16); --_ev-fl: calc(var(--_ev-fy) + .2500099 * var(--_ev-a) + .0804923 * var(--_ev-b)); --_ev-fs: calc(var(--_ev-fy) + .0267687 * var(--_ev-a) - .5230137 * var(--_ev-b)); --_ev-l: calc(pow(max(var(--_ev-fl), .2068966), 3) + min(var(--_ev-fl) - .2068966, 0) * .1284185); --_ev-y: clamp(0, pow(max(var(--_ev-fy), .2068966), 3) + min(var(--_ev-fy) - .2068966, 0) * .1284185, 1); --_ev-s: calc(pow(max(var(--_ev-fs), .2068966), 3) + min(var(--_ev-fs) - .2068966, 0) * .1284185); --_ev-red: calc(3.7132951 * var(--_ev-l) - 2.7231328 * var(--_ev-y) + .0098377 * var(--_ev-s)); --_ev-green: calc(-1.1086074 * var(--_ev-l) + 2.2705141 * var(--_ev-y) - .1619067 * var(--_ev-s)); --_ev-blue: calc(.0450177 * var(--_ev-l) - .6199598 * var(--_ev-y) + 1.5749421 * var(--_ev-s)); --_ev-high: max(var(--_ev-red), var(--_ev-green), var(--_ev-blue)); --_ev-low: min(var(--_ev-red), var(--_ev-green), var(--_ev-blue)); --_ev-fit: min(1, (1 - var(--_ev-y)) / max(var(--_ev-high) - var(--_ev-y), .000001), var(--_ev-y) / max(var(--_ev-y) - var(--_ev-low), .000001)); --_color: color(srgb-linear calc(var(--_ev-y) + var(--_ev-fit) * (var(--_ev-red) - var(--_ev-y))) calc(var(--_ev-y) + var(--_ev-fit) * (var(--_ev-green) - var(--_ev-y))) calc(var(--_ev-y) + var(--_ev-fit) * (var(--_ev-blue) - var(--_ev-y))) / var(--_alpha)); --_text: hsl(0 0% calc(clamp(0, (.4937 - var(--_l)) * 99999, 1) * 100%)); } @media (color-gamut: p3) { &, &::before, &::after, &::backdrop, & *, & *::before, & *::after { --_ev-high: max(.8224620 * var(--_ev-red) + .1775380 * var(--_ev-green), .0331942 * var(--_ev-red) + .9668058 * var(--_ev-green), .0170826 * var(--_ev-red) + .0723974 * var(--_ev-green) + .9105199 * var(--_ev-blue)); --_ev-low: min(.8224620 * var(--_ev-red) + .1775380 * var(--_ev-green), .0331942 * var(--_ev-red) + .9668058 * var(--_ev-green), .0170826 * var(--_ev-red) + .0723974 * var(--_ev-green) + .9105199 * var(--_ev-blue)); } }`;

/**
 * `evenlch()`: the Evenlab number chain. On an element it starts from the initial numbers (lightness .5, chroma 0,
 * hue 0, alpha 1) and carries the kernel, and each method sets one number (once, in any order):
 *
 * - `l` lightness 0 to 1: the same lightness is the same contrast in every hue
 * - `c` chroma from 0 (gray): at lightness .5 every hue fits up to .2; a chroma the screen cannot show is fitted at
 *   the same lightness
 * - `h` hue in degrees: one hue looks like one hue, light or dark
 * - `alpha` 0 to 1
 *
 * Read the colour with `css.var("--evenlab-color")` (a `color(srgb-linear …)`) and the readable black or white text
 * with `css.var("--evenlab-text")`. The numbers inherit, so a parent's hue (or a condition on a method) reaches
 * everything inside it; the classes are declarations on the element, so a method goes inside a condition.
 */
export const { evenlch } = scope("evenlab", {
  "#core": {
    css: CORE,
    atProperty: AT_PROPERTY,
    requires: [
      "css.at-rules.property",
      "css.types.color.color",
      "css.types.sin",
      "css.types.cos",
      "css.types.pow",
      "css.types.exp",
    ],
  },
  evenlch: {
    uses: ["core"],
    chain: {
      l: { args: "<number [0,1]>", emit: (v) => [["--_l", v]] },
      c: { args: "<number [0,∞]>", emit: (v) => [["--_c", v]] },
      h: { args: "<number>", emit: (v) => [["--_h", v]] },
      alpha: { args: "<number [0,1]>", emit: (v) => [["--_alpha", v]] },
    },
  },
}).export();
