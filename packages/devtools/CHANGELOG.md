# @cssints/devtools

## 0.55.0

### Patch Changes

- @cssints/css-grammar@0.55.0
  - cssints@0.55.0

## 0.54.0

### Patch Changes

- @cssints/css-grammar@0.54.0
  - cssints@0.54.0

## 0.53.0

### Patch Changes

- Updated dependencies [f5662ea]
- Updated dependencies [6cce4fe]
  - cssints@0.53.0
  - @cssints/css-grammar@0.53.0

## 0.52.0

### Patch Changes

- Updated dependencies [8f52c78]
  - cssints@0.52.0
  - @cssints/css-grammar@0.52.0

## 0.51.0

### Patch Changes

- Updated dependencies [46ca215]
- Updated dependencies [4c2843f]
- Updated dependencies [82d3a24]
- Updated dependencies [bedc157]
- Updated dependencies [4c2843f]
  - cssints@0.51.0
  - @cssints/css-grammar@0.51.0

## 0.50.0

### Patch Changes

- Updated dependencies [a147a22]
- Updated dependencies [c5bb144]
  - @cssints/css-grammar@0.50.0
  - cssints@0.50.0

## 0.49.0

### Patch Changes

- Updated dependencies [4e4ca21]
- Updated dependencies [430d484]
  - @cssints/css-grammar@0.49.0
  - cssints@0.49.0

## 0.48.0

### Patch Changes

- @cssints/css-grammar@0.48.0
  - cssints@0.48.0

## 0.47.0

### Patch Changes

- Updated dependencies [301675e]
  - cssints@0.47.0
  - @cssints/css-grammar@0.47.0

## 0.46.1

### Patch Changes

- @cssints/css-grammar@0.46.1

## 0.46.0

### Patch Changes

- @cssints/css-grammar@0.46.0
  - cssints@0.46.0

## 0.45.1

### Patch Changes

- @cssints/css-grammar@0.45.1

## 0.45.0

### Minor Changes

- ebbdeba: The panel and the prompt carry what the picked element is **built of**, not only which rule won: a `Structure` block lists
  the `data-part` tree under it, with a repeat counted (`landing-card ×3` → `landing-card-title`, `landing-card-badge ×2`) —
  the picture a reader draws by hand to explain a screen, read from the only vocabulary the markup states for itself. An
  element with no part is a wrapper and is walked through, so its labelled children stay at their structural level; the walk
  stops at four levels and 24 lines and says that it did. `createModifiers`-style spreads are not needed: any host that marks
  its parts gets the tree for free.

### Patch Changes

- @cssints/css-grammar@0.45.0
  - cssints@0.45.0

## 0.44.0

### Patch Changes

- @cssints/css-grammar@0.44.0
  - cssints@0.44.0

## 0.43.0

### Patch Changes

- @cssints/css-grammar@0.43.0
  - cssints@0.43.0

## 0.42.0

### Minor Changes

- 299d9ec: The panel has a Motion section: what the page is running, read from `document.getAnimations()` (CSS transitions included) —
  the properties each keyframe sets, the duration and easing, the `animation-name` or transitioned property, the
  pseudo-element and the play state. Two controls beside it: **slow motion ×0.25**, which puts every running animation at a
  quarter speed and back, and **reduced motion preview**, which finishes them all — what a reader with
  `prefers-reduced-motion: reduce` sees. The list is read on the panel's 600 ms timer, so it costs no frame loop and is not a
  live region.

### Patch Changes

- Updated dependencies [a4edd40]
  - cssints@0.42.0
  - @cssints/css-grammar@0.42.0

## 0.41.2

### Patch Changes

- @cssints/css-grammar@0.41.2

## 0.41.1

### Patch Changes

- @cssints/css-grammar@0.41.1

## 0.41.0

### Patch Changes

- @cssints/css-grammar@0.41.0
  - cssints@0.41.0

## 0.40.0

### Patch Changes

- @cssints/css-grammar@0.40.0
  - cssints@0.40.0

## 0.39.0

### Patch Changes

- Updated dependencies [5a4251f]
  - cssints@0.39.0
  - @cssints/css-grammar@0.39.0

## 0.38.0

### Patch Changes

- @cssints/css-grammar@0.38.0
  - cssints@0.38.0

## 0.37.0

### Patch Changes

- Updated dependencies [c1ea19e]
  - @cssints/css-grammar@0.37.0
  - cssints@0.37.0

## 0.36.0

### Minor Changes

