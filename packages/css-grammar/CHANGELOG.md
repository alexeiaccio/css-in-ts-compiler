# @cssints/css-grammar

## 0.55.0

No changes in this release.

## 0.54.0

No changes in this release.

## 0.53.0

No changes in this release.

## 0.52.0

### Minor Changes

- 8f52c78: Container style queries: `@container style(--name)` and `style(--name: value)`.
  
  A style feature is a custom property, with a value (`style(--theme: dark)`) or alone: `style(--active)` is true
  where the computed value differs from the `initial-value` of the registered property (and for any value of an
  unregistered one). `not`, `and` and `or` combine them at the container level as with any other query:
  `container("style(--big) and style(--round)")`.
  
  A plain declaration — `style(display: grid)` — was accepted until now and is not a style feature in any browser;
  it is a build error, as CSS says it must be until style queries can read properties.

## 0.51.0

### Minor Changes

- 46ca215: `@container anchored(fallback: …)` and `container-type: anchored` (CSS Anchor Positioning 2), and typed `attr()`
  as a value of any property.
  
  - `css.container("anchored(fallback: flip-block)")` asks which `position-try-fallbacks` option the browser
    applied, and `css.containerType("anchored")` makes the container it queries. The grammar comes from
    `@webref/css` (the query) and the spec (the keyword); BCD warns `container-type: anchored` on a target that
    lacks it (Chrome/Edge 143).
  - `attr(data-w type(<length>), 10px)` is accepted in any property, beside `var()`, `env()` and `if()`: the call
    and its `type()` are checked, the place it stands in is not — the browser drops a value of the wrong type at
    computed-value time rather than at parse time. `attr()` inside `content` is unchanged.
- 4c2843f: `@function` custom functions, and `--name(...)` calls as values of any property.
  
  - `customFn({ params: { "--x": "<length>" }, returns: "<length>", result: "calc(var(--x) * 2)" })` writes the
    `@function` rule as a kernel of the modules that call it (`_.k`, `requires: css.at-rules.function`), and the call
    `double("1rem")` is a value of any property. The name is a hash of the rule, so identical specs are one rule; the
    `<syntax>`es, `result` against `returns`, and the arguments in order and count are checked.
  - A `--name(...)` call is an arbitrary substitution function in css-mixins-1, so it joins `var()`, `env()`, `if()`
    and typed `attr()` in the grammar: accepted wherever a value goes, checked by shape at the call site and by
    `customFn()` where the rule is defined.
- 82d3a24: DTCG composite token types: `gradient`, `fontFamily`, `border` and `transition`.
  
  - `gradient` is an image: `[{ color, position }]` becomes `linear-gradient(<color> <position>%, …)` and the token is a
    `<image>` (`css.backgroundImage(t.gradient.fade)`), `@property` syntax `<image>` as any image token.
  - `fontFamily` is a family list: `["Inter", "Helvetica Neue", "sans-serif"]` becomes `Inter, "Helvetica Neue", sans-serif`
    (a name that is no identifier, or a CSS-wide keyword, is quoted). Ungrouped or a single string, it passes as written.
  - `border` is `{ width, style, color }`, and `transition` is `{ duration, delay, timingFunction }`; each becomes the CSS
    shorthand value (`1px solid #111`, `200ms cubic-bezier(0, 0, 0.3, 1) 0ms`).
  - These three have no `@property` syntax of their own, so their rules are `syntax:"*"` and their typed value is `⟨*⟩`:
    the types let such a token stand anywhere a value does, and the build checks the value it writes against the type's
    grammar (`1px solid red` in `css.color()`, say, is a build error). `css.token.fontFamily/border/transition()` are the
    same types for an initial value.
  - `strokeStyle` and `typography` stay an error: a dash array with a line cap is no single CSS value, and a typography
    token is its parts.
- 4c2843f: `progress()` and `random()`, the CSS Values 5 math functions.
  
  `progress(no-clamp?, <a>, <b>, <c>)` is a number and `random(<--seed>?, <a>, <b>, <c>?)` has the kind of its arguments,
  so `opacity("random(0.2, 0.8)")` and `width("calc(progress(0px, 10px, 100px) * 100px)")` compile. Both are math calls
  in the twins (the count and the kind are checked at build time; the types take a math call as a number); the support
  warnings come from `css.types.progress` and `css.types.random` in BCD.

## 0.50.0

### Patch Changes

