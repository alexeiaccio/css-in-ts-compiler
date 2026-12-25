# cssints

## 0.55.0

### Patch Changes

- @cssints/css-grammar@0.55.0

## 0.54.0

### Patch Changes

- @cssints/css-grammar@0.54.0

## 0.53.0

### Minor Changes

- f5662ea: Astro: `cssints({ astro: true })` renders the classes in the pages Astro renders on the server, and compiles a page's
  frontmatter as well.
  
  `astro: true` turns on `evaluation.own`: in dev, the ssr environment is transformed as a client and sites are evaluated in a
  server of the plugin's own, so the HTML has classes instead of `[object Object]`, and the sheet is reloaded in the ssr
  environment that loaded it too. A page's frontmatter, the block between the fenced `---` lines, is parsed as TypeScript,
  instrumented and evaluated like a module, and its sites are replaced in place; an `.astro` component the frontmatter imports
  is a stub during the evaluation, because only the page's top level runs. A call in the template itself (outside the fences)
  is not a site: a name imported with the attribute and used in the template is a build error at that name, not a
  `ReferenceError` at render.
  
  A build no longer evaluates in a server the app made: `astro build` creates a dev server first to render the pages, and the
  plugin would take it; it starts its own instead. The sheet goes through the `vite:css` and `vite:css-post` of the environment
  that builds it, not the pair of another config, whose CSS module cache was never filled. A dev server's `hotUpdate`
  invalidates the modules the plugin's own server evaluated for the changed file, so an edit of a style module reaches the page
  without a restart.
  
  Tested by `packages/cssints/test/astro/astro.mjs` (`bun run test:astro`): a real Astro app on the tarballs, `astro build` and
  `astro dev`, a module's sites and a page's frontmatter, and an edit of a style module.
- 6cce4fe: `scv(anatomy)({ ... })` takes the slots from an anatomy: any object with `keys()`, such as Zag's
  `createAnatomy("dialog").parts("trigger", "content")`. `slots` styles its parts, a part with no style is `""` in the
  result, and a name the anatomy does not have is a type error and a build error at the call. A bare style variant is still
  the `base` part. Nothing of the anatomy ships: the plugin reads `keys()` while it evaluates the call and writes the same
  `__scv(...)` as any other `scv()`.

### Patch Changes

- @cssints/css-grammar@0.53.0

## 0.52.0

### Minor Changes

- 8f52c78: Container style queries: `@container style(--name)` and `style(--name: value)`.
  
  A style feature is a custom property, with a value (`style(--theme: dark)`) or alone: `style(--active)` is true
  where the computed value differs from the `initial-value` of the registered property (and for any value of an
  unregistered one). `not`, `and` and `or` combine them at the container level as with any other query:
  `container("style(--big) and style(--round)")`.
  
  A plain declaration — `style(display: grid)` — was accepted until now and is not a style feature in any browser;
  it is a build error, as CSS says it must be until style queries can read properties.

### Patch Changes

- Updated dependencies [8f52c78]
  - @cssints/css-grammar@0.52.0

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
- bedc157: Custom properties that are no tokens: `css.var("--name", fallback?)`, and `createTokens(tokens, { atProperty: false })`.
  
  - `css.var("--name")` is a value of any type — no token, no `@property` rule — and its fallback is not checked, so it
    fits every property. `css.var(token, fallback?)` is unchanged: the token's type, the fallback checked against it. A
    token or a `--name` that is not a dashed ident is still a build error.
  - `createTokens(data, { atProperty: false })` writes no `@property` rules for the set: the values go on `:root` (or
    `:where(*)` for a token that does not inherit) as written. The types still hold, `token.set()`, aliases and
    `createGlobalTheme()` still work; what is lost is registration — no `syntax`, no `inherits`, no initial value, so the
    browser takes any value, does not animate it, and a value a target cannot parse leaves the token unset.
  - The second argument may still be the mapper function; an object `{ name?, atProperty? }` is the other form. One name
    is registered or not, once: a set that declares it the other way is a build error.