- 54b620b: The overlay's X-ray (`x`, or the `xray` button): the picked element, its subtree, or the whole page as boxes, each with
  its border-box size, padding, border, corner radii, a flex/grid gap, the spaces between siblings and a 4 px grid inside
  the root. Every number is read from the page (`getBoundingClientRect`, `getComputedStyle`), so it follows a hover, a
  scroll or a query; no extension and no CDP. The panel repeats the measurements as text under X-RAY, and the button
  cycles element → subtree → page → off.

### Patch Changes

- @cssints/css-grammar@0.36.0
  - cssints@0.36.0

## 0.35.1

### Patch Changes

- @cssints/css-grammar@0.35.1

## 0.35.0

### Minor Changes

- 2f6040d: `@cssints/devtools/vitals`: the page's report in the console — the five web vitals from `web-vitals` (with the LCP element,
  the INP interaction and its input / processing / presentation, and the library's own ratings), long animation frames with
  their style and layout time, errors, heap, the frame timeline (p50/p95/max, a sparkline and a heatmap), and the
  stylesheets' own numbers read off the CSSOM: bytes, rules, declarations, layer bars, the worst specificity, colours, fonts,
  `!important`, custom properties declared / used / orphaned, keyframes in use, and coverage (the classes no element
  carries). On a dev server, the sheet's growth across HMR edits (its size, the file that changed, the bytes a class costs)
  comes over the HMR channel: `cssints:edits`. Long animation frames name their scripts, invokers and forced layout; the
  last twenty loads of a path are kept in `sessionStorage` with deltas; the CSS files' arrival (and render blocking) comes
  from the resource timeline; and with the devtools table the sheet's cost is attributed to the calls that made it. No dev server and no overlay: a plain browser module, so a page that draws to a canvas (the native browser
  target) has a report too.

### Patch Changes

- @cssints/css-grammar@0.35.0
  - cssints@0.35.0

## 0.34.0

### Patch Changes

- @cssints/css-grammar@0.34.0
  - cssints@0.34.0

## 0.33.0

### Patch Changes

- @cssints/css-grammar@0.33.0
  - cssints@0.33.0

## 0.32.0

### Patch Changes

- Updated dependencies [57b644c]
  - cssints@0.32.0
  - @cssints/css-grammar@0.32.0

## 0.31.0

### Patch Changes

- @cssints/css-grammar@0.31.0
  - cssints@0.31.0

## 0.30.1

### Patch Changes

- @cssints/css-grammar@0.30.1

## 0.30.0

### Patch Changes

- @cssints/css-grammar@0.30.0
  - cssints@0.30.0

## 0.29.0

### Patch Changes

- @cssints/css-grammar@0.29.0
  - cssints@0.29.0

## 0.28.0

### Patch Changes

- @cssints/css-grammar@0.28.0
  - cssints@0.28.0

## 0.27.0

### Patch Changes

- @cssints/css-grammar@0.27.0
  - cssints@0.27.0

## 0.26.0

### Patch Changes

- @cssints/css-grammar@0.26.0
  - cssints@0.26.0

## 0.25.0

### Patch Changes

- @cssints/css-grammar@0.25.0
  - cssints@0.25.0

## 0.24.0

### Patch Changes

- Updated dependencies [2bcbb9e]
  - cssints@0.24.0
  - @cssints/css-grammar@0.24.0

## 0.23.0

### Patch Changes

- @cssints/css-grammar@0.23.0
  - cssints@0.23.0

## 0.22.0

### Patch Changes

- Updated dependencies [988df79]
  - cssints@0.22.0
  - @cssints/css-grammar@0.22.0

## 0.21.0

### Patch Changes

- Updated dependencies [e69636e]
  - cssints@0.21.0
  - @cssints/css-grammar@0.21.0

## 0.20.0

### Patch Changes

- @cssints/css-grammar@0.20.0
  - cssints@0.20.0

## 0.19.0

### Patch Changes

- @cssints/css-grammar@0.19.0
  - cssints@0.19.0

## 0.18.0

### Patch Changes

- @cssints/css-grammar@0.18.0
  - cssints@0.18.0

## 0.17.0

### Patch Changes

- @cssints/css-grammar@0.17.0
  - cssints@0.17.0

## 0.16.0

### Patch Changes

- @cssints/css-grammar@0.16.0
  - cssints@0.16.0

## 0.15.0

### Patch Changes

- @cssints/css-grammar@0.15.0
  - cssints@0.15.0

## 0.14.0

### Patch Changes

- @cssints/css-grammar@0.14.0
  - cssints@0.14.0

## 0.13.1

### Patch Changes

- @cssints/css-grammar@0.13.1

## 0.13.0