- a147a22: The dependency catalog of December 2026.
  
  - `@cssints/color-names`: `color-name-list` 14.61.0 → 14.86.0, and the ten buckets regenerated from it —
    **32 004** names against 31 939 (65 added, `bloodstained` among them), 32 154 key-sectors.
  - `@cssints/icons`: `@iconify/utils` 3.0.0 → 3.1.8. It now percent-encodes the whole `xmlns` URL in the
    data URI (`http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg`), which decodes to the same SVG; the package's test
    reads the decoded form.
  - `@cssints/css-grammar`: `browserslist` 4.29.6.
  - `@cssints/cssints`: the optional peer `@opencode/client` is `^2.4.5`.
  - `@cssints/tui`: the optional peer `@bomb.sh/tty` is `>=0.12.0`, which now needs an explicit terminal
    profile: without `terminfo` the renderer falls back to the 256-colour baseline. 0.9.13 of `@opentui/core`
    is **not** taken — it moved the palette detection off the JavaScript stdout stream, and that is the one
    place the app's system-theme test reads.

## 0.49.0

### Minor Changes

- 4e4ca21: `sibling-index()` and `sibling-count()` (css-values-5) are math functions now — integers, no arguments — so
  `calc((sibling-index() - 1) * 60ms)` is a `<time>` like any other. `reveal()` and `appear()` gain `cascade(<time>):` a
  stagger over a list's siblings with no script.

## 0.48.0

No changes in this release.

## 0.47.0

### Patch Changes

- 301675e: The customizable select is writable. `css.picker(styles)` is `::picker(select)` — a functional pseudo-element whose only
  argument is the element it belongs to, so the wrapper takes none — and the grammar accepts `appearance: base-select`
  (css-ui-4: Chrome 135, Safari 27, Firefox 149), which mdn-data 2.27.1 leaves out of `<compat-auto>`. The value carries
  BCD's support warning for the targets that lack it, and `::checkmark` / `::picker-icon` were already wrappers.

## 0.46.1

No changes in this release.

## 0.46.0

No changes in this release.

## 0.45.1

No changes in this release.

## 0.45.0

No changes in this release.

## 0.44.0

No changes in this release.

## 0.43.0

No changes in this release.

## 0.42.0

No changes in this release.

## 0.41.2

No changes in this release.

## 0.41.1

No changes in this release.

## 0.41.0

No changes in this release.

## 0.40.0

No changes in this release.

## 0.39.0

No changes in this release.

## 0.38.0

No changes in this release.

## 0.37.0

### Minor Changes

- c1ea19e: `shape()` and `border-shape` are in the grammar (webref's `border-shape`, and `shape()` in `<basic-shape>`, so
  `clip-path`, `shape-outside` and `offset-path` take it too), with the commands checked by the build rather than the call
  grammar, and a support warning for the two Chrome-only keys. `shapePath()` (`@cssints/css-grammar/shape`) turns the same
  value into SVG path data, the fallback for the browsers without the property; the board's `line: "shape"` edge is one
  string drawn both ways.

## 0.36.0

No changes in this release.

## 0.35.1

No changes in this release.

## 0.35.0

No changes in this release.

## 0.34.0

No changes in this release.

## 0.33.0

No changes in this release.

## 0.32.0

No changes in this release.

## 0.31.0

No changes in this release.

## 0.30.1

No changes in this release.

## 0.30.0

No changes in this release.

## 0.29.0

No changes in this release.

## 0.28.0

No changes in this release.

## 0.27.0

No changes in this release.

## 0.26.0

No changes in this release.

## 0.25.0

No changes in this release.

## 0.24.0

No changes in this release.

## 0.23.0

No changes in this release.

## 0.22.0

No changes in this release.

## 0.21.0

No changes in this release.

## 0.20.0

No changes in this release.

## 0.19.0

No changes in this release.

## 0.18.0

No changes in this release.

## 0.17.0

No changes in this release.

## 0.16.0

No changes in this release.

## 0.15.0

No changes in this release.

## 0.14.0

No changes in this release.

## 0.13.1

No changes in this release.

## 0.13.0

No changes in this release.

## 0.12.1

No changes in this release.

## 0.12.0

No changes in this release.

## 0.11.0

No changes in this release.

## 0.10.0

No changes in this release.

## 0.9.0

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

No changes in this release.

## 0.6.1

### Patch Changes

- 337af7e: effect 4.0.6 (from 4.0.0) in the packages that depend on it, and every package rebuilt with vite-plus 1.4.0 (tsdown 0.23.1): the bundles change shape, the API does not. `dist/` is no longer tracked in the repository, the release builds it.

## 0.6.0

No changes in this release.

## 0.5.2

No changes in this release.

## 0.5.1

No changes in this release.

## 0.5.0

No changes in this release.

## 0.4.0

### Minor Changes

- a9b28e5: New package `@cssints/gradient-2d`: `meshGradient("red, blue; green, yellow")` is the spec's `mesh-gradient()` where the browser has it (the `@supports` switch), else a canvas that a runtime draws, bicubic in oklab, as the background. No browser has the function yet. Positions and the `by`/`with` control points are build errors for now. css-grammar gives `css.types.gradient.mesh-gradient` and `freeform-gradient` own BCD entries (`version_added: false` for the tracked browsers), read only where BCD has no key, so the runtime ships to the builds whose targets lack them.

## 0.3.1

No changes in this release.

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.