- 4c2843f: `progress()` and `random()`, the CSS Values 5 math functions.
  
  `progress(no-clamp?, <a>, <b>, <c>)` is a number and `random(<--seed>?, <a>, <b>, <c>?)` has the kind of its arguments,
  so `opacity("random(0.2, 0.8)")` and `width("calc(progress(0px, 10px, 100px) * 100px)")` compile. Both are math calls
  in the twins (the count and the kind are checked at build time; the types take a math call as a number); the support
  warnings come from `css.types.progress` and `css.types.random` in BCD.

### Patch Changes

- Updated dependencies [46ca215]
- Updated dependencies [4c2843f]
- Updated dependencies [82d3a24]
- Updated dependencies [4c2843f]
  - @cssints/css-grammar@0.51.0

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
- c5bb144: A module that only mentions a cssints package (any import whose name contains `cssints`) was marked and then instrumented,
  and a `.tsx` module with no sites reached Vite as raw JSX in the SSR evaluation. Marked modules with no cssints import now
  take the same inert-JSX path as unmarked ones.
- Updated dependencies [a147a22]
  - @cssints/css-grammar@0.50.0

## 0.49.0

### Minor Changes

- 430d484: `starting(styles)` is `@starting-style`: the at-rule a browser reads once, before an element's first style, so an entry
  transition has a state to come from. It takes no query, so it is a wrapper like `hover` rather than a member like
  `media()`: `starting(opacity(0))` prints `@starting-style{._x{opacity:0}}`, it nests with the query conditions and the
  states, it counts as one condition (layer `_.b`), and `createGlobalTheme` does not take it, since a theme is not an entry
  state. A browser that does not know the at-rule ignores it and the element starts at its final style, so a component
  needs no fallback for it.

  The devtools' sheet reader already parsed `@starting-style`; the engine could not print it, so a tooltip's entry scale had
  to be hand-written. `starting()` makes it a member, and the type test holds it out of `QueryWrap`.

### Patch Changes

- Updated dependencies [4e4ca21]
  - @cssints/css-grammar@0.49.0

## 0.48.0

### Patch Changes

- @cssints/css-grammar@0.48.0

## 0.47.0

### Minor Changes

- 301675e: The customizable select is writable. `css.picker(styles)` is `::picker(select)` — a functional pseudo-element whose only
  argument is the element it belongs to, so the wrapper takes none — and the grammar accepts `appearance: base-select`
  (css-ui-4: Chrome 135, Safari 27, Firefox 149), which mdn-data 2.27.1 leaves out of `<compat-auto>`. The value carries
  BCD's support warning for the targets that lack it, and `::checkmark` / `::picker-icon` were already wrappers.

### Patch Changes

- Updated dependencies [301675e]
  - @cssints/css-grammar@0.47.0

## 0.46.1

### Patch Changes

- @cssints/css-grammar@0.46.1

## 0.46.0

### Patch Changes

- @cssints/css-grammar@0.46.0

## 0.45.1

### Patch Changes

- @cssints/css-grammar@0.45.1

## 0.45.0

### Patch Changes

- @cssints/css-grammar@0.45.0

## 0.44.0

### Patch Changes

- @cssints/css-grammar@0.44.0

## 0.43.0

### Patch Changes

- @cssints/css-grammar@0.43.0

## 0.42.0

### Patch Changes

- a4edd40: The registry files are generated by the build that tests them. `ui.yml` regenerates `apps/ui/public/r` before the starter smoke instead of failing on a diff, and master commits the items together with the conformance records — a generated file is not something a person should have to keep in step by hand, and the gate was red three times on a race between a merge and the regeneration. The items the smoke installs are still the ones the sources produce, because the regeneration happens before it.
- @cssints/css-grammar@0.42.0

## 0.41.2

### Patch Changes

- @cssints/css-grammar@0.41.2

## 0.41.1

### Patch Changes