### Patch Changes

- @cssints/css-grammar@0.13.0
  - cssints@0.13.0

## 0.12.1

### Patch Changes

- @cssints/css-grammar@0.12.1

## 0.12.0

### Patch Changes

- Updated dependencies [a694911]
- Updated dependencies [ee3e52b]
  - cssints@0.12.0
  - @cssints/css-grammar@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [02a4ef7]
  - cssints@0.11.0
  - @cssints/css-grammar@0.11.0

## 0.10.0

### Patch Changes

- @cssints/css-grammar@0.10.0
  - cssints@0.10.0

## 0.9.0

### Patch Changes

- @cssints/css-grammar@0.9.0
  - cssints@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [60502ee]
  - cssints@0.8.0
  - @cssints/css-grammar@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [135e011]
- Updated dependencies [561fc47]
- Updated dependencies [a269a19]
- Updated dependencies [91616c0]
  - cssints@0.7.0
  - @cssints/css-grammar@0.7.0

## 0.6.1

### Patch Changes

- 337af7e: effect 4.0.6 (from 4.0.0) in the packages that depend on it, and every package rebuilt with vite-plus 1.4.0 (tsdown 0.23.1): the bundles change shape, the API does not. `dist/` is no longer tracked in the repository, the release builds it.
- Updated dependencies [337af7e]
  - @cssints/css-grammar@0.6.1

## 0.6.0

### Patch Changes

- @cssints/css-grammar@0.6.0
  - cssints@0.6.0

## 0.5.2

### Patch Changes

- @cssints/css-grammar@0.5.2

## 0.5.1

### Patch Changes

- @cssints/css-grammar@0.5.1

## 0.5.0

### Patch Changes

- Updated dependencies [c23f8ea]
  - cssints@0.5.0
  - @cssints/css-grammar@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [6687dc2]
- Updated dependencies [a9b28e5]
- Updated dependencies [3d97232]
  - cssints@0.4.0
  - @cssints/css-grammar@0.4.0

## 0.3.1

### Patch Changes

- 4efa9ea: The OpenCode plugin of the devtools is the main entry of the package, so OpenCode loads it by the package name: `"plugins": ["@cssints/devtools"]` in opencode.jsonc (checked on OpenCode 2.0.27, which said "Plugin entrypoint not found" for a package with no `.` export). The `@cssints/devtools/opencode` subpath stays.
- @cssints/css-grammar@0.3.1

## 0.3.0

### Minor Changes

- 50227e4: In dev with `devtools`, each `cn(...)` and `cv(...)` gets a readable class such as `cs-Landing-logo` (the enclosing component or file, and the variable, property or JSX attribute it is assigned to), shown first in the panel; a build is unchanged.
- e859042: The devtools OpenCode box sends its prompts to the session that the new OpenCode command `/cssints-devtools` (plugin `@cssints/devtools/opencode`) attached to a dev server, instead of starting a session each time; files in `node_modules/.cache/cssints-devtools/` are the rendezvous (new export `cssints/devtools-link`), and the link probe tells the attached session.

### Patch Changes

- 7fd459b: The devtools OpenCode box (`opencode` option) is always shown and pinned to the panel's edge (bottom in a left or right dock, right in a top or bottom dock), with a title, whether a service is found (a new `cssints:devtools:link` probe, no session created), and the last session; with no element picked the prompt is the instruction and the page.
- 79cbfd2: The prompt of the devtools OpenCode box says where it is: `App:` (the Vite root in the repository, added by the dev server), `Page:`, `Title:` and `Display:` (viewport, `<html>` attributes, colour scheme, the element's box and state) in both variants, and for an element its `id`, `role`, `aria-label`, `href`, `src`, `alt`, `type`, `name`, `placeholder`, `title` and `data-*` (never a value).
- Updated dependencies [50227e4]
- Updated dependencies [7fd459b]
- Updated dependencies [e859042]
- Updated dependencies [79cbfd2]
- Updated dependencies [10789c5]
- Updated dependencies [6c1e8a3]
- Updated dependencies [987a382]
  - cssints@0.3.0
  - @cssints/css-grammar@0.3.0

## 0.2.0

### Minor Changes

- 94d1f4f: `cx` is gone: `cn(...)` takes runtime values (`cn(base, on && p(4), props.class)`); the styles in them are class strings made at build time, and a style replaces the classes it overrides while it is active. Importing `cx` is a build error.

### Patch Changes

- Updated dependencies [94d1f4f]
- Updated dependencies
  - cssints@0.2.0
  - @cssints/css-grammar@0.2.0
