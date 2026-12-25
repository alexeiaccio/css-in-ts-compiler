# @cssints/evenlab

[Evenlab](https://meetevenlab.vercel.app/) 0.1 for [cssints](../../README.md): a colour space whose lightness is
contrast, so changing the hue at one lightness keeps the contrast, and a chroma the screen cannot show is fitted at the
same lightness. Both halves: the CSS-only sheet as one kernel of `@property`-registered numbers and `calc()`s with the
chain member `evenlch()`, and the JavaScript library as build-time colour maths on `@cssints/evenlab/color`
(`shades()`, `gradient()`, `chartColors()`, `deltaE()`, `gamutMap()`, …).

```ts
import { bg, cn, color, hover, var as v } from "cssints" with { type: "cssints" };
import { evenlch } from "@cssints/evenlab" with { type: "cssints" };

export const button = cn(
  evenlch().l(0.44).c(0.2).h(258), // lightness, chroma, hue
  bg(v("--evenlab-color")),
  color(v("--evenlab-text")), // black or white, >= 4.5:1
);
export const danger = hover(evenlch().h(25)); // red: same contrast
```

## Methods

Each once, in any order:

| Method  | Default | What it is                                                                                                    |
| ------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| `l`     | .5      | lightness, 0 to 1 (CIE L* over 100): the same `l` is the same luminance, and so the same contrast, in any hue |
| `c`     | 0       | chroma from 0 (gray); at `l` .5 every hue fits up to .2, the most vivid reaches .29 to .49 per hue            |
| `h`     | 0       | hue in degrees: one `h` looks like one hue, light or dark                                                     |
| `alpha` | 1       | opacity, 0 to 1                                                                                               |

The numbers are declarations (the chain sets `--evenlab-l`, `--evenlab-c`, `--evenlab-h`, `--evenlab-alpha`), so a
condition wraps a method: `hover(evenlch().h(25))` changes the hue on hover. The kernel's class is on every call, so
`evenlch()` is put on the element that sets the numbers, or on an ancestor. The numbers inherit: a parent sets the hue
for everything inside it, and a child that sets only its lightness keeps the parent's hue and chroma. The bare member
is only the kernel's marker, so a condition around `evenlch()` itself is a build error; wrap the method instead.

## What you read

| Custom property   | Value                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| `--evenlab-color` | `color(srgb-linear r g b / alpha)`, fitted at the same luminance; on a Display P3 screen the P3 limits are used |
| `--evenlab-text`  | white below lightness .4937, black above: whichever reads better, at least 4.5 : 1 on `--evenlab-color`         |

`css.var("--evenlab-color")` and `css.var("--evenlab-text")` are the calls that read them in a typed position

```ts
(bg(v("--evenlab-color")), color(v("--evenlab-text")), borderColor(v("--evenlab-color")));
```

The properties are declared on the member's element and its descendants (`&, &::before, &::after, &::backdrop, & *,
& *::before, & *::after`), so a number set in plain CSS on an element inside (`style` or a rule that sets
`--evenlab-h`) recomputes there too. `--evenlab-alpha` goes into the colour, not the element's `opacity`.

## What the kernel computes

- **The numbers.** 23 `@property` rules (syntax `<number>`): `--evenlab-l`, `--evenlab-c`, `--evenlab-h` and
  `--evenlab-alpha` inherit; the 19 intermediate values (`--evenlab-ev-open`, `--evenlab-ev-a`, …, `--evenlab-ev-fit`)
  do not, so each element works them out for its own numbers.
- **The colour.** The squeeze `c / max(1.3 - 1.5 c, .1)` and the hue correction map lightness, chroma and hue to
  `l`, `a`, `b`; three `pow(…, 3)` curves give linear red, green and blue at lightness `L` and luminance `Y`; where a
  channel leaves 0 to 1, all three move toward the gray of the same luminance (`--evenlab-ev-fit`), so the luminance
  is kept exactly and the contrast with it. `--evenlab-color` is that `color(srgb-linear … / alpha)`.
- **Wide gamut.** `@media (color-gamut: p3)` replaces the fit's red, green and blue limits with Display P3's: a wider
  screen shows more chroma at the same lightness and contrast.
- **The text.** `hsl(0 0% calc(clamp(0, (.4937 - l) * 99999, 1) * 100%))`: white below lightness .4937, black above,
  both sides of the switch at about 4.6 : 1.

Measured in Chromium with the compiled kernel: twelve hues at `l` .49, `c` .2 all have luminance .1759 and contrast
4.65 : 1 with their white text; `l` .44, `c` .2 at hues 258 and 25 has luminance .1384 and contrast 5.57 : 1; at `l` .5
the text turns black (4.68 : 1); `l` .5, `c` .5 at hue 258 starts at linear [−0.038, 0.099, 1.686], is fitted
(`--evenlab-ev-fit` .543371) to [0.063, 0.138, 1] and keeps luminance .1842; `alpha` .5 gives
`color(srgb-linear … / 0.5)`.

## Browsers

`@property`, CSS `color()`, `sin()`, `cos()`, `pow()` and `exp()`: Chrome and Edge 120, Safari 16.4, Firefox 128 and
later. The kernel's `requires` names those six BCD keys, so a target that lacks one gets the support warning naming the
key, e.g. `kernel evenlab.core needs css.types.pow, not supported by chrome 109`. There is no fallback for an engine
without them: `--evenlab-color` is invalid there and the property keeps its inherited or initial value. For such targets give a
static colour first (`firstThatWorks("…hex", v("--evenlab-color"))`, or a hex token) or keep OKLCH.

## The colour maths: `@cssints/evenlab/color`

The JavaScript half is a subpath of its own — plain build-time maths, no `scope()` and no runtime. Colours go in as CSS
colour text (`#d92b4b`, `rgb(…)`, `oklch(…)`, `tomato`) or as Evenlab `[L, a, b]` triples and come back as triples, so
tokens and themes can be computed from them. Import it without the attribute, as `@cssints/gamut` and `@cssints/ramp`:

```ts
import { createTokens } from "cssints" with { type: "cssints" };
import { chartColors, deltaE, shades, textOn, toHex } from "@cssints/evenlab/color";

const brand = toHex(shades("#d92b4b")); // 11 hex codes, light to dark; brand[6] is the colour itself
const text = textOn(brand[3]!); // '#000000' or '#ffffff', at least 4.5 : 1 on it
const chart = toHex(chartColors(6, { on: "white" })); // six colours, >= 3 : 1 on white, kept apart
const near = deltaE("#d92b4b", "#dc2d4c"); // 0.85: 1 is barely visible
const steps = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];

export const t = createTokens({
  color: {
    brand: {
      $type: "color",
      ...Object.fromEntries(brand.map((value, i) => [steps[i]!, { $value: value }])),
    },
    text: { $type: "color", $value: text },
  },
});
```

| Export                                                                                | What it does                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parse(text)`                                                                         | CSS colour text → `[L, a, b]` (hex, names, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, `evenlab()`, `evenlch()`; alpha is dropped, `alphaOf()` reads it)                                                                                                                                |
| `toHex(color)` / `toHex(colors)`                                                      | `'#rrggbb'`, gamut-mapped into sRGB first; a list of colours gives a list of hex codes                                                                                                                                                                                                                                    |
| `toCss(color, gamut?)`                                                                | `color(srgb …)`, `color(display-p3 …)` or, for `rec2020`, `color(xyz-d65 …)`                                                                                                                                                                                                                                              |
| `textOn(color)`                                                                       | `'#ffffff'` or `'#000000'`, whichever reaches 4.5 : 1 or more on the colour                                                                                                                                                                                                                                               |
| `contrast(a, b)`                                                                      | WCAG 2 ratio between two colours, or between two lightness values                                                                                                                                                                                                                                                         |
| `shades(color, { levels?, gamut? })`                                                  | 11 Evenlab colours light to dark (50…950) with the colour itself one of them, exactly; `shadeIndex(color)` says which                                                                                                                                                                                                     |
| `gradient(p, q, steps, { vivid?, gamut? })`                                           | `steps` Evenlab colours at equal `deltaE()` steps; `vivid` 0..1 blends straight or through the hues                                                                                                                                                                                                                       |
| `scale(colors, { pin?, vivid?, gamut? })`                                             | a function of t in 0..1 through two or more colours with equal steps (Evenlab triples; call `toHex()`)                                                                                                                                                                                                                    |
| `mix(p, q, t)`                                                                        | a straight blend in `[L, a, b]`                                                                                                                                                                                                                                                                                           |
| `chartColors(n, { on?, contrast?, avoid?, colorBlind?, L?, C?, h?, gamut?, vivid? })` | `n` colours as different as they can be, also for red-green colour blindness; the same for the same input; `on` keeps each at least `contrast` (3) : 1 against it, `avoid` keeps them away from colours in use                                                                                                            |
| `deltaE(a, b)`                                                                        | Evenlab's difference: 1 is barely visible, black against white is 25                                                                                                                                                                                                                                                      |
| `gamutMap(color, gamut?)`                                                             | the nearest colour of the gamut (sRGB by default) with the same lightness, so the contrast does not change; `maxChroma(L, h)` is its chroma                                                                                                                                                                               |
| `randomColor({ L?, C?, h?, gamut?, vivid?, random? })`                                | one random colour, evenly in what the eye can tell apart (`seededRandom(1)` for a repeatable source)                                                                                                                                                                                                                      |
| conversions                                                                           | `labToLch`, `lchToLab`, `labToUniform`, `uniformToLab`, `simulateColorBlindness`, `lstar`, `luminance`, `srgbEncode`, `srgbDecode`, `linearSrgbToEvenlab`, `evenlabToLinearSrgb`, `linearRgbToEvenlab`, `evenlabToLinearRgb`, `srgbToEvenlab`, `evenlabToSrgb`, `xyzToEvenlab`, `evenlabToXyz`, `deltaEEuclid`, `alphaOf` |

- **Golden values** in `test/color.mjs` are the original library's: `toHex(shades("#d92b4b"))` is `["#fef4f4", …,
  "#d92b4b", …, "#470716"]` with the colour at index 6; `deltaE("#d92b4b", "#dc2d4c")` is 0.852644;
  `gamutMap("oklch(0.7 0.4 150)")` is `[0.698357, -0.291122, 0.227208]` (`#00c542`) at the same lightness;
  `chartColors(6, { on: "white" })` is `["#0e44a4", "#d86605", "#3c4300", "#4da18c", "#61043f", "#c472e0"]` with every
  colour >= 3 : 1 on white and its closest pair 13.58 apart in `deltaE()`.
- **Contrast promises of `shades()`**: white is >= 4.5 : 1 on 600 and darker, black on 500 and lighter, and a 700 step
  on a 100 step.
- **Not ported** from the original: the WebAssembly SIMD pixel-buffer kernels (`srgb8ToEvenlab`, `evenlabToSrgb8`, the
  buffer converters), `randomPalette`, `spreadColors`, `cssGradient`, `hexForContrast`, `labToLsh`/`lshToLab` and
  `perceivedBrightness`. `scale()` returns Evenlab triples rather than hex.

## Credits and limits

The calculation is `evenlab.css` and the functions are `evenlab.js` from
[meetevenlab.vercel.app](https://meetevenlab.vercel.app/) (SPDX-License-Identifier: MIT, Copyright (c) 2026 The Evenlab
authors): the sheet is one kernel whose custom properties are namespaced with the scope's `--evenlab-` and whose
universal selector is scoped to the member's element and its descendants, and the library is `src/color.ts`, a port
with the same formulas and constants. The colour space is 0.1 and fitted to colour-vision experiments; the site's own
comparison says OKLCH and CIELAB are the spaces built into browsers, and Evenlab suits palettes, charts and gradients.

- **Raw kernel, no derived conflicts.** A `cn()` that sets `background-color` or any other colour property beside
  `evenlch()` is not an error; the property simply wins where it is written (the colour is read through `css.var`,
  which is what these declarations are for).
- **The colour is not a token.** `--evenlab-color` is a custom property computed by the browser, not a `createTokens`
  token, so the contrast check and themes of cssints do not see it; the text colour is black or white only.
- **Numbers are CSS numbers.** Set them with the methods (or plain CSS `--evenlab-l`, …): an inline style or a rule
  setting the same property on the element overrides the chain's class (it is in layer `_.a`).

```bash
cd packages/evenlab && bun run test   # fixtures through the engine (the kernel, the method classes, the warnings, build errors, a build), and the type test via bun run typecheck
```
