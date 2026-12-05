# Argot: a CSS toolset with a closed vocabulary of semantic tokens

<https://github.com/keithjgrant/argot>, `main`, `argot-css` **0.1.0**, MIT. Read for what it says about
semantic tokens and contrast, since that is where our packages overlap.

|              | measured                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| shape        | 63 files, **5 083** lines of TypeScript in `src`, 171 commits, 4 stars                                                  |
| dependencies | `postcss`, `colorjs.io`, `stylelint` + its recommended config — the preprocessor route, not a compiler                  |
| tests        | `npm ci` + `npm test`: **350 pass, 1 skipped, 0 fail**, 11 s (86 suites, `node --test` on `.ts`)                        |
| parts        | `processor/` (postcss), `semantics/` (the token layer), `palette/` (OKLCH ramps), `stylelint/` (two rules), `scaffold/` |

## What it does, in its own shape

**A closed vocabulary.** `templates/semantics-core.css` is 75 custom properties with empty values —
`--bg-body: ;`, `--text-primary: ;`, `--bg-raised: ;` (92 with `--extended`) — the slots a product is
expected to fill. `argot semantics` fills them from primitives; `argot scaffold` writes the project that
uses them. The list is the contract, and it is a CSS file rather than a JSON schema, which is the unusual
and good part.

**A palette generator.** Seeds → OKLCH ramps with two curves (`lightnessCurve`, `chromaCurve`), named
steps, emitted as primitive custom properties. `colorjs.io` does the colour maths.

**Two stylelint rules**, and only two:
`argot/valid-token` (a `var(--x)` must name a declared token) and `argot/color-contrast`. The second is
the interesting one: the token data declares `pairsWith` (28 entries across `tokens/*.json`), and for
every such pair that appears in the file being linted the rule computes WCAG 2.1 contrast
(`colorjs.io`) and reports under **4.5**.

That is a _static_ pairing: it says "`--text-primary` and `--bg-body` are declared together in this
stylesheet, so their colours must pass". It does not know what the component painted behind the text —
inheritance, layered backgrounds and `color-mix()` are outside it. Still, it catches the case where a
palette edit moves one side of a pair and not the other, and the pair list is data on the token, so a
new token cannot quietly skip the check.

## How it compares with us

| Argot                                        | us                                                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 85 semantic slots, fixed                     | `@cssints/mise-en-mode` looks and `@cssints/tokens` (DTCG, generated from five upstream sets)                                                                       |
| OKLCH ramps from seeds                       | `@cssints/rybitten`, `@cssints/ramp`, `@cssints/gamut`                                                                                                              |
| `valid-token`                                | the compiler: an unknown token is a type error, not a lint finding                                                                                                  |
| the processor (postcss, at-imports, aliases) | the Vite plugin: only `css.*` sites, the sheet is sorted and layered                                                                                                |
| `color-contrast` over declared pairs         | `check.contrast` in `@cssints/ds` (six hard-coded calls, build time) and `apps/docs/test/contrast.mjs` + `browser.mjs` (the site's palettes, in node and in Chrome) |

The philosophical difference is the same one StyleX and vanilla-extract have with Sass: their tokens are
strings checked after the fact, ours are types checked before the build. Their advantage is the other
side of the same coin — a stylesheet that a human wrote is lintable, and ours is generated.

## What we took

The pair list, as data, and the mode we were not checking.

`packages/ds/src/theme.ts` called `check.contrast` six times on `t`, the **light** theme's token handles.
`createGlobalTheme(t, media("(prefers-color-scheme: dark)"), darkTokens)` defines the dark theme, but
`check.contrast` takes handles, and the handles are the light values — so **the dark pairs were never
measured**. Nothing caught a dark token drifting.

Now the pairs live in `packages/ds/src/tokens.ts` as `contrastPairs` (seven pairs, each with its floor;
a `satisfies` pins the names to the light theme's colour tokens, so a typo is a type error), `theme.ts`
loops over that list for the light theme at build time, and `packages/ds/test/contrast.mjs` loops over
it for **light and dark** with the engine's own maths (`src/color.ts`: culori's parser, WCAG 2.x
luminance). The test fails with the pair and the number:

```
dark: muted on page is 1.35:1, under 4.5:1
```

which is what a `muted` of `oklch(0.30 0 0)` in the dark theme produces — measured, not argued. The one
pair the list adds (`muted` on `surface`, 4.5) holds in both modes; had it not, the token was the
problem, not the floor.

## What we did not take

- **The postcss processor and stylelint.** Our sheet is emitted, not written; the place a lint rule
  would go is the compiler, and the compiler already refuses what the rules would flag.
- **The fixed 85-slot vocabulary.** Ours are DTCG token sets; a closed list of product-level names
  belongs to the product (`apps/docs` has one in `src/tokens.json`), not to the engine.
- **The layout-blind pairing.** Argot compares two declarations in a file. The measurement we already
  have that is better is `apps/docs/test/browser.mjs`: the same pairs read back from Chrome on the
  built site, which is the colour a reader actually meets.

## Sources

- <https://github.com/keithjgrant/argot> — `README.md`, `templates/semantics-core.css`,
  `src/stylelint/rules/colorContrast.ts`, `src/stylelint/rules/util.ts`, `src/palette/`,
  `docs/RELEASE.md`. Measured by `npm ci && npm test`.
- Ours: `packages/ds/src/{tokens.ts,theme.ts}`, `packages/ds/test/contrast.mjs`,
  `apps/docs/test/contrast.mjs`, `packages/cssints/src/color.ts`.