- 08b3264: The workspace's `typecheck` now checks the types it claims to. `scripts/typecheck.mjs` runs `effect-tsrs diagnostics` with `--type-check`, so ordinary TypeScript diagnostics are reported instead of only the Effect rules — no package passed the flag, so none of them was ever type-checked.

  The fallout was one interface and two assertions: `DialogModalOptions`' optional members accept `undefined` explicitly (a host forwarding a value now compiles under `exactOptionalPropertyTypes`), and two tooltip assertions compare `hidden` to `true` instead of handing `string | boolean` to `waitFor`.

- @cssints/css-grammar@0.41.1

## 0.41.0

### Patch Changes

- @cssints/css-grammar@0.41.0

## 0.40.0

### Patch Changes

- @cssints/css-grammar@0.40.0

## 0.39.0

### Patch Changes

- 5a4251f: A package written on cssints that arrives behind another one is now compiled too. `packagesOnCssints`
  read only the app's own dependencies, so a transitive one — `@cssints/reveal` importing
  `@cssints/motion`, the shape of every starter that installs from npm — was externalized in the
  evaluation server, and Node loaded its module itself: the `with { type: "cssints" }` attribute that
  marks a published package as build-time code is not an attribute Node knows, so the run died with
  `Import attribute "type" with value "cssints" is not supported`. The walk now follows the installed
  graph (dependencies and peers, from each package's own manifest), so every package on cssints is kept
  out of the optimizer and inlined where the engine evaluates it.
- @cssints/css-grammar@0.39.0

## 0.38.0

### Patch Changes

- @cssints/css-grammar@0.38.0

## 0.37.0

### Minor Changes

- c1ea19e: `shape()` and `border-shape` are in the grammar (webref's `border-shape`, and `shape()` in `<basic-shape>`, so
  `clip-path`, `shape-outside` and `offset-path` take it too), with the commands checked by the build rather than the call
  grammar, and a support warning for the two Chrome-only keys. `shapePath()` (`@cssints/css-grammar/shape`) turns the same
  value into SVG path data, the fallback for the browsers without the property; the board's `line: "shape"` edge is one
  string drawn both ways.

### Patch Changes

- Updated dependencies [c1ea19e]
  - @cssints/css-grammar@0.37.0

## 0.36.0

### Patch Changes

- @cssints/css-grammar@0.36.0

## 0.35.1

### Patch Changes

- @cssints/css-grammar@0.35.1

## 0.35.0

### Patch Changes

- @cssints/css-grammar@0.35.0

## 0.34.0

### Patch Changes

- @cssints/css-grammar@0.34.0

## 0.33.0

### Patch Changes

- @cssints/css-grammar@0.33.0

## 0.32.0

### Minor Changes

- 57b644c: Pseudo-elements are wrappers: `css.before(...)`, `css.after(...)`, `css.placeholder(...)`, `css.selection(...)`, `css.markerElement(...)` and the rest of the standard set without arguments, from mdn-data. They join the element itself, so they are the innermost condition — `hover(before(...))` is `.k:hover::before`, and the other order is a build error at its call. `::marker` is also the `marker` property, so its wrapper is `markerElement`, as a function named like a pseudo-class takes `Fn`. A pseudo-element that paints still needs its `content`, as in CSS.

### Patch Changes

- @cssints/css-grammar@0.32.0

## 0.31.0

### Patch Changes

- @cssints/css-grammar@0.31.0

## 0.30.1

### Patch Changes

- @cssints/css-grammar@0.30.1

## 0.30.0

### Patch Changes

- @cssints/css-grammar@0.30.0

## 0.29.0

### Patch Changes

- @cssints/css-grammar@0.29.0

## 0.28.0

### Patch Changes

- @cssints/css-grammar@0.28.0

## 0.27.0

### Patch Changes

- @cssints/css-grammar@0.27.0

## 0.26.0

### Patch Changes

- @cssints/css-grammar@0.26.0

## 0.25.0

### Patch Changes

- @cssints/css-grammar@0.25.0

## 0.24.0

### Minor Changes

- 2bcbb9e: A declaration can be a list: `append(prop, value)` in `cssints/plugin` joins two declarations of one property in one `cn()` instead of the later replacing the earlier, and a list beside a plain value is a build error.

### Patch Changes

- @cssints/css-grammar@0.24.0

## 0.23.0

### Patch Changes

- @cssints/css-grammar@0.23.0

## 0.22.0

### Patch Changes

- 988df79: The evaluation server compiles a dependency's `.jsx` inertly too.

  A package that ships `.jsx` sources (`@solidjs/router` does, behind its `solid` condition) reached the private Vite server of a build and the app server's `ssr` environment untransformed, where Vite's generic transform asked for `react/jsx-runtime` — which an app on another framework does not install, so the build failed on the first module importing it. A `.jsx` the runner follows into has the same job as the app's own components: its top level must run, its elements are irrelevant.

- @cssints/css-grammar@0.22.0

## 0.21.0

### Minor Changes

- e69636e: A plugin runtime with a `script` (or `css`) and no `polyfills` is delivered for every target, not only where a target lacks a feature: a plugin whose own script is the feature (`@cssints/reactive`) ships it in every build. `ship({ owner, open })` (from `cssints/plugin`) is a site that returns more than a class string: each style becomes its class string and the rest its JSON, so `state()`'s owner and its sources reach the browser as an object.

### Patch Changes

- @cssints/css-grammar@0.21.0

## 0.20.0

### Patch Changes

- @cssints/css-grammar@0.20.0

## 0.19.0

### Patch Changes

- @cssints/css-grammar@0.19.0

## 0.18.0

### Patch Changes

- @cssints/css-grammar@0.18.0

## 0.17.0

### Patch Changes

- @cssints/css-grammar@0.17.0

## 0.16.0

### Patch Changes

- @cssints/css-grammar@0.16.0

## 0.15.0

### Patch Changes

- @cssints/css-grammar@0.15.0

## 0.14.0

### Patch Changes

- @cssints/css-grammar@0.14.0

## 0.13.1

### Patch Changes

- @cssints/css-grammar@0.13.1

## 0.13.0

### Patch Changes

- @cssints/css-grammar@0.13.0

## 0.12.1

### Patch Changes

- 4dd65f4: `cssints/eval` is in the published manifest: `publishConfig.exports` shadows the top-level one at publish time, and the subpath
  was only in the latter (a consumer resolved it through the `./*` wildcard, without its own types).
- @cssints/css-grammar@0.12.1

## 0.12.0

### Minor Changes

- a694911: The library is imported by a subpath that cannot resolve to a browser build (`cssints/eval`), and a runner whose ssr
  environment is not one (vitest's browser mode puts `browser` in its conditions) gets an evaluation server of the plugin's own,
  with the app's aliases, dedupe, conditions and `noExternal`; `cssints({ evaluation: { inline: [...] } })` names what a framework
  needs inlined when that environment inlines everything. A styled component — `cv()`, tokens, `attr()`/`within()` and `render` —
  now runs its browser test in vitest, which it could not before.
- ee3e52b: Kernels: a scope may declare a custom property another scope owns (motion's `--motion-*` in reveal's kernel), so `motion()` and `reveal()` can sit in one app; two kernels of one scope still may not share one of its names, nor may two scopes share a name neither of them owns

### Patch Changes

- @cssints/css-grammar@0.12.0

## 0.11.0

### Minor Changes

- 02a4ef7: `createTokens` takes a leaf as its value when the group's `$type` is in scope: `color: { $type: "color", bg: "#fff", link: "{color.accent}" }`, the form a theme's overrides already take. A string is a value of the group's type and a number one for `number` and `fontWeight`; a DTCG object value, or a token with its own `$type`, `$description` or `$extensions`, keeps `{ $value }`. A value with no `$type` in scope is an error in the types and at build time.

### Patch Changes

- @cssints/css-grammar@0.11.0

## 0.10.0

### Patch Changes

- @cssints/css-grammar@0.10.0

## 0.9.0

### Patch Changes

- @cssints/css-grammar@0.9.0

## 0.8.0

### Minor Changes

- 60502ee: `scv()`: slot variants. `scv({ slots: { base, label, icon }, variants, defaultVariants, compoundVariants })` is one
  function whose result is the class string of every slot (`{ base, label, icon }`). A variant value that is a style styles
  the `base` slot, a record by slot styles the slots it names; in a `compoundVariants` entry, `class` is the `base` slot and
  a slot's own name styles that slot. The rules are `cv()`'s, computed per slot (a variant wins over the slot's base, a
  compound over both, and an overlap without containment is a build error that names the slot). Props are typed from
  `variants`, and the result is `{ [K in keyof slots]: string }`.

### Patch Changes

- @cssints/css-grammar@0.8.0

## 0.7.0

### Minor Changes

- 135e011: `sx()`: one style built by chaining properties, with no `cn()`. Every property is a method, `.flex()` and `.grid()` with no argument set `display`, and a chain sets each property once — a second `bg` is a type error (a shorthand and its longhand stay legal, as in `cn()`). `cn()` is still the tool for runtime values and `cv()` variants.
- 561fc47: `cssints/clay`: `backdrop({ blur })` is glass over our own content — a renderer effect beside the declaration, since Clay 1.0 has no such field: the literal carries it as a sibling `backdrop` key, `header()` prints nothing for it, and the desktop renderer draws everything before the element, blurs the element's box in its own buffer, then draws the element over the blurred pixels, so a translucent fill shows the page behind it and the element's own text and border stay crisp. It is the frame's content, not the window behind the window, and the element needs an `id`.
- a269a19: `cssints/clay`: `backgroundImage("linear-gradient(...)")` fills an element's box with a linear gradient — CSS's own grammar as one string: an optional direction (`<number>deg`, or `to top | to right | to bottom | to left`, 180deg by default) and two or more colour stops with an optional `<number>%`. A renderer effect beside the declaration, since Clay 1.0 has no gradient field: the literal carries it as a sibling `backgroundImage` key (`{ kind: "linear", angle, stops: [{ offset, color }] }`), `header()` prints nothing for it, the C targets keep their solid fill, and the desktop renderer fills the element's box instead of `backgroundColor`. A state may override the whole gradient, so `css.hover(css.backgroundImage(...))` lightens a card. Only linear gradients are drawn; radial, conic, repeating and `url()` are build errors.
- 91616c0: `cssints/clay`: `shadow({ x, y, blur, color })` is a shadow for an element — a renderer effect beside the declaration, since Clay 1.0 has no shadow field: the literal carries it as a sibling `shadow` key, `header()` prints nothing for it, and the desktop renderer draws it before the element's own command, keyed by Clay's element id. A state's overlay merges the fields it names, so `css.hover(css.shadow({ blur: 20 }))` keeps the base's offset and colour.

### Patch Changes

- @cssints/css-grammar@0.7.0

## 0.6.1

### Patch Changes

- 337af7e: effect 4.0.6 (from 4.0.0) in the packages that depend on it, and every package rebuilt with vite-plus 1.4.0 (tsdown 0.23.1): the bundles change shape, the API does not. `dist/` is no longer tracked in the repository, the release builds it.
- Updated dependencies [337af7e]
  - @cssints/css-grammar@0.6.1

## 0.6.0

### Patch Changes

- @cssints/css-grammar@0.6.0

## 0.5.2

### Patch Changes

- @cssints/css-grammar@0.5.2

## 0.5.1

### Patch Changes

- @cssints/css-grammar@0.5.1

## 0.5.0

### Minor Changes

- c23f8ea: `cssints/clay`: `image(src, { width, height, fit })` fills Clay's `image` — the path in `imageData` for the renderer to load, the image's size as the element's box, and `fit: "contain"` as Clay's `aspectRatio`.

### Patch Changes

- @cssints/css-grammar@0.5.0

## 0.4.0

### Minor Changes

- 6687dc2: New subpath `cssints/clay`: styles for a [Clay](https://github.com/nicbarker/clay) layout, compiled to object literals shaped as `Clay_ElementDeclaration` and `Clay_TextElementConfig`, and `header()` to print a module of them as C initializers for a firmware that runs no JS. Pixels for lengths, `stretch` for Clay's GROW, colours by the web's `color` grammar; a property Clay cannot draw is no member. States (`hover`, `focus`, `active`) print as declarations of their own, colour tokens and named themes as a declaration per theme, `fonts()` sets `fontId` from the app's font list, and `float({ attach, parent, root, offset, expand, zIndex, capture, clip })` fills Clay's `floating` for menus, popovers and dialogs.

### Patch Changes

- 3d97232: The types of `createGlobalTheme` take a DTCG override with digit keys (`"500"` for the token `_500`), as the run time does, and check its values.
- Updated dependencies [a9b28e5]
  - @cssints/css-grammar@0.4.0

## 0.3.1

### Patch Changes

- 059ad6a: An evaluation that hits the 30 second limit now stops at the next module it would load, so it no longer registers tokens and styles during the evaluations that follow. `CSSINTS_EVAL_TIMEOUT` (milliseconds) changes the limit for tests.
- @cssints/css-grammar@0.3.1

## 0.3.0

### Minor Changes

- 50227e4: In dev with `devtools`, each `cn(...)` and `cv(...)` gets a readable class such as `cs-Landing-logo` (the enclosing component or file, and the variable, property or JSX attribute it is assigned to), shown first in the panel; a build is unchanged.
- e859042: The devtools OpenCode box sends its prompts to the session that the new OpenCode command `/cssints-devtools` (plugin `@cssints/devtools/opencode`) attached to a dev server, instead of starting a session each time; files in `node_modules/.cache/cssints-devtools/` are the rendezvous (new export `cssints/devtools-link`), and the link probe tells the attached session.
- 10789c5: Export groups for downstream browsers and Baseline years: `cssints/widely-available/with-downstream` and `cssints/newly-available/with-downstream` (also checked against Opera, Opera Mobile, Samsung Internet, Android WebView, UC and QQ at the minimum versions of baseline-browser-mapping), `cssints/baseline-2015` to `cssints/baseline-2026` (what was Baseline by the end of the year) and `cssints/baseline-YYYY/with-downstream`.
- 6c1e8a3: `inGroup(group, property, value)` in `cssints/plugin`: whether a declaration is in an export group (`widely-available`, `baseline-2022/with-downstream`, ...), by the same scan `cssints/<group>` runs on a call. A plugin with a variant per group emits only what passes.

### Patch Changes

- 7fd459b: The devtools OpenCode box (`opencode` option) is always shown and pinned to the panel's edge (bottom in a left or right dock, right in a top or bottom dock), with a title, whether a service is found (a new `cssints:devtools:link` probe, no session created), and the last session; with no element picked the prompt is the instruction and the page.
- 79cbfd2: The prompt of the devtools OpenCode box says where it is: `App:` (the Vite root in the repository, added by the dev server), `Page:`, `Title:` and `Display:` (viewport, `<html>` attributes, colour scheme, the element's box and state) in both variants, and for an element its `id`, `role`, `aria-label`, `href`, `src`, `alt`, `type`, `name`, `placeholder`, `title` and `data-*` (never a value).
- 987a382: Dev server: a file with a named token that is renamed or deleted frees its names. `forget` drops the `@property` and the value of the tokens of a file, and a deleted file is forgotten and leaves the sheet, so the name can be declared in another file (it failed with "is already declared with another @property").
- @cssints/css-grammar@0.3.0

## 0.2.0

### Minor Changes

- 94d1f4f: `cx` is gone: `cn(...)` takes runtime values (`cn(base, on && p(4), props.class)`); the styles in them are class strings made at build time, and a style replaces the classes it overrides while it is active. Importing `cx` is a build error.
- Export groups by Baseline (`cssints/widely-available`, `cssints/newly-available`, `cssints/not-discouraged`) and by spec shortname (`cssints/mediaqueries-4`, `cssints/css-grid-2`, ...): a subset of the members, and a value outside the group is an error in the types and in the build.

### Patch Changes

- @cssints/css-grammar@0.2.0
