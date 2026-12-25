# Wayfinder: restarting CSS-in-TS macros

Date: 2026-09-11. Snapshot of every approach we tried, plus dx-styles and wyw-in-js, and where to restart from.

## The target (unchanged)

From `research/references.md` (Haz): composable utility functions `md(size(2))`, plugins are just functions, compiled to static CSS by default, dynamic only when needed, class order matters. Our additions: atomic content-hashed classes, `@layer` priority, typed CSS values, tokens via `@property`, LightningCSS at the end.

Every macro engine we built fails on the same thing: **arguments are passed to the macro as source text**, not evaluated values. `p(4)` works, `p(space.md)` does not. wyw-in-js exists to solve exactly that problem.

## Our approaches

| #   | Where                                           | Parse                                             | Eval                                                               | Bundler           | LOC                | State                                                                                                         | Killer problem                                                                                 |
| --- | ----------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ | ----------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | this repo, `cssints` + postprocessor (Mar 2026) | none, Parcel `with {type:"cssints"}`              | Parcel macros (never wired)                                        | Parcel only       | ~2k + Effect       | postprocessor works on placeholder at-rules; no bundler integration ever landed                               | Parcel-only; `@atomic` placeholder CSS is a second language                                    |
| 2   | `../oxc-macro` (Apr 2026)                       | Rust NAPI (oxc visitor)                           | Node worker pool, loads macro module, calls export with `argsText` | Vite via unplugin | ~2.5k + Rust 850   | works for literals; detoured into Edge.js/WASIX sandbox; last commit "poop"                                   | args are source text; sandbox rabbit hole; NAPI build per platform                             |
| 3   | `../tsdown-macro` (Apr 2026)                    | `rolldown/utils` parseSync (no NAPI)              | same worker pool                                                   | rolldown/tsdown   | ~1.2k              | smallest working one; demo was `apps/tsdown-demo` (deleted)                                                   | args are source text; rolldown only; no HMR story                                              |
| 4   | `../macros` (27 Apr 2026)                       | Rust `macro-core` (oxc)                           | QuickJS via rquickjs, Node VM "later"                              | unplugin + VFS    | Rust 630 + TS ~400 | parser + evaluator + VFS + one integration test; spec is 2k lines (polyfills, csskit typegen, VFS, 3 plugins) | QuickJS cannot import npm packages, so `cssints` itself cannot run in it; spec is 10x the code |
| 5   | this repo, `lightningcss-napi` + `css-syntax`   | own Rust bindings to LightningCSS, AST schema gen | n/a                                                                | n/a               | large              | builds; typed AST                                                                                             | duplicating what `lightningcss` npm already exposes; maintenance sink                          |

What is worth keeping from all of this:

- `cssints` API surface in `docs/API.md` (utility functions, `cn`/`cx`, `media()`, layers, tokens). This is the product.
- `cssints-variants` runtime (`cv`, `_cv`): tiny, fine.
- The content-hash atomic class + `@layer _.a.._.e` model.
- Nothing from the evaluator side. Parsing, worker pools, VFS, NAPI, QuickJS, Edge.js: all of it is replaceable by wyw-in-js.

## wyw-in-js (v2.5.1, Sep 2026)

Toolkit extracted from Linaria. You write a **processor**; it does evaluation and bundler plumbing.

Pipeline (per file, `packages/transform`):

1. Parse with `oxc-parser` (babel is gone from `transform` deps; `babel-preset` package is a separate adapter).
2. Find tagged call sites. Tags are discovered from the library's `package.json`:
   ```json
   "wyw-in-js": { "tags": { "css": "./processors/css.manifest.json", "recipe": "./processors/recipe.js" } }
   ```
   A tag matches `css(...)`, `css.p(...)` (callee can be a `MemberExpression`, like `styled.div`), and tagged templates.
3. Processor constructor declares `dependencies` (the expressions it needs evaluated).
4. **Shaker** (`oxcShaker`) strips the module down to what those expressions need, including imports.
5. **Eval broker** runs the shaken module in a child process with a `node:vm` context and its own module cache (`module.ts`), resolves imports with `oxc-resolver`, `happy-dom` for DOM globals. Values come back over IPC, serializable only.
6. `processor.build(values)` pushes `artifacts` (`["css", [rules, replacements]]`); `doRuntimeReplacement()` swaps the call for a string literal (or any expression).
7. CSS goes to a virtual `*.wyw-in-js.css` import; `stylis` handles nesting and (optional) prefixing. Vite plugin does HMR, SSR dev CSS, `preserveModules` paths, `import.meta.env` injection.

Processor API (`@wyw-in-js/processor-utils` `BaseProcessor`): `dependencies`, `artifacts`, `className` (slug from file + index), `asSelector`, `value`, `build(values)`, `doEvaltimeReplacement()`, `doRuntimeReplacement()`, `addDiagnostic()`. Tags compose through variables (dx-styles `css(focusRing, {...})`). Inline nested tags are buggy, see the spike results.

Bundlers: vite, webpack, esbuild, rollup, next, turbopack, parcel, bun, cli. Node >= 22, ESM only.

Cost: the engine is heavy (eval broker, telemetry, caches, barrel analysis). You do not own it, and the changelog shows it is still fixing eval-cache races monthly. In exchange you never write another evaluator.

Gaps versus our target:

- Class naming is per-call-site slug, not content hash. Atomic dedupe across files is on us: `doRuntimeReplacement` may emit any string and artifacts may contain any selectors, so it is doable inside the processor (dx-styles already emits a `runtimeClassName` that differs from `className`).
- CSS post-processing is stylis. For LightningCSS, set `prefixer: false` and let Vite's `css.transformer: "lightningcss"` handle the emitted file. `@layer` ordering across files needs one global `@layer` declaration we inject once.
- Processor discovery is by import name. `import { css }` with member calls is one tag, `css`. With `import * as css`, wyw asks for a tag per member (`p`, `flex`, ...); one processor can serve them all, but every member needs a tag entry, so prefer the single `css` export.

## dx-styles (v1.4.1, by the Linaria maintainer)

A library built on wyw-in-js, not an engine. Public API: `css({})`, `keyframes`, `recipe`, `slotRecipe`, `createTokenContract`/`createTheme`/`assignVars`, `cx`. Processors live in `processors/*.ts` (~2.5k LOC) plus a `preeval-runtime` for static semantics.

|             | dx-styles                                                   | our target                                           |
| ----------- | ----------------------------------------------------------- | ---------------------------------------------------- |
| Authoring   | object literal, `csstype` keys                              | composable functions `css.flex(css.items("center"))` |
| Class model | one semantic class per `css()` call, `{displayName}_{slug}` | atomic, content hash, shared across files            |
| Specificity | source order, nested selectors literal-only                 | `@layer _.a.._.e` by condition depth                 |
| Dynamic     | `assignVars()` only (custom properties)                     | same idea (`token.set`) plus `hover(prop)`           |
| Tokens      | typed contract + themes, `@property` no                     | `@property` per token                                |
| Post-CSS    | stylis, recommends Vite lightningcss                        | LightningCSS                                         |
| Engine      | wyw-in-js                                                   | none yet                                             |

Reuse from dx-styles: its processor structure (`processors/shared.ts`, manifests, explain artifact) is the best available worked example of a non-trivial wyw processor. Its `recipe()` overlaps `cv()`; ours already exists, keep ours. Do not build on dx-styles itself: its class model is the opposite of atomic and the API is object-shaped.

## Decision

Restart as **`cssints` = wyw-in-js processor**. Delete evaluator work.

Why this and not "finish tsdown-macro":

- Real evaluation of imported values is the feature; wyw already has it, oxc-based, with resolvers and caching we will not out-build.
- Bundler plugins, HMR, SSR, Next, Turbopack come free. Every one of our engines was single-bundler.
- Our differentiators (atomic hash, layers, typed value fns, `@property` tokens, LightningCSS) all live in the processor and the type layer, which is where our time should go.

What we do not build: Rust NAPI, QuickJS, worker pools, VFS, sandboxing, polyfill plugin system, own LightningCSS bindings, CSSWG type generation. Add any of these only after the processor ships and a user asks.

All five spike risks are checked. Results are below.

## Spike results

The code used wyw-in-js 2.5.1 with Vite 8.3. `spikes/wyw` was deleted once the Module Runner engine replaced it; it is in git history before commit `8202dbb`.

- `cssints/` is a real package. Its `package.json` declares the `css` tag, so wyw finds the processor without extra config.
- `fixtures/` run through `run.mjs`, which calls `transform()` directly.
- `app/` is a Vite app with LightningCSS. `hmr.mjs` edits `tokens.ts` on a live dev server.

Historical, needs `git checkout 8202dbb -- spikes/wyw` first:

```bash
cd spikes/wyw && npm i
node run.mjs fixtures/risk1-vars.ts
cd app && npx vite build && node hmr.mjs
```

| Risk | Case                                                            | Result                                                      |
| ---- | --------------------------------------------------------------- | ----------------------------------------------------------- |
| 1    | `css.p(4)`                                                      | works                                                       |
| 1    | Composition via variables, `css.flex(center, pad)`              | works with `eval.strategy: "execute"`                       |
| 1    | One inline nested call, `css.flex(css.items("center"))`         | works if the `cssints` runtime computes values at eval time |
| 1    | Two inline nested calls, or chains `css.flex().items(..)`       | broken in wyw, see problem 1                                |
| 1    | Namespace import `import * as css`                              | needs a tag per member in `package.json`                    |
| 2    | Imported tokens, `css.p(space.md)`, `css.m(space.lg * 2)`       | works                                                       |
| 3    | Same atomic rule emitted from two files                         | works, appears once in the built CSS                        |
| 3    | Every rule in `@layer _.a`, `cssints/layers.css` imported first | works, layer order holds after LightningCSS                 |
| 4    | Edit `tokens.ts` in dev, one dependent file                     | works                                                       |
| 4    | Edit `tokens.ts` in dev, two dependent files                    | broken in wyw, see problem 3                                |
| 5    | `css.cn(pad, gap)`                                              | folds to `"_lwugp7 _g2iyum"`                                |
| 5    | `cx(css.p(4), on && css.m(2))`                                  | becomes `cx("_lwugp7", on && "_1worulw")`                   |

### How the processor works

The processor in `cssints/processor.cjs` has about 70 lines. It reads the call as steps, for example `flex(center, pad)`.

- **Evaltime replacement** is `preeval(["flex", [args]])`. It returns `{__cssints: [[prop, value]]}`, so an outer call receives structured declarations. This is the same pattern as `preevalCss` in dx-styles.
- **`build()`** turns declarations into atomic rules. The class is a content hash of `prop:value`, and the rule text is `@layer _.a{prop:value;}`. Stylis 4.4 hoists the layer out of the selector.
- **Runtime replacement** is the joined class string.
- **The `cssints` runtime export** returns the same preeval structure when it runs at build time. wyw hoists arguments into thunks like `_exp = () => css.items("center")` and runs them against the real module.

### Problems found in wyw-in-js 2.5.1

1. **Nested usages share one argument queue.** `buildParams` takes arguments with `shift()` from one flat list for all usages in a file, in `transform/src/utils/applyOxcProcessors/expressionValues.ts`. A call whose arguments contain two or more tagged calls takes its neighbours' arguments. Chains fail the same way because every sub-chain is its own usage. Repro: `fixtures/risk1.ts` and `fixtures/risk1-chain.ts`.
2. **Hybrid strategy passes class names instead of values.** The Vite plugin defaults to `hybrid`, which resolves a processor-bound local like `center` to an empty string or its class name. Manifest `preeval-call` semantics pass only the call arguments, not the member name, so they cannot describe `css.flex(...)`. Our fix is `eval: { strategy: "execute" }` in `app/vite.config.ts`. The wyw migration guide calls that mode evaluator-only compatibility. Build time was not measured.
3. **A token edit reaches only the first importer.** When the first importer is re-transformed, `transform/src/cache.ts` records the shared dependency's new hash. The second importer then compares against that hash, sees no change, and reuses its cached result. (The first version of this note blamed `consumeInvalidation`; the re-check of the drafts corrected it.) Upstream commit `180bccb7` in open PR #427 already fixes this, but it is unreleased and targets a branch, not `main`. Vite itself invalidates both modules correctly. Repro: `node hmr.mjs` and `ORDER=button-first node hmr.mjs`, which each leave the other file stale. Production builds are unaffected, and restarting the dev server clears it.

A search of wyw-in-js issues found nothing matching any of the three.

`toDecls` in the spike throws when `flex` or `cn` receive a string instead of a `css.*` value. Problems 1 and 2 therefore fail the build instead of emitting wrong CSS.

### Side findings

- `prefixer: false` works through the Vite plugin. Passed to `transform()` directly it has no effect.
- Unused intermediate consts and token imports are removed from the output code.
- The eval broker keeps Node alive after `transform()`, so the harness calls `process.exit`.
- In headless dev the card's CSS module sometimes kept its old URL for a moment after the edit. Class names were not affected. Check in a real browser.

## Prototype B: own engine on Vite Module Runner

Code lives in `packages/cssints` (was `spikes/runner`). No wyw-in-js. Sizes: `src/plugin.mjs` about 180 lines, `src/macro.mjs` about 100 (58 of them generated member exports), `src/lib.mjs` 45, `src/runtime.mjs` 15. Dependencies: `vite`, `oxc-parser`, `magic-string`, `effect`.

```bash
bun install
cd packages/cssints/test && node run.mjs fixtures/risk1.ts fixtures/risk1-chain.ts fixtures/risk2.ts fixtures/risk5.ts
cd hmr && node hmr.mjs && ORDER=button-first node hmr.mjs
```

How it works, per file that imports `cssints`:

1. **Instrument** (ssr environment). `oxc-parser` finds every maximal `css.*` call and wraps it in `__site(file, n, ...)`. Calls inside function bodies are hoisted to the end of the module, since they never run at load time. Nested calls and chains need nothing special: the outer call receives the inner value.
2. **Evaluate** (client environment). `server.environments.ssr.runner.import(file)` runs the instrumented module in-process. The `cssints` runtime builds declaration nodes and `__site` records the class string per call site in a process-global registry. This step is an `Effect.fn` with a 30 second timeout and a tagged error.
3. **Replace.** Each site span becomes its class string literal. Rules go to a virtual `cssints.css` module keyed by content hash. Dependencies from the runner module graph are remembered, and `hotUpdate` returns the importing modules when one of them changes.
4. **Build.** The plugin starts a private middleware-mode dev server for the runner. Same as vanilla-extract with vite-node.

| Case                                                                     | wyw 2.5.1                               | Module Runner                    |
| ------------------------------------------------------------------------ | --------------------------------------- | -------------------------------- |
| `css.p(4)`, variables, imported tokens                                   | works                                   | works                            |
| Two inline nested calls, chains `css.flex().items()`, `css.flex.items()` | broken                                  | works                            |
| Namespace import                                                         | tag per member                          | works                            |
| Same rule from two files, `@layer` order                                 | works                                   | works                            |
| HMR, two files depend on one token file                                  | one stays stale                         | both fresh, both orders          |
| `cn` folds, `cx` stays at runtime                                        | works                                   | works                            |
| Dependency touching `document` at top level (`fixtures/risk6.ts`)        | shaker removes it                       | fails, `document is not defined` |
| 7 fixtures in one process, rough                                         | 1.9 s for 5 files in separate processes | 0.3 s                            |

The timing is not a fair comparison. wyw spawns an eval child process per harness run, and both numbers are for tiny files.

### React demo on the prototype

`apps/demo` (was `spikes/runner/app-react`) is the old `apps/demo` with the `with { type: "macro" }` attributes removed and nothing else changed. It uses named imports (`display`, `p`, `bg`, ...), `cv()` with CSS strings, `_cv` and `cx` at runtime, React 18 and JSX.

```bash
cd apps/demo && bun run build && bun run preview
```

- Build passes. All three files (`App.tsx`, `Button.tsx`, `Card.tsx`) compile, including `cv()` whose config becomes a plain object of class strings for `_cv`.
- The page renders correctly in the browser, no console errors. Button variants and card sizes from `cv()` apply.
- The bundle holds no eval-time code: no `Proxy`, no `__site`, no `toDecls`. Only `cx` and `_cv` ship. That needed `cssints` split into `macro.mjs` (eval) and `runtime.mjs` (ships) with `sideEffects: false` and `/* @__PURE__ */` on member definitions.
- No side-effect failure appeared. React itself imports cleanly under the runner. `main.tsx` touches `document` but imports nothing from `cssints`, so it is never evaluated.

Named imports and `cv()` were added to the plugin and runtime for this, about 40 lines.

What the prototype does not have and wyw does:

- **No shaker.** The whole module runs, with all its imports. A component file that imports a DOM-touching library breaks the build. Fixes, in order of cost: run the runner with `happy-dom` globals like wyw does, or strip everything except the `css.*` sites and their bindings before evaluation, which is the shaker wyw took years to stabilize.
- **Vite only.** Rolldown-based tooling inherits it. webpack, esbuild, Next with Turbopack do not.
- No processor API, no per-site diagnostics with code frames. Source maps come from `magic-string` (`packages/cssints/test/map-check.mjs` maps a replaced class back to its `css.*` call).

Effect is used in one place, the evaluate step. It earned nothing measurable in this prototype. It becomes useful with worker isolation, cancellation on rebuild, and structured diagnostics, none of which exist yet.

## Next

Both paths are now real. The choice is between fixing wyw and owning a small engine:

- **wyw**: three upstream fixes with ready repros. In return: shaker, every bundler, source maps, an existing processor ecosystem. Risk: how fast upstream moves, and `execute` mode is the compatibility path, not the default.
- **Module Runner**: 230 lines, all seven fixtures pass, HMR correct by construction. Risk: side effects in evaluated modules, and Vite only.

The React demo did not hit the side-effect problem, because component files import React and nothing that touches the DOM at load time. That is the common case for a design-system codebase. The remaining question is a real app tree with heavier module-level side effects, and `happy-dom` in the runner is the first thing to try when one appears.

Recommendation: continue on the Module Runner. Port the real API from `docs/API.md` into this plugin, keep the three wyw repros as an upstream contribution, not a dependency.

## Types: generator from mdn-data

Code lived in `spikes/typegen` (deleted, in git history). `gen.mjs` is about 200 lines: a parser for CSS value-definition syntax, a shape classifier, and an emitter. Output is `out/properties.ts` and `out/values.ts`, checked with `tsc --strict` in `out/check.ts`.

```bash
# historical: spikes/typegen was deleted in the repo restructure (cssints-vq75); it is in git history
cd spikes/typegen && node gen.mjs && (cd out && ../../../node_modules/.bin/tsc -p tsconfig.json)
```

Policy. Each property becomes an **argument tuple type**, not a single value type. `padding` is `[L] | [L, L] | [L, L, L] | [L, L, L, L]`, so the function API is `p("1rem", "2rem")` and shorthands never need template concatenation. Atoms are keywords as literals, primitive value types as template types (`LengthValue`, `Percent`, `TimeValue`, `AngleValue`, `${number}fr`), and brands for everything that only a constructor can produce: `ColorValue`, `ImageValue`, `UrlValue`, `PositionValue`, `Fn<"calc-size">`. Comma lists become rest parameters. `||` and `&&` become 1 to n slots drawn from the union of their parts, which loses "each at most once" and nothing else.

Coverage, mdn-data 2.27.1, 635 non-obsolete standard properties:

|                                                     | Count | Share |
| --------------------------------------------------- | ----- | ----- |
| Typed as bounded argument tuples                    | 557   | 87.7% |
| of which a plain single-value union                 | 353   |       |
| of which contain a `string` or `CustomIdent` escape | 9     |       |
| Not typed                                           | 78    | 12.3% |
| Current `cssints` members typed (of 42)             | 35    |       |

What is not typed and why. Lists of multi-slot items (`transition`, `box-shadow`, `font-family`, `mask-*`, `animation-range`): 21. `||` or `&&` over multi-slot parts (`flex`, `text-decoration`, `column-rule`, `aspect-ratio`): 16. `grid-*` line and track lists: 12. `background`, `mask`, `animation`, `cursor`, `content`, `place-*` (too many shapes): the rest. Every one of these is a shorthand or a list whose natural API is a constructor: `shadow(...)`, `transition(...)`, `fontFamily(...)`. That is the hand-written part, about 20 functions, and it matches the plan from before.

Generated file: 130 KB, 557 types, `tsc --strict` passes in 0.6 s. `check.ts` confirms `p("1rem", "2%")`, `ai("safe", "center")`, `b("1px", "solid", red)` compile and `p("one rem")`, five padding values, `c("red")` with a raw string, `w("fit")` do not.

One TS limit found: `${number}rem` accepts `"1 rem"`, since TS tolerates trailing whitespace in the number part. The build-time parse through LightningCSS rejects it, so the two layers are needed together.

Remaining work for real use: JSDoc from `@mdn/browser-compat-data`, camelCase name collisions between vendor-prefixed and standard properties, and a decision whether `CustomIdent` (9 properties) stays a string escape or becomes a brand.

## Types, take two: a type-level recognizer

Code lives in `packages/css-grammar` (was `spikes/typelevel`). `css.ts` is 202 lines of types: a lexer and parser for the mdn value-definition syntax, and a recognizer that checks a string literal against the parsed grammar. `mdn.ts` holds grammar strings verbatim from mdn-data (`extract.mjs` copies a property set plus the closure of `<refs>` it uses). No generated types.

```bash
cd packages/css-grammar && node scripts/extract.mjs padding width border color display && bunx tsc -p tsconfig.json
```

The API this gives:

```ts
declare const padding: PropertyFn<"padding">;
padding("1rem 2rem"); // ok
padding("1rem 2rem 3rem 4rem 5rem");
// Argument of type '"1rem 2rem 3rem 4rem 5rem"' is not assignable to parameter of type
// '"padding: \"1rem 2rem 3rem 4rem 5rem\" does not match <'padding-top'>{1,4}"'
```

`Matches<Syntax, S>` computes the set of remainders after the grammar consumes a prefix of `S`, and succeeds when the empty string is among them. Alternation is a union, sequence is composition, `?` `*` `+` `#` `{m,n}` `||` `&&` are all implemented, `<type>` and `<'prop'>` references are looked up in the tables. Function arguments such as `fit-content(50%)` are accepted as an opaque chunk for now, and a few recursive syntaxes (`calc-sum`, `color-function`) are marked opaque.

Probe results, `probe.ts`, 24 expected matches and 10 expected rejections, all correct: shorthands (`0 1px 2px 3px`, `1rem 2rem / 3rem`), any-order combinators (`1px solid #fff`, `red 2px`, `inline flex`), optional prefixes (`safe center`, `first baseline`), comma lists, named colors, and rejections for wrong order, too many values, unknown keywords and non-integer `z-index`.

Cost, tsc 5.9, `--extendedDiagnostics`:

| Check                                                      | Instantiations | Check time |
| ---------------------------------------------------------- | -------------- | ---------- |
| one `padding()` call                                       | 10 k           | 0.14 s     |
| one `color()` call, the largest grammar (148 named colors) | 98 k           | 0.27 s     |
| 100 calls over 10 properties                               | 183 k          | 0.5 s      |
| 200 calls over 10 properties                               | 197 k          | 0.5 s      |

Grammar parsing is paid once per property per tsc run and cached. The marginal cost is about 140 instantiations per call. For comparison, the whole generated-types approach checks 557 types in 0.6 s, so this is the same order.

What it took to make TypeScript accept it, in order of discovery:

1. `D["length"] extends 8` as a recursion guard resolves eagerly to the recursive arm, because the constraint of `D["length"]` is `number`. Compare the tuple by pattern instead: `D extends [0, 0, 0, 0, 0, 0, 0, 0, ...0[]]`.
2. Mapped types over `Node[]` such as `{ [K in keyof Xs]: Consume<Xs[K], S> }` expand `Consume` against the whole recursive `Node` union at declaration time. Walk tuples recursively instead.
3. Any recursive helper that calls back into the recognizer lives behind the indexed-object trick, `{ done: ...; next: ... }[cond]`, so the arm is not expanded until the index is known.
4. Long alternative lists are quadratic when accumulated with `[...Acc, x]`. `named-color` alone cost 1.1 M instantiations. The parser now reads the grammar string token by token with no token array, and alternatives are a cons list walked tail-recursively. That took `color()` from 1.19 M to 98 k.

Open items before this becomes the real API:

- Function arguments: `rgb(1 2 3)` and `calc(100% - 2rem)` are accepted without checking their inside. The grammar for them is in the same table, the recognizer needs a bracket-aware token split.
- Brands inside strings: a `ColorValue` from `token()` cannot be interpolated into a literal. Either `border("1px solid", accent)` with a second typed parameter, or `css.border\`1px solid ${accent}\`` with a tagged template, where the recognizer treats an interpolation as one token of the brand's type.
- `${number}` tolerates `"1 rem"`, as before. The build-time decoder through the same grammar catches it.
- Keyword case, escapes, and the `<custom-ident>` escape hatch are untouched.

This is the approach to continue with. The value stays CSS, the grammar stays mdn-data verbatim, the type layer is 200 lines with no generation step, and the same grammar string can drive the build-time check.

### tsc 5.9 vs tsgo 7 on the recognizer

Both are in the repo: `typescript@5.9.3` and `@typescript/native-preview@7.0.0-dev.20260316`. Same files, `--extendedDiagnostics`, wall time from `time`:

| Check           | tsc instantiations | tsc check | tsc wall | tsgo instantiations | tsgo check | tsgo wall |
| --------------- | ------------------ | --------- | -------- | ------------------- | ---------- | --------- |
| one `padding()` | 10 k               | 0.15 s    | 0.60 s   | 12 k                | 0.012 s    | 0.11 s    |
| one `color()`   | 98 k               | 0.27 s    | 0.65 s   | 99 k                | 0.074 s    | 0.15 s    |
| 100 calls       | 183 k              | 0.36 s    | 0.75 s   | 185 k               | 0.118 s    | 0.20 s    |
| 200 calls       | 198 k              | 0.36 s    | 0.76 s   | 199 k               | 0.116 s    | 0.28 s    |

tsgo checks the same types 3 to 4 times faster with identical results and identical error text. The probe passes on both. Instantiation counts match, so the type-level design is not tsgo-specific; tsgo just makes the fixed cost negligible. Note `tsgo` needs `--ignoreConfig` when files are passed on the command line next to a `tsconfig.json`.

### arktype research

arktype 2.2.3, `ark/type/parser`, about 850 lines for the string parser. What transfers to us:

**The dual API is one parser written twice, line for line.** Every step exists as a runtime function and as a type with the same name and shape: `parseOperator(s: RuntimeState)` next to `parseOperator<s extends StaticState, $, args>`, `parseUntilFinalizer` next to `parseUntilFinalizer<s, $, args>`, `Scanner.shiftUntil` next to `scanner.shiftUntil`. Both operate on the same state record: `{ root, branches, groups, finalizer, scanned, unscanned }`. The type version is `StaticState`, the runtime version is `RuntimeState`, and the transitions are the same transitions. That is the discipline that keeps the two from drifting: you do not port the runtime to types, you write each transition twice in adjacent lines.

For us this means the grammar parser and the recognizer in `packages/css-grammar/src/css.ts` get a runtime twin with the same node shapes, and the build-time check through the runner is the twin, not LightningCSS or Effect Schema. One grammar table, one parser design, two executions.

**Parsing is a shift-reduce machine over the raw string, no token array.** `Scanner.shift<lookahead, unscanned>` is the one-character `${infer L}${infer R}` pattern; `shiftUntil` accumulates into a string, not a tuple; state advances by rewriting `unscanned`. This is exactly the change that took our `color()` from 1.19 M to 98 k instantiations, arrived at independently. Operators are dispatched on a single lookahead character with a chain of conditionals, which is cheap.

**Errors and completions travel as string types through the state.** `ErrorMessage<msg>` is the message literal plus a zero-width space brand, `Completion<text>` likewise. When the parser fails it sets `finalizer` to the message and the whole result becomes that string, so `type("strin")` reports `"'strin' is unresolvable"` as the parameter type and offers completions. We already return a message literal from `Valid<P, S>`; the arktype version threads it from the exact failure point, which would let `border("1px solud")` say `'solud' is not allowed here` instead of dumping the grammar.

**Measured instantiations are a test.** `attest` asserts instantiation counts per expression in the test suite, with a baseline expression subtracted. Our bench numbers should live in a test the same way, so a grammar edit that regresses `color()` back to a million fails CI.

What does not transfer: arktype's language is small and designed for the parser, with a fixed operator set and definitions that fit in a few tokens. CSS grammars are bigger, ours are data we do not control, and mdn-data has quirks we saw already (`<x>` unknown in `cursor`, recursive `calc-sum`). Their `$` scope and generic-instantiation machinery are irrelevant here.

Decision for the spike direction: keep the recognizer, add the runtime twin in the arktype style, and measure with tsgo as the primary target while keeping tsc 5.9 green.

### Reference: css-typed-om polyfill (bramus)

`css-typed-om` 1.0.0 implements CSS Typed OM Level 1 in 7.5 k lines of TypeScript, tested against WPT (12476 of 13134 passing, August 2026). The README says it is mostly generated with Antigravity from the spec and the tests.

What it has: a spec CSS tokenizer (`src/parser/tokenizer.ts`), a numeric parser with `calc()`, `min()`, `max()`, `clamp()` and calculation simplification, the value classes (`CSSUnitValue`, `CSSMathSum`, `CSSKeywordValue`, `CSSColorValue` family, `CSSTransformValue` family, `CSSUnparsedValue` for `var()`), and `toString()` serialization back to CSS text.

What it does not have: property grammars. `CSSStyleValue.parse(property, text)` validates by setting the value on a dummy element's style and checking whether the browser kept it. In Node there is no dummy element, so `parse("width", …)` throws "Unsupported property" for every real property (checked 2026-10-17, docs/research/typed-om-polyfill.md; this paragraph said "every value passes" before). So it is not a recognizer. Its npm release is 2026-08-19; 2026-10-13 is the date of Bramus's post. Decision of 2026-10-17: keep our own value classes and add none; do not depend on it (about 30 KB gzip against 480 B; re-exporting its classes would break our `instanceof CSSStyleValue`).

Where it fits. It answers the open question about brands inside strings. Typed OM is the standard object model for CSS values: a length is `CSSUnitValue(4, "px")`, `calc()` is `CSSMathSum`, a color is `CSSRGB`, and every value serializes to CSS text. So the constructors in our API become standard objects, `CSS.px(4)`, `CSS.rem(1)`, `new CSSMathSum(...)`, instead of invented brands, and `ColorValue` is `CSSColorValue`. The runtime twin of the recognizer gets the standard signature `CSSStyleValue.parse(property, text)` and does the part the polyfill delegates to the browser: check `text` against the mdn-data grammar and return typed values instead of keyword stubs. Since browsers ship the same API natively, the test suite can compare our parser with Chrome's `CSSStyleValue.parse` on the same strings.

The layering this produces:

| Layer   | Standard                                   | Ours                                |
| ------- | ------------------------------------------ | ----------------------------------- |
| Grammar | mdn-data value definition syntax, verbatim | type-level recognizer, runtime twin |
| Values  | CSS Typed OM                               | constructors and `toString()`       |
| Build   | Vite Module Runner                         | instrument, evaluate, replace       |

Only the recognizer is invented.

## Runtime twin of the recognizer

`packages/css-grammar/src/twin.ts`, about 290 lines. It is the same lexer, parser, and recognizer as `css.ts`, written as functions with the same names in lower case (`Next`/`next`, `Parse`/`parse`, `Consume`/`consume`, `Valid`/`valid`) and the same node shapes. Two differences: alternatives are a flat list, because the cons list only exists for tsc, and `type` nodes keep their numeric range. `consume` returns the set of possible remainders, like the union in the types.

**Where the twin is stricter than the types.** It checks ranges such as `<length-percentage [0,∞]>` on the consumed number, uses a real CSS number pattern (so `"1 rem"` is rejected for the right reason), checks hex digits, rejects empty idents, and repeats `*`, `#`, and `{m,∞}` to a fixpoint instead of stopping after 8.

**Errors come from the failure point, in both twins.**

- Runtime: the furthest failing leaf wins. Its position is where the value went wrong. Its labels are what the grammar expected there, named by the outermost `<type>` so the message says `<color>` and not 148 color names. A remainder left over when the grammar ends counts as expecting `end of value`.
- Types: the shortest remainder is the furthest point reached. Every remainder is a suffix of the value, so the shortest is the one that every other remainder ends with. This check is a one-line distributive conditional.

| Value                                 | Types say                                                                                | Twin says                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `border("1px solud")`                 | `unexpected "solud" in "1px solud", grammar <line-width> \|\| <line-style> \|\| <color>` | `unexpected "solud" ..., expected <line-style> \| <color> \| end of value` |
| `padding("1rem 2rem 3rem 4rem 5rem")` | `unexpected "5rem" ...`                                                                  | `unexpected "5rem" ..., expected end of value`                             |
| `padding(-space.md)`                  | not visible to types                                                                     | `unexpected "-1rem" ..., expected <length-percentage [0,∞]>`               |

**Cost of the better type message.** A plain false branch made tsc run `Consume` over the generic `S` once per property, which added 21 k instantiations for each property. `NoInfer` and the indexed-object trick did not help, and the indexed-object trick also broke inference (`S` widened to `string`). Wrapping the message in `S extends string ? ... : never` keeps it deferred. The result is +5 k per property and nothing per call. 200 calls went from 198 k to 209 k instantiations (tsc 0.39 s, tsgo 0.13 s).

**One case table.** `cases.ts` holds `[property, value, expected]` rows. `probe.ts` checks them with the types through a mapped type over the table. On a mismatch, the compile error names the disagreeing `[property, value]` pairs. `check.ts` (`node check.ts`, Node 24 strips types) checks the same rows with the twin, plus the rows that only the runtime rejects and the error texts. Both pass on tsc 5.9 and tsgo.

**Wired into the runner.** `packages/cssints/src/macro.mjs` calls `valid(prop, value)` for every declaration in `classesOf`. That covers both `css.*` calls and `cv()` configs. `mdn.ts` is regenerated for all 48 properties the runner emits (57 properties and 143 syntaxes with references). All 7 fixtures pass. The new `fixtures/invalid.ts` fails at build time with the two messages above. `app-react` builds, and every declaration in it passed, including `box-shadow`, `transition`, `font-family` lists, and `border` shorthands. The twin does not reach the client bundle.

**Found on the way.**

- The type lexer read `{3} , <x>? )` as one range, because `{${Lo},${Hi}}` matches across the `}`. It is now fixed in both twins by reading `{...}` first and splitting on the comma. This also lowered the 200-call count slightly.
- The runtime parser cannot parse `calc-sum` and `calc-product`, because of quoted literals like `'+'`. The type lexer silently stops at the same point. Both syntaxes are opaque today, so this only matters for step 3.
- The TS `fn` rule and the opaque rule stop at the first `)`. The twin mirrors this, so `calc(1px + (2px))` behaves the same way in both. The fix belongs with function arguments.

### Next

1. Function arguments: a bracket-aware split in both twins, quoted literals in the lexer, and then `rgb()`, `color-mix()`, and `calc()` checked inside. `calc` stays opaque at type level if the cost is too high; the twin checks it at build time either way.
2. Brands inside strings through Typed OM objects: a second typed parameter versus a tagged template.
3. An instantiation-count test in the style of attest over `bench/`, run with tsc and tsgo.
4. File the three wyw-in-js issues.
5. Commit.

### Instantiation budgets

The type-level cost of the recognizer now has a regression test in the style of arktype's `attest`. `node packages/css-grammar/bench/budget.mjs` compiles every `bench/*.ts` file with tsc 5.9 and tsgo in parallel and reads the `Instantiations` count. It subtracts the `bench/empty.ts` baseline (about 13 k) and compares the result with `budget.json`. The test fails if a file goes over 110% of its budget or has the wrong number of type errors (3 in `err.ts`, 0 in every other file). The counts are the same on every run. The current net budgets for tsc and tsgo:

- one `padding` call: 1.5 k and 2.8 k
- one `color` call: 91 k and 93 k
- 200 calls: 195 k and 197 k

As a check, the `S extends string` guard in `Valid` was removed, and the test failed as it should: one `padding` call went to 4.2 k, and 200 calls went to 277 k. After a deliberate change, run `node bench/budget.mjs --update`.

### Top-level DOM access in the runner

Modules evaluated for CSS extraction can now touch the DOM at load time, for example `document.title = …`. This is the same guarantee wyw-in-js gives with happy-dom, but without a vm context.

The plugin runs its own Module Runner (`createServerModuleRunner(ssr, { evaluator })`), and the `DomEvaluator` passes every happy-dom window property that Node lacks (`document`, `window`, `HTMLElement`, …) into the module body as a local binding. They never go on the real `globalThis`, so Vite, React and the app's own SSR runner still run in plain Node. `server.environments.ssr.runner` is not changed.

Two alternatives were rejected:

- Setting globals only while `runner.import` runs. Code that checks for a browser once at load time, such as react-dom's `canUseDOM`, could run inside that window and keep the wrong answer. Concurrent imports would also race.
- Prepending bindings when instrumenting. That changes real SSR modules too.

Known limit: dependencies in `node_modules` load through Node's own `import()` and do not get the DOM. The workaround is `ssr.noExternal` for such a package. A shaker is still not needed.

## Grammar-driven generator and three judges

`packages/css-grammar/test/gen.ts` is a third interpretation of the same parse tree. Instead of recognizing values, it generates them. Each node becomes a fast-check Arbitrary:

- `||` becomes a shuffled non-empty subset, and `&&` a full permutation.
- `{m,n}`, `#`, `*` and `+` become bounded arrays.
- Ranges bound the generated numbers.
- Function calls use one known-valid sample each until function arguments are modelled.

`node diff.ts` (about 3 s) puts the generated values, and simple mutants of them (a token dropped, duplicated, or rotated), in front of three judges:

1. **The twin**: it must accept every generated value. fast-check runs 200 values per property and shrinks any counterexample. All 57 properties pass.
2. **Chrome 154**, through `CSS.supports` in the installed browser (playwright-core, no download). It agrees with the twin on 1863 of 1950 values. Disagreements are reported but do not fail the run.
3. **The types**, on a sample. Each case becomes `const cN: Matches<...> = <twin verdict>` checked by tsgo, so every compile error is a disagreement. 456 of 456 agree. The one disagreement on the first run was a real bug: `<custom-ident>` matched an empty token at type level, so a trailing comma passed. That is now fixed, and the budgets did not change.

What Chrome found, sorted by cause:

| Cause                                                      | Examples                                                                      | Where it goes                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------- |
| Comma omission rule (CSS Values 4 §2.6) missing everywhere | `background: red` rejected, `", red"` accepted                                | bug, before function arguments           |
| `<custom-ident>` too loose                                 | `font-family: "a" "b"` accepted                                               | bug                                      |
| mdn-data lacks spec ranges                                 | negative `flex-grow`, `gap`, `line-height`, `border-width` accepted           | compare with `@webref/css`               |
| Opaque functions stop at the first `)`                     | `light-dark(red, light-dark(red, blue) currentColor` accepted                 | function arguments                       |
| Browser support, not grammar                               | `fit-content()` on width, `anchor-center`, `match-parent`, `run-in`           | draft: warnings from browser-compat-data |
| Prose rules outside the grammar                            | `transition` with `none` in a list, generic family as an unquoted family name | same draft                               |

The comma bug shows the limit of the self-check. The generator and both recognizers read the grammar the same wrong way, so they agreed with each other. Only an outside judge could see it.

### wyw-in-js issue drafts

Dropped. cssints does not use wyw-in-js, so the drafts and repros were deleted with `spikes/wyw` without being filed. Bug 3 is already fixed upstream in open PR #427.

### Grammar source: mdn-data, with ranges from @webref/css

`@webref/css` 8.7.5 holds the grammars that W3C tooling extracts from the specs. Of our 200 grammars:

- 116 are identical to mdn-data.
- 2 differ only in ranges.
- 9 exist in webref under other names.
- 73 differ in other ways: cosmetic changes, restructured types, and spec-draft syntax that Chrome does not ship (`grid-lanes`, `contrast-color()`, `device-cmyk()`).

A full switch would only move the Chrome disagreements. The twin parses 1384 of webref's 1396 grammars; all 12 failures are quoted delimiters, the same gap as `calc-sum` under mdn-data.

Decision: keep mdn-data verbatim, and copy a range only when webref's grammar with the same name uses that type with that one range. A range on a union type such as `<length-percentage>` also applies to its members. This adds `[0,∞]` to `flex-grow`, `flex-shrink`, `row-gap`, `column-gap`, `line-height` and `<line-width>`. Both packages are pinned and named in the `mdn.ts` header. Agreement with Chrome went from 1863 to 1892 of 1950. The one negative value left is `transition: linear -100s`: both sources put the range only on the `transition-duration` longhand. The budgets did not change. `node scripts/extract.mjs` with no arguments regenerates for every property in the runner's `PROPS`.

## Typed OM values inside CSS strings

A property function takes several parts, each a plain string or a Typed OM style value, joined by a space: `border("1px solid", accent)`, `padding(CSS.rem(1), CSS.rem(2))`, and still `padding("1rem 2rem")`.

Tagged templates were checked and rejected. With tsc 5.9 and tsgo alike, the `strings` of a tagged template are plain `TemplateStringsArray`, and a plain template argument widens an object value to `${string}`.

The values (`packages/css-grammar/src/values.ts`) are small classes in the Typed OM style: `CSSUnitValue`, `CSSColorValue`, and `CSS.px`/`rem`/`em`/`percent`/`number`. They serialize with `toString()`, and their static type records the CSS type.

- **Types:** each value is one sentinel token, `⟨length⟩` or `⟨color⟩`. The token matches that type's primitive, the primitives that include it, or a named syntax of the same name. This needed two small edits in `css.ts`, and `api-typed.ts` joins the parts.
- **Build time:** the real text is joined and checked by the twin.

Unused, the cost is under 1% on the existing budgets. `typed.ts`, with 20 calls, is budgeted at 137 k for tsc and 139 k for tsgo.

A bad part names its token, as in `border: unexpected "⟨length⟩" in "1px solid ⟨length⟩"`, but the error is reported on the first argument. A top-level `CSS.rem(1)` in a module that imports `CSS` from `cssints` still fails in the plugin, which treats every call on a `cssints` import as a style site.

## Grammar fixes found by the Chrome judge

- **Comma omission (CSS Values 4 §2.6).** A grammar comma is skipped when nothing was written since the start of the sequence or since the previous comma. A comma that has nothing after it is rejected. This is fixed in both twins and the generator. `background: red` now passes, and `, red` and `none,` fail. It is tracked over all parse paths at once, not per path, which is an approximation.
- **`<custom-ident>`.** The twin uses a real identifier pattern and rejects the CSS-wide keywords and `default`. The types reject tokens that start with a quote, a digit, `#`, `.`, `+` or `(`, and the same keywords. Keywords that one property forbids are the prose-rules layer's job.
- **Function arguments.** `name( args )` is now parsed with its argument grammar and consumed recursively. Quoted operators (`'+'`) are supported, and `X#{3}` is counted correctly. The opaque list is gone: `calc-size()`, `anchor-size()`, `light-dark()` and the color functions are checked at both levels. A `<name()>` type first tests for `name(`, so `<color>` stays cheap for `red`. The generator builds calls from the grammar instead of using samples.
- **Cost.** A generic `Consume` reference costs about 1.3 k instantiations per helper even when unused, so helpers keep one. Function arguments added 4–6%. Merged with typed values, 200 calls now cost 205 k (tsc) and 207 k (tsgo).
- **Still open:** units inside calc are not checked, the `!` multiplier is ignored, `<url>` is missing from `mdn.ts`, and quoted strings with spaces break the value tokenizer. Chrome accepts an unclosed `(` at end of input, and we reject it on purpose.

## Beyond grammar: browser support and prose rules

Some values that Chrome rejects are valid by the grammar, for two reasons.

**Browser support: warnings.** `packages/css-grammar/src/support.ts` looks up the property, then each keyword and function name of the value, in `@mdn/browser-compat-data` 8.1.3:

- the property itself as `css.properties.<p>`;
- a keyword as `css.properties.<p>.<k>`, then `css.types.<T>.<k>`;
- a function as `<f>_function`, then `css.types.<f>`, then `css.types.<T>.<f>`.

`T` is limited to types the property's grammar can reach; otherwise `overflow: scroll` would hit an unrelated timeline type. Targets come from browserslist `defaults`, or the `BROWSERSLIST` env var. Only the plain form counts (no prefix, alternative name or flag), and missing data never warns. The plugin prints these with `this.warn` and never fails the build.

**Prose rules: errors.** `packages/css-grammar/src/rules.ts` holds validity rules written in spec text, not in the grammar, and throws like the twin:

- `transition`: `none` is valid only in a one-item list (css-transitions-1 §2.5).
- `font-family`: no generic or CSS-wide keyword inside an unquoted family name (css-fonts-4 §2.1.1). This is stricter than Chrome, which checks only the first word.

After merging with the grammar fixes, 66 generated values are accepted by the twin and rejected by Chrome 154:

| Explained by      | Values |
| ----------------- | ------ |
| a support warning | 27     |
| a prose rule      | 14     |
| nothing yet       | 25     |

The 25 include:

- BCD gaps (`run-in`).
- A BCD–Chrome disagreement (`align-items: anchor-center`).
- Ranges missing inside newly generated function arguments (`steps(-94)`, a negative `box-shadow` blur).

The demo builds with one noisy warning: `cursor: pointer` on iOS Safari, where BCD marks every `cursor` value unsupported.

### Chrome triage: nothing unexplained

`diff-support.ts` now gives a reason for every value that the twin accepts and Chrome 154 rejects. The same holds on seeds 1–8, 99, 123, 555 and 1000.

| Reason          | Values |
| --------------- | ------ |
| support warning | 27     |
| prose rule      | 24     |
| known, not ours | 11     |
| unexplained     | 0      |

New prose rules:

- `calc-size()` arguments must be lengths or percentages, checked by a small calc type checker.
- `steps()` needs at least 1 step, or 2 with `jump-none`.
- `anchor-size()` is allowed only in sizing, inset and margin properties.
- `transition` cannot have two negative times, and cannot put an easing keyword before `steps()`.

The known list (`KNOWN` in `diff-support.ts`):

- BCD has no `display: run-in` or `inline-list-item`.
- mdn-data and BCD keep `align-items: anchor-center`, which the spec allows only on `justify-self` and `align-self`.
- The mdn-data `box-shadow` grammar cannot carry webref's non-negative blur range.
- The spec allows `linear()` with one stop, but Chrome and WPT require two.

Both parsers now enforce `!` (the group must not be empty), so `image()` fails. That check costs about 1.1 k in the fixed baseline and nothing per call.

Support warnings are quieter:

- A target that lacks the whole property gets one property warning.
- Values are also looked up under longhands reached through `<'q'>`.
- Each warning prints once per build.

`cursor: pointer` still warns for iOS Safari, because BCD marks 34 `cursor` values unsupported there while the property itself is supported.

## Quint: the runner's HMR, checked

We had claimed the engine's HMR was correct by construction. It was not.

**The model.** `packages/cssints/test/spec/runner.qnt` (~200 lines) models the plugin in a dev server. Its state holds:

- file versions and the ssr module graph;
- runner fetches in flight and the runner cache;
- the process-global registry and `depsOf`;
- Vite's client cache with both kinds of invalidation.

Each step is one stretch of JS between awaits, so concurrent requests interleave. The main invariant `servedFresh` says that once nothing is in flight, every client module serves classes from the current sources. `readsOwnSites` and `depsOfKnown` guard the registry and the wyw failure mode.

**Two real races in the old plugin**, both reproduced against a real dev server in `spec/race.mjs`:

1. A token edit during a module's first transform was lost, because `depsOf` did not know the module yet.
2. After two quick saves, transforms joined the runner's own HMR fetch of the older source.

The wyw bug (only the first importer updates) cannot happen here: `depsOfKnown` holds in both versions.

**The fix:**

- Evaluations are serialized with a semaphore and start from a cleared runner.
- The runner's HMR is off.
- `hotUpdate` also invalidates transforms in flight.

The cost is that every transform re-evaluates the cssints library. After the fix there was no violation in one million traces of 60 steps (Rust backend, 2.5 min). Apalache found the old counterexample at depth 12, but took 14 min, so it was not used further.

**Model-based test.** `spec/mbt.mjs` replays model traces against a real dev server, holding every ssr transform until the trace releases it, and compares what each module serves after every step. It passes on the fixed plugin (10×8 in 6 s) and fails on the old one. It first used `@firfi/quint-connect`, but after the move to one bun workspace its Effect 3 peer got linked to Effect 4 depending on install order, so `mbt.mjs` now runs `quint run --mbt --out-itf` itself and replays the ITF traces directly (no quint-connect, no Zod; `QUINT_SEED` reproduces a run).

### Value constructors are sites

`new CSSColorValue(...)` and a top-level `CSS.rem(1)` are now instrumented like `css.*` calls. At build time they evaluate to objects, as before, so the twin checks real values. In the client the call is replaced by its CSS text: `export const accent = "#3b82f6"`, `const gap = "1rem"`. This closed two gaps:

- A top-level `CSS.rem(1)` used to fail with "site did not produce a css.\* value".
- A token module that only did `new CSSColorValue(...)` had no sites, so it passed through untouched. Its `import { CSSColorValue } from "cssints"` then pulled `macro.mjs`, with the twin and BCD, into the client.

Values used at runtime are strings in the client. `toString()` gives the same text, but `.value` and `.unit` are gone there.

## Repo layout (2026-09-29, cssints-vq75)

The spikes became workspace packages in one bun workspace. The old approaches were deleted; they are in git history before this change.

| Now                                                                               | Was                                                                                                                          |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `packages/cssints` (`src/`: plugin and library, `test/`: fixtures, spec, hmr app) | `spikes/runner`                                                                                                              |
| `packages/css-grammar` (`src/`, `test/`, `bench/`, `scripts/extract.mjs`)         | `spikes/typelevel`                                                                                                           |
| `apps/demo`                                                                       | `spikes/runner/app-react`                                                                                                    |
| `packages/variants`                                                               | `packages/cssints-variants`                                                                                                  |
| `docs/research/`, `docs/archive/`                                                 | `docs/*.md`, `docs/superpowers/`                                                                                             |
| deleted                                                                           | `packages/lightningcss-napi`, old `packages/cssints` (Parcel), `apps/demo` (oxc-macro), `apps/tsdown-demo`, `spikes/typegen` |

`@cssints/css-grammar` exports its sources directly (`@cssints/css-grammar/twin` → `src/twin.ts`); `macro.mjs` imports it by name instead of `../../typelevel/`. Budgets and the `mdn.ts` output did not change.

The `spec/mbt.mjs` gap under bun's isolated linker is fixed by dropping quint-connect (`cssints-wiqx`).

## CSS output: what atomic libraries do (cssints-wx85)

StyleX, Panda, Tailwind v4 and UnoCSS each ship one global stylesheet and sort every rule in it, so the cascade does not depend on the order modules load. vanilla-extract emits CSS per file, as we do today. It has no duplicates to remove, because each class belongs to one file, and it relies on import order.

In our demo build, LightningCSS minify on the output file already removes rules repeated across modules (85 → 70) and keeps the `@layer` order, as long as `layers.css` comes first. Per-module CSS cannot fix order inside one layer. Two breakpoints in `_.c`, or `p(4)` and `pl(2)` in `_.a`, resolve by the order Vite joins modules.

Recommendation: one global sorted virtual sheet. Sort by:

1. layer;
2. condition (min-width ascending, then pseudo order);
3. shorthand before longhand;
4. class name.

It stays a Vite CSS module, so LightningCSS and reload-free HMR come from Vite. The build fills it after all modules are transformed: a placeholder filled in `renderChunk`, as UnoCSS does, or evaluating every file in `buildStart`. We lose per-chunk CSS, which none of these libraries keeps by default. Details: `docs/research/css-output.md`. The final decision belongs to the "CSS output pipeline" ticket, together with conditions and layers.

## Engine cost at scale (cssints-grrd)

The benchmark uses generated React apps with 50, 200 and 500 modules (`packages/cssints/test/perf.mjs`). Evaluation is about 90% of the plugin's time. It grows linearly, because modules are evaluated one at a time since cssints-hdui.

About 60% of each evaluation re-ran the cssints library. Every runner clear threw away css-grammar's module bodies and twin.ts's grammar cache, so grammars were parsed again in cold code. BCD and browserslist were never the cost: Node's `require` loads them once per process.

The plugin now clears only app modules and keeps the library's import closure (`clearApp`). The cost per module halves, from about 18 ms to 9 ms. A 500-module `vite build` drops from 9.7 s to 4.7 s, and the output is byte-identical.

`runner.qnt` did not change: the model contains only app files, and the library imports none of them. The fixtures, race.mjs, the HMR tests and mbt still pass.

Keeping unchanged app modules too would remove most of the remaining cost, but it reopens the race surface of cssints-hdui. We leave it until 9 ms per module is too slow. Details: `docs/research/engine-cost.md`.

## The 0.1 authoring surface in the engine (cssints-7fdc)

The plugin finds build-time code by the import attribute, not by package name. Any import `with { type: "cssints" }` marks its names as build-time, whether it comes from cssints, another package or a local helper module. Calls to helper functions run in the Module Runner like `css.*` calls, and they must return a css value, a `cv` config or a Typed OM value.

Importing a build-time member of cssints without the attribute is a build error. The error names the file and gives the fixed import. Only `cx` and `_cv` are runtime.

Property names come from the grammar's property list (camelCase) plus `p/pt/pr/pb/pl`, `m/mt/mr/mb/ml` and `bg`. There are no static exports per property. In the build-time code the plugin rewrites a named import to read from the `css` Proxy, so named imports work only through the plugin.

A bare number is a 0.25rem step only in padding, margin, inset and gap properties.

`flex()` and `grid()` set `display` and chain only their container properties, from short lists in `lib.mjs`. `test/contexts.mjs` fails when mdn-data adds a container property that is not listed. Plain styles do not chain.

Calls inside functions now go into an exported `__cssints_hoisted()`, which runs only for the file being compiled. That lets helper modules whose calls use their own parameters load normally as dependencies.

The demo's CSS is byte-identical after the migration. `grid().templateColumns(...)` and the other grid template methods still fail with "no grammar for this property" until the grammar covers every property (cssints-unkt).

## Single runtime and typed cv (cssints-e2nn)

`cssints` is the only runtime package. `packages/variants` is deleted. `cx` and `_cv` in `runtime.mjs` are the only code shipped to the browser. `cx` flattens nested arrays and skips falsy values, and its hand-written types are in `runtime.d.mts`, because TypeScript looks for `.d.mts` next to an `.mjs` file.

`cn` is build-time only, and no `cn` or eval-time code reaches the demo bundle.

`cv` takes css values for `base` and for every variant: one property, `cn(...)` or a `flex()` chain. The old CSS-string form is a build error that shows the new form. The demo's `Card` was migrated, and its CSS is byte-identical.

## One global sorted stylesheet (cssints-vzd9)

The CSS output is one stylesheet, `virtual:cssints.css`, imported once from the app entry. It replaces `layers.css` and the per-module CSS modules. The plugin records each module's classes, and the sheet is their union, so every rule appears once.

Rules are sorted by:

1. layer;
2. condition, a slot that stays empty until conditions land;
3. shorthand before longhand, by the number of leaf longhands in mdn-data `computed`, so `border` comes before `border-top`;
4. class name.

So a longhand wins whatever the order of arguments to `cx`.

- **Dev.** A change to a module's rules invalidates the sheet, and Vite updates it without a reload. The browser drops an HMR update for a module that has not run yet, which left a cold page load with 0 of 70 rules. So the sheet now reports its version to the server, which re-sends it when stale.
- **Build.** The sheet is a placeholder until `renderChunk`. There the final sorted CSS goes through Vite's own CSS plugins, as UnoCSS does it, so LightningCSS and minify still come from Vite.
- **Targets.** The LightningCSS targets come from the same browserslist query as the support warnings (`css-grammar/src/browsers.ts`). The demo also sets `build.cssTarget: false`, because Vite otherwise replaces the targets.
- **Model.** The Quint model covers the sheet. The new invariant `sheetFresh` says that once nothing is in flight, the rules of every module being served are in the sheet. A model with the stale-marking removed violates it. mbt compares the real sheet with the model at every step.
- **Demo.** The same 70 rules as before, now in one sorted file.
- **Known gaps:**
  - rules of a module deleted in dev stay until the server restarts;
  - forgetting `import "virtual:cssints.css"` gives no CSS and no warning;
  - sheet updates are not debounced.

## Design-token constraints and math (cssints-kag5)

DTCG 2025.10 has no constraints and no math. It is a static format: types, aliases, groups, and a resolver for modes. Its only checks are type validity, alias type match and no cycles. Colour functions, arithmetic and contrast rules are open issues (#88, #224, #268).

Ariakit's Tailwind plugin does not use `contrast-color()`. It derives layers with relative colours and `calc`. Text contrast comes from a WCAG table computed in JS when the plugin is built, and CSS picks a row with style queries. That needs about Chrome 138, Firefox 151 and Safari 18, and only `ak-ink` claims AA.

For us:

- The compiler can check what is static: value types, alias graphs, theme completeness, and the contrast of token pairs in each theme.
- Derived values (`calc`, `color-mix`, relative colour) and anything that depends on the DOM stay in CSS.
- `@property` initial values must be computationally independent, so aliases need a flattened literal plus a live `var()` declaration.

The research recommends typed tokens and themes first, then one build-time check, `css.check.contrast`, per theme. That is for the Themes ticket to decide. Findings: `docs/research/design-tokens.md`.

## Vite+ instead of turbo (cssints-ny2w)

The monorepo runs on Vite+ (`vite-plus` 1.0.0, the `vp` command), and bun stays the package manager. One root `vite.config.ts` holds the lint and format settings. `vp lint`, `vp fmt` and `vp check` replace the standalone oxlint, oxfmt and tsgolint. The root `test`, `bench` and `build` scripts run `vp run -r`.

`test` is cached, and css-grammar's steps hit the cache. cssints' tests never hit it, because they write temp apps under `test/`. Note that `vp test` is Vite+'s built-in Vitest; our script is `vp run test`.

The old `oxlintrc.json` was named without the dot, so oxlint never read it. With the real config, `vp lint` reports 1443 errors (1191 rule errors and 252 type errors), mostly `no-unsafe-*`, and formatting would change about 60 files. plugin-icon has three syntax errors that stop `vp fmt` and `vp check`. The TS + Effect port (cssints-djzw) makes this clean and must fix or drop plugin-icon. The demo CSS did not change.

## Grammar coverage: every mdn property (cssints-unkt)

With every non-obsolete mdn property the grammar has 636 properties and 256 syntaxes: 66.5 KB, 15.5 KB gzip. All 892 grammars parse.

What breaks today:

- Unit range bounds (`<time [0s,∞]>`) make the twin reject every `animation-duration`, `transition-duration` and `font-style oblique` value.
- The open repetition `#{2,}` breaks the types and the generator.
- 15 referenced types have no syntax and no primitive (`url`, `zero`, `resolution`, `flex`, …). 88 properties reach one of them, so `url(a.png)` and `1fr` fail.

Twin and Chrome agree on 84% of values over all properties, against 96.6% for the 57. Of the 2516 unexplained rows, 1696 come from nonstandard `-ms-`/`-moz-` properties.

Types: an unused big table costs 0 instantiations, and a call costs about 4.2 k. One outlier, `font-variant: "none"`, costs 4.3 M instantiations and hits TS2589. A one-line `[S] extends [never]` short-circuit in `AnyOrder` brings it to 51 k.

Decision: ship every standard and experimental property at once, with nonstandard ones out, after fixing the blockers above. Findings: `docs/research/grammar-coverage.md`.

## Surfaces and frames, Ariakit-style (cssints-1xqr)

Ariakit's parent-relative colour and concentric radius come down to two small kernels. A compiler can emit each once, and per-site classes then only set custom properties.

| Kernel                                                | Size, minified      | Ariakit     | Floor (Chrome / Firefox / Safari) |
| ----------------------------------------------------- | ------------------- | ----------- | --------------------------------- |
| Frame: radius, padding, border, margin                | 40 lines, 667 bytes | about 4 KB  | 111 / 151 / 18                    |
| Surface: lighten, darken, contrast against the parent | 29 lines, 434 bytes | about 12 KB | 122 / 151 / 18                    |

The frame kernel gives the same radii as Ariakit on a nested tree. Both were checked in Chrome at three depths.

Reading the parent is the one thing a compiler cannot do, so both kernels use Ariakit's odd/even `@container style()` trick, which sets the floor above. CSS Values 5 `inherit()` would remove the trick and cut the kernels to 12 and 6 lines. It is off by default in Chrome 154, not signalled in Firefox, and behind a flag in WebKit. A lightness step does not guarantee contrast: 4.61:1 on greys, but 3.71:1 on saturated colours.

Decision: not in 0.1. Later, an opt-in module: `frame()` first, then `surface()`. 0.1 keeps only a seam: a global rule by key in a cascade layer `_.k` below `_.a`. Findings: `docs/research/surfaces-frames.md`.

## Plugins and runtime polyfills (cssints-rq2r)

CSS Parser Extensions is one person's explainer, with no spec draft and no implementation, so we plan on nothing native. cssints does not need it: the compiler knows every class it emits, so a runtime polyfill does not have to parse CSS.

**Prototype.** The runtime for `frame()` and `surface()` on browsers without style queries is 730 B gzip (the container-query polyfill is 9.8 kB). It copies each parent's computed value into a custom property.

- **Correctness.** It matched the style-query version on 2088 values in Chrome 154, Firefox 155 and WebKit 26.6, across three depths, class toggles, inserts, `:hover` and a media query.
- **Cost.** About 10× the style-query CSS on 5 000 nested elements (about 120 ms in Chrome), but about 2 ms for a small change, so it ships only when a browserslist target needs it.
- **Floor.** Frames drop to Chrome 99, Firefox 128 and Safari 16.4. Surfaces gain only Firefox 128–150, because relative colour still sets their floor.
- **Name clashes.** Two plugins' kernels must not share custom-property names, which should be a build error; the prototype broke every radius that way.

**Contract.** A plugin is a build-time module of members (property, style, chaining context, function) plus kernels emitted once by key into `_.k`. It may declare a runtime as data, chosen by BCD, and delivered through a per-plugin virtual module that is empty when no target needs it. Plugin grammar strings feed the existing type-level recognizer unchanged. Icons fit as one mask kernel plus one class per icon, but they need the engine to accept a plugin value (a function) at an attributed site. The five live WebKit-only properties stay a built-in list: LightningCSS passes them through, and they need no behaviour.

Recommendation: no public plugin API in 0.1, only the internal seams (kernel by key in `_.k`, markers on the style node, a BCD `lacking()` helper) and the WebKit list. In 0.2 comes the public contract, with `frame()` and icons as the first consumers. `surface()` comes later. Findings: `docs/research/plugins.md`, prototype in `docs/research/plugins-proto/`.

## The engine in TypeScript and Effect (cssints-djzw)

`packages/cssints/src` and `packages/css-grammar/src` are `.ts` files that Node runs by type stripping. Every exported function returns an Effect with tagged errors (`Data.TaggedError`; beta.107 has no `TaggedErrorClass`).

The exceptions are what user code calls in expressions: the `css.*` builders, the Typed OM values, and `__at`/`__site` around each site, which run one Effect at that synchronous edge. The lexer, recognizer, class hash and AST walk stay plain code inside Effect boundaries.

**Cost.** A traced `Effect.fn` costs about 4 µs, so per-declaration and per-site code is `Effect.fnUntraced`, with one boundary per site. The per-module cost stays within about 10% of before (eval median +4..8%).

**Correctness.** The await points did not move, so the Quint model still holds; it was re-run, and so was mbt.

**Errors.** A failing `css.*` call reaches Vite as a tagged error with `loc`, so the overlay points at the user's call (`fixtures/invalid.ts` line 6, column 17). `cv()` became lazy, so its config is checked at its site.

**Tooling:**

- User code gets types from `src/types.ts` and the generated `src/members.ts`.
- `bun run typecheck` runs `tsgo` plus `effect-tsgo diagnostics` in each package. `@effect/tsgo` 0.45 patches native TypeScript 7 in `prepare`, which takes over `.bin/tsc`, so the TypeScript 5.9 checks call it by path.
- `vp pack` builds both packages.
- `vp lint` is clean for the repo, and `vp fmt --check` is clean for cssints, css-grammar and the demo.
- The demo's CSS is byte-identical.

## Conditions and layers (cssints-mjgx)

Wrappers take styles and return styles, and they nest: `media(q)` (as a string, a tuple or an object), `container(q)`, `supports(q)`, and 49 pseudo-class wrappers from mdn-data selectors (`hover`, `focusVisible`, …).

- **Layers.** A style's layer is its number of conditions, from `_.a` to `_.e`. A fifth condition is a build error located at the call site.
- **Classes and rules.** The class hash includes the condition chain. The sheet emits one at-rule block per chain per layer, ordered by min-width, then by pseudo-class order. Min-width is read from `(min-width: X)` or `(width >= X)` in px, rem or em.
- **Bindings.** `const md = media(…)` and its destructured forms are site roots. In the client the binding becomes `null` in the same shape.
- **Query checks.** Query strings are checked in types (`query.ts`) and at build time against `<media-query-list>`, `<container-condition>` and `<supports-condition>`. The grammars come from webref first, because its `<media-condition>` is linear, with mdn-data filling the gaps. There is no `<general-enclosed>`, so an unknown feature is an error, not "false".
- **Gaps:** `supports()` accepts only property declarations, and `style()` container queries do not accept custom properties.
- **Type cost.** With every standard property, a `supports()` call costs about 0.5 M instantiations, paid once per program, because `<declaration>` alternates over all properties.
- **Seam.** `@layer _.k, _.a … _.e;` and an internal `addGlobal(key, css)`.
- **HMR model.** Unchanged: wrappers are synchronous builders.
- **Demo.** A media query on the feature list and `hover` on buttons and cards, checked in Chrome: row layout at 1000 px, hover colour changes. Performance is unchanged.

## Every standard property (cssints-lmru)

The grammar holds every standard and experimental mdn-data property, 529 in all, and the cssints members follow it: 536 properties plus 49 pseudo-classes. To get there, the twin, the generator and the types learned:

- ranges with units;
- open repetition `{A,}`;
- the missing primitives (`url`, `zero`, `resolution`, `flex`, `ident`, `hash-token`, `declaration-value`, `intrinsic-size-keyword`);
- `<string>` scanned as a whole.

`AnyOrder` stops when a part failed. That took `font-variant: "none"` from 4.3 M instantiations and TS2589 to about 50 k. An unused table still costs 0.

**Against Chrome 154.** 16 731 of 18 215 values agree (91.8%). There are 0 unexplained twin-accepts rows, down from 826:

- 128 became prose rules and 17 support lookups;
- the rest are in KNOWN with their upstream cause: mdn-data stale or wider than the spec (324), BCD gaps (206), spec grammar as written (73), Chrome differs (71), `linear()` (7).

Types and twin agree on all 4232 sampled rows. Numeric ranges are skipped there, because types strip them by design.

**`<declaration>` in types.** When merged with conditions, `<declaration>` inside `supports()` and container `style()` alternated over all 529 properties: 581 k instantiations for 16 queries and 1.23 M for 7 `supports()` calls. The types now take a `<declaration>` as balanced tokens, and the twin checks the real declaration at build time. That brings them to 100 k and 27 k. `supports("(display: grdi)")` is now a build error, not a type error; `cases-queries.ts` lists it under `runtimeOnlyQueries`.

**Open:**

- The reverse direction (Chrome accepts, the twin rejects), mostly stale mdn-data grammars such as `image-orientation: none` and `tab-size: 3.5`; a follow-up could prefer the webref property grammar where mdn-data is stale.
- `attr(x type(<length>))`.

## Tokens (cssints-79xr)

`css.token.<type>(initial, name?)` gives a Typed OM value whose text is `var(--name)`, so it fits typed parts and single-part properties.

- **Checking values.** The twin knows no `var()`, so a value that uses a token is checked with each token swapped for a literal of its type.
- **Names.** A named token can be set. An unnamed one is private, with a `--_<hash of file and site>` variable, and setting it is a type error and a build error.
- **`@property`.** Each token adds one `@property` rule to the global sheet, after the layer statement and outside the layers, deduplicated across modules. A clash is a build error at the second declaration.
- **HMR.** A module records the `@property` text of the tokens it reads, so editing an initial value reaches the browser through HMR. The Quint model needed no change.
- **`style()` and `token.set()`** become an object literal at build time: custom properties first, values checked, no conditions.

**A spec rule that changed the design.** `@property initial-value` must be computationally independent, and Chrome drops the rule when it is `1rem`, `1em` or `1ch`. So a font-relative initial value is a build error, and API.md now writes `16px`.

**Left out for now:**

- `resolution`, `url` and `image`, whose grammars were missing when the branch started; they landed with cssints-lmru.
- Typed-part sentinels for `integer`, `angle`, `time` and `custom-ident` in `css.ts`.

In the demo, one token is read by a class and set in a `style` prop, and both were checked in Chrome. Perf and budgets are unchanged apart from the new `tokens.ts` bench.

## `<color>`: relative colour, contrast-color(), if(), var() (cssints-gcuz)

`<color>` accepts relative colour (`oklch(from var(--x) l c h)`), `contrast-color(<color>)`, `if()` and `var()`. The `from` forms and `if()` come verbatim from @webref/css, which has css-color-5 and css-values-5; mdn-data 2.27.1 has neither. The few overrides are documented in `extract.mjs`: `contrast-color( <color> )` from css-color-5, `<custom-property-name>` and `--x : <declaration-value>` in `<declaration>`.

**Twin.** The twin checks what the grammars do not carry:

- Channel keywords exist only inside the colour function that has a `from`.
- `calc()` or `var()` may stand for a number there, and `calc()` is type-checked against its position, so `calc(h + 30deg)` is rejected, as in Chrome.
- `if()` branches go through the same condition grammars as `@media` and `@supports`.

**Types.** Types stay opaque after `from` and inside `if()`: checking them would need calc typing and a channel scope through every `Consume`. The cost is about +1% on the colour benches.

**Chrome and BCD.** Chrome 154 agrees on every generated value (91.4% overall, since mutants with `var()` or `if()` always pass in Chrome). The BCD lookups for `contrast-color`, `if` and `relative_syntax` warn for Firefox and Safari targets.

**Limits:**

- `if()` and `var()` exist only in `<color>`. A value-level pending-substitution rule is the general fix.
- `min()`, `max()`, `clamp()` and nested `calc()` in channel positions are not accepted yet.

## Typed public surface (cssints-v63t)

User code gets the grammar check on every property call. Each of the 536 members is generated as `Prop<"property">`: a variadic function that checks its parts against the mdn grammar through `Valid` and returns a branded class string, `Style`.

- **Parts:** strings, Typed OM values, and a lone number, which is a spacing step in `padding*`, `margin*`, `gap*` and `inset*` and a `<number>` elsewhere. A `Style` passed as a part is a type error, matching the build-time error.
- **Chains:** `flex()` and `grid()` chain methods are typed with their properties.
- **Only `Style` accepted:** `cv` config values, `cn`, `style` and the condition wrappers take only `Style`, so `cv({ base: "padding: 1rem" })` is a type error.
- **Demo:** it type-checks with tsgo and tsc 5.9 (`bun run typecheck`) and needed no fixes.

**Cost.**

- The demo check goes from 171 k to 554 k instantiations (tsc), and from 0.22 s to 0.36 s (tsgo).
- About 100 calls cost 710 k (`packages/cssints/bench/users.ts`, budgeted).
- An edit to `Button.tsx` gets diagnostics in about 200 ms over tsgo's language server (`bench/lsp.mjs`).
- A file that only imports `cssints` adds about 1 k.
- Shipping `.d.ts` instead of `.ts` sources would spare users' `skipLibCheck` builds; that belongs to publishing.

**Limits.**

- The error lands on the first argument of a call, not on the bad part.
- `calc()`, `min()`, `max()` and `clamp()` are not in the recognizer yet: `width("calc(100% - 2rem)")` fails in types and at build time alike.

## Themes and the contrast check (cssints-7qqw)

`createTokens` turns inline DTCG-shaped data into named tokens. `$type` is inherited through groups. `color`, `dimension`, `number`, `duration` and `fontWeight` map to token types, and other DTCG types are rejected with the list of supported ones. Aliases get the flattened literal in `@property` and stay live as `var()` on `:root`, with cycles and type mismatches as build errors.

`createGlobalTheme` re-declares the overridden tokens, and the aliases that depend on them, under:

- a media condition, on `:root`;
- a container condition, on `:where(*)`, because `:root` never matches a container query (checked in Chrome);
- or a selector.

Token and theme rules sit in `_.k`. They set custom properties only, so site classes still win. A module also carries the rules of every token it uses, because attributed imports are stripped from the client and the theme module would otherwise never reach the sheet.

`css.check.contrast` computes WCAG 2.x for the defaults and for each theme that affects the pair, at module evaluation and again at build end.

- Below `min` is a build error that names the theme and both values.
- Values it cannot read (`color-mix()`, `currentColor`, translucent colours) are warnings.

The colour maths is `culori/fn` (9.4 kB gzip) and is loaded only at build time; none of it is in the bundle. The demo has a dark theme checked in Chrome with `emulateMedia`. Perf and the Quint invariants are unchanged.

**Open:**

- `rem` dimensions are rejected, since `@property` needs a computationally independent initial value. A fix would flatten `rem` to `px` in `@property` and keep the live `rem` on `:root`.
- Themes are checked one at a time, not in combination.
- Theme selectors are not grammar-checked.

## Math functions everywhere (cssints-91im)

`calc()`, `min()`, `max()`, `clamp()` and the rest of the CSS Values 4 family (`round`, `mod`, `rem`, trigonometric functions, `pow`, `sqrt`, `hypot`, `log`, `exp`, `abs`, `sign`) are accepted wherever a `<number>`, `<integer>`, `<length>`, `<percentage>`, `<length-percentage>`, `<angle>`, `<time>` or `<resolution>` is.

**Twin.** The twin checks each call with one typed parser (`mathScan`) that follows the §10.7 type rules. It replaces the old `calcType` and serves calc-size() and relative-colour channels as well.

- `calc(100% - 2rem)` is a length-percentage.
- `calc(1px + 2s)` and `min(1px, 2%)` for a plain `<length>` are build errors, and the message says why ("cannot add length and time").

**Types.** The types check only the function name and balanced parentheses, which cost 0.04–0.24% on the budgets.

**Exceptions.** Numeric ranges are not checked on a math function, since browsers clamp. `<flex>` is left out, because Chrome rejects `calc(1fr)`.

**Chrome 154.** Generated math values agree 100% in a type-matching position. In whole-grammar values, 24–50 of 6 000–10 000 per seed differ, and Chrome is always the stricter side: parse-time range checks such as `cubic-bezier` x and a grid line that rounds to 0.

The demo uses `width("calc(100% - 2rem)")`, and the sheet test asserts it.

## Token types and typed-part sentinels (cssints-7rot)

Token types now cover every `@property` syntax type we support, `resolution`, `url` and `image` included. Chrome accepts a sample `initial-value` for each, through `CSS.registerProperty` and in a real stylesheet.

Every token fits the typed parts of its own type and no others. Two exceptions are deliberate:

- `⟨integer⟩` also fits `<number>`;
- `⟨url⟩` also fits `<image>`.

An image token does not fit a `<url>`-only position such as `marker-start`, at the type level or at build time; the build-time probe for an image is a gradient.

One bug went away: a length or colour token used to fit `<custom-ident>` positions such as `animation-name`. A relative `url()` in a `<url>` token resolves against the page, not the stylesheet (noted in API.md). The sentinels cost about +15 instantiations unused, and at most +180 on the widest bench.

## Built-in WebKit-only properties (cssints-6fay)

`extract.mjs` has a `LIVE_NONSTANDARD` list next to the standard and experimental selection. It holds `-webkit-tap-highlight-color`, `-webkit-touch-callout`, `-webkit-box-reflect` and `-webkit-user-modify`, with grammars verbatim from mdn-data. They become members and are checked by both twins.

All four are live in Chrome or Safari per BCD. `-webkit-overflow-scrolling` was dropped: it has no BCD entry, and Chrome 154, WebKit 26.6 and Firefox 155 reject it. `-webkit-user-modify` does not warn, because BCD files it under `user-modify` with a prefix, which the support lookup does not follow. Other prefixed properties come with the plugin API in 0.2.

## JSDoc on generated members (cssints-7pv1)

Every generated member carries a one-line JSDoc, so the editor hover explains the value. It holds:

- the property's grammar (from `mdn.ts`, so the enforced ranges show);
- the first version of Chrome, Edge, Firefox, Safari, iOS Safari and Chrome Android that supports it without a prefix or flag (BCD, through the lookup in `support.ts`);
- an MDN link.

Pseudo-class wrappers get the support row and the link. tsgo's hover does not show JSDoc on `flex()`/`grid()` chain methods yet, though tsc does. Instantiations did not change. `members.ts` grew from 35 KB to 142 KB. `node bench/lsp.mjs <file> <word>` prints a hover.

## Ship 0.1 (cssints-808j)

`bun run build` followed by `bun run pack:tgz`, in `packages/cssints` and in `packages/css-grammar`, produces two tarballs with only `dist/` (`.mjs` and `.d.mts`): cssints is 32 kB and css-grammar is 61 kB. The workspace still runs from sources: the top-level `exports` point at `src/*.ts`, and the published `exports` live in `publishConfig`. npm ignores that field, so `scripts/pack.mjs` stages `dist` with a merged manifest (`workspace:*` becomes `^0.1.0`) and runs `npm pack` on it.

`bun run test:smoke` is the release check. It installs the tarballs with npm into a fresh Vite 8 and React app, builds it with plain `vite`, and asserts:

- the CSS is right;
- the only library code in the client bundle is the browser runtime;
- tsgo and tsc 5.9 type-check the app, with `color("blu")` still an error.

With `skipLibCheck`, an unused import of cssints now costs 0 instantiations instead of about 27 k, and a real file costs 3–4% less.

Both npm names were unclaimed on 2026-09-30, but the `@cssints` scope must be created before publishing. Recommendation: publish 0.1.0 of both together, as tarballs, with no changesets yet. Neither package has a LICENSE or README yet.

## 0.1 docs and demo pass (cssints-gcho)

`docs/API.md` was rewritten against the code and the fixtures: real class names and sheet output, `cv` shown as `_cv(cv(...))`, and new sections on build-time arguments, helper modules, typed parts and math, and errors. The Browser Compat idea became a short note on what 0.1 has and lacks.

`packages/cssints/test/docs.mjs` type-checks every `ts`/`tsx` block of API.md and README.md against the workspace types. A trailing `// error` marks a line that must fail. On the old API.md it found 25 problems.

- **README:** setup and a 20-line example.
- **AGENTS.md:** corrected (Effect beta names, formatter and test notes).
- **Demo:** a feature tour covering every 0.1 feature, checked in Chrome with 51 checks at 500, 800 and 1200 px, in dark mode, with hover, active, focus-visible and a token set in `style`.

**Engine limits found, now documented and ticketed:**

- An unreached top-level `css` call fails: `false && p(4)` gives "site N was not evaluated".
- A top-level `_cv(...)` call fails at build time.
- A runtime value in a `css` call fails with "n is not defined", while the types accept it.
- The `flex`, `grid` and `container` shorthand properties have no member, since those names are the contexts and the condition.
- `createGlobalTheme(t, hover, …)` type-checks.
- `vp fmt` does not apply the `fmt` block of `vite.config.ts`.
- `race.mjs` failed once under load (`firstTransform … STALE`).

## webref against stale mdn-data grammars (cssints-h6qk)

We compared each of the 529 properties by behaviour against Chrome 154. webref and mdn-data behave the same on 302. webref is right where they differ on 40: it is narrower (9), wider because mdn-data is stale (26), or differs both ways (5). mdn-data is right on 3. webref describes syntax newer than Chrome on 86, and 90 are mixed.

The twin parses 1401 of 1403 webref grammars; the two failures are typos in webref.

| Variant                  | Agreement with Chrome | Chrome accepts, twin rejects | Budget      |
| ------------------------ | --------------------- | ---------------------------- | ----------- |
| mdn-data (today)         | 88.6%                 | 2300                         | as is       |
| webref for 47 properties | 90.0%                 | 1499                         | +0.5%       |
| webref everywhere        | 84.6%                 | 1508                         | +11 to +14% |

Switching everything would add draft syntax that Chrome rejects (171 properties), break curated cases and blow the budget.

**Recommendation: switch per property.** Take webref's grammar for a property when all of these hold:

1. both sources have it;
2. its closure parses and resolves;
3. the two grammars differ on a sample;
4. Chrome rejects every value that only mdn-data accepts, and accepts every value that only webref accepts;
5. the rule still holds when re-run on the assembled table.

Today that selects 47 properties. It ships as a committed list read by `extract.mjs`, plus a Chrome-backed script to re-run on every Chrome, webref or mdn-data bump. Findings: `docs/research/webref-grammars.md`. `extract.mjs` has a default-off `WEBREF=all|@list.json` switch.

## race.mjs flake: the harness, not the plugin (cssints-jwdw)

The flake seen under load (`firstTransform button served null STALE`) was a harness timing bug. `settle()` decided the dev server was idle after about 45 ms without a counted step. The last stretch of a transform counts no step: running the module in the runner, then import analysis. So under load `request()` returned before Vite had cached the transform, and the check read a module with nothing cached. That is exactly what `servedFresh` allows for a transform in flight.

It failed in about 1 of 100 runs with no load and 3 of 50 under load. `settle()` now also waits while a request is unresolved and nothing is held at a gate, and 200 runs under load pass. The plugin and `runner.qnt` did not change.

Lesson for harnesses: wait on the request's own promise or a gate, never on a quiet period alone.

## Build-time evaluation edge cases (cssints-wigi)

- **Unreached sites.** A top-level call the module run does not reach (`false && p(4)`, an untaken branch, a ternary arm) now gets its class string. The instrumenter also puts each top-level site in the hoisted pass, guarded by `__unseen`. The arguments of such a site may use module bindings, but not locals of the untaken block.
- **Top-level `_cv(cv(...))`** works: the eval-time `cssints` exports a tolerant `_cv`. The browser `runtime.ts` is unchanged.
- **Runtime values.** A runtime value in a css call (`p(n)` with `n` a parameter) fails with "css arguments must be known at build time: n is not defined where the call is evaluated", located at the call. A type-level ban on non-literal arguments cost +0.4% and also rejected parameterized helper modules, so it was dropped; the build error is the check.
- **`createGlobalTheme`** takes only `media()` and `container()` conditions or a selector. A `QueryWrap` brand makes `hover` and `supports()` type errors.

The intermittent mbt failure (the tokens-fetch mismatch) did not survive the `race` harness fix: 6 of 6 runs pass.

## Pending substitution: var(), env(), if() in any property value (cssints-xrzv)

A `var()`, `env()` or `if()` may stand anywhere in any property value. This removes the "only in `<color>`" limit of cssints-gcuz. Each call stands for zero or more component values, commas included, and the rest of the value is still checked:

- `padding: var(--a) 2px` and `margin: var(--a)` pass;
- `padding: var(--a) red` and `border: 1px var(--x) solud` are errors.

Chrome accepts all of these, so we are stricter on purpose.

**How the twin handles a call.** When a leaf fails at a call, the call may stand for that leaf, stay for the next one, or be empty. A call can also close a function or a value, and can hold the comma of a `#` list. In `||` and `&&`, a call at the head stands for any of the parts. That needed its own rule: it is 10–100× faster than a memoised version, and it is the only form the types can take without TS2589 on `animation`.

**Scope.** `env()` is included, because it is the same kind of substitution function. `attr()` is not: outside `content` it is typed. A call is checked by shape only; its fallback, its `if()` branch values and the `env()` name are not checked against the position. Tokens are unchanged, and the types follow the same rule.

**Cost:**

- +2–3% on the instantiation budgets;
- +6 k fixed when the sources are checked, and 0 from the published `.d.mts` with `skipLibCheck`;
- +16% on values made of calls.

Chrome 154 agreement is 91.4%, as before.

**Process note.** An earlier session of this ticket was reported crashed by the harness but kept running. It followed its directory through a `git worktree move` and committed to its branch. The work was finished on a fresh branch from the last clean commit, and the zombie's `anyOrder` idea was taken by hand after measuring. Lesson: after a harness crash, never reuse or move the worktree; give the retry a new branch in a new directory.

## Per-property webref grammars (cssints-pctg)

`extract.mjs` reads `packages/css-grammar/scripts/webref-properties.json` by default and takes webref's grammar for the 45 properties listed there. `WEBREF=none` gives mdn-data alone, byte for byte as before. `bun run webref` applies the rule, with Chrome as the judge, and rewrites the list in about a minute. Run it, then `bun run extract`, after a bump of Chrome, @webref/css, mdn-data or the twin.

Re-measured on the current twin, the list is 45, not 47:

- `all` and `z-index` left, because CSS-wide keywords are exempt;
- `flex` left, because its grammar text is the same in both sources;
- `pointer-events` joined.

Five small hand overrides live in `extract.mjs` (`image-orientation`, `column-rule-width`, `column-rule`, `zoom`, `outline-color`), and the script re-checks them against Chrome on every run.

|                   | Before | After |
| ----------------- | ------ | ----- |
| Chrome agreement  | 91.4%  | 92.2% |
| diff-support rows | 1317   | 1155  |
| KNOWN rows        | 588    | 477   |

Ten obsolete KNOWN entries were removed. Budgets moved by at most 0.4%, and the demo build is byte-identical.

## flex("1") and grid("...") shorthands (cssints-okos)

`flex("1")`, `flex(1)`, `flex("1 1 0")` and `grid("auto / 1fr 1fr")` are the `flex` and `grid` shorthand properties, checked by the grammar. `flex()` and `grid()` with no argument stay the layout contexts. The two forms differ by argument count at build time and by overload in the types. The spacing-number rule does not apply to them, so `flex(1)` is `flex: 1`. `container` stays the condition, and its property is written `containerName`/`containerType`.

Cost finding: overloads written inline in the generated `members.ts` added about 17% to `unused.ts`, because every consumer checks that file as source. A generic `Layout<P, M>` in `types.ts` costs under 1%. A member with a special call shape should be declared through a generic type, not inline in the generated file.

## vp fmt and the fmt block (cssints-uhu6)

vite-plus 1.0.0 does not read the `fmt` block of `vite.config.ts`. On a bare project `useTabs: true` there changes nothing, in `.ts` or `.mjs`, while the same key in `.oxfmtrc.json` applies. So oxfmt has always run with its defaults: 2 spaces, 100 columns, no import sorting.

The block now states exactly those defaults, so the config tells the truth, and nothing changes if a later vite-plus starts reading it. No reformat was needed. Tabs, 120 columns and import sorting were the old intent; switching to them would be a mass reformat in a commit of its own.

## 0.1 closed, 0.2 charted (2026-09-30)

The 0.1 map (cssints-vy0o) is closed: its destination was reached at d04771c. The 0.2 map is cssints-9js6. Its destination: a public plugin API with `frame()`, `surface()` and icons as consumers, working in apps/demo, still unpublished.

The 0.1 fog comes along in scope: error DX, derived tokens, value helpers and sublayers. Error DX is a ticket now; the rest stays fog until the plugins sharpen it. The first tickets follow the research recommendation in plugins.md §8: engine seams and the contract first, then the API, `frame()` with the runtime, icons, and `surface()` last.

## Plugin contract (cssints-zho2)

Decided with the user. A plugin reaches user code by an import with the attribute (`import { frame } from "cssints/frame" with { type: "cssints" }`), with no registration in `vite.config` and no type augmentation. The engine already finds sites by the attribute, and it learns kernels and runtimes from the style node while it evaluates.

That leaves nothing for a `definePlugin` to do, so there is none. A plugin is a module that exports members built with `context()`, `style()` and `property()` from `cssints/plugin`. Each member carries its own kernel, runtime and conflicts.

`frame` and `surface` are subpaths of `cssints`, written on the public helpers. Icons are a separate package, `@cssints/icons`, because of the iconify dependencies. Authors pick short custom-property names and markers. When two kernel keys declare the same name, the build fails and names both plugins.

## Error DX: the bad argument and completions in strings (cssints-kotg)

Both parts ship. Findings, numbers and the shapes that were tried and dropped are in docs/research/error-dx.md.

**The error lands on the bad argument.** `padding("2px", "red")` now marks `"red"`, with the same message, in tsgo and tsc 5.9. A mapped tuple in `Check` gives the message only to the bad position, and `Furthest` in css.ts finds that position from how far the recogniser got. `media("a", "b")` had the same problem and is fixed too.

**Completions inside strings, with limits.** The editor offers the keywords that start with the word under the cursor: `display("fl…")` offers `flex`, `flow` and `flow-root`. This works in later parts and in empty parts too. The keywords come from a generated table (`src/keywords.ts`, written by `bun run extract`), bucketed by first letter, so the recogniser budget is untouched.

Limits:

- it offers keywords from the whole grammar, not only those that fit at that point;
- it stops once the string is valid;
- it looks only at the last word;
- it does not offer functions.

An empty part is now a type error.

**Cost:** `users.ts` is +5.6% over the old budget (+4.2% for the error position, +1.3% for completions). That is over the +5% line, but it is accepted: the cost is a flat 0.2–0.7 k per call, and editor latency is unchanged within noise.

## Engine seams for plugins (cssints-vcop)

The seams plugins will stand on are in, with no public API yet.

- **Style node.** A style carries its markers (fixed classes, each tied to the kernel that owns it) and its kernels next to its declarations. `cn()` and the conditions merge both; the class string starts with the markers.
- **Kernels.** A kernel is registered by key on first use. Each module records the kernels it uses, like its themes, so a sheet holds only the kernels of its modules, and `forget(file)` drops them on re-evaluation. Kernel CSS goes in layer `_.k`; its `@property` block goes at the top, beside the tokens'. A sheet with no kernel is unchanged, and the demo build is byte-identical. `addGlobal` stays for rules that go into every sheet.
- **Collisions** are build errors at the call site: the same key with different CSS, two keys declaring one custom property, two keys printing one marker.
- **`lacking(bcdKey, targets)`** sits next to `support()`; a kernel's `requires` gives a support warning once per build, never an error.
- **Definition sites.** A build-time module may hold a plugin value (a function or a configured object) from an attributed call. It has no replacement; a client module that calls it still gets a normal replaced site.

Known limits: a kernel used through a helper module can linger in the registry until restart, giving a false collision in dev after its source is edited. Declarations of custom properties (`["--_r", v]`) are still rejected by the grammar check; the plugin API ticket must let them through.

## The style-query polyfill on old Firefox and WebKit (cssints-fxz3)

The polyfill has now run on browsers that lack style queries on custom properties: Firefox 128 and 150, and WebKit builds 16.4, 17.0 and 17.4. The runtime probe switched the script on in every one. Against the values the same test gave in a newer build of each engine, Firefox 128, Firefox 150 and WebKit 17.4 match exactly (1 392 of 1 392). WebKit 17.0 and 16.4 differ in two colours only because they do not clamp oklch lightness above 1; the script copied the parent's value faithfully.

The engine needs no change. `@property` (Firefox 128, Safari 16.4) is the floor, below which the runtime stays off. A first pass costs about twice what it costs in newer browsers: 190 ms in Firefox 128 for 5 461 elements. Two bugs in the test scripts were fixed (a dead negative control and a hover race in old Firefox). The download URLs and commands are in plugins-proto/README.md.

Still open: Playwright's WebKit builds are trunk snapshots with features Safari shipped later (relative colour in "16.4"), so real Safari 17 is a hand check for the `frame()` ticket.

## Panda CSS 2.0, read on 2026-10-01

Panda rewrote its compiler in Rust on Oxc. It confirms our choices: one Oxc parse, layered output with shorthands below longhands, variables through `@property`, modern media syntax. Its "99% fewer type instantiations" (2 600 to 20) comes from having no grammars: native properties share one value type and only tokens are checked, while we run every value through the mdn grammar (about 750 k on `users.ts`). A deliberate trade.

Three ideas joined the 0.2 fog: local at-rules (`keyframes()`, `positionTry()`) on the kernel seam, ordered value fallbacks (`firstThatWorks`) tied to the BCD warnings, and published packages written on cssints.

## The public plugin API (cssints-su6o)

`cssints/plugin` ships four helpers: `context()` with `method()` for chaining contexts, `style()` for functions of typed parts, and `property()` for user-defined typed properties (first proof: `-webkit-font-smoothing`). Each member returns a style node that carries its kernel, runtime and conflicts; the engine reads them at evaluation, so nothing is registered.

- A plugin's marker and a listed property in one `cn()` is a build error with the plugin's message and the call site.
- A plugin grammar gets a readable message labelled `plugin.method`; the error still lands on the bad argument. Custom properties (`--*`) pass the grammar check.
- **Runtime delivery** follows plugins.md §5. A client module whose site holds a member with a `runtime` imports `virtual:cssints/runtime/<name>`. The module is empty unless a browserslist target lacks a polyfill key and has `@property`. Only then does it configure the shared `cssints/parent-vars` engine and add the fallback CSS to `_.k`.
- Errors are `MemberError` with `pluginName` (Vite overwrites `plugin`) and the call site.
- **Cost:** existing benches within about 1%; 30 plugin calls cost about 41 k.
- **Fixed on the way:** the dev-only false collision of an edited kernel; css-grammar's dist had lost `Hint` and `Furthest`; a grammar kept in a plain `const` widened to `string` and accepted anything (now a message; tsc 5.9 still widens, the guard covers it).

Left out: `fn()`, keyword completions inside plugin grammars, conflicts across `cn()` calls that only `cx()` joins, and a switch to turn a runtime off.

## firstThatWorks(): ordered value fallbacks (cssints-bogz)

`firstThatWorks(wanted, ...fallbacks)` is a part of any property, the wanted value first. The build emits one atomic class with all declarations in CSS order, the wanted value last, so `cn()` and the sorted sheet treat it as one rule. Every value is checked against the property's grammar, at the type level and at build time; inside a multi-part value the whole declaration is repeated with each value; one per declaration. It is not a Typed OM value, and `style()` rejects it.

The support warning for the wanted value drops every target that supports a fallback; what remains names only targets that lack every value.

**Finding:** Vite's CSS minify takes its targets from `build.cssTarget`, not from `css.lightningcss.targets`, so with `cssTarget: false` LightningCSS merged `100vh; 100dvh` into `100dvh` even for targets without `dvh`. `cssints/vite` now exports `cssTarget` from the same browserslist query; the demo and README use it.

**Cost:** +2.1% on `users.ts` for the types, about 13 k per fallback use; +13% on `plugins.ts` after the merge (about 180 per call), accepted.

Still open: LightningCSS drops `color: red` before `color: var(--x)` when it merges, which is wrong if `--x` is undefined.

## Published packages written on cssints (cssints-0l3f)

Decided with the user: a package written on cssints ships its source with the attribute kept (tsdown keeps it), and the consuming app evaluates it in its own Module Runner. One sheet, one set of targets and themes, and tokens, kernels and `@property` dedupe for free because each module is evaluated once. The engine recognises such a package by the same marker as app code (`with { type: "cssints" }` in the file), with nothing to declare, and keeps it out of `optimizeDeps` so esbuild does not strip the attributes. Today the transform skips everything under `node_modules`, so a dependency on cssints builds no classes. A pre-compiled format (classes plus a sheet fragment, for apps without cssints) waits for its first user.

## keyframes() and positionTry(): local at-rules (cssints-lirm)

`keyframes({ from, "50%", to })` and `positionTry(style)` define an at-rule next to the code that uses it and return its name as a typed value: a `<custom-ident>` for `animation`/`animationName`, a `<dashed-ident>` for `positionTryFallbacks`, each refused in the other's place. A step is a style of member calls, as `cn()` and `cv()` take them, so every declaration gets the grammar check, prose rules and support warnings; a bad one is a build error at the call. `positionTry` accepts only the properties `@position-try` allows (build error; the types cannot see them).

The name is a hash of the content (`kf-…`, `--pt-…`), so identical blocks are one name and one rule. The name carries its rule as a kernel keyed by the at-rule, so the rule lands only in the sheets of modules that use the name, through `cn`, conditions and `cv` too. Both go in `_.k`: names are global, hashed names never collide, so layer order never decides.

Findings: `position-try` is already a property, so `positionTry` is the rule with one style and the shorthand with value parts; the recogniser needed a `⟨dashed-ident⟩` sentinel; kernels keyed by an at-rule are exempt from the custom-property collision check (custom properties in a step are uses); a module's kernels now pull in the `@property` of the tokens they read. Cost: +6.8% on `users.ts` (one use of each). Not done: step lists (`"0%, 100%"`).

## Icons on the plugin API (cssints-1x1o)

`@cssints/icons` replaces `packages/plugin-icon` and is written only on the public `style()` helper. `icons({ provider: "iconify-json", collection })` reads `@iconify-json/<collection>/icons.json` from the working directory's `node_modules`; `icons({ provider: "fs", dir })` reads SVG files. Both are called in a build-time helper module (a definition site). `mdi("home")` is a style: the marker `_i` with a mask kernel, or `_ic` with an image kernel for icons that do not paint with `currentColor` (iconify's rule, from `@iconify/utils`), plus one class `--_svg: url("data:…")` per icon on a square view box. No runtime.

Names are typed by a type argument, `icons<typeof import("@iconify-json/mdi/icons.json")>(…)`, because TypeScript cannot read a module type from a string; it costs about nothing per call and 0.1 s (tsgo) to load mdi's JSON. Without it, and for `fs`, a name is a `string`. An unknown name is always a build error at the call with the nearest name ("did you mean home?").

Very little of plugin-icon survived: the provider idea and the iconify JSON handling, now through `@iconify/utils`, the one runtime dependency. Engine changes: `style()` turns whatever `build` throws into a MemberError at the call site, and the inner build server skips Vite's dep scan, which followed attributed imports into build-time code (demo build 1.2 s to 0.4 s). The mask kernel has no `requires`: LightningCSS adds `-webkit-mask`, so a `mask-image` key only gave a false warning. Still open: the iconify HTTP API with a lockfile, generated `fs` types, watching SVG files in dev.

## Packages written on cssints from node_modules (cssints-2kci)

A package ships the JS tsdown built, with `with { type: "cssints" }` kept (no option needed), plus its `.d.ts`. The app's engine evaluates it like its own code: one sheet, the app's targets and themes, and the app can theme a package token.

- The transform skips a dependency file unless it contains `type: "cssints"`, so cssints' own dist is never parsed.
- At startup `cssints/vite` reads the app's `package.json` and each direct dependency's; a dependency that lists `cssints` goes into `optimizeDeps.exclude` and `ssr.noExternal`. Both are needed (negative controls): the optimizer strips the attributes, and the runner loads the package as native Node. Entry files are not scanned, because tsdown can keep the marker in a shared chunk. A package that is only a dependency of another package is not found; the app must list it directly.
- Found on the way: Vite appends `?v=<hash>` to a dependency's URL in dev (now stripped); tsdown merges `import { _cv } from "cssints"` into the attributed import, so `cx` and `_cv` are runtime wherever they are imported; the build's evaluation server uses the config root, not `process.cwd()`.
- Package modules are cleared on each evaluation like app modules and never watched (Vite does not watch node_modules); `runner.qnt` is unchanged.

Tests: `test/packages.mjs` (dev over HTTP and build) and the smoke test with a library tarball, including a type error on a wrong token path across the boundary. Pre-compiled output for apps without cssints waits for a first user.

## frame(): concentric radius on the plugin API (cssints-q2vh)

`cssints/frame` is the first package written on `cssints/plugin`. A frame passes its inner radius down the tree; a nested frame's radius is the parent's inner radius less its own margin, so a rounded field inside a rounded card is concentric with no wiring, through any number of plain wrappers. Methods `radius`, `padding` (spacing step), `border`, `margin` (spacing step, negative allowed), each once.

- **Kernel:** the registered 40-line one, not the 24-line px/rem one: `@property` is the runtime's floor anyway, and registration makes `em`, `calc()` and tokens reach the child as exact lengths (a test reads an `em` padding from a child of another font size). About 0.2 kB more.
- **Conflicts:** `frame()` with `padding*`, `margin*`, `border-radius*` or the border widths and styles in one `cn()` is a build error; border colours stay free.
- **Runtime:** the shared `parent-vars` script with a transition sentinel for hover and media, plus fallback CSS, only for targets that have `@property` and lack style queries.
- **Browsers:** `bun run test:browsers` builds one app three ways and reads `getComputedStyle` on a three-deep tree in Chrome 154, Firefox 155 and WebKit 26.6 (style queries; probe leaves the runtime off; runtime forced on), with a blinded-script control. It also passed on Firefox 128 and a WebKit 17.4 snapshot, where the probe switched the runtime on by itself. Real Safari 17 is still a hand check.
- **Cost:** 30 chains in `bench/frame.ts` cost 179 k (tsc). The demo has a card at 24px with a field at 7px.

## surface(): parent-relative colour on the plugin API (cssints-vsc9)

`cssints/surface` is the second package on `cssints/plugin` and reuses frame's runtime. A surface passes its colour down the tree; a nested surface is that colour with its OKLCH lightness moved, through any number of plain wrappers. Methods: `color` (an absolute base, colour or token; default the surface around it, `Canvas` at the top), `lighten`/`darken`/`contrast` (a step in [0,1], one per chain), `ink()` (black or white text at lightness 0.5636). The `<color>` grammar and the twin already accepted the relative colour the kernel emits. `method()` gained `excludes` (removes other methods from the chain) and an empty grammar (a method with no value). `surface()` with `bg`/`background`/`backgroundColor` in one `cn()` is a build error. The docs say: tonal steps, not a contrast guarantee; `css.check.contrast` checks a ratio.

The fallback needed one extra rule so an element that is both a frame and a surface keeps both transition sentinels (a negative control lost a frame-only hover without it). `test:browsers` builds three apps (frame, surface, both nested) and passes in Chrome 154, Firefox 155, WebKit 26.6, and on Firefox 128 and a WebKit 17.4 snapshot with the runtime switched on by the probe; one MutationObserver serves both plugins. Cost: 30 chains cost 328 k (mostly the `<color>` grammar).

Open: BCD calls relative colour partial in Chrome 119–121 and Safari 16.4–17.6 (other channel scales), so the warning stays silent where the steps are wrong; real Safari 18 is a hand check; keyword colours in the grammar are case-sensitive (`canvas` fails), which CSS is not. The demo warns that `surface@1` lacks relative colour on chrome 109 (in its default targets): honest data, kept.

## Keyword in the wrong case (cssints-317k)

Decided with the user: keywords and function names stay canonical-case only, so each value has one spelling. The error now says the canonical spelling when a failed token is an expected keyword or function ignoring ASCII case: `color: unexpected "RED" in "RED" ("RED" is red in CSS; write "red")`, and `RGB(` gets "write rgb()". The type message does the same for the property's keywords (the generated keyword table has no function names). Cost: about 4.2 k flat per program, +0.46% on `users.ts`; `unused.ts` crossed its 10% gate (+11%), so both budgets were updated.

## Partial support and relative colour (cssints-5q6j)

BCD `partial_implementation` still counts as support in every warning. Measured with a scratch switch: partial-as-lacking added no warning to the demo or the 104 fixtures, but about nine mostly false ones on 132 common declarations (`accent-color`, `overscroll-behavior`, `paint-order`, …). So a kernel marks the requirements that need the whole feature with `{ key, exact: true }`, and only there does partial count as lacking. `surface()` uses it for relative colour, partial in Chrome 119–121 (`l` runs 0–100) and Safari 16.4–17.6 (`h` needs units); those targets now get the warning, ending in "(a partial implementation counts as lacking)". The runtime choice is unchanged: Safari 17 lacks style queries and already gets it; Chrome 120 does not, and the script could not repair the steps anyway. Open: whether Safari's partial support really breaks lightness steps (BCD's note is about `h`), a hand check in real Safari.

## Sublayers vs sort order (cssints-z03v)

Kept the sort; the fix is in its data, not its comparator. 66 cases were run in Chrome through the real plugin, plus an audit of all 532 properties. The sort is wrong only where mdn-data's `computed` gives a wrong leaf count:

- `all` has width 1, so it sorts after and beats every shorthand it contains (`all` + `padding`, `color`, `border`, …);
- `border-inline`/`border-block` beat their `-start` sides, because mdn-data lists physical shorthands inside the logical ones (the side has 9 leaves against 3);
- `font-variant` and `font-variant-caps` tie (no leaves in mdn-data), and then the class hash decides, about half the time wrongly.

Of 823 containment pairs, 79 are wrong and 454 depend on the hash. A leaf count taken from Chrome's own expansion of each shorthand fixes all of them (it goes into `bun run webref`); the 12 failing cases become a test. The audit found 2 ties even with webref lists (`text-box`).

**"The later argument of `cn()` wins" was never implemented, and no sort can do it:** `cn(a, b)` and `cn(b, a)` produce the same sheet. For the same property twice, and for overlap without containment (`border` with `border-inline`, `color` twice, `inset` with `inset-block`), exactly one order is right, so this belongs in `cn()` at build time.

**Sublayers rejected:** they use the same bad data (six containment cases still fail), tie on depth for 41 pairs including `grid-area`/`grid-row` where the count works, and putting depth outside the condition lets `md(pl)` beat `lg(p)`, inverting the breakpoint ladder. On the demo the declared layers rise from 6 to 21, 6 sublayers have rules, and minified bytes grow 4.5%. (Inside a layer a pseudo-class beats a media query by specificity; left as is, `:where()` would change it.)

## Sheet order from Chrome's longhands; cn() merges and refuses overlaps (cssints-s12e, cssints-33ah)

Done in the coordinator session while subagents were down; one change, because both need the same containment data.

- **Leaf counts.** `bun run longhands` asks Chrome for the longhands of every property (set it to `initial` on an element and read the style; `all` is every computed longhand but `direction` and `unicode-bidi`) and writes css-grammar `src/longhands.ts`: 95 shorthands, `all` with 476. mdn-data `computed` remains only for properties Chrome lacks. The sheet sorts by these counts, so `all`, the logical border sides and `font-variant` now precede their longhands. The demo CSS is byte-identical.
- **`cn()`** (and every condition wrapper): under one condition, the same property again replaces the earlier declaration, aliases included (`word-wrap` is `overflow-wrap`); under different conditions both stay. Two properties that overlap without one containing the other are a build error at the call site.
- **Containment is semantic, not only by longhand sets.** Chrome expands `border` to physical longhands and `border-inline` to logical ones, so the sets are disjoint, yet they meet in the cascade (css-logical-1 §4: a logical and a physical side of one group are one value, and the order decides). So a logical and a physical side of a group meet, and a property that sets every side of a group covers whatever a sibling sets there. `border` contains `border-inline` (the research listed it as an overlap by sets; `borderInline` wins, like `pl` against `p`), while `border-color`/`border-inline`, `border-top`/`border-color`, `margin-left`/`margin-inline` and `width`/`inline-size` are errors.
- **Tests:** `test/cascade.mjs` (the relation table, the 10 research cases in the sheet order with a negative control on the old counts, the merge, the error). `test/sheet.mjs` had pinned `all` last, the wrong order.
- Found on the way: `docs/research/sublayers-proto` had been merged without a lint run and turned `vp lint` red on master; it is now ignored like other throwaway prototypes.

## Derived tokens and JSON token input (cssints-5y5a)

Decided with the user: a derived token is a reference inside a CSS value, and `createTokens` takes an imported DTCG JSON.

- **Derived:** `"color-mix(in oklab, {color.accent}, black 15%)"`, `"calc({space.md} * 2)"`. The `@property` initial value takes the targets' flattened literals (an initial value cannot hold `var()`, and `color-mix()` of literal colours is computationally independent); the `:root` rule keeps `var()`, so it stays live. Aliases became `{ name, targets, css }`, so a theme of any target declares every token derived from it again, through chains (`ring` from `hover` from `accent`). A derived token needs a `$type`; a missing reference or a cycle is a build error.
- **Types:** each `{path}` becomes the sentinel of its target's type (`⟨color⟩`) and the string is checked by the type's grammar; a missing path is a type error (tsgo and tsc 5.9).
- **JSON:** a JSON import widens `$type` to `string`, so the editor knows the tree (a wrong path is a type error) and the build checks the values. No runtime change was needed.
- `check.contrast` still warns on a derived colour (culori does not parse `color-mix()`); a small evaluator is an option.
- The engine's own rules caught two fixture mistakes on the way: two modules declaring one variable differently, and `rem` in an initial value.

## fn() and the built-in value helpers (cssints-obd3)

Decided with the user: `fn()` in `cssints/plugin` plus a few built-ins.

- **`fn(grammar, computeTo, name?)`** makes a build-time function whose call is a part of any property. The parts are checked against the grammar in the types and at build time; `computeTo` gets them as text (a token as its `var(--name)`), and its result is inlined where the call is, so nothing ships. A Typed OM result keeps its type and goes only where that type goes (a `CSSColorValue` in `width()` is a type error); a string is opaque to the types and checked in the declaration it lands in. Errors are `MemberError`s naming the function and the call site; a result that does not fit its property is that property's error.
- **Built-ins:** `colorMix(space, a, b)` (on `fn`), and `min`, `max`, `clamp` (typed by their first typed argument, or explicitly: `clamp<"number">(…)`). They exist because a token cannot go into a template string without losing its type: `` `color-mix(in oklab, ${t.color.accent}, black)` `` is a `${string}` hole the recogniser rejects. `calc()` and other functions stay strings.
- **Cost:** about 17 k instantiations per `colorMix` (two `<color>` checks), under 2 k per `min`/`max`/`clamp`; new bench row `functions.ts`. After merging with the cascade and derived-token work, `unused.ts` rose 11% in fixed declaration cost and its budget was updated.
- The demo's button hover is now `colorMix("oklab", t.color.accent, "black 15%")`.

## 0.2 closed (2026-10-02)

The 0.2 map (cssints-9js6) is closed at bf23710: the plugin API with `frame()`, `surface()` and icons works end to end in the demo, the 0.1 fog is shipped or ruled out, and every check is green. Left for later: a hand check in real Safari 17/18, `check.contrast` for `color-mix()`, a bench row for derived tokens.

## 0.3 charted: a read-only atproto client (2026-10-02)

The next map is a real app instead of more features: `apps/sky`, a minimal read-only atproto client on Solid 2 RC and atcute, with Mu's tokens and layout (mu.social, a Bluesky fork by Eurosky) and Witchsky-style appearance settings (hue slider, colour schemes, square-ish UI, hidden metrics). It is the cssints showcase (frames in post embeds, surfaces, container queries, icons, keyframes, derived tokens, themes, tokens from JSON) and the first time cssints runs outside React. The riskiest question goes first: whether Solid's Oxc JSX compiler and our Module Runner evaluation work together.

## Solid 2 and cssints in one Vite app (cssints-yfxf)

cssints works with Solid 2 RC (solid-js and @solidjs/web 2.0.0-rc.13, @solidjs/vite-plugin 3.0.0-next.47 with its native compiler; the 3.0 plugin is the Solid 2 one). `apps/sky` is the skeleton the later tickets grow. `css.*` goes straight into Solid 2's `class={...}` as a string, an array or an object, so `cx` is not needed; `cv()` with a signal-driven variant, tokens and a theme, `frame()`, `container()` and an icon work; the build, HMR (a style edit updates class strings and sheet without reload; a component edit goes through Solid's refresh), tsgo and tsc 5.9 are green and tested in `apps/sky`.

Three breakages, one cause: the Module Runner evaluates a module in the ssr environment and needs no render output, yet it got Solid's DOM output (with `ssr` off), which calls the server runtime's `template()` and throws; the build's private server could not parse JSX left by `jsx: "preserve"`; and a Solid plugin listed before cssints made sites run in Solid's output. The fix is ours and small: in the ssr environment the instrumented module's JSX becomes calls of a no-op `__jsx`, and the transform hook runs with `order: "pre"`, so neither the framework plugin nor the plugin order matters (`packages/cssints/test/jsx.mjs`, which fails without the fix). The rest is configuration, in the README "Frameworks" section: `jsx: "preserve"`, `jsxImportSource: "@solidjs/web"`. Open: Solid reads a module-level class constant through an effect (a small per-element cost), and the plugin is on a `-next` line, so each RC needs a re-check.

## Mu's design tokens and layout (cssints-uifu)

Mu is Bluesky's design system with the colours replaced: spacing, radii, type scale and weights are `@bsky.app/alf` 0.1.15 unchanged; Mu swaps the palette (`src/config/brand-theme.ts`, `brand.json`), and dim and dark read the light ramp backwards (dim's background is `#1A1A1A`). Layout: a 600 px centre column, a 240 px left navigation (80 px icons-only up to 1300 px), a 300 px right rail (250 px at 1100–1300, hidden below 1100), breakpoints 500/800/1100/1300, one column with a bottom bar below 800, a 52 px web header. Details in `docs/research/mu-design.md`.

`apps/sky/src/tokens.json` (DTCG, 89 `@property` rules once built) has one number token, `hue.accent` (default 345, Mu pink), driving the accent colours as derived tokens `oklch(L C {hue.accent})`; Witchsky's slider shift `s` is `345 + s`, set on `<html>` at runtime. Neutrals stay literal (Mu's are near grey, and literals keep `check.contrast` exact); positive, negative and like are fixed, as in Witchsky. Witchsky's "square" is two flags, buttons and avatars, which become radius tokens in a theme; hidden metrics are app state, not tokens.

Licence: the token values and Inter (OFL 1.1) and Phosphor icons (MIT) are usable; Bluesky and Mu marks, logos, images, commissioned art and a Font Awesome Pro avatar are not. The app ships under its own name.

Two cssints findings: a `createGlobalTheme` override takes plain values only, not `{path}` references, so the dim and dark themes set lightness and chroma numbers that the derived colours read; and `check.contrast` warnings for derived colours did not show up in a dev run.

## Theme overrides may refer to tokens (cssints-q6l0)

A `createGlobalTheme` override can be a whole-value reference (`"{radius.sm}"`) or a CSS value with references inside (`"oklch(0.7 0.1 {hue.accent})"`), as tokens can since cssints-5y5a. The theme declares `var(--target)`, so it stays live, and tokens derived from an overridden token are declared again in the same rule. Order does not matter: one rule is one element, and `var()` reads that element's own value of the target. A reference to no token, a whole-value reference of another type, a value not of the token's type after substitution, and a cycle through base tokens and the theme are errors in the editor and at build time. Paths are from the root, so a theme that refers to another group needs the root `t`. Cost: about 800 instantiations per file. Mu's dim and dark themes no longer need the number-token workaround. (The agent wrote the API.md bullet into the main checkout instead of its worktree; it was committed separately.)

## Contrast warnings in dev (cssints-hbqf)

The warnings were never lost in the logger: a derived `color-mix()` colour warned on its first evaluation. The `warned` set, which keeps contrast and support warnings to one per build, was never cleared, and a dev server has no end of build, so a warning came once per process and never after an edit. The client `hotUpdate` hook now clears it; a build still warns once (test in `test/themes.mjs`, failing before the fix). Separate problem, ticketed as cssints-l90l: `check.contrast` follows `alias` only and reads a derived token as its default literal, so a theme that changes a token it refers to is not checked (a probe passed at a real ratio of about 1.1).

## Read-only atproto data with atcute (cssints-t5g6)

The data layer is small: `@atcute/client` 5.1, `@atcute/bluesky` 4.0 and the richtext segmenter, no login and no identity resolver (`getProfile`, `getAuthorFeed`, `getPostThread` take a handle from the URL). Everything the three screens need works without auth on `public.api.bsky.app`: a feed generator such as Discover, author feeds with five filters, threads, profiles. `searchPosts` is blocked there by a CDN 403 (it works on `api.bsky.app`), so search stays out of the first version. Details, the endpoint table and a type-checked data-layer sketch are in `docs/research/atproto-data.md`.

Three things need app code:

- **Moderation:** about 17% of Discover posts come from accounts that asked not to be shown logged out, and adult posts arrive labelled, not removed. A rule of about 25 lines (trust only the Bluesky mod service and the author; hide adult labels) agrees with `@atcute/bluesky-moderation` on 10 822 posts.
- **Paging:** Discover's cursor grows until a 414 after about 21 pages, and moderation shortens pages, so keep loading while a cursor exists.
- **Solid 2 (rc.13):** an async `createStore(fn)` is the first page under `<Loading>`, a plain `loadMore()` appends; a store write in the same tick as a source change drops the re-run, and signal writes are invisible until the flush. The helper in the doc avoids both.

The embed union has a new `gallery` member (`thumbnail`, not `thumb`). Image preset sizes and the video thumbnail were not verified (CDN unreachable from the researcher's network).

## check.contrast follows derived tokens through themes (cssints-l90l)

`check.contrast` read a derived token as its default literal, so a theme that changed a token it refers to was never checked (a probe `oklch({tone.l} 0 0)` with `tone.l` 0.95 in a theme passed at a real ratio of about 1.1). `TokenDef` now keeps one form for aliases and derived tokens: a `template` (the value with `var(--target)` per reference) and its `refs`. The check computes each colour per theme by putting the theme's values, or the base's, into the template recursively, so chains work and a theme value with references is read the same way. A theme is checked whenever it sets any token a checked colour depends on. An unreadable result (`color-mix()`, `light-dark()`) stays a warning and names the theme. Tests: a failing probe first, then a passing derived colour and a chain.

## sky: app shell, routes, data layer and themes (cssints-dqw8)

apps/sky has Mu's layout (left navigation, a 600 px column that is a named container, a right rail from 1100 px, a bottom bar below 800 px; checked in Chrome at 400/900/1200/1400 px), Solid Router 2 with the three bsky.app URLs, the data layer from the atproto research tested against four recorded API responses (`test/api.mjs`, never the live API), Inter self-hosted with its OFL licence, and themes light, dim, dark and system built with references in overrides, so the `accentTone` workaround is gone. The mode is a class on `<html>` (no class is system); a selector theme beats the condition theme.

Two engine bugs found and fixed: a token that other tokens only refer to (the hue) got no `@property` rule or `:root` declaration, so every derived colour stayed at its initial value and nothing warned (`closeNames` in sheet.ts now pulls in what used tokens are made of, through chains); and `check.contrast` rejected JSON-imported tokens at the type level. Gaps left open: no global-selector API (the reset and `color-scheme` are plain CSS), no attribute or parent-state selectors (an active nav item needs `useLinkState` and a `cv()` variant), and Solid Router 2 adds about 100 kB of server and decode code to the client bundle. Pink on white is 3.79:1, so accent pairs are checked at 3, not 4.5.

## sky: appearance settings (cssints-1kob)

The settings live at `/settings` (a route and a nav item; the right rail is hidden on phones) in one localStorage value, `sky.settings`: the hue shift (-180 to 180 around 345, setting `--hue-accent` on `<html>`), the mode (system, light, dim, dark) and Witchsky's two square flags as theme classes that point `radius.button`, `radius.avatar` and `radius.avatarSmall` at smaller tokens, so a `frame()` on the token passes the radius to its children (inner preview 995 px → 4 px). A 10-line inline script in `index.html` and an `html` background on `--color-bg` give the first frame the stored look; a Chrome test with a held-back module script proves it, and a control without the script shows the flash.

`check.contrast` sees themes, and the slider is a runtime value, so the build checks the default hue and `test/contrast.mjs` sweeps all 361 positions in three modes with the engine's own colour maths (Chrome pixels agree within 0.01 on sRGB). **Finding:** the worst case is inside the range: at a cyan-green hue (slider -155) white on the accent is 2.76:1 and the rail note 3.69:1, below the 3 and 4.5 that pink holds. Holding them at every hue needs the accent's lightness (or the text on it) to depend on the hue. Engine gap: a check cannot be scoped to a subset of themes, so a per-hue check cannot live in the build.

## sky: post card and embeds (cssints-n3xy)

The card, every embed (images, gallery, external link, quote incl. not found/blocked/detached/hidden, quote with media, video as a poster) and the moderation states (tombstone, blur with "Show anyway") are in `apps/sky/src/post/`, shown on `/dev/posts` (dev only) from 15 recorded posts and on the home screen's first Discover page. Measured in Chrome:

- **`frame()`:** card / quote / media in the quote are concentric with only the card's radius written: 20 / 11 / 6 px at a 360 px card, 20 / 7 / 2 px at 600 px (a wide card pads 12 px instead of 8, and the nested radii follow).
- **`surface()`:** OKLCH lightness feed 0.940, card 0.980, quote 0.950 in light; 0.248, 0.288, 0.318 in dark (`contrast()` darkens a light card's quote and lightens a dark one's).
- **`container("post (width >= 28rem)")`:** avatar beside or above the text, three images as a banner plus two or three columns, gallery in two or four columns.

Tests: the pure model on recorded posts (`test/post.mjs`), the build check of container/frame/surface rules, a Chrome run (`test:posts`). Gaps found, not fixed: the plugin's ssr environment is its build runner, so a node test cannot render components with Solid's server renderer; there is no `-webkit-line-clamp` member and `lineClamp` warns for every default target; a literal `oklch()` warns for the default targets while the same colour in a token does not. Quoted feeds, lists and starter packs get no card yet.

## sky: home feed with tabs (cssints-11l0)

Three tabs over feed generators that answer logged out and page with a cursor: Discover, Science and News (For You and Popular With Friends return one post or an error logged out). Each tab is a panel made on first visit and kept hidden, so its pages and scroll position survive switching; an IntersectionObserver sentinel keeps loading while a cursor exists; a 414 or the cursor cap ends the feed with a "that's all" note. Skeletons shimmer with one `keyframes()` rule; a `reduced` condition stops the shimmer and the tab indicator's slide; the tab bar is a sticky `surface()`. Tests: tabs and paging on recorded fixtures, the build check, and a Chrome run with the API stubbed (scroll loads the next page, tabs keep scroll, reduced motion stops the shimmer; controls fail without the scroll restore and without the `reduced` rule).

Gaps found: **every property rejects CSS-wide keywords** (`inherit`, `initial`, `unset`, `revert`, `revert-layer`), so `font-family: inherit` on buttons lives in plain CSS; `cursor("pointer")` warns for iOS Safari (honest BCD data, kept since 0.1); `isPending` is not true for an imperative `loadMore()`, so the paging helper's own flag drives the footer skeleton.

## sky: profile screen (cssints-5d42)

`/profile/:handle`: a banner, an avatar that overlaps it and reads `radius.avatar` (so the square-avatars setting reaches it), name, handle, a bio drawn with the post card's rich text (the API sends no facets for a bio, so links, handles and tags are found on the client at UTF-8 byte offsets), and the counts. The header's layout is `container("column (width < 500px)")`: avatar beside the name when the column is wide, stacked and smaller when narrow (Chrome: 499 vs 500 px of column). Tabs Posts / Replies / Media are `getAuthorFeed` filters with an IntersectionObserver sentinel remade per page; the server pins the post on every filter, so pins are asked for on Posts only. Not found, suspended, deactivated, opted-out and network errors are states; only network errors offer a retry.

Two engine bugs found and fixed by the agent: **CSS-wide keywords** (`inherit`, `initial`, …) were rejected on every property (now valid as a whole value in the types and the twin; this closed cssints-fejg, filed in parallel from the home ticket), and the Module Runner failed on a `.tsx` file without a cssints import that a module with sites imported, because its JSX was never made inert. Noted: a `borderColor` in a `cv()` variant loses to a `borderBottom` in the base (they overlap without containment, and `cn()`'s overlap error does not see across base and variants, which only `cx()` joins).

## sky: thread screen (cssints-dwty)

`/profile/:handle/post/:rkey`: parents above the focused post (joined by lines, the page scrolled so the post sits just under the sticky header), the post as a `cv()` variant of the card (bigger text, full timestamp, counts row), replies below as a tree sorted by likes then time (the API returns them unsorted), branches deeper than three levels behind "Show N more replies", opened in place. Connector lines are placed from the avatar's centre (the card's border, padding and half the avatar), so each row is a `post` container like the card and the offset follows the card's own width; Chrome measures them within 1 px of the avatars at 1000, 560 and 390 px. A missing post is HTTP 400 NotFound, so the loader turns it into a state; blocked, not-found and hidden posts are tombstones in the parents, the replies and as the whole screen.

With all screens merged, every Chrome check passes on the combined app (settings, post card, home, profile, thread). No engine bug from this ticket; `calc()` takes no token argument, so the offsets are strings with a raw `var()`.

## Support warnings for colours in tokens and themes (cssints-tuyw)

A literal `oklch()` in a property warned for targets that lack it, but the same colour as a token's initial value, a `createTokens` value, a theme override or a `token.set()` value did not. All of them pass through `checkSyntaxFx` in token.ts, which only checked the grammar; it now also runs the support check as a value of a property that takes the token's type, once per token (or theme value) and feature, in the shared `warned` set. The demo gains nothing; sky gains 26–28 true warnings for `oklch()` against chrome 109, since it keeps the default targets (alias tokens repeat their target's warning: noisy but accurate).

## cv() compares base and variants (cssints-mbky)

`cv()` joins base and variants at runtime, so the build compared nothing. Now the base is checked against every variant value, and variants of different keys against each other, with `cn()`'s relation: an overlap without containment is a build error at the `cv()` call, and so is the same property in two keys that can be active together. For the same property in base and variant under one condition (also an alias, or a variant shorthand over a base longhand) the variant wins: the build lists the base classes a value replaces in an optional `drops` map, and `_cv` leaves them out while that value is active. Chosen over dropping only when every value of a key overrides (fixed none of sky's cases) and over a variant layer or duplicated classes (+20 rules, +2.5% CSS on sky). Cost: 0 classes, 0 sheet bytes, about 70 B gzip of runtime. It fixed two real cases in sky's `navItem` that the class hash had been deciding.

## Line clamp via the WebKit box (cssints-l54z)

LightningCSS passes `line-clamp` through untouched for every target (no `-webkit-` form, no box properties), and Chrome 154 rejects it unprefixed, so `lineClamp` keeps its honest warning. A clamp is `display("-webkit-box")`, `WebkitBoxOrient("vertical")`, `WebkitLineClamp(N)` and `overflow("hidden")`: `-webkit-box-orient` joined the built-in WebKit list (grammar from mdn-data's `box-orient`), and `display` takes `-webkit-box` and `-webkit-inline-box`. None warns (BCD files them under prefixed standard names). Sky's link card clamps to two lines; `test:posts` measures it in Chrome.

## sky: text on the accent picks black or white (cssints-2jzr)

`color.onAccent` is a derived relative colour reading the accent's luminance (via `lab(from color(from … srgb-linear …))`): white under CIE L\* 49.4, black over it, where both tie at 4.58. OKLCH `l` as first sketched cannot work: the accent's `l` is the same at every hue, so it would never move with the slider, and any `l` threshold leaves a gap where neither holds 4.5. Mu's pink accent is light enough that the label is black at all 361 positions (worst 5.54; white was 3.79 at pink, 2.76 at worst). In light, `link` now uses `accentStrong` (L 0.47 instead of 0.525), so links and the rail note hold 4.5 at every hue. `accent` on white stays below 3 at cyan-green hues in light: a documented exception for large text and graphics. `check.contrast` cannot read a relative colour, so `test/contrast.mjs` holds the pair; Chrome agrees with the model at 361 hues and 65 other accents.

## Support warnings read the browserslist config and ask LightningCSS (cssints-fxzg)

Decided with the user: fallbacks belong in the engine, and sky stays on `defaults`. The targets are now read in browserslist's own order: `BROWSERSLIST`, then the config found from `process.cwd()` (`package.json`, `.browserslistrc`, env sections), then `defaults`; the working directory, not the Vite root, because `targets` and `cssTarget` are computed when `vite.config.ts` is imported. When a value warns, the engine transforms `x{prop:value}` (or `:root{--x:value}`) through LightningCSS for the lacking targets and drops the warning if the feature is gone from the first output declaration (a hex before `lab()`, a `-webkit-` prefix). So a literal `oklch()`, `light-dark()`, a static `round()` or a prefixable property stop warning; values holding `var()`, unprefixable properties, `@property` initial values and inline `style()`/`token.set()` keep it. One cached transform per distinct warning value, about 0.03 ms; build time unchanged. Demo 4 → 4, sky 32 → 28: what remains is mostly `@property` initial values (cssints-33pa) and values with `var()`.

## css.global(), attr(), within() and group() (cssints-eaob)

Decided with the user in cssints-635k. `css.global(selector, ...styles)` writes a rule with no class, declarations typed and checked like any member call, merged like `cn()`, `media()`/`container()`/`supports()` around a style becoming an at-rule block; it goes into `_.k` of the calling module after the kernels and before the themes, so classes always win over a reset. The selector is checked at build time by a small recogniser over `<complex-selector-list>` (the twin drops whitespace, which is the descendant combinator); the types only check pairing (about 180 instantiations a call). `attr(name, value?, op?)` is a condition like `hover` (`[aria-current="page"]`, value always quoted, six operators and presence), sorting after the pseudo-classes. `group(name?)` adds a marker class; `within(state, name?)` gives `:where(._g:hover) ._x`, one class of specificity, so the sheet's order decides as for every condition and an element's own state beats its group's (without `:where()` the ancestor class would win by specificity, the race docs/research/sublayers.md describes). `:has()` stays out (it looks down from the ancestor).

Sky: the reset moved to `css.global` (`src/base.ts`), the active nav item uses the `aria-current` Solid Router sets on exact-match links (no more `useLinkState` variant), and a post's timestamp lights up while its card is hovered (`group()` + `within(hover)`). Bug found and fixed: the plugin found a module's classes with `_[a-z0-9]+`, so a hyphenated marker (`_g-card`) hid the classes after it. Limit: two `attr()` states that can match together and set one property order by class name; keep them exclusive.

## Token fallbacks for older targets (cssints-33pa)

When a target cannot parse a token value, the engine asks LightningCSS what it lowers the value to, writes that as the `@property` initial value (LightningCSS does not touch those), and puts the original value in `:root`, where LightningCSS adds the wide-gamut form under `@supports`. A derived token or theme value holding `var()` cannot be lowered: it gets its lowered literal as the default, and the live value follows under `@supports (<property>:<the flattened literal>)`; the literal names exactly the features the live value needs, so no BCD-to-test table is needed (the condition is long for relative colours). A target set that has the features gets the same sheet byte for byte. Sky's warnings went from 28 to 2 (the surface kernel and `cursor`); its CSS grows from 27.97 to 29.58 kB on default targets.

Proved in Chromium 109.0.5414.46 (playwright-core 1.29.2): sky shows Mu pink in light and dark with real colours and the hue slider doing nothing, while Chrome 154 still follows the slider (`apps/sky` `bun run test:old-browser`, manual; the old browser is installed under `node_modules/.old-browsers`, steps in the script header). A control against the engine before the change reads `rgba(0, 0, 0, 0)`. Limit: a theme that sets a token a derived token depends on redeclares that derived token live, so an older browser keeps the default there; the runtime polyfill ticket (cssints-i9xo) takes that on.

## Runtime for derived tokens in older browsers (cssints-i9xo)

Asked by the user. Derived tokens whose live value holds `var()` are now live in browsers that cannot parse `oklch()` or relative colour, so sky's hue slider works in Chrome 109. Tokens are not members, so this is not a plugin package but a token-level runtime the engine registers when a derived colour needs it, delivered on the plugin runtime path (`virtual:cssints/runtime/derived`) with the same `needed()` decision; it is imported by the client modules that use such a token (the module that declares the tokens is often not in the client). The build leaves the used templates, per-theme overrides and probe literals in one `:root{--_derived:'…'}` rule in `_.k`. The browser module `cssints/derived` (7.2 kB min, 3.1 kB gzip) picks the themes that apply to `<html>`, evaluates a documented subset (hex, rgb, oklch, oklab, lab, srgb/srgb-linear; `color-mix` in srgb, srgb-linear, oklab, lab; relative-colour channel maths with calc/clamp/min/max/var), writes inline `rgb()` custom properties, re-runs on `<html>` attribute and theme media changes, and stays idle where the literals parse. Anything outside the subset keeps its static default with a build warning naming the token.

Measured: Chromium 109 matches Chrome 154's pixels within 1/255 for the accent steps, onAccent and the background, over 5 hues × 5 mode cases (including a live system scheme flip); a slider input costs 1.1 ms against 0.5 ms of the browser's own recalculation (reads before writes, one forced recalc). Modern targets ship nothing; sky and demo are byte-identical there. Limit: a template that reads an alias of a derived token is one update late.

Process note: a separate session is working in the main checkout on a "mise-en-mode" plugin (cssints-l1qf, uncommitted edits in author-types.ts, lib.ts, registry.ts). The coordinator now commits by explicit paths only; an earlier `git add -A .beans` had swept that bean into a chore commit.

## 0.3 closed (2026-10-03)

The 0.3 map (cssints-co8y) is closed at f2edfcb. apps/sky, a read-only atproto client on Solid 2 and atcute with Mu's look, works end to end and shows every cssints feature; building it found and fixed about a dozen engine bugs and gaps, and led to the fallback work for older browsers (LightningCSS-aware warnings, token fallbacks, a runtime for derived tokens). A separate effort, a "mise-en-mode" plugin (cssints-l1qf), is in progress in another session and is not part of this map.

## Solid RC recheck (cssints-z2i6)

Asked by the user after 0.3. apps/sky now pins exact versions: solid-js and @solidjs/web 2.0.0-rc.13 (the newest RC), @solidjs/router 2.0.0-next.35, @solidjs/vite-plugin 3.0.0-next.47 (no stable 3.x yet; its `latest` tag points at that next build). Nothing broke; the router's `aria-current` now also needs the query to match, and sky's nav links have none. Both JSX no-ops in the Module Runner are still needed (removing either one makes the build fail on the JSX that `jsx: "preserve"` leaves). The old note "Solid Router 2 adds ~100 kB of server code to the client" is half true: those ~105 kB (unminified) are three lazy chunks in `dist` (server-function entry, form handler, decoder) that Chrome never downloads on the pages checked; the entry is 457 kB (139 kB gzip, +2.8 kB from the bump). No export condition or router option removes the chunks from `dist`. Each new RC still needs this recheck.

## frame()/surface() and the derived-token runtime in Safari 17/18 WebKit builds (cssints-7gq2)

Checked in Playwright's WebKit builds of the Safari 17.0, 17.4 (builds 1944 and 2035), 18.0, 18.2 and 18.5 lines and WebKit 26.6 against Chrome 154, with `test:browsers` (which now detects style-query support itself instead of `OLD=1`) and a new `apps/sky` `bun run test:safari` that reads the built app. The decisions hold everywhere: the frame/surface runtime is on exactly in the builds without style queries (17.0, 1944), and the derived-token runtime writes exactly where a probe literal does not parse. Settings colours (within 3/255), frame radii, surface lightness, embed sizes and line clamp match Chrome in every build except the 17.0 snapshot, where the card's rem padding reads as px on the first style pass under a container query and the radii stay stale (cssints-z7lt, low; unknown whether a real Safari 17.0–17.3 does it). Old builds install side by side only with `PLAYWRIGHT_SKIP_BROWSER_GC=1`. Real Safari 26.3.1 did not run: remote automation is off (`sudo safaridriver --enable`, or Developer > Allow Remote Automation); the WebDriver client in the script is untested against a live session. Still for a human on a device: real Safari 17 / iOS 17 (the WebKit snapshots all parse relative colour, which BCD marks partial for 16.4–17.x) and iOS 18.

## Engine cost on sky (cssints-lfoi)

Sky (17 modules with sites) is a real tree, and the engine was 87% of a cold build: 944 ms in process against 122 ms for the same build with the plugin replaying recorded output. Most of it was repeated work: every module that imports the theme re-ran it, and with it the support warnings and twin checks of the same declarations, the parse of a 4.5 MB iconify JSON, and Node's source map cache. Caching support warnings and checks per declaration, parsing icons once per file version (cache on `globalThis`, keyed by file and mtime) and `sourcemapInterceptor: "prepareStackTrace"` cut the build to 696 ms and HMR (style or component edit, write to DOM) from ~320 to 119 ms; 3 ms a site, the first module ~350 ms (mostly Vite's ssr transform of the engine's own TS sources). The biggest cost was in the types: a token from a JSON import carried all 12 type sentinels, so n such arguments in one call made 12^n strings (three in `grid-template-columns` cost 3.9 s of tsc, four hit TS2589, the editor took 1.7–1.9 s per edit on `Shell.tsx`). Such a token is now one wildcard sentinel `⟨*⟩`: tsgo 10.1 M → 2.4 M instantiations (2.6 → 0.85 s), tsc 5.9 7.3 M → 1.2 M (10.2 → 4.5 s), editor 0.28 s. `apps/sky/scripts/perf.mjs` prints the table, `bench/lsp.mjs` takes `APP=sky`, `test/perf.mjs` works again. Left: each evaluation still re-runs the app modules it imports (the cssints-hdui trade-off); `@solidjs/signals` rc.13 logs `SETTLED_CLEANUP_UNOWNED` in dev.

## Real Safari 26.3.1, and a stale read in sky's settings (follow-up to cssints-7gq2)

With remote automation enabled by the user, `test:safari` drove real Safari 26.3.1 through safaridriver; the WebDriver client worked on its first live session. Safari matches Chrome 154: the settings in light, dim and dark at two hues, and the post card (frame radii, surface lightness, embeds, line clamp); no runtime ships to it (style queries, every probe parses). The first run disagreed, and found two problems that were not the engine. (1) Real Safari follows the system appearance (this Mac is dark) and paints at 2x, so the Playwright engines are now read in the system's scheme (`AppleInterfaceStyle`, `SCHEME=` overrides) at `SCALE` (default 2). (2) In every Playwright engine the mode never changed: the script picks a mode and moves the hue slider in one task, and sky's settings built the second change on `s()`, which Solid 2 keeps at the committed value until the next flush, so the hue write put `mode: "system"` back. A person cannot click twice in one task, but it is a real Solid 2 trap; the settings screen now keeps the latest value in a plain variable. So the earlier "3 modes equal to Chrome" of the WebKit builds was true only for light; rerun with the fix, dim and dark match too in 17.4 to 26.6 (17.0 still fails on cssints-z7lt). Screenshots of tall or off-screen elements in Safari are clipped to the window by WebDriver's element screenshot (reported, not asserted).

## Engine observability (cssints-r2qq)

Asked by the user, for debugging. `CSSINTS_TRACE=otlp[:url]` (default `http://localhost:4318`) before `vite dev` or `vite build` sends OTLP/HTTP traces to a local backend (`docker run -d --rm -p 16686:16686 -p 4318:4318 jaegertracing/all-in-one`, then http://localhost:16686, service `cssints`). Each Vite hook is a root span with the file as attribute (`vite.transform`, `vite.hotUpdate`, `vite.load`, `vite.renderChunk`, build start/end), and under it the engine's `Effect.fn` spans plus `cssints.runner.import`, `cssints.lightningcss` and `cssints.cssPost`; warnings and errors are span events with the file, and an error's message carries its trace id into Vite's overlay. One ManagedRuntime, built at load only when the variable is set (read through `Config`); unset, the plugin uses Effect's own `runSync`/`runPromiseExit` and loads no observability code, so perf and build times are unchanged. Per-site work stays untraced (a span costs what it would measure). OTLP traces only: Jaeger takes no logs, an agent reads its HTTP API, and Effect DevTools needs the VS Code extension listening. `test/trace.mjs` (in `test`) checks spans against an in-process collector; `test/trace-live.mjs` reads a traced sky build and HMR back from Jaeger. First finding: one 1.8 s sky transform spent 77 ms in its own evaluation; the rest was waiting for the evaluation lock. On effect 4.0.0 the modules are `effect/http` and `effect/observability` (no longer `unstable/`).

## ai-automation and every Effect check (cssints-fuyb)

Asked by the user. `tools/ai-automation` (from effects-of-atmosphere) is a bun workspace package: an oxlint JS plugin `automation/*` (effect, core and anti-slop profiles, a vendored MIT subset of dmmulroy/anti-slop) and an added-lines diff-check against master (`bun run diff:check`); its tests run through `vp test run`. The root lint has the whole effect profile, the Effect tagged-value rules and the cheap anti-slop rules as errors; the engine now writes `Formatter.formatJson`, `Schema.fromJsonString`, `Result.try` and `Predicate.*` where it wrote `JSON.*`, `try/catch`, `in` and `typeof x === "object"`. The positional-parameter, type-assertion and `unknown` rules stay off (this code's style, not Effect misuse; counts in the tool's README). The Effect language service runs every diagnostic as an error (`tsconfig.effect.json`) except `strictBooleanExpressions`, `missingPipeableSignature` and `nodeBuiltinImport`. Plain code by design (browser runtimes, Typed OM values, the twin's recognizer, @cssints/icons, apps, tests, scripts) is exempt through one `plainCode` override. `macro.ts`, `lib.ts`, `registry.ts`, `author.ts`, `author-types.ts` keep 36 warnings until cssints-6nqy.

## Effect checks in the last five engine files (cssints-6nqy)

After the mise-en-mode session committed, `macro.ts` and `author.ts` moved to the engine's Effect replacements, `lib.ts` (the sync css.\* builders and the class hash) joined `plainCode`, and the temporary `inFlight` overrides left vite.config.ts and tsconfig.effect.json: `vp lint` is 0 errors and 0 warnings, the Effect language service reports nothing. `trace-otlp.ts` silences `unstableApiUsage` for the file (OTLP and FetchHttpClient are unstable in effect 4.0.0). perf.mjs, measured in one worktree for both sides, is within noise (median 14.5 vs 13–15 ms per eval); a worktree with its own install measures about twice slower than the main checkout, so A/B runs must share one. The subagent's session broke twice on a harness error and the coordinator finished the ticket.

## Plugin API step 1: engine seams (cssints-0v30)

Asked by the user (plugin API v2, cssints-easl; plan in docs/research/plugin-api.md). A plugin's global rules are identified by their content, recorded per module like kernels and forgotten when the module runs again: editing a look's values updates the sheet (before, the first registration won and kept the old CSS), and a look no file uses leaves the sheet; a rule no client module carries does not print. `createGlobalTheme(tokens, condition, overrides, { layer?, scope? })` now says so in its types, and `scope` wraps the rule in `@scope` (an error with a condition: `:root` is not inside a scope). `layers("app", "author", "viewer")` declares top-level layers, printed once after the engine's; an undeclared layer, the same layers in another order, or overlapping statements where neither holds the other are build errors at the call (a three-way cycle across statements is not detected). `GlobalRule.layer: null` (verbatim) is gone. `check.contrast` reads the themes of one selector together in cascade order (no layer, then declared layers, then source order), so a viewer look that sets only the text colour is checked on the app look's background. A plugin member can emit themes (`Built.themes`) through the same function as `createGlobalTheme` (aliases re-derived, overrides checked, contrast sees them); its token set must be closed over, because member arguments are still joined into one string. mise-en-mode uses `layers` and content-keyed globals; it moves onto themes in step 2.

## Plugin API step 2: @cssints/mise-en-mode as its own package (cssints-by3v)

Mise en Mode left the core and is `packages/mise-en-mode` (`@cssints/mise-en-mode`, cssints as peerDependency), written only on the public plugin API. `look(tokens, expression, source, overrides, { scope? })` makes a look a theme in the declared layers `app < author < viewer` (each variable filled from the most preferred source that sets it); the top-level token groups are the aspects (`data-mode="dark"` applies all, `data-mode="dark/color"` only the color group); `scope` wraps it in `@scope`. Because a look is a theme, its overrides are checked against the token set in the types and at build time, aliases depending on an overridden token are re-derived, and `check.contrast` reads the looks of one selector together in layer order: a viewer look that sets only a poor text colour on the app look's background fails the build. Breaking against the old `look()`: a token set first and values by token path instead of raw `--color-*` declarations nothing checked; aspects from token groups instead of a prefix table; import `@cssints/mise-en-mode`. `look` is still a plain function closing over its token set, because member arguments are joined into one string (scope() in step 3 lifts that). The engine has no mise-en-mode code left; the package is checked by its tests, the demo's build (a viewer look under check.contrast) and the smoke test that installs its tarball.

## Plugin API step 3: scope() (cssints-8ogz)

`cssints/plugin` has `scope(name, table).build(impl).export()` (the A+C synthesis of docs/research/plugin-api.md). The table's entries are told apart by shape: local syntax names (expanded in grammars by the same rule in the types and the build), typed `-prop` properties, kernels (raw CSS or `css.*` styles; `&` is the class the engine mints, `--_x` the scope's own custom property, `&(mod.key)` a kernel class of an embedded scope), globals, layers, a runtime, conflicts, token sets, embedded scopes and `#private` keys; members are chains, call members with positional arguments (a colour, a token set, values for its paths, an options object: within budget, so no named-record fallback; a bad argument is reported on the call with its position) and value members. Everything is namespaced by the scope name, so frame, surface and icons print `--frame-*`, `--surface-*`, `--icons-svg`, markers `_frame-core`, kernel keys `frame.core`, runtime ids `frame.fallback`, a little longer than before, rules otherwise identical. Identity: the name is unique per process and hashed from the table and its functions' source; an edit replaces the definition (hotUpdate forgets the affected modules), another content while an unaffected module still uses the old one is a build error; `cssints` and `derived` are reserved. The types cannot be read from the implementation (benches and apps type-check without Node types or a newer lib), so `scope.ts`/`author.ts` hold signatures with one-line bodies and `scope-engine.ts` is registered by the library; `icons/src/types.ts` is gone and no author writes `as never`. Cost: the plugin author's import floor +31k instantiations (re-baselined, `bench/plugins-defs.ts`), per call 1.02x, evaluation +0.5% on 300 modules. Checked after the merge in test:browsers and test:safari (WebKit 17.4, 18.5, real Safari 26.3.1). Left: `context`/`style`/`method`/`property` until @cssints/mise-en-mode moves onto scope() (cssints-rmws); `fn` until colorMix/min/max/clamp become value members; kernel conflicts are not derived from style kernels, and style kernels take no conditions.

## Plugin API v2 done: mise-en-mode on scope(), legacy helpers gone (cssints-rmws, cssints-easl)

`@cssints/mise-en-mode` stands on `scope()`: `look(tokens, expression, source, overrides, { scope? })` is one call member with positional `$tokens` and `$overrides` arguments returning themes in the declared layers, and the package has no hand-written types file (one explicit annotation stays on the export: the inferred type is too long for the compiler to print, TS7056, which broke `vp pack`). Call arguments gained a `$selector` leaf (types: `ValidSelector`; build: the selector recogniser), since no CSS grammar accepts a selector. The looks' CSS is byte-identical; only error labels changed (`look(2): …`, the scope name as `pluginName`). `style()`, `context()`, `method()`, `property()` and `fn()` are deleted with their tests; what they tested (typed properties, value functions, kernel and marker collisions, definition sites, themes and globals from members, runtime delivery) is tested on `scope()`. `colorMix` is a value member of the built-in scope `cssints-fn` (`min`/`max`/`clamp` were never on `fn()`). `functions.ts`' budget dropped to 310807/322309. The plugin API is now one function, and the map of cssints-easl is closed: seams (0v30), the package (by3v), `scope()` (8ogz), the migration (rmws).

## SETTLED_CLEANUP_UNOWNED in sky dev (cssints-m2vd)

Our own code: the profile Sentinel returned a cleanup from `onSettled` inside a `ref` callback, and `@solidjs/web`'s `ref()` runs callbacks under `runWithOwner(null)`; dev throws, production drops the cleanup silently, so the IntersectionObserver leaked. Fix: `onSettled` in the component body, the element taken from `ref` (as Home's sentinel does). A second dev-only bug in the same sweep: a `createEffect` callback returned `scrollIntoView()`'s Promise (Chrome returns one), an invalid cleanup value that broke the thread screen in dev. The production builds under the browser tests hide this class of error, so `bun run test:dev` (apps/sky/test/dev-browser.mjs) opens every route on the dev server and fails on page errors, console errors and SETTLED_CLEANUP_UNOWNED. Upstream point (nothing documents that refs are unowned) drafted, not filed.

## Style kernels derive conflicts and take conditions (cssints-vma0)

A kernel written as `css: (css) => styles` prints its rules under its minted class in `_.k`, sorted with the sheet's own comparator (`byOrder`), so hover, `attr()`, `within()`, `media()`, `container()` and `supports()` work inside it; a kernel without conditions prints as before. Its conflicts are derived once per scope entry: every property that meets one the kernel sets under `relation()` (the function `cn()` uses for overlap: same, longhand, shorthand, logical/physical sibling), carried as a plug, so the per-site check is unchanged. A `conflicts` entry in the member's `uses` replaces the derived list (`props: []` allows all); raw-CSS kernels derive nothing, so frame (lets `border-color` through) and surface keep theirs. Limit: the check reads every declaration of the style, including a member's own emits, so a member that emits a property its kernel sets lists its own conflicts. Budgets unchanged.

## WebKit 17.0 stale radii solved (cssints-z7lt)

The earlier note (rem read as px on the first style pass under a container query) had the wrong cause. In WebKit builds 1869–2104 (Safari 17.0–18.2) an element with a running transition on a registered custom property computes `rem` wrong, also through `var()`: 1869 reads `0.75rem` as 0.75px, 1944–2104 resolve `rem` against the element's own font size; 2182 is right, `em` and plain lengths always. The frame sentinel (`transition: --_t 1ms`) is such a transition, so the runtime read a wrong `--_i`; the correction comes when the transition ends, with no new `transitionrun`. The runtime now also listens to `transitionend` (+16 B gzip, 1–3 ms per `dev/posts` load in browsers that do not need it; only browsers below Safari 18 / Chrome 122 run it). A rem-padded frame in a 20px font in `test:browsers` fails on 1869 without the fix; `test:safari` passes on WebKit 17.0, 17.4, 18.5 and real Safari 26.3.1.

## cv() is the function (cssints-ep2l)

`_cv(cv({...}))` was two spellings of one thing: `cv({ base, variants, defaultVariants, compoundVariants })` is now the function, typed `(props?: CvProps<V>) => string`; a name or value not in `variants` is a type error in the props, `defaultVariants` and `compoundVariants` (`NoInfer` keeps `variants` the one source). A variant with only `true`/`false` keys takes a boolean, and `false` is a value, not a missing one. The plugin replaces the site by `__cv({...class strings...})` and imports `_cv as __cv` itself; `_cv` is no longer exported, and an old `_cv` import is a located build error (a shim would keep two spellings and `_cv(cv(...))` would now pass a function to the runtime). During evaluation `cv()` returns a lazily built function, so top-level use works; published libraries keep `cv({...})` with the attribute. The compound key is `class` (as in cva; `style` reads like the inline `style()`); a compound drops the base classes and the classes of the variants it combines that it sets again, so it wins whatever the sheet order (checked in Chrome), and anything that can be active with it shares the overlap rules of two variants. Type-only imports from "cssints" no longer need the attribute. Runtime 323 → 344 B gzip, still import-free; budgets +160 instantiations.

## Tokens as getters (cssints-tdiu)

Decided by the user against the coordinator's advice: `createTokens` leaves are getters, `t.color.accent()` returns the token, groups stay plain objects (themes, `check.contrast`, `look`, scope `$tokens` take the set); `token.<type>()` stays a value. The token type carries the definition's `$value` as text, `Token<K, S, V = string>` (a covariant phantom `"~value"`), inferred and shown on hover: an alias carries its `{path}` string (a theme can change the target), a number or unit value its CSS text, a colour object or a JSON import (sky) `string`; V is `:root`'s definition, themes override it. An uncalled getter is a type error on the argument (`TokenGetter` is a `Part` only to report `⟨uncalled-token-getter⟩`) and a located build error (`call it, as in t.color.base()`). Sky's instantiations +0.4%, editor latency unchanged under equal load. The merge with cv() missed one bracket access (`t.space["2xs"]`); the build error named it. Known red on master since the user's "ship built dist" commits (2026-10-05): `bench/errors.ts` 13 errors vs 12 and "tighten" rows (benches without the `development` condition read the cheaper dist types), and `vp fmt --check` on four package.json files; `dist/` is tracked, so every source change rebuilds and commits it.

## Token getters reverted; the value in the type stays; digit keys read as \_2xs (cssints-tdiu)

The user looked at a sky hover and saw what the coordinator had warned: sky's tokens come from `tokens.json`, and TypeScript widens a JSON import's values to `string`, so the getter showed the union of every kind and a template string, and `()` on every use bought nothing. The getters are reverted (`d7ef4db`, a revert of the merge; cv() untouched). Kept: `Token<K, S, V>` with the definition's value as text, which shows on hover for `const` token objects (demo, packages, tests) and is `string` for JSON. Added: a key that starts with a digit is read as `_` and the key (`t.space._2xs`, `t.fontSize._2xl`), so no bracket access; overrides of a theme follow the set (`{ space: { _2xs: "3px" } }`), while the variable (`--space-2xs`), `{space.2xs}` references and the DTCG data keep the key; `2xs` and `_2xs` in one group is a build error. Real hover values for JSON tokens would need a generated `.d.ts` beside the JSON or a `tokens.ts`, at a type cost to re-measure (cssints-lfoi bought sky's 10.1M → 2.4M instantiations by not having literals).

## Sky's tokens show their values on hover (2026-10-08)

A JSON import widens every value to `string`, so a sky token showed every kind and `${number}${string}`. `apps/sky/scripts/tokens-types.mjs` (`bun run tokens:types`) writes `src/tokens.d.json.ts`, the type of `tokens.json` with its literals; with `allowArbitraryExtensions` TypeScript reads it for `./tokens.json`, so `t.space.sm` is `Token<"length", true, "8px">`. `typecheck` fails when the file is stale. Cost: sky 2.45M → 3.14M instantiations (literal values are now checked by the grammars in the types too; before cssints-lfoi it was 10.1M), check time unchanged, about 50–80 ms more per edit in bench/lsp.mjs (293 → 345 ms invalid edit, 307 → 381 ms bad part).

## Documentation site (cssints-z8sb)

`apps/docs` is a local-only site on Solid 2 + cssints: 27 pages built from README.md and docs/API.md (the markdown stays the source), Shiki highlighting and twoslash hovers on the ts blocks that docs.mjs checks (27 blocks, 911 hovers, 42 expected errors shown; a build test holds them to docs.mjs). An SPA with a document per URL (`<slug>/index.html` + `404.html`), not prerendered, because Solid 2 SSR and its router are release candidates and the shell is interactive. Styled with cssints: tokens from JSON with a generated `tokens.d.json.ts`, system/light/dark themes, `check.contrast` on 11 pairs, frame, surface, `global()` for the markdown, icons. Findings: a module with css sites also runs in the engine's evaluation server, which has none of the project's plugins, so such a module cannot import a virtual module (the data goes down by context from an entry without sites); a local named `open` in a component let `ph(open() ? "x" : "list")` build, since the evaluator read `window.open` (a runtime argument that shadows a DOM global should be an error); `search.ts` next to `Search.tsx` made the type-aware lint drop the tsx file on a case-insensitive file system; `import/namespace` finds no member of `import * as css` without a plain `import type … from "cssints"` in the file.

## CSS functions as calls (cssints-67qf)

Every function with an mdn-data grammar (110) is a `css` member and named import, generated from `functions.json` and the `name()` syntaxes (`extract.mjs` writes `css-grammar/src/functions.ts`, `scripts/members.ts` the types), not written one by one: `css.calc(t.space.md, "*", 2)`, `css.lightDark("white", t.color.bg)`, `css.linearGradient("90deg", [t.color.a, "25%"], "blue")`. Parts are tokens, numbers, strings, nested calls, or arrays joined by a space; `"+" "-" "*" "/"` join with spaces, other parts with the function's separator (a comma, or a space where the grammar has none). The result is a Typed OM value built at build time; the twin checks the whole call against `<name()>`. Math functions are typed by the kinds of their arguments with CSS precedence (length + time is a type error on the argument); other calls are checked as text against `<name()>`, the error on the first argument (the recognizer does not say where it stopped). Clashes: `colorMix`, `min`, `max`, `clamp` are generated (`colorMix("in oklab", …)`, `clamp<"number">` gone, the scope `cssints-fn` deleted); `attr` stays the condition and a function that clashes with a property or condition gets `Fn` (`attrFn`, `colorFn`, `translateFn`). `css.var(token, fallback?)` types the fallback as the token's type; a raw `var(--token)` string of a declared token warns with the token to pass. The agent's rule that any other `var()` is a build error broke the merge (Shiki's `--shiki-light` in apps/docs, motion's namespaced `--motion-o`), so other custom properties are left alone. Cost: members.ts +17%, `users.ts` +1.2%, a new `functions.ts` bench (377k).

## Typed OM imports in build-time modules (2026-10-08, cssints-tn5i)

The import check ran in both environments, so a plugin module could not `import { CSSColorValue } from "cssints"` without the attribute, as the "Functions" example in API.md does: the error was raised in the ssr transform, while the Module Runner loaded the plugin. In that environment `CSS`, `CSSStyleValue`, `CSSUnitValue`, `CSSColorValue` and `CSSImageValue` are real exports of the eval-time library, so the ssr check now accepts them plainly. The client check is unchanged: the browser's `cssints` (runtime.ts) has none of them, and with the attribute a constructor is a site that ships as its CSS text ("Value constructors are sites"). A plugin module never reaches the client (its import has the attribute), so only the ssr check sees it.

`cssints` now exports `CSSStyleValue` (the base, for a value of another type) and `CSSImageValue` (an `<image>` text, beside `CSSColorValue`). `@cssints/fluid` and `@cssints/gradient` import them from `cssints` and no longer depend on `@cssints/css-grammar`. docs.mjs runs the `tint`/`step` example through the engine.

## Ranges and long lists in the types (cssints-ini5, 2026-10-08)

Found by @cssints/gradient and @cssints/tokens. **Lists.** A `#` list stopped after 9 items in the types (the depth cap of `Star` and `ListRest`), so Open Props' `linear()` springs and bounces (14 to 44 stops) were type errors that built. `ListRest` now has no cap, like the twin: it is tail-recursive and goes on only with remainders it has not seen (they are suffixes of the value, so it ends; a `var()` may stand for the comma, so the text alone does not shrink). Unconstrained parameters keep the declaration cheap: the floor (`empty.ts`) fell from 28.5 k to 26.4 k on tsc and from 28.7 k to 26.7 k on tsgo. 44 stops cost about 50 k. `*` and `+` keep the cap of 8. **Ranges.** The types stripped every `[lo,hi]`. They now keep a range whose bounds are integers from 0 up, `-∞` or `∞` (all of mdn's but `[0s,∞]`, `[-90deg,90deg]` and `[-∞,-1]`), and reject a plain decimal out of it on any numeric primitive: the sign, the integer part and whether the fraction is zero, compared digit by digit, the unit ignored as in the twin's `magnitude`. A literal with an exponent, a sentinel, a math function or a `var()` is not read and passes; the twin checks it at build time. So `padding: -1rem`, `font-weight: 1001`, `column-count: 0` and `gradient(…, 1)` (`<integer [2,64]>`, a TS number or a string) are type errors now; types and twin agree on 4272 of 4272 sampled rows. Cost, net of the floor (tsc / tsgo): one `padding` 1.6 → 1.7 k / 3.3 → 3.5 k, 200 calls 218 → 224 k / 220 → 227 k, `nocolor.ts` +4%, `queries.ts` +5%, the rest +1–3%; budgets updated. cssints' bench stays red as on master (13 errors in `errors.ts`, see above).

## Runtime fallbacks of CSS only, requires covered by a runtime, one name per key (cssints-mz30, 2026-10-08)

Found by `@cssints/fonts` `trim()`. A runtime's fallback reached only the targets with `@property`, because the parent-vars script stands on it; a runtime of `css` alone is no script, so it now reaches every target (`unreached()` in delivery.ts): `BROWSERSLIST="firefox 120"` gets capsize's trim. The derived-token runtime and every `parentVars` runtime keep the `@property` floor, so `frame()` and `surface()` do not change. A kernel's `requires` key that a runtime of the same style polyfills warns only for the targets that runtime does not reach: a fallback of CSS only silences it, a `parentVars` one still warns below `@property`. `uses` names a private key without its `#`, so `#trim` beside `trim` pointed at the member: rather than two namespaces (a `#` in `uses`, a second lookup), such a table is a type error and a build error (`#trim and trim share a name: rename one`).

## Layers below the engine's (cssints-63ia, 2026-10-08)

Every declared layer was printed after `@layer _.k, _.a, …;`, so a plugin's `reset` layer ranked above the classes and `* { margin: 0 }` beat `margin("1rem")`; `@cssints/reset` nested its rules as `_.k.reset`, and a stylesheet could not name a layer between the reset and cssints. A declaration now says which side it is on: `layers("reset", { before: true })`, a table entry `{ layers: ["reset"], before: true }`, or `layers: { layers: ["reset"], before: true }` from `build` (a plain list stays "after"). The sheet prints the statements before the engine's first, then `@layer _.k, …;`, then those after; each side keeps the old rules (one order, a statement that holds another first, then longest first and by name), so several scopes give one deterministic order. A layer declared on both sides is a build error at the second call. `check.contrast` ranks the themes the same way: the layers before, `_.k`, the layers after. `@cssints/reset` is a top-level `@layer reset` before `_.k`, and `layers("reset", "base", { before: true })` puts a user's layer between it and cssints. Only the order of the statements changed, not when the sheet is rebuilt, so the Quint model is untouched.

## Value members take positional arguments and a label (2026-10-08, cssints-pnnw)

A value member's `args` is now what a call member's is (a grammar, `arg<T>()`, or a tuple ending in an object of named leaves), checked by the same types (`Callable`, shared by both kinds) and the same runtime (`argsOf`, split out of `callOf`). `value` gets an array: a grammar's parts one by one, as before, or the arguments as `build` gets them. A table cannot type `value` from the `args` beside it (TypeScript does not infer the table's type through a context-sensitive function in it: tried through `Valid`, the parameter came out `never` or `any`), which is why call members have `build()`; a value member returns a value, not a style, so it gets the one-line identity `fn({ args, value })` instead, and the types reject a tuple written without it (its `value` would be typed as a grammar's parts). For the name in errors, `label?: string` on the entry beats dotted keys (every key check, `uses` paths and the export walk read a dot as an embedded scope) and member methods (a new kind of entry): `fluid` keeps `fluidContainer` as a key, attached by hand, with `label: "fluid.container"`, and its plain wrapper is gone. Lost: fluid's px/rem-only types; a grammar cannot name units, so `em` is a build error only. A tuple value member costs ~1.06k instantiations a call (32 calls of fluid's shape); the table checks add ~1.3k to plugins-defs.ts.

## Kernels written as styles reach children, set custom properties, carry keyframes (cssints-b4q6, 2026-10-08)

The tier-1 plugins hit three walls in `css: (css) => [...]`: no child rules, no custom properties, no `keyframes()` name, so layout had a second raw `-base` kernel per primitive and motion a raw kernel that read untyped internals of the keyframes value. Two members only the kernel's `css` has (`KernelCss` in scope.ts; user code does not see them): `nest("& > *")`, a condition with `nest: true` whose text after `&` follows the class in the selector (in the order the conditions wrap, so `nest(hover(...))` is `> *:hover` and `hover(nest(...))` is `:hover > *`), and `vars({ "--_x": v })`, unchecked values. A kernel's styles may now hold the kernels of at-rule names (keys starting with `@`): they go into the member's carry before the kernel. Derived conflicts leave out custom properties and nested rules, since they are not the element's properties. Rules of two nested selectors of the same rank are grouped per selector within a run of equal conditions, not interleaved by property. layout is one kernel per primitive (`_layout-stack-core`, one class less per call), motion a styles kernel that names its four keyframes in `--motion-in/out/ri/ro`, with presets that pick one (`--motion-n: var(--motion-in)`) and conflicts derived (`kernel core sets animation, animation-name`).

## Kernels as styles: `&` anywhere in nest(), `--_x` in their keyframes (cssints-l8nq, cssints-ge5k, 2026-10-09)

Found by `@cssints/skeleton`, whose `:root` clock stayed raw CSS. `nest()` took only `&` and a combinator at the start; now it takes one complex selector with at least one `&` anywhere (`:root:has(&)`, `.dark &`), and the selector built so far stands for `&` (wrapped in `:is()` when it already holds a combinator), so `hover(nest(":root:has(&)"))` is `:root:has(._k:hover)` and `nest(":root:has(&)")(hover())` is `:root:has(._k):hover`. The subject decides what counts as the element's: `&` in the last compound outside parentheses (`.dark &`, `&.on`) is the element, whose properties count for derived conflicts and the overlap of two kernels (cssints-life); anything else (`& > *`, `:root:has(&)`) does not. A list is an error (a list after `&` printed broken CSS before). Separately, the at-rule kernels a styles kernel carries went into its carry as `kernelOf` made them, while `own()` renamed `--_x` only in the kernel's own css: they are renamed now, and one that holds `--_x` gets the scope's name after its hash (`kf-1c9bee79-skeleton`), since the hash is of the steps before the rename and two scopes with the same steps would have registered one key with two bodies. skeleton's clock is a styles kernel (media, nest, `animation(keyframes(...))`); only its `@property` stays a string, in `atProperty`, as there is no member for it. The sheet's output is unchanged apart from the keyframes name; the browser test is green in Chrome, Firefox and WebKit.

## Tokens: font-relative values, easing and shadow types, theme registrations, cheap hex colours (cssints-wpuv, 2026-10-08)

Found by `@cssints/tokens`. A browser drops an `@property` rule whose initial value depends on a font size, which is why `rem` was rejected: such a token now gets its initial value in px at a 16px font and the value itself on `:root` (`:where(*)` when it does not inherit), so it still follows the user's font size. DTCG `cubicBezier` and `shadow` map to two new token types, `easingFunction` and `shadow`, registered with `syntax: "*"` (the browser checks and animates nothing, the grammar still checks the initial value); no rule at all would lose `inherits` and the default. A module that imports a theme's module now gets the `@property` rules of the theme tokens it uses, not of every token the theme sets. A hex colour token skips the colour grammar walk in the types: Radix light 2.8M → 31k instantiations (`bench/palette.ts`), so the TS2589 ceiling on large sets is gone for hex palettes; other colour forms still cost the walk. `@cssints/tokens` now ships Open Props' rem/ch/em sizes, font sizes and letter spacings, and easings, springs and shadows as typed tokens.

## A condition around a kernel's marker alone is an error (cssints-q83n, 2026-10-08)

Found by `@cssints/balance`: `hover(pretty())` printed `text-wrap: pretty` everywhere, with no error. A kernel is global CSS keyed to its marker class, and a condition wraps declarations, so a member with no declaration of its own (`pretty()`, `frame()` with no method, `group()`) had nothing for the condition to wrap and its marker went out unconditionally. Making the kernel conditional per site would mean a second, conditional copy of its CSS under a minted class for each condition chain, for a case that has a native answer (`css.textWrap(...)` under the condition, `frame()` outside and its methods inside), so it is a build error at the call instead: `cssints: :hover wraps _balance-prettyCore, the marker of kernel balance.prettyCore, with no declaration of its own: …`. The one check is in the condition wrapper (macro.ts), which every condition goes through (pseudo-classes, `attr()`, `within()`, `media()`, `container()`, `supports()`); `carried()` keeps the markers that came without declarations as `bare` on a merged node, so `hover(cn(frame(), color("red")))`, `hover(frame(), color("red"))` and a condition around a `cn()` that holds one fail too, as does one inside a `cv()` variant. A member with declarations of its own under a condition (`hover(frame().padding(2))`) is unchanged: its custom properties are conditional and the kernel only reads them. The types do not catch it: a member is a class string in user code, and telling a marker-only one apart would need a brand on every member's return type.

## A runtime ships a script of its own (cssints-kuki, 2026-10-08)

Found by `@cssints/reveal`, `@cssints/balance` and `@cssints/stuck` (cssints-qhug, cssints-q6il, cssints-z1hd): `virtual:cssints/runtime/<scope>.<entry>` held only `cssints/parent-vars` or the derived-token runtime, so each shipped its fallback as a subpath the app imported by hand, and a missing import was silent. A runtime entry now takes `script`, a module specifier that the runtime module imports when a target lacks a polyfilled key. A string, not `new URL("./runtime.ts", import.meta.url)`: tsdown keeps that URL as written, so `dist/index.mjs` would point at a `dist/runtime.ts` that does not exist, while a package subpath picks `src/` by the `development` condition and `dist/` otherwise, and Vite 8 resolves a package's own name from inside it, so its tests need no alias. It is resolved from the app's root, as `cssints/parent-vars` is, not from the scope's module: the engine does not know that file, and an app has the plugin among its dependencies; a scope embedded by another package under a strict layout (pnpm) would need the plugin hoisted (left for when it happens). A script stands on nothing, so it reaches every target (`unreached()`), which also covers its kernel's `requires` everywhere; it probes the feature in the browser. Deduplication is the browser's: one module, however many runtime entries name it. The three packages dropped the manual import from READMEs and tests, and their browser tests run the delivered script (a modern-only `BROWSERSLIST` gets `export {};`).

## Function calls: the error on the bad argument (cssints-6jou)

The recognizer cannot say where inside a call it stopped (a failed sequence reports its start), so the error of a non-math call landed on the first argument. `CheckFn` now finds the argument by prefixes with the recognizer's pending substitution: a `var()` stands for any run of values, so `name(parts 1..i, var(--x))` is a `<name()>` while the parts can go on (or `name(parts 1..i)` is complete), and the first part after which neither holds is the bad one (`Stop` in function-types.ts); a call that ends too soon puts `unexpected end … (after argument N)` on its last argument. The message is the twin's wording plus the position. It runs only on a call that is already an error: valid calls cost the same (functions.ts bench +3%), an error about 57k instantiations. Rejected: a per-argument `CheckIn` (TS2589 risk) and partial-failure tracking in `Consume` (the hot path). The build-time message still names no position.

## Support warnings of a kernel written as styles are covered by its runtimes (cssints-rp0e, 2026-10-08)

Found by `@cssints/squircle`, `@cssints/reveal`, `@cssints/balance` and `@cssints/stuck` (cssints-pvfo, cssints-qhug, cssints-q6il, cssints-z1hd): cssints-mz30 let a runtime's `polyfills` cover a kernel's `requires`, but each declaration of a kernel written as styles warned on its own (`corner-shape`, `text-wrap`, `animation-timeline`, `container-type: scroll-state`), so the four kept raw kernels and wrote their conflicts by hand. Now `kernelOf` collects those warnings instead of recording them (`checkNow` with a sink: the per-declaration path of user styles is unchanged, perf.mjs within noise), scope-engine.ts keeps them with the kernel, and `addKernel` weighs them against the runtimes of the style with the `requires` rule, one function `uncovered` in delivery.ts: a runtime that polyfills the warning's BCD key covers the targets it reaches (CSS and `script` every one, `parentVars` those with `@property`). Matching is by exact key, so a runtime lists the keys the declarations warn with (`css.properties.corner-shape` and `css.properties.corner-shape.squircle`). Their messages, and the errors of such a declaration, print `--_x` as `--<scope>-x`. squircle, balance's `balance()` and stuck are styles kernels with derived conflicts now; reveal folds its `&&` timeline kernel into `core` (a shorthand prints before its longhands, so the timeline beats `animation`); balance's `pretty()` stays raw on purpose (nothing covers `text-wrap: pretty`, which should not warn) with its own conflicts entry.

## Two kernels of one member may not set one property of the element (cssints-life, 2026-10-08)

Found by `@cssints/reveal` (cssints-qhug): its `animation` shorthand kernel reset the timeline kernel, worked around with a doubled class until cssints-rp0e folded both into one kernel. The gap stays for any plugin: `_.k` prints kernels sorted by key, so with `"#view": animationTimeline("view()")` and `"#zap": animation("1s both")` in one member the shorthand came last and reset the timeline, and renaming a kernel flipped it. Rules weighed: `uses` order (a kernel is shared by members, and embedded ones by scopes, that may list it in another order, so the sheet would need a global order and an error on a cycle), a shorthand before its longhands across kernels (says nothing for one property in both), and an error. Chosen: the error, at the call site, when two kernels written as styles in one carry set properties of the element that meet under `cn()`'s `relation()` (`kernels zap and view both set animation, animation-timeline ...: write those in one kernel`); one kernel already sorts its declarations by the sheet's order. It is the smallest rule and cannot surprise: the declarations of two kernels of one member are one element's styles, so overlap is a mistake, as two kernels declaring one custom property already is. A raw kernel derives no properties and is not compared; nested rules and custom properties are not the element's and are left out, as for derived conflicts. The sheet order is unchanged (by key, so independent of module load order), so the Quint model is untouched.

## A plugin member carries a group marker (cssints-sbs8, 2026-10-08)

Found by `@cssints/stuck` (cssints-z1hd): `within()` reads only `_g-<name>`, and no field of a member added one, so `sticky()` wrapped its chain in a Proxy that put `group("stuck")` on every node. A chain or call member now takes `group: true`: its carry (scope-engine.ts `grouped`, once per `uses` list, also for a call whose `build` adds `uses`) gets the marker `_g-<scope>` with the owner `group`, as `group()` makes it. The name is the scope's, not a free string: scope names are unique in the process, so two plugins cannot collide, and `within(state, "<scope>")` names it with no new syntax; a separate namespace (`_<scope>-g`) would need a second form of `within()` for little gain. A user's `group("stuck")` is the same group, documented rather than forbidden (the scope may register after the user's call). One group per scope, deferred until a plugin needs two. The marker comes after the kernels' markers, so the class list is `_stuck-core _g-stuck _x` and the error of a condition around a member with no declaration (cssints-q83n, unchanged: a group marker is a marker) names the kernel. stuck drops its Proxy and exports the scope's member as it is.

## Plugins read the build targets; what a plugin throws is located (cssints-rf3k, 2026-10-08)

Found by `@cssints/stuck` (cssints-z1hd). **Targets:** `cssints/plugin` exports `lacking(...keys)`, the targets that lack one of the BCD keys as browserslist names them (`["firefox 140"]`), from css-grammar's `lackingOf`: the query and the `partial_implementation` rule of the support warnings. A free function, not a context argument of `build`/`value`/`emit`: stuck's `stuck()` is a plain function of the plugin (it wraps the user's styles, which no member kind does), so an argument would not reach it, and a free function serves members too. The query itself stays hidden. stuck drops its `@cssints/css-grammar` dependency. **Errors:** a plain `Error` became a located `MemberError` only where the engine wrapped the callback in `ran()` (`build`, `value`, a kernel's styles); a chain's `emit` was not wrapped, and a plugin's own plain function (`stuck("middle")`) has no wrapper at all, so `failureOf` (evaluate.ts) made both an `EvalError` with the file only. Fixed at the shared spot: anything thrown while a site runs (`registry.at` set) is a `MacroError` at that site, with the thrown message; `emit` goes through `ran()` too, so every member kind names its scope (`pluginName`). scope.mjs throws from each kind and from a helper.

## `display: grid-lanes` and `flow-tolerance` ahead of Chrome (cssints-rali, 2026-10-08)

Found by `@cssints/masonry` (cssints-btiz): mdn-data 2.27.1 has no `grid-lanes`, so the kernel was raw CSS with conflicts by hand. @webref/css 8.7.5 has it at the top of `display` (`| grid-lanes | inline-grid-lanes`) and has `flow-tolerance`; BCD 8.1.3 has `css.properties.display.grid-lanes`, `.inline-grid-lanes` and `css.properties.flow-tolerance`, all Safari 26.4. Chrome 154 and Firefox 155 reject every value of them in `CSS.supports` (WebKit 26.6 takes all; `item-tolerance` and the `grid-lanes` shorthand nobody takes), so Chrome cannot be the judge: the webref list would never pick `display` (and its webref grammar also has `math`), and a `PROP` override would fail `bun run webref`, which holds every override to Chrome. So `extract.mjs` appends the two keywords to mdn-data's own `display` grammar, in every mode, as it already patches `-webkit-box-orient` and `<display-legacy>`: both twins of the rule accept them, so grid-lanes leaves the rule's disputed values. Rerun, the rule then picks webref's `display` (46 properties): its only other difference is `math`, which Chrome takes, where before grid-lanes made `display` mixed. `flow-tolerance` (an `AHEAD_OF_CHROME` list) takes webref's grammar verbatim; it exists in the list mode only, so the rule never sees it. BCD gives the warnings: `display("grid-lanes")` warns for targets before Safari 26.4. Budgets: against master b100 +1.5%, b200 +1.4%, nocolor +4.5% (webref's `display` repeats `<display-outside> || <display-inside>`), all within the 10% band, not updated. masonry's kernel is now written as styles (`css.display("grid-lanes")`, `gridTemplateColumns`, `gap`, and `columns`, which a grid lanes container ignores, so the fallback needs only its children rules under `@supports not`); its derived conflicts equal the old list and replace it, and the `#columns` runtime's `polyfills` (`css.properties.display.grid-lanes`) cover the declaration's warning (cssints-rp0e).

## Benches measure the sources; fmt skips package.json (2026-10-08)

Since `dist/` is tracked and the package exports point at it without the `development` condition, `bench/budget.mjs` measured the smaller dist declarations: `errors.ts` counted a 13th error that came from dist, and growth went unseen. The benches now pass `--customConditions development` (as the editor and the packages' typecheck do); re-baselined with the reason in the commit: frame.ts +10.5% and surface.ts +10.7% (tsgo) over budgets taken from the sources earlier, mostly the 110 generated function members; functions.ts and palette.ts had budgets taken from dist. `vp fmt` sorts the keys of `exports` and put `types` before `development`, which broke the tests and the typecheck, so `packages/*/package.json` is skipped by the formatter (and the git-ignored `css-grammar/out`).

## Runtime locals vs evaluator globals (cssints-mwqw)

The evaluator exposes happy-dom's own properties that Node lacks (`open`, `name`, `top`, `parent`, `self`, `close`) as closure bindings around each module body, and a site inside a function is hoisted to module level, so a runtime local named like such a global, or like a module binding (`const n = 4; (n) => p(n)`), was silently read from there: the site built with a wrong value (apps/docs: `ph(open() ? "x" : "list")`). `instrument.ts` now records the names declared around each site (parameters, let/const/class/function, loop heads, catch params); a hoisted site that names one is emitted as `{ __site(...); let open; }`, so the read is a TDZ error, which `evaluate.ts` maps to the usual "css arguments must be known at build time" message at the call. Limits: a `var` in a nested block is not tracked; a real top-level TDZ read in a site's arguments now gets this message.

## Devtools on the sheet; a dev source map from class to call (cssints-0a3p, 2026-10-09)

docs/research/devtools.md. atomic-css-devtools reads any sheet through the CSSOM and gets cssints' layer order right, but misses `@container`, `@supports` and `@scope` rules, ignores specificity (the one place the sheet relies on it: `hover()` over a query in one layer) and ranks unlayered rules below layers; upstream bugs, nothing cssints could print would fix them. What it and Chrome both lacked was the step from a hashed class to its source, so the dev sheet now has a source map (plugin.ts `sheetMap`: each class rule to the first site that produced it, read with `css.devSourcemap`; test/sheet-map.mjs). Readable dev class names, a `data-cssints` attribute and a JSON class map were weighed and not done: the Styles pane shows the declaration already, cssints does not own the JSX, and the map carries the same data to the browser. Sonda sees the sheet as a 0-byte module (no build map); Playwright CSS coverage reads 79 % of the demo's sheet as used on load, but that is an artifact of `@layer` blocks; by rule usage it is 75 % of the style-rule bytes (corrected by cssints-5jj1, docs/research/coverage.md).

## Token files from Figma tools (cssints-ow16, 2026-10-09)

Checked against what the tools write (samples in `packages/cssints/test/fixtures/importers`, with their sources). Figma's native export (Export modes) is plain DTCG 2025.10, one file per mode: the default mode already worked, but the file of another mode could not be a theme, since overrides took values, not `{ $value }` leaves with `$type` and `$extensions` beside them. `createGlobalTheme` now takes such a file as it is, and a key that starts with a digit (`500`) finds the set's `_500`; that is the whole normaliser, and TokensBrücke's "Split modes into separate files" gives the same shape. What was silently misread is now a build error that says what to do: modes in `$extensions` (TokensBrücke's `mode`) were dropped, a Figma boolean (`com.figma.type`) became a number, a Tokens Studio colour modifier was ignored. Tokens Studio's other differences (legacy `value`/`type`, its type names, unitless dimensions, math, `rgba(<ref>, a)`, sets and `$themes`) are many and already solved by `@tokens-studio/sd-transforms`, so they are not normalised here: each is an error that points to a recipe in docs/API.md (Style Dictionary with sd-transforms and a six-line format that writes DTCG, checked with style-dictionary 5.6 and sd-transforms 2.0). Terrazzo was not needed: its Figma import reads variables through the REST API (Enterprise plans) and writes a resolver file, and it does not read Tokens Studio. Not done: a FLOAT variable stays a `number` token (Figma has no unit on it; `calc(t.x, "*", "1px")`), `string`/`fontFamily` tokens in a file are still an error for the whole file, and the DTCG resolver format (sets and modifiers) is not read.

## A source map of the build sheet (cssints-vxfr, 2026-10-09)

Vite 8 writes no CSS map in a build: `vite:css-post` keeps each module's CSS as a string and `finalizeCss` (minify) and `emitFile` carry none, whatever `build.sourcemap` or `css.devSourcemap` say, so a map handed through `vite:css` in `renderChunk` would be dropped. With `build.sourcemap` (true, `"hidden"`, `"inline"`) the plugin records `siteOf` in the build too and, in a `generateBundle` hook after `vite:css-post`, maps each CSS asset as written with the dev map's own `sheetMap`: one segment per selector (LightningCSS prints a rule per selector, so that is the granularity that survives the minify), the first call of its first class, modules taken by path so builds are reproducible; the rest is unmapped. Off, nothing is recorded and the demo build is byte-identical. Sonda's Vite plugin (0.14.0) never analyses a CSS asset (it passes assets without entrypoints and its report drops them), an upstream gap; fed to its `Report` directly, the demo's 9 kB sheet splits into Showcase.tsx 3.4 kB, App.tsx 2.1 kB, Button.tsx 0.8 kB, Card.tsx 0.3 kB and 2.5 kB unassigned (layers, tokens, `@property`, keyframes). docs/research/devtools.md section 4; test/sheet-map.mjs.

## CSS coverage per route on sky: keep one sheet (cssints-oj0c, 2026-10-09)

docs/research/coverage.md, `cd apps/sky && bun run test:coverage`. A route of sky uses 49–74 % of the style-rule bytes after its interactions, and the shipped routes together use 95.3 %. A sheet per route would save 7.6–11.6 % (0.7–1.0 KB gzip of 7.6 KB), which does not pay for an extra request and the layer order, so sky keeps one sheet. None of sky's own rules is dead. 12 unused rules are embeds and a moderation state that only /dev/posts shows, and 3 are the style-query fallback of frame and surface, which Chrome never needs. `page.coverage` cannot measure a layered sheet: Chrome reports a used `@layer` block as one range over all its rules, so every rule counts as used (80.1 % on every sky route, 404 included). The demo's 79 % in cssints-0a3p is that artifact (correction: cssints-5jj1). coverage.mjs reads CDP rule usage and counts only leaf rules.

## Build errors of function calls name the argument (cssints-90q7)

The twin cannot say where inside a call it stopped, so `functions.ts` repeats the method of `Stop` (function-types.ts) at build time, on the failure path only: it checks the prefixes of the parts as `name(prefix, var(--x))` or `name(prefix)` with the twin's pending substitution, and the first prefix that neither goes on nor ends is the bad argument (none: "after argument N"). The message is the twin's plus `(argument N)`; math functions are unchanged and a valid call costs nothing. The location stays the site: a site knows only its own offset and a nested call is part of it; locating the argument would need `instrument.ts` to record the argument offsets of nested calls.

## Docs site prerendered and on GitHub Pages (cssints-mnso)

At build time each page's document gets its title, a description from the first real paragraph, and the article as static HTML (`#prerender`) beside a hidden app root; the app swaps the two in one task once its article is ready (no frame shows both or neither), and without JS the static copy stays. Chosen over Solid SSR: the content is already static HTML, and Solid 2 SSR and its router are release candidates. `DOCS_BASE` (default `/`) is Vite's `base`; the markdown worker, the router (`BASE_URL`) and `url()` follow it. `.github/workflows/docs.yml` deploys on push to master with `DOCS_BASE=/<repo>/`, from the tracked `dist` (no package build; Node 24 for the worker's type stripping); Pages source must be "GitHub Actions". Findings: a host that falls back to `index.html` shows the overview's copy until the article loads (GitHub Pages serves `404.html`); `vite preview` serves a slug without a trailing slash as the overview, so the static links end in a slash; `$` in page HTML needs function replacers in `String.replace`.

## Our own devtools: a dev overlay on the compiler's knowledge (cssints-cncb, 2026-10-09)

docs/research/devtools.md showed that atomic-css-devtools, reading the CSSOM, misses `@container`, `@supports` and `@scope`, ignores specificity and ranks unlayered rules last, and cannot say which call made a class. `@cssints/devtools` is an overlay that `cssints({ devtools: true })` injects in dev (opt-in: on by default would add a script and a package to every dev page, and apps/sky's HMR test reads every HMR message as an update, so sky stays without it; the overlay works there, checked by hand). The dev server answers `cssints:devtools:get` over the HMR channel with a table built from its own records (`devtools-server.ts`: the sheet as rendered, each class's rule, plugin and tokens, and the sites of each module, recorded beside `siteOf`); after each client transform it sends `cssints:devtools:stale`, so once nothing is in flight the overlay's table is current, by the argument of `sheetFresh` (no await point moved, the Quint model is untouched). The core (Effect) parses the sheet and ranks per longhand by layer, specificity, then order; the browser decides the at-rules through a probe sheet around the element, and each winner is verified on a childless clone, with the cause named when the page shows something else (an unlayered `.mine` rule, an inline style). The UI is Solid + cssints, built ahead into one file (256 kB, 73 kB gzip, dev only) and mounted in a shadow root with its own sheet, so it is neither in the app's sheet nor in the table. Checked by a core test on happy-dom, a build test (nothing in the demo's build) and Playwright on the demo in Chrome, Firefox and WebKit. Left: `@scope` proximity, logical/physical pairs, elements in other shadow roots, server-rendered pages.

## Plugins tell the engine which files they read (cssints-04u8, 2026-10-09)

Found by `@cssints/placeholder` (cssints-cpca); icons (`fs`) and fonts (`fs`) had the same limit: a plugin that reads a file while a module runs cannot register it, so in dev an edited image, SVG or font changed nothing until the importing module was touched or the server restarted. `cssints/plugin` now exports `dependsOn(path)`, a free function like `lacking()`, so a member's `build`/`value`/`emit` and a plain plugin function can call it. It adds the path to `registry.files`, which `evaluate.ts` clears when an evaluation starts; `plugin.ts` reads it inside the evaluation lock (with the sites) and adds each file to `depsOf` for the module being evaluated, at the same point as the runner's imports, before the transform returns. The dev path is the one an imported module takes: `hotUpdate` finds the module in `depsOf` (or in `inflight` while its transform runs), invalidates it and `forget`s what it registered. No module graph has the file, so the server's watcher is told to watch it (`watcher.add`, which also covers a file outside the root); `ctx.addWatchFile` is used only in `vite build`, because in dev Vite would make the file an import of the client module. Race model: the file is known before the result can be cached, so the race of cssints-hdui (a dependency unknown during the first transform) is covered by `inflight`, as for a module. runner.qnt gets a third instance, `asset` (`--main asset`): tokens is such a file, the watcher invalidates nothing and the evaluation reads the disk. It keeps `servedFresh`, `readsOwnSites`, `depsOfKnown` and `sheetFresh` (100 000 traces, 60 steps), and loses `servedFresh` when `inflight` is removed from `hotUpdate`: for a file no graph knows, nothing else stops a stale result in flight from being cached. mbt replays module `fixed` and needs no change; race.mjs and mbt stay green. `vite build --watch` also hung on its second build: `closeBundle` closed the evaluation server and the next `buildStart` kept it; the server and the runner are now reset there. Tests: `test/depends-on.mjs` (dev, and a rebuild in `--watch`), and a dev test in each of the three packages (edit the file, the module is invalidated, the sheet changes). Left: a directory is not a dependency (a new SVG in `dir` is not seen), files in `node_modules` are not watched, and an evaluation that fails records nothing.

## Docs site on Cloudflare with Alchemy (2026-10-09)

The repository is private, so GitHub Pages is not available: the site is a Cloudflare Worker serving `dist/` as static assets at https://cssints.accio.blue, described by `apps/docs/alchemy.run.ts` (Alchemy v2 beta.81 on effect 4.0.0, `Cloudflare.Website.StaticSite`: `bun run build`, `notFoundHandling: "404-page"`, `domain`). The state is in the Cloudflare account (`Cloudflare.state()`, the account's existing `alchemy-state-store` worker), so local deploys (`bun run deploy`, OAuth profile) and CI (`.github/workflows/docs.yml`, `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`, token scopes in apps/docs/README.md) share it. The first deploy used local state and was destroyed and redeployed on the account state (a Worker's physical name has a random suffix per instance, so adopting across stores would have made a second Worker).

## MCP tools on a running app and in a browser (cssints-vitu, cssints-xifk, 2026-10-09)

An agent could compile a module but not ask the running app what a class in the DOM is, or why an element is red. `@cssints/mcp` now reads the table of the devtools overlay the way the overlay does: a Node WebSocket on Vite's HMR channel (protocol `vite-hmr`; it sends no Origin, so Vite's token check does not apply), `cssints:devtools:get`, the table decoded by `@cssints/devtools/model` (a DOM-free subpath) and cached until `cssints:devtools:stale`. A dev server knows only the modules it has served, and an agent often has no browser open, so the tools fetch every module the page reaches (the HTML's scripts, then static and dynamic imports) on the first call and after an `update` or a `full-reload` of a module (the sheet's own updates are skipped): an edit is seen without a browser. `explain_class`, `module_styles` and `dev_errors` are built on that; the errors are Vite's `error` payloads, sent while a module fails to transform, so `dev_errors` fetches the modules again. Vite sends no warnings to clients and the page's runtime errors stay in the browser: the tool says so (`compile` has a module's warnings). `inspect_element` and `why_property` run the overlay's own cascade in a headless Chromium (playwright-core): `@cssints/devtools/inject` (the core with `domPage`, no UI) is bundled by Vite on the first call (an iife, about a second) and added to the page, which gets the table from Node; the core's probes and the clone check run in the browser that paints the page. Weighed: a prebuilt `dist/inject.js` (one more build step before the MCP tests) and importing the core through the app's dev server (a dependency optimisation and a reload in the user's app). Left: `@scope` proximity and the other limits of the overlay; an app under a base path needs `server`; elements in shadow roots.

## A string that a value member returns is opaque, a template literal too (cssints-izcy, 2026-10-09)

cssints-zayr found that ``shade: fn({ args: ["<color>", { "dark?": arg<boolean>() }], value: ([c, { dark }]) => `color-mix(in oklab, ${c}, ${dark ? "black" : "white"})` })`` failed in the user's code: `color(shade("red"))` gave TS2345 `color: unexpected "color-mix(in" ...`, though the build accepts it and docs/API.md says a string is opaque. `fn()` types its result `R extends string | CSSStyleValue`, so TypeScript keeps the literal or template type of a string; the table form (`value(parts: string[]): string | CSSStyleValue`) widened it already. The member's type (`MemberOf` in scope.ts) now maps each string part of the result to `string`, which every property accepts, and leaves a Typed OM value as it is: both forms go through it. A result of `"thick" | CSSColorValue` becomes `string | CSSColorValue` and is accepted anywhere, as that union was before. The workaround (annotate `: string`) is gone from the plugin skill. Cost: about +6 instantiations (tsc) and +10 (tsgo) on the plugin benches; no budget changed. Type tests in test/types/scope.ts.

## Devtools in sky; the demo's coverage by rule usage (cssints-t42q, cssints-5jj1, 2026-10-09)

apps/sky now runs `cssints({ devtools: true })` with `@cssints/devtools` in its devDependencies. Its test/dev.mjs read every HMR message as a file update and crashed on the overlay's custom event `cssints:devtools:stale` (sent as `hot.send(event)`, so the payload is a string); it now skips custom events by their type, not by name. The overlay adds no console error or warning on any route (test:dev, test:browser green); on /dev/posts it picks a post card and lists its classes by `src/post/Post.tsx:56`. Without `dist/overlay.js` built, the entry prints one `console.warn`, which test:dev does not flag. The demo's coverage in devtools.md was `page.coverage`'s 79 %, which counts every rule of a used `@layer` block (coverage.md); by CDP rule usage, as apps/sky/test/coverage.mjs counts, the demo uses 75.2 % of its style-rule bytes on load and 83.9 % after widths, hover, focus, a dark browser and reduced motion (`page.coverage` reads 81.0 % on the same sheet). The profile's Media fixture now ends with a 3-image post, a gallery and a "warn" post from posts.json (scripts/record-profile.mjs adds them when it records again), so the 11 rules only /dev/posts used are measured on a route: sky's unused rules go from 15 to 4 (the dev page's width and the 3 style-query fallback rules). Left: whether @projectwallace/css-code-coverage has the same layer problem (cssints-o3dz).

## Engine entry points for the MCP: contrast, lowering, located warnings, targets per root, shipped docs (cssints-p3d2, 2026-10-09)

@cssints/mcp (cssints-w57u, "## Engine gaps") worked around five things inside its own package. Each is now in the engine. A new subpath, `cssints/check` (Node only, Effects), exports `contrast(fg, bg)`, the ratio of `css.check.contrast` with its text cut at two places (the MCP had a copy of the culori maths), and `loweredOf(property, value, warning)`, what LightningCSS writes for the targets of a support warning (`check_support` answered by raw BCD, so `color: oklch(…)` for chrome 100 was "unsupported" while a build said nothing; it now counts as supported and lists the lowered value). `cssints/plugin` was weighed for both and left out: it is the plugin authors' entry, loaded by every evaluation, and culori would load with it. Support warnings had no place and were said once per class per process (`checkDeclarationNow(p, v, fresh)` checked support only for a new class), so a second compile of the same module was silent and the MCP kept its own memo per class and called the plugin's `hotUpdate`. Now `__site` keeps `registry.at` while the site's value is recorded, every warning carries its site, and the plugin gives Vite `{ message, id, loc }`: Vite prints `file:line:col` and a code frame. The rule chosen: once per file of the site, property and BCD feature per build (registry.ts `warn`); in dev a warning is said again when that file is edited (`hotUpdate` forgets the file's keys, it no longer clears all), not on an update of an unrelated module; a build of `vite build --watch` starts over. Weighed: once per module transform (a theme imported by many modules runs in every evaluation, so its warnings would repeat on each), and once per property per build as before (one warning for fifty files, at one of them). A tool calls `api.forgetWarnings(files?)` before a transform to hear them all; the MCP's `compile` does, and gives each warning `line`, `column` and `location`. Targets were read once from process.cwd(), so a Vite `root` elsewhere (the MCP's compile of another project, a test) warned for the wrong browsers: the plugin now reads the browserslist of `config.root` and sets it before each evaluation (css-grammar `useTargets`, on globalThis, as the registry, since the runner evaluates its own copy of support.ts); `supportOf` caches per list of targets. `targets` and `cssTarget` of `cssints/vite` still read process.cwd(): they are computed when vite.config.ts imports them, before the root is known. docs/API.md is copied into the cssints package by a `prepack` script (`files` lists `docs`, the copy is gitignored, scripts/pack.mjs runs it too), and `search_docs` reads `node_modules/cssints/docs/API.md` in a project. Cost: support is now looked up for every declaration, not only a new class (a cached map lookup): perf.mjs seq, 200 modules, A/B in this worktree on a busy machine, median per evaluation 5.0 to 8.6 ms on both sides, user time 2.1 to 3.1 ms on both, no difference above the noise. The order and await points of the evaluation are unchanged, so the Quint model is untouched; only what is printed changed. Left: `targets`/`cssTarget` per root (they would need the plugin to set `css.lightningcss.targets` and `build.cssTarget` itself); a runtime module loaded outside an evaluation reads the targets of the last one (one root per process is the usual case). The dist/ of cssints and css-grammar must be rebuilt on master for the MCP, which runs on dist.

## Docs site: settings, the devtools overlay on the build (cssints-tt24, cssints-sin2)

The docs header has a display-settings popover (the native Popover API; a popover beat a /settings page because the reader sees the page change and there is no route to prerender): the accent hue (`hue.accent`; the accent family and onAccent derive from it, test/contrast.mjs reads six pairs at all 360 hues in light, dim and dark, worst accent on bgSubtle 3.47 against a floor of 3), system/light/dim/dark (dim is `dark dim`, a theme after `.dark` that moves only the neutrals), text size, density and corners (`scale.font`, `scale.space`, `scale.radius`, themes on `data-*` attributes, the scales `calc()`ed into fontSize, space and radius), and the font (three `global()` rules: there is no fontFamily token type). One localStorage key, applied before the first paint by an inline script that test/settings.mjs holds to `apply()`. `cssints({ devtools: "build" })` puts the devtools overlay on a built site: an 846 B loader (a button and Alt+Shift+C), the table as a hashed JSON asset (70 kB, 12 kB gzip on the docs) and the overlay as a dynamic chunk (190 kB, 64 kB gzip), both loaded on the first open, on a transport that never goes stale; site files are relative and the panel shows `file:line` and the call's text, with no editor link and no link into the private repository. `packages/devtools/dist/overlay.js` is tracked, because the docs CI does not build packages. Left: a relative `base` (`./`) for the loader; the old `cssints-docs.mode` key is not migrated.

## Devtools: custom properties checked as the page has them (cssints-g3u1, 2026-10-09)

On apps/sky's /dev/posts the overlay marked the post card's `--surface-d` ✗: "the browser computes .04; ._1b4kpn9 would give 0.04", and a quote inside it the same with `1e6` against `1000000`. The cascade was right (the member class in `_.a`over the kernel's`0`in`\_.k`); the check was not. The table carries the sheet as cssints renders it, the page has it after Vite's LightningCSS, which reprints values (`0.04`as`.04`, `1e6`as`1000000`, an `oklch()`as a hex and a`lab()`under`@supports`), and the step is unregistered on purpose, so it computes to its tokens as written, and the clone that got the table's text computed something else. The fix is in dom.ts: a custom property's winner goes on the clone as the page's sheet has it, the last rule with the winner's selector (as the CSSOM serialises it) whose at-rules hold for the element, found by the probe sheet; the table's text when there is none. `Page.verify`takes the winner's selector. Weighed: a comparison of token streams that knows numbers and whitespace (misses colours), and a model built from the page's sheet (a second source of rule indexes, and no text for a`<link>`in a build). Checked by a nested surface case in apps/demo's Inspect.tsx (the outer one's base written`oklch( 0.9 0.02 90 )`) in Chrome, Firefox and WebKit, and a core test on the cascade of nested surfaces. Left: a standard property is still set from the table's text (its computed value is normalised, so only a property that LightningCSS rewrites to another one would differ).

## Playground: the engine in the browser (cssints-4v2z)

Measured first (docs/research/playground.md), then built: `/playground` on the docs site runs the real engine in a worker, with no server. The engine files are not forked: `apps/docs/plugin/playground.ts` answers their Node imports (SHA-1 for the class hash, `relative`, a table-backed `createRequire`, the BCD data cut to CSS, the resolved browserslist, a `Buffer` that is a `Uint8Array`, stubs for happy-dom and the Module Runner); the parsers are the wasm builds of oxc-parser, oxc-transform and LightningCSS (no cross-origin isolation needed); the module runner is an `AsyncFunction` over the instrumented code inside a fake `ModuleRunner`, so the real `evaluate()` runs. One engine change: `moduleEntries()` moved to `entries.ts`. The Node plugin and the worker agree on the README example and 153 fixtures (65 same sheet, 90 same located error, 0 differ). CodeMirror 6, tabs for preview, CSS, shipped CSS, module and JS, errors marked in the editor, the code in the URL hash, a 15 s cut-off; Monaco with TS types was rejected (several MB of compiler, and the type-level grammar is the slowest part of the project). Cost: the docs entry +2.3 KB gzip; a first visit to /playground about 3.45 MB brotli, LightningCSS 1.98 MB of it. Found: a module that loses its last cssints import keeps its old rules in the dev sheet (`plugin.ts` returns early without clearing `usedBy`). Left: several files, the plugin packages in the module table, LightningCSS on demand, a target picker, a DOM stub for build-time code that touches `document`.

## A module that drops its cssints import leaves the dev sheet (cssints-fjho)

Found by cssints-4v2z: a dev-server module edited so that it no longer imports cssints kept its rules, globals, layers, themes and checks, because `transform` returned early for a client file without the attribute and only a run of the module forgets its entries. The early return now calls `drop(id)` (client only, a no-op unless the module is in `usedBy`): it removes the module from `usedBy`, `siteOf` and `callsOf`, calls `forget(id)` as a re-run does, and reloads the sheet. `test/dev-drop.mjs` drops the import and restores it on a dev server. The Quint model is unchanged (no await point moved; it covers modules that use `css.*`). Left: `depsOf` keeps a dropped module's dependency ids (a harmless extra invalidation). Also: `apps/docs` typecheck excludes `test/out`, where the browser tests write the built site.

## apps/sky-tui: sky in a terminal on OpenTUI + Solid (cssints-41z7, 2026-10-10)

The TUI epic (cssints-06ws) needed an app to aim cssints' TUI target at. apps/sky-tui is sky's home feed (three tabs), post card and thread in a terminal, on `@opentui/solid` 0.5.17. That package wants solid-js 1.9.12 exactly, so sky-tui has its own solid-js 1.9 beside sky's 2.0 rc. It shares only framework-free code with sky, by relative import: `src/api.ts`, `src/post/model.ts`, `src/thread/model.ts`, and the feed list, which moved from `home/tabs.ts` (Solid) into `home/feeds.ts` (tabs.ts re-exports it; sky's tests unchanged). The build is Vite: vite-plugin-solid with `generate: "universal"` and `moduleName: "@opentui/solid"` (what `@opentui/solid/preload` does on Bun), `solid-js` aliased to `solid-js/dist/solid.js`, the client build that `@opentui/solid` imports (server conditions would pick `dist/server.js`, a second Solid), everything bundled except `@opentui/core` (it loads a native library), into one `dist/main.js` that `bun dist/main.js` runs. Engine gap: the build cannot be the `ssr` environment. cssints evaluates style modules there and turns the JSX of every module in it into calls of an inert `__jsx` (plugin.ts `inertJsx`), so an SSR build of the app throws `__jsx is not defined` at run time. The workaround is an environment of its own, `tui` (`consumer: "server"`, built by `builder.buildApp`). A TUI target that builds through Vite will meet the same gap. All styles are plain OpenTUI `style` objects in `src/styles.ts` (functions of the theme, dark or light, and a row's state), plus `hoverable()` for hover and the pointer cursor. The binding writes the keys of a `style` object and never clears the others, so each object sets every key it may have changed. The tests import the built file under Bun: `testRender` on 100x40, sky's recorded fixtures through a fake `fetch`, and assertions on the char frame and on the renderables (border colour of the selected card, background of the hovered one, the scroll position, the `setMousePointer` calls). OpenTUI's `waitForFrame` counts render passes, not time. A lone ESC waits for the key parser's timeout, so the tests poll on a clock. Keeping the selected row in view runs in the scrollbox's `renderBefore`: a microtask after the move sees the layout of the previous screen. Deferred: profiles, images, a "show anyway" for warned posts, terminal HMR, and the switch of styles.ts to the TUI target (cssints-m0yj).

## Devtools asks OpenCode about the picked element (cssints-ro4k)

After brendonovich/vite-plugin-opencode (MIT), which marks markup with Babel: cssints already has the context, so the overlay builds the prompt from the table and the inspection (the instruction, the element and its DOM path, its `css.*` calls as file:line plus call text, each property's winner and what it beat, the tokens; every list bounded, the whole cut at 16000). `cssints({ devtools: true, opencode: true | { agent?, skills? } })`, off by default, dev only; `@opencode/client` 2.0.26 is an optional peer of cssints. The dev server, never the page, finds the OpenCode V2 service (`Service.discover`), creates a session in the repository root, prompts and waits; the box shows the status, and a missing service is a message that keeps the text. The page talks over Vite's HMR channel (`cssints:devtools:ask` / `asked`), not a middleware route: a route can be posted to from any origin, the channel carries Vite's token. `@opencode/client` pins effect 4.0.0-rc.112, so the tsconfigs allow `effect` as a duplicated package. Cost: about 1 kB of dormant box code in the overlay chunk of a `"build"` site. Left: follow-up prompts and undo from the overlay, a model picker.

## Playground: Monaco, several files, the plugin packages (cssints-avlz)

`/playground` has Monaco 0.57 with the TypeScript worker (CodeMirror removed) and the cssints types as extra libs built at build time (the built `.d.mts` of cssints and css-grammar, the sources of the plugin packages). The type-level grammar is usable in the browser: the first check of the README example about 1 s, an edit 430–510 ms, 280 checks 700–780 ms, because the language service runs in its own worker, Monaco's own validation is off, and the page checks only the open file 400 ms after an edit. Several files with relative attributed imports (errors located in their file, all files in the hash as `#files=`, old `#code=` links open). The plugin packages that run without Node load as text and are instrumented like Node's runner does it (bundling them let the docs' own plugin transform them); icons, fonts and placeholder read files and are a located error. Parity: 224 cases (63 from the plugin packages, five multi-file projects), 0 differ. Cost: the docs entry unchanged; a first visit to /playground about 5.25 MB brotli (Monaco and TypeScript 1.9 MB of it). Found: the cssints plugin transforms any non-node_modules module that mentions `cssints`, so a plugin package cannot be bundled into another Vite project without an `exclude` option. Left: Monaco after the first paint, LightningCSS on demand, a target picker, icons over the playground's own `.svg` files.

## A terminal target: `cssints/tui` and `@cssints/tui` (cssints-3ff7, 2026-10-10)

The epic cssints-06ws wants cssints styles in a terminal app (OpenTUI first, then `@bomb.sh/tty`, cssints-kotl). A terminal has no stylesheet, no cascade and no custom properties, so `css.*` there compiles to prop objects and a small runtime applies the states and the theme (the user's decisions; design in docs/research/tui.md). The opt-in is the subpath `cssints/tui`, not a plugin option: the types must change (cells for lengths, only the properties a terminal has), which an option cannot do. Its members build `{ __tui }` nodes and the engine's `replacementOf` turns a site that holds one into an object literal, after every web shape has failed, so a web site does the same work as before (perf.mjs dev on 200 modules: 4.67 ms median per evaluation, in the range of master; the new branch is not reached). Units are rejected, not converted (no unit has one size in cells); colours are read at build time to hex by culori, and `color-mix()` or a relative colour by the evaluator of derived tokens; tokens are resolved per theme with the contrast check's `valueOf` and `together`, so a site carries its default values and what each named theme changes. Weighed: a theme table shipped once and looked up at run time (smaller sites, but the app would wire it and the module order would matter); per-site values need nothing. One engine fix came with it: the plugin instrumented the `ssr` environment of a build for evaluation, so `vite build --ssr` (a Bun app) shipped `__site` calls; now only the dev server's and the private build server's `ssr` are evaluation environments. The OpenTUI adapter (`attach`, `use`) hooks the renderable's `onMouseEvent`, so the user's own `onMouseOver` still runs (OpenTUI keeps one handler per event), sets the mouse pointer of `cursor` on over and `default` on out, and gives the caret to an editable's `cursorStyle`/`cursorColor`. Cost: the colour members use the web's `color` grammar; `bench/tui.ts` is 184,399 instantiations (tsc), 193,608 (tsgo), a new budget; the web budgets are unchanged. Tests in packages/tui: the plugin on fixtures (dev, SSR build, errors), the types, OpenTUI's test renderer under Bun (hover, press, out, theme, focus). Left: terminal HMR, text inheritance, per-side borders, `cv()` on terminal styles, the bomb.sh adapter.

## The @bomb.sh/tty adapter: `@cssints/tui/bomb` (cssints-kotl, 2026-10-10)

The second terminal adapter of the epic cssints-06ws. `@bomb.sh/tty` 0.9 (Clay in WASM) has no renderables: each frame is a list of ops and `term.render()` returns that frame's pointer events (`pointerenter`, `pointerleave`, `pointerclick`; no press event). So the adapter is two plain pieces on the neutral `resolve()`, and the core is unchanged: `openProps`/`textProps` map resolved props to the options of `open()` and `text()`, and `createTracker()` keeps `:hover` (enter to leave), `:active` (from `pointer.down` becoming true over the element to the release or a leave) and `:focus` (the id given to `ui.focus`) between frames. The events of a frame come after it is drawn, so `ui.render` draws it a second time when a state changed and a hover shows at once; weighed against showing it one frame late, which bomb.sh's own hover example accepts, but a press would then miss short clicks. bomb.sh has no setting for the mouse pointer or the caret shape, so the tracker writes OSC 22, DECSCUSR and OSC 12 itself, and `ui.reset()` undoes them. Found by the test: `output` is a view of the WASM memory that the next render reuses, so the first frame must be copied before the second render (it came out as garbage). What Clay cannot draw is left out at run time, since the build cannot tell which adapter a style goes to: `double` and `heavy` borders are single lines (one line set, `rounded` is a corner radius), margins, `flexShrink`, `flexBasis`, `flexWrap`, `-reverse`, `space-*`, `stretch`, `alignSelf`, `opacity`; `flexGrow` is `grow` on each axis without a size (Clay grows per axis). Cost: nothing in the engine or the types; `@bomb.sh/tty` is an optional peer. Tests: `node test/bomb.ts` renders the built fixtures at 30x8 and reads the ANSI output back as cells (border characters, colours, attributes, the OSC strings) through a pointer move, a press, a click, a theme switch, focus and the caret; `examples/bomb.ts` ran once in a pty (`script`) with SGR mouse input: hover, press, click and the theme key, then `q`. Left: scroll offsets (Clay's clip has none in the 0.9 ops), a key-driven focus helper, transitions as a style member.

## apps/sky-tui on `cssints/tui` (cssints-m0yj, 2026-10-10)

sky-tui was the app the TUI target (cssints-3ff7) aimed at; its styles were plain OpenTUI `style` objects, functions of a theme signal and of a row's state, with a hand-written `hoverable()` that called `setMousePointer`. Now `src/styles.ts` is written with `cssints/tui`: nine colour tokens through `createTokens` (dark by default), a `light` theme through `createGlobalTheme`, `css.hover()`, `css.focus()` and `css.cursor("pointer")`; the components put the styles on renderables with `use()` of `@cssints/tui/opentui`, and `t` and `--light` call `setTheme`. The selected row is the keyboard focus (`focusable` and `focus()` in an effect), so its accent border is a `:focus` style; this was chosen over a "selected" state, which `cssints/tui` does not have, and over remounting the row. The active tab is a second style and a second `<text>` under `<Show>`, since a renderable keeps the style it was attached with. The `tui` Vite environment is gone: since cssints-ybcm the plugin keeps the JSX of an SSR build, so the config is `build.ssr: "src/main.tsx"` with `ssr.noExternal: true` and `@opentui/core` external, and test/build.mjs's checks (one file, the externals, no inert JSX, one Solid) hold unchanged. Four bugs came up, each worked around in the app and written down: `use()` throws on a text node such as `<span>` (cssints-5vnf; `span(style)` resolves the props and follows the theme through a signal); a focused box draws OpenTUI's `focusedBorderColor` (#00AAFF), not the `:focus` border colour, which test/screens.mjs missed because it read `borderColor` off the renderable (cssints-pkpg; the test now reads the drawn cell, and `Row` sets `focusedBorderColor`); `cssints/dist/tui.mjs` drops the side-effect import of culori's colour modes under `"sideEffects": false`, so every terminal colour is a build error against the dist (cssints-649r; `import "culori" with { type: "cssints" }` in styles.ts); and the build's evaluation server ignores the app's `resolve.alias` (cssints-qnif; styles.ts imports only `cssints/tui`). `@cssints/tui` has no `dist/` in the repository, so the app aliases it to its source. Cost: dist/main.js is 169.8 kB (57.4 kB gzip), with the styles as object literals and the adapter bundled. Left: drop the four workarounds when the bugs are fixed.

## The four sky-tui bugs of the terminal target (cssints-649r, cssints-qnif, cssints-5vnf, cssints-pkpg, 2026-10-10)

sky-tui on `cssints/tui` (cssints-m0yj) found four bugs; each is fixed, and its workaround in the app is gone. `dist/tui.mjs` lost culori's colour modes because `tui.ts` imported `./color.ts` only for its side effect and the package says `"sideEffects": false` (cssints-649r). A `sideEffects` list was weighed and dropped, since the chunk names are hashed. Now `tui.ts` imports `parseColor` from `color.ts`: a used binding keeps the module and its `useMode()` loop. `test/tui-dist.mjs` runs `vp pack` into a temporary `node_modules/cssints` and builds a style module against that dist; every other test runs the source. The build's evaluation server ignored the app's `resolve.alias` (cssints-qnif). It now gets `resolve.alias` and the `conditions` and `externalConditions` of the app's `ssr` environment, which is where a dev server evaluates. It does not get `define`, other plugins or `noExternal` (sky-tui's `ssr.noExternal: true` would inline everything into the runner). `test/build-resolve.mjs` checks an alias and a custom export condition in dev and in a build. The OpenTUI adapter threw on a text node (`<span>`, `<a>`), because a text node is a `BaseRenderable` with no mouse events and no focus (cssints-5vnf). Now a text node gets the props and the theme, and no states. It emits no `destroyed`, so the adapter wraps its `destroyRecursively`, which `@opentui/solid` calls on a removed node. A focused box drew `focusedBorderColor` (#00AAFF), not the `:focus` border (cssints-pkpg). An Input had the same bug with `focusedBackgroundColor`. On every apply, the adapter now copies the current `borderColor`, `backgroundColor` and `textColor` into the `focused*` prop of the same colour, where the renderable has one. A box whose descendant has the focus thus draws its own border, which is CSS `:focus` and not `:focus-within`. `color` is now `textColor` on an editable or a select, where it was dropped. The render tests read the drawn cells. One question is still open: should `use()` follow a changing style, as sky-tui's active tab needs? A Solid ref runs once and the adapter knows no framework, so this needs a `restyle()` of its own (cssints-332g); the tab still swaps two elements. Cost: none in the bundle (sky-tui's `dist/main.js` is 170 kB, as before); `test/tui-dist.mjs` adds a `vp pack` (about 10 s of CPU) to the cssints tests. The tracked `dist/` of cssints has to be rebuilt on master before sky-tui builds again without the culori import.

## A system theme from the terminal's palette (cssints-q1j3, 2026-10-10)

The TUI epic (cssints-06ws) wanted Pi's system theme (earendil.com/posts/system-theme, Pi 1.0.4): a theme built at run time from the terminal's own colours instead of a palette the app ships. Research first: OpenTUI 0.5.17 already queries OSC 4/10/11 (`renderer.getPalette()`, 300 ms to give up on a terminal without OSC 4), turns on mode 2031 and re-queries on `CSI ? 997 n`, emitting `theme_mode` and `palette`, and it draws indexed colours (`RGBA.fromIndex`, `defaultForeground`); @bomb.sh/tty 0.9 has none of that (its input parser drops OSC replies, a colour is a packed RGBA number). So `@cssints/tui/system` holds the solver and a reply parser, and each adapter has a `followSystemTheme`: OpenTUI's feeds `getPalette` and its events, bomb.sh's writes the queries and takes the replies out of stdin's bytes before `input.scan()`. The API is `createSystemTheme(tokens, roles, options)` at run time, roles in the shape of the tokens (`{ hue: "blue", on: [t.color.bg, t.color.card], contrast: 3 }`); weighed and left: a `css.system()` token value in `createTokens` (build-time code for a run-time palette). The solver keeps a source colour that meets its rules, else bisects OKHSL lightness to the reversed WCAG ratio of the strictest rule at the source's hue and bell-scaled saturation, with the OKLCH chroma capped at the source's (Pi's Catppuccin Frappé bug); the WCAG maths is culori's, as in check.contrast, and no polynomial fit was copied from Pi. Fallbacks: the app's hues when only the background is reported, ANSI indices on OpenTUI and the static theme of the appearance on bomb.sh when nothing is; light or dark from the background, then the scheme report, then `COLORFGBG`, then dark. The theme table: sites now carry `vars` (the token of each colour prop, named without `--`, since a `--name` in a site's text counts as a token of the module and pulled in the web's derived-token runtime: found by test/tui.mjs), and `defineTheme(name, values, base)` is one shared run-time table over a static theme; static themes stay inline per site (no registration, no import order). sky-tui now starts on the system theme (`--light`, `--dark` and `t` keep the static ones). Tests: the solver on Gruvbox dark, Catppuccin Latte and Nord (every rule met, hue within 6°, chroma at most the source's), the replies as byte strings, the bomb.sh follower, OpenTUI's test renderer and sky-tui's screens on a fake terminal that answers OSC 4/10/11 and then turns light. Cost: culori's rgb/oklab/oklch/okhsl modes in the app (45 kB unminified of sky-tui's 227 kB bundle); no type budget moved (no change to the members' types). Left: the rebuilt `cssints/dist/tui.mjs` on master (until then a built app gets no `vars`, so the system theme leaves its colours static), and a check of real terminals (Ghostty, kitty, iTerm2, WezTerm) beyond the fake one.

## exclude, credits, npm publishing (cssints-ci7n, cssints-so8y, cssints-6tnn)

`cssints({ exclude })` (createFilter input: glob, RegExp or array; built once; the private build server gets it) leaves matching files alone in every environment, for a project that bundles a module mentioning `cssints` that is not a site; the attribute did not become the only marker, because a forgotten attribute would then be an `undefined` css in the browser instead of a located error; no `include`. The playground keeps loading plugin packages as text (the worker instruments them as project files). Credits: an audit of every package; a Credits section in each README, upstream notices where data or code is copied (fonts: Capsize's MIT text; css-grammar: THIRD_PARTY_NOTICES.md for mdn-data and BCD under CC0 and @webref/css under MIT; sky: NOTICE.md), one Credits table in the root README, a docs page and a footer link; open: the license of the Mise en Mode standard, the Mu fork's copyright line, the reset sources. npm: the 22 packages are publishable; npm keeps `workspace:*` and ships `src` and the `development` condition, and Changesets 3 calls npm for a bun workspace, so `scripts/stage.mjs` writes `packages/<name>/.publish` (publishConfig over the manifest, `workspace:` to `^version`, dist, README, LICENSE, notices) and `changeset publish --tag next` sends it (`publishConfig.directory`); fixed versioning (20 packages peer cssints, and trusted publishing wants every package published within 2 days of its configuration); `bun run release:check` checks all 22 tarballs and `--install` installs them together (it found three blockers in @cssints/mcp). CI: `release.yml` (changesets action, OIDC, npm >= 11.5.1); private repo, no provenance. Left: the first release from the laptop and the 22 trusted publishers (RELEASING.md).

## The devtools panel docks to any side (cssints-651s)

Four buttons in the panel header dock it right (default), left, top or bottom; a strip on its inner edge resizes it (at least 200 px, an 80 px strip of the page always left, capped by `min(Npx, 100vw|100vh)` in CSS); the dock and both sizes persist in `localStorage["cssints-devtools:dock"]`. The page is not pushed aside: the panel covers its side, and picking beside it, the highlight and the fab work in every dock, in dev and in the `"build"` overlay. Floating (drag-to-move) and a shortcut were left out. +3.5 kB in `dist/overlay.js`. `test/browsers.mjs` checks each dock, a pick beside the panel, a drag and a reload in Chrome, Firefox and WebKit.

## The docs site moves to cssints.dev (2026-10-10)

The user bought cssints.dev on Cloudflare (same account). `alchemy.run.ts` now has `domain: { name: "cssints.dev", redirects: ["cssints.accio.blue"] }`: the site is served at https://cssints.dev, and the old address answers with a 301 that keeps the path and the query (a redirect rule in the old zone, before the Worker). Deployed from the laptop; every reference to the old address (README, AGENTS.md, the package homepages, the release check, the workflow) points at the new one. The CI token needs zone permissions for cssints.dev too (apps/docs/README.md).

## A renderable follows a changing style: attach again, use() with an accessor (cssints-332g, 2026-10-10)

sky-tui (cssints-m0yj) found that an OpenTUI renderable kept the style it was attached with: its active tab swapped two `<text>` elements with `<Show>`. Now `attach(r, style)` on a renderable it has attached swaps the style (a WeakMap from the renderable to its restyle): the states, the theme listener and the hooks stay, a prop only the old style set goes back to the value saved before the first style (OpenTUI's default or the element's own prop), the `focused*` colours follow, and under the mouse the pointer turns to the new `cursor` or `default`. `use()` takes an accessor, `use(() => (props.active ? s.tabActive : s.tab))`, read each time the ref runs. The adapter imports no framework: Solid 1.9's universal `spread` calls the ref in a `createRenderEffect`, so the signals the accessor reads run it again; React calls the new ref of each render, which used to stack hooks and now restyles. A separate `restyle()` export, a handle returned by `attach`, and a framework effect passed to `use()` were weighed: attaching again needs no new name and fixes React too. bomb.sh's tracker needs nothing: it takes the style on each `open()` of a frame. The second check of this bean: a `<span>` styled through `use()` follows the system theme rebuilt under the same name (`defineTheme` of the theme in use calls every `onTheme` listener, text nodes included); render.ts and sky-tui's screens.mjs (the title and an author name, from Gruvbox and then Latte) pass without a change to the runtime. sky-tui's "Workarounds" section is gone.

## Docs landing page (cssints-idcq)

`/` is a landing page and the README overview is `/overview`. The page is one HTML string made at build time (`plugin/landing.ts`), prerendered into the document of `/` and swapped in by the app like the other pages (a lazy chunk of 2.4 kB gzip; the entry unchanged), styled with global rules on the existing tokens. The showcase is real output: `src/landing/button.ts` goes through the cssints plugin on a Vite server of its own at build time, and its module, its sheet and a real build error (a misspelt colour) are highlighted with the site's Shiki; `test/build.mjs` compares the document's panels with a fresh compile. HTML plus global rules was chosen over a Solid component so the prerendered copy and the app match with no flash. The install line says `cssints@next` (the first release goes out on the next tag). The logo palette the agent computed (`hue.accent` 303, neutrals tinted at 303, all text pairs over 5:1) waits for the palette work of cssints-et4y. Known: the dev server under `DOCS_BASE` 404s on `virtual:cssints/devtools` (older than this work).

## @cssints/rybitten and the docs palettes; the logo palette is the default (cssints-et4y)

`@cssints/rybitten` (rybitten 1.3.0, MIT, meodai / David Aerne) gives `color`, `wheel`, `shades` and `overrides` over RYBitten's historical cubes as DTCG hex data at build time, no runtime. The docs site's colours and modes point at a token group `pal`; a palette is a theme of `pal` on `:where([data-palette])` (`:where()` because a theme re-declares the aliases it sets and would beat the mode rules by order), and a cube also gets one theme per step of a 12-step RYB hue wheel (the continuous slider is gone: a runtime hue needs a theme per step). The picker has three cubes (Itten, Munsell, Albers) and the Radix, Flexoki, Open Props and Reasonable Colors sets; then the coordinator added the logo palette `cssints` and made it the default: neutrals tinted with the logo's purple (hue 303), the accent the TypeScript blue #3178C6 on light paper and #5b9be0 in the dark modes, text steps found by contrast (1722 pairs over every palette, hue and mode hold their floors; the logo palette's tightest is accentStrong on accentSoft, 4.60). Engine gaps found and worked around: loops that alternate `createGlobalTheme` sites overwrite each other's themes (`__at` resets the counter per site change), the build's private server ignores the project's vite config (packages without a dist are imported by path), a theme's re-declared aliases beat mode rules by order.

The old address went away (2026-10-10): the CI token got 403 on the zones' `http_request_dynamic_redirect` rulesets even with "Single Redirect: Edit" (a temporary cf-check workflow showed DNS and Workers routes at 200 and the rulesets at 403), so the user chose to drop cssints.accio.blue; `alchemy.run.ts` has `domain: "cssints.dev"` only, deployed from the laptop, and the CI token needs no rule permissions.

## Detach the devtools panel into its own window (cssints-tko6)

The ⧉ button opens a same-origin `window.open` pop-up and mounts the same Solid panel into its body with `Portal` (the overlay sheet in a `<style>` there); picking, the highlight and the 600 ms re-inspect stay in the page, so the window follows the picked element live, and its own buttons, Esc and the arrows work. Closing the window, ⧉ again or a dock button re-docks; the choice is kept as `detached` in the dock record, and the next open (a click or the shortcut: a pop-up needs a gesture) opens the window again; a blocked pop-up is a message in the docked panel. Not chosen: a message channel (a second state to sync) and Document Picture-in-Picture (Chromium only, needs the pop-up as fallback). Found: `moveTo` saved the dock before Solid 2 applied the write. +2.8 kB in dist/overlay.js; tested in Chrome, Firefox and WebKit through the popup page event.

## First release: 0.1.0 on npm (2026-10-11)

The user published all 23 packages from the laptop (`bun run release`, 2FA): cssints and 22 `@cssints/*` at 0.1.0, tags pushed. npm sets `latest` on a package's first publish whatever `--tag` says, so `latest` and `next` are both 0.1.0; each package also has npm's `0.0.0-stage` placeholder from staged publishing. A fresh `npm install cssints@next @cssints/fluid@next @cssints/devtools@next` resolves `workspace:` to `^0.1.0` and ships only dist, docs, skills, README and LICENSE; `cssints/vite` loads. The registry's anonymous metadata lagged a minute or two behind for the scoped packages. Left: the trusted publishers (`scripts/trust.sh`, one 2FA prompt each) right before the first CI release, then "disallow tokens" per package.

## Devtools: ↑ and the arrows walk from the element the panel shows (cssints-9e1y)

In the detached window ↑ did nothing. Not the pop-up's document: the walk started from `selected()`, and after opening (or ⧉) picking is on with nothing selected, so the panel shows the hovered element while the pointer is in the other window; the docked panel had the same gap, hidden by a click in the page first. One `go(step)` now starts from `target()` (hovered while picking, else selected), selects the result and ends picking; the ↑ button and the keys share it. In the page the arrows still pass while picking (the page scrolls). The browsers test walks the tree in the window in Chrome, Firefox and WebKit and fails on the old source.

## A live terminal on the docs site: sky on bomb.sh in ghostty-web (cssints-ey13, 2026-10-11)

The TUI section showed no running app. `/tui` (a lazy route, as `/playground`) now runs sky's feed and thread on `@bomb.sh/tty` with apps/sky-tui's `styles.ts` and `system.ts`, sky's `api.ts` and models and sky-tui's new renderer-free `model.ts` (the thread rows, the embed text), in ghostty-web 0.4 (Ghostty's VT emulator compiled to WASM, an xterm.js-like API). The screen (`src/tui/sky.ts`) does no I/O: the page (`src/tui/host.ts`) is the terminal's other end. What the browser lacked, in `plugin/tui.ts`: bomb.sh's `esm/wasm.js` unpacks its WASM with `node:zlib`'s `brotliDecompressSync`; the plugin runs that unpacking at build time and serves the bytes as a `.wasm` asset (no brotli decoder in the page; fflate has none). ghostty-web inlines its WASM as a 560 kB data URL; the plugin points it at the package's own `.wasm` file. sky's `api.ts` gets `@atcute/client` with a fetch handler that answers from `apps/sky/test/fixtures` (`src/tui/fixtures.ts`): no request. Four findings. (1) **Engine gap:** `cssints/tui`'s `createTokens` declares its tokens in the process-global registry as the web one does, so sky-tui's `--color-bg` clashed with the site's (`already declared with another @property`); `plugin/tui-styles.ts` builds `styles.ts` in a child process into a module of prop objects. The fix belongs in the engine (tui tokens out of the sheet's `@property` table). (2) **A loop in `followSystemTheme` of bomb.sh:** on a mode 2031 notification it asked `QUERY` again, scheme report included; the reply to `CSI ? 996 n` is the same `CSI ? 997 ; n n` as a notification, so a terminal that answers it looped forever. It now asks `COLOURS` (the colour queries only). (3) ghostty-web 0.4 has no mouse reporting and sends a plain tab for shift-tab: the host encodes SGR reports (modes 1003/1006) from the canvas events, sends `CSI Z`, and sets the canvas cursor from OSC 22. (4) Clay lays out what a horizontal clip holds at any width, so text in a clipped box does not wrap, and a `grow` row takes the width of its longest word: rows are `percent(1)`, only the one-line headers clip. The palette: the host reads the site's colour tokens from `<html>` (bg, text, accent, link, text-low, error; the slots the site has no colour for keep VS Code's terminal colours), answers OSC 10/11/4 and `CSI ? 996 n` from them, and on a change of `<html>`'s classes and data attributes (the settings) or of the system scheme sends `CSI ? 997 ; 1|2 n`; the app asks again and re-solves. Answering from ghostty-web's own theme was weighed: its theme cannot change after `open()` in 0.4, and it has no mode 2031. Cost: nothing on other pages (test/build.mjs checks the entry); the lazy chunk is 299 kB (82 kB gzip), plus ghostty's WASM 423 kB (126 kB gzip) and bomb.sh's 117 kB (39 kB gzip). `node test/tui.mjs` drives it in Chrome. OpenTUI is out: native Zig over `bun:ffi`.

## Docs landing on cssints classes, full-bleed hero with a shader (cssints-atew)

The landing was an html string styled by ~50 `global()` rules under `.landing`; now src/landing/page.ts is a cssints module: `css.cn` classes and `landing(data)` returning the html. `ssrLoadModule` on the private server did not work (the plugin's ssr environment only evaluates sites, so `cn()` stayed a node and printed `[object Object]`); plugin/landing.ts takes the client environment's `transformRequest` of page.ts (no imports left) and imports it from a data URL for the prerender, and `virtual:docs/landing` calls the same `landing(data)`, so the sheet has the classes and the app renders the prerendered string (class hashes come from content; browser.mjs compares the two). The hero spans the full width under the header, content in a 1120 px column. Behind it a `shaders` 4.0.4 `MeshGradient` (`shaders/js`, MIT, lazy; skipped without WebGPU or under reduced motion, the radial gradient stays below), stops from bg to accentSoft, so text keeps 4.5:1 (contrast.mjs, worst 4.81). Chrome ignores `mask-image` on the WebGPU canvas: the mask is on a wrapper. The lazy chunk is 2.56 MB (705 kB gzip): the package's one `std` chunk does not tree-shake even through `shaders/core`; the entry grew 162 bytes.

The hero shader was removed at the user's request (2026-10-11): `shaders`, src/landing/shader.ts and its tests are gone; the hero keeps its radial glow, full width.

## Terminal tokens out of the sheet's tables (cssints-0s1z, 2026-10-11)

Found by the docs' `/tui` page (cssints-ey13): `cssints/tui` re-exported the web `createTokens` and `createGlobalTheme`, so a terminal token went into the process-global `@property` table, `defs` and `themed`. Importing apps/sky-tui's `styles.ts` into apps/docs failed with `--color-bg is already declared with another @property, in src/theme.ts`, and the docs built `styles.ts` in a child process (`plugin/tui-styles.ts`) to get around it. The sharing was wrong beyond the clash: a web theme `.dark` would have reached a terminal site's `themes`, and a module that ships a terminal token set (`var(--color-bg)` strings) would have pulled the web token's `@property` rule and themes into its sheet. Now `cssints/tui` runs the same two functions with `registry.properties`, `defs` and `themed` swapped for tables of its own (`registry.terminal`; `forget` clears its themes on an edit), the terminal members resolve colours and themes from those tables, and the text of a terminal token set writes `--` as `-\u002d` (the same string at run time, which the system theme reads), so `entries.ts` finds no web token in it. Weighed: a flag on the module or on each site (more plumbing through `macro.ts` and `entries.ts`), or prefixed internal names (the run-time `var(--name)` strings and `vars` would change). Two terminal modules with one token name and two values stay an error, as on the web: one name is one token in a terminal too. Test: packages/tui test/tui.mjs (a web module with the same names first, no CSS from the terminal modules, the web `@property` and `.dark` intact, the terminal clash). The docs import sky-tui's `styles.ts` directly; `plugin/tui-styles.ts` is gone. Cost: one `sets.get` per token-set site, nothing per declaration. Left: a terminal derived token (`color-mix()` over a token) still registers the browser runtime of derived tokens for its module, which imports an empty module unless the targets need it.

## Two leftovers of terminal tokens (cssints-v872, cssints-ti8v, 2026-10-11)

Left by cssints-0s1z. (1) A token set of one `createTokens` given to the other's `createGlobalTheme` (web tokens to `cssints/tui`'s, or terminal tokens to the web one) crashed with `Cannot read properties of undefined (reading 'kind')`, or, when the other tables held a token of the same name, themed that token without a word: `theme()` looked the set's tokens up in whichever `defs` was active. It now compares the set's `terminal` flag with the active tables and fails at the call with a `MacroError` that names the `createGlobalTheme` to use (`these are web tokens of "cssints": theme them with the createGlobalTheme of "cssints", or make them with the createTokens of "cssints/tui"`, and the other way round). (2) A terminal derived token (`color-mix()` over a token) went through `standIn`, which registered the browser runtime of derived tokens for its module (an `import "virtual:cssints/runtime/derived"`) and could warn about older browsers. `standIn` now returns at once when the active tables are the terminal ones: no runtime, no warning; the terminal resolves the value itself (`#303140` for sky's hover). Both checks are one comparison, `registry.defs === registry.terminal?.defs`, the same state `inTerminal` of tui.ts sets; a flag passed down from tui.ts was weighed and is more plumbing for the same answer. Test: packages/tui test/tui.mjs (fixtures bad-web-set.ts and bad-tui-set.ts: message, file and line; theme.ts and card.ts import no derived runtime). Cost: one comparison per theme call and per derived token, nothing per declaration or site.

## Export groups by Baseline and by spec (cssints-n7z3, 2026-10-11)

Asked by the user: `cssints/widely-available`-style and `cssints/mediaqueries-4`-style groups that export a subset of the members and refuse a value outside it, in the types and in the build. web-features (3.42) has three Baseline states and a separate `discouraged` flag, no "fallback" status; @webref/css 8 keeps only the latest level of a series, so per-level groups use the 6.x line (`webref-specs`). 96 subpaths: `widely-available`, `newly-available`, `not-discouraged`, `limited-availability` (= `cssints`) and 92 spec groups, one `"./*"` export, generated by `bun run groups` into `src/groups/<id>.ts` and `src/groups-data.ts`. A level includes the earlier levels of its series and bans what only later levels define. The types read the value after the grammar passes (a substring test, then the banned words), so the recognizer and the existing budgets are untouched; the build wraps `css` in a proxy per group (`group.ts`), the plugin rewrites `cssints/<id>` to `__group(id)`. Rejected: a group parameter through `css.ts` or a grammar table per group (both cost every program). Cost: nothing without a group; +2.9% on a 105-call file with one; `dist/` +414 KB (~+100 KB gzip). `cursor` keywords take the status of `cursor` (web-features marks them limited for iOS). Left: JSDoc on group members, Baseline-year groups, an MCP tool.

## cx folded into cn (cssints-4e9f, 2026-10-11)

Asked by the user: hide `cx()` inside `cn()`, as `_cv` went into `cv()`. `cx(p(4), p(2))` kept both classes and left the order to the sheet, unseen at build time. Now `cn(...)` splits its arguments: those that name a local of the surrounding function or block (the set the hoisted site keeps in the dead zone), string literals and calls of non-`css.*` functions are runtime; the rest merges as before. A mixed call becomes `__cx(drops, "static classes", ...runtime parts)`; the `css.*` calls inside runtime parts are still build-time classes. `drops` (per class, what it replaces while active) is computed after the module's sites ran, by source position, with `cv()`'s rules (same property under the same conditions, or a shorthand over it; overlap without containment is an error). Opaque strings (`props.class`) are only appended; a style held in a variable inside a runtime part is opaque too. `cx` is no longer exported: importing it from `cssints` or a group subpath is a build error with the migration text; the SVG property is `css.cx(...)`. Rejected: deciding at evaluation by catching the `ReferenceError` per argument (the client edits need the split before the run). Cost: runtime.ts 470 → 595 B minified (332 → 372 gzip); types: two `cn` overloads, nothing measurable. Found on the way: bench `users.ts` was already 4.4% over its budget on master (within the 1.1× tolerance), not from this change.

## 0.2.0 on npm through CI (2026-10-11)

The first CI release: the user added the trusted publisher to all 23 packages (`scripts/trust.sh`, after a fresh `npm login`: the 0.1.0 session had expired, `npm trust` answered E401) and the script dropped the `next` tags; "Allow GitHub Actions to create and approve pull requests" was turned on through `gh api` (the first run had failed on it). Merging "Version Packages" (#1) published 0.2.0 to `latest` by OIDC, no token; tags pushed. `npm install cssints` now gives 0.2.0 (cx folded into cn, the export groups). The registry's anonymous metadata again lagged a couple of minutes behind the publish.

## Export groups with downstream browsers and Baseline years (cssints-n12x, 2026-10-11)

The user's "fallback" was browserslist-config-baseline's `/with-downstream`, plus its years. Added `cssints/widely-available/with-downstream`, `cssints/newly-available/with-downstream`, `cssints/baseline-2015` … `baseline-2026` and `baseline-YYYY/with-downstream`: 26 groups, 122 subpaths in all, under the same `"./*"` export. A year group is cumulative (`baseline_low_date` in the year or earlier). A downstream group needs the Baseline group and BCD support (the support warnings' `lackingOf`) in Opera, Opera Mobile, Samsung Internet and WebView at the minimum versions of baseline-browser-mapping 2.11.28 (pinned); UC and QQ, absent from BCD, are checked as Chrome at the Blink version the mapping gives (123 and 121), so `newly-available/with-downstream` has 533 members (563 without them). Size: a downstream group re-exports the members it shares with its Baseline group, and an identical Baseline group is that group (`baseline-2026` = `newly-available` today): tarball 303 → 384 kB, data module 320 KB (+7.6 KB gzip); type budgets unchanged. Cost: the editor's message for a shared member names the Baseline group (the build names the imported one). Left: deriving the property name from the member name in the declarations (~25% of their gzip size).

## The changelog (2026-10-11)

One root CHANGELOG.md for the 23 packages (one version), also the docs page /changelog (a file of plugin/markdown.ts, group Project). The per-package CHANGELOG.md files of Changesets stay (mostly "Updated dependencies"). `version-packages` runs scripts/changelog.mjs: it reads the changesets' summaries, runs `changeset version` (which deletes them), then puts `## <version> (<date>)` with minor and patch lists at the top. A breaking change gets its migration by hand in the "Version Packages" pull request. 0.1.0 and 0.2.0 (the `cx` → `cn` migration) were written by hand.

## @cssints/reset in Baseline variants (cssints-l5z5, 2026-10-11)

Asked by the user: Baseline variants of the reset, as cssints has export groups. `cssints/plugin` has `inGroup(group, property, value)`: the scan of `cssints/<group>` (`hit` in group.ts over groups-data); a property cssints has no member for (custom, vendor-prefixed) is in every group, an unknown group throws at the call. The reset's rules are data (`make.ts`); `make(group)` keeps the declarations `inGroup` accepts and drops a rule left empty. `@cssints/reset/<id>`: a `./*` pattern export over 29 generated modules (`bun run variants`): `limited-availability`, `widely-available`, `newly-available`, `baseline-2015` … `2026`, each with `/with-downstream`; `not-discouraged` would equal the full reset (a test keeps that true). The README table of what each drops is written by the test. All variants share the scope name `reset` (the hash ignores the closure, as for `icons()`). Selectors are not checked: the group data has no `:where()`, pseudo-elements, attribute selectors or combinators, so `baseline-2015` … `2020` keep `:where()` rules that were not Baseline yet. Left: selector features in the group data.

## sky renamed csssky (2026-10-11)

Asked by the user: apps/sky is apps/csssky (package `csssky`), apps/sky-tui is apps/csssky-tui (`csssky-tui`); paths, relative imports, the Changesets ignore list, the typecheck filter, .prettierignore, the lint override and the prose of AGENTS.md, README, API.md and the app READMEs follow; code identifiers (`sky`, `startSky`, `APP=csssky` in bench/lsp.mjs) and history (wayfinder, docs/research, beans) keep the old name.

## Playground: reset, csssky by default, an example per docs page (cssints-1fq0, 2026-10-11)

Asked by the user. The preview applies @cssints/reset when the project does not call `reset()` itself: the worker compiles `reset()` once and the frame puts it in a layer below the sheet, with a switch shown only then (a note would not show the difference; adding `reset()` to every compile would put in the CSS tab what the code does not say). The playground opens a slice of csssky (apps/docs/examples/csssky: tokens and themes, shell, feed, post card, six posts from the recorded fixtures; the Solid parts as plain functions, icons as characters since @cssints/icons reads files). 34 docs pages have a project in apps/docs/examples/<slug>/ linked by "Open in playground" (`#example=<slug>`, lazy chunks; the entry chunk unchanged); 24 are skipped with a reason in test/playground.mjs, which compiles all 266 cases in the worker and the Node plugin with no difference. Found: the registry kept a token's `@property` after its file was gone, so a second project failed with "already declared"; the playground clears tokens per compile (a dev server renaming a file would have the same stale state: the engine is unchanged). A helper module with parameters cannot be a playground file (every file is evaluated). Left: type-checking the examples in the test.

## A renamed or deleted token file frees its names (cssints-yrxy, 2026-10-11)

Found after the playground's workaround (cssints-1fq0) and reproduced on the dev server: a.ts declares `css.token.color("#ff0000", "brand")`; renamed to b.ts with `#0000ff`, b.ts failed "--brand is already declared with another @property, in a.ts". `forget(file)` dropped a file's kernels, themes and checks but not its `registry.properties`/`defs`, and `hotUpdate` on a delete only invalidated the dependents. Now `forget` drops the file's properties and defs (web and terminal), and `hotUpdate` on `delete` forgets the file and drops it from the sheet. `drop` does not forget unconditionally (it runs for every module without the import: O(modules × registry)). The playground's per-compile clear is gone. test/dev-token-rename.mjs: an edit, a rename with a new value, a delete then a declaration elsewhere, two live files on one name (still an error). Left: `build --watch` has no delete event (a deleted file is simply not in the next build).

## Docs pages show the rendered result of their example (cssints-y9w0, 2026-10-11)

Asked by the user. Under "Open in playground" each example page has a Result panel made at build time: plugin/examples.ts (a worker: the engine's registry is process-global) runs every project of apps/docs/examples/ through the Node plugin on one private server, runs the modules in Node and renders the default export with plugin/h.ts, a string `h` sharing src/playground/hyper.ts (`attrs`, `main`) with the preview's `h`, so the two cannot drift. The html, the sheet and the reset (as in the preview) are a `<iframe sandbox="allow-scripts" srcdoc>` in the prerendered page and its chunk, readable without JS; the frame's one script asks the page for light/dim/dark (the answer code is inlined per page chunk: a shared module put every page chunk in the entry's preload map, +1.5 KB). Cost: entry unchanged (58,943 bytes), page html 4.68 → 4.80 MB (+2.5%; frames 1.6–4.3 KB, tokens 35 KB). Limits: fixed 18rem height (scrolls, resizable; sizing to content needs a script reporting height), `prefers-color-scheme` queries follow the system not the site's mode, the frame stays white as the playground's.

## The reset everywhere; examples in the site's theme, with a Code tab (cssints-isry, 2026-10-11)

Asked by the user. The code is the one source of the reset: every example entry, the README setup and apps/demo, csssky and docs call `reset()`; the preview's and the Result frames' implicit reset layer and its checkbox are gone (a project without the call has none, as a real app). Screenshots before/after: csssky differs only by `text-wrap` and controls inheriting line height and size (a probe undoing just those matched 31 of 32), the demo loses body/heading margins and no longer overflows at 390 px, docs text gets line height 1.5; CSS +0.3–0.45 kB per app. packages/reset/dist is tracked (the apps resolve it). The Result frames and the playground preview take the site's canvas (computed `--color-bg`, `--color-text`, the body font, the colour scheme, the mode), posted by the page's chunk on request and on any `<html>` attribute change, read by a rule of the lowest layer (an inline style would beat the project's layers); before the first message `Canvas`/`CanvasText`. 14 examples set a background or a colour alone and now set both or neither; test/frames.mjs renders the 34 frames in light/dark and two palettes and fails below 3:1 (596 texts). Each panel has Result and Code tabs: the project's files highlighted by Shiki at build time, radio inputs, no script (switcher up to six files). Cost: entry unchanged; site CSS 72.2 → 75.1 kB; page html 1.52 → 2.12 MB (gzip 222 → 290 kB).

## The devtools OpenCode box: always shown, pinned, with the link state (cssints-oceg, 2026-10-12)

Asked by the user. Before, the box existed only with a picked element, scrolled inside the panel, and said nothing about a missing service until a send failed. Now it shows whenever `opencode` is on. It is pinned at the bottom of a left or right dock, and at the right edge (a 20 rem column) of a top or bottom dock; the detached window takes the row layout when wider than tall (read on the 600 ms timer). The inspection scrolls beside it. A title row shows `OpenCode` and the state (connected, not connected, checking); one status line says how to connect (start OpenCode or `opencode serve --service`; the dev server finds the service; sessions open in the repo folder; `@opencode/client` in the app's devDependencies) or reads `connected to <url> · session · <id> · <state>`. With nothing picked the prompt is the instruction and `Page: <url>` (`pagePrompt`). State comes from a probe pair on the HMR channel, `cssints:devtools:link` / `linked`: the server runs `connect()` (client import, `Service.discover`) and creates no session; the page probes when the panel opens, on focus and after an unavailable send, so OpenCode started later shows without a reload. Polling was rejected (machinery alive on a page nobody looks at). Each send still opens a new session; "connected" means the service, the session shown is the last one started. Found on the way: `sheet.mjs` expected the demo's exact layer list and failed after cssints-isry (the demo calls `reset()`, so the sheet declares `reset` first): the test now expects it. `packages/devtools/test/build.mjs` was broken by `opencode: true` in the apps' configs and was repaired.

## /cssints-devtools attaches an OpenCode session to a dev server (cssints-no1z, 2026-10-12)

Asked by the user: not a field in the panel but an OpenCode command that attaches a session to a devtools. Before, the devtools OpenCode box started a new session per prompt. Now the command `/cssints-devtools` is a V2 plugin command whose executor receives the id of the session it runs in (a markdown command cannot know it). No network route on the dev server (the ask channel is HMR so Vite's token protects it). The rendezvous is files in `<git root>/node_modules/.cache/cssints-devtools/`: `<id>.json` (`root`, `pid`, `url`) from the dev server, `<id>.session.json` from the command; id = the Vite root relative to the git root, `/` as `-`. The code both sides share is `cssints/devtools-link` (a new export of cssints: it cannot import the optional devtools package). With a session attached the box prompts it and creates none; with none, a prompt starts a new one as before; a gone session reports `failed` and tells to run the command again. `/cssints-devtools` attaches to the one live server, lists several and attaches none, `<id or part>` picks, `off [id]` detaches; stale pids are ignored and removed. Verified on the real OpenCode 2.0.27 (the command listed, the right sessionID, prompts over HMR land in that session, off, a gone session, `kill -9` and SIGTERM). Corrected on the way: OpenCode 2.0.27 does not load `plugins: ["@cssints/devtools/opencode"]` (a package subpath), a `.js` path, or a folder without a root `index.js`; it loads a file of `.opencode/plugins/` that re-exports it, which is what this repo and the README use (`.opencode/plugins/cssints-devtools.ts`); `opencode run "/x"` sends the text to the model and does not run commands (the command runs through `POST /api/session/{id}/command`); `resume: false` keeps a synthetic notice out of the transcript, so notices are admitted with resume and the model acknowledges them (one short turn). Weighed and dropped: a route on the dev server, a markdown command, a field in the panel, the `@opencode/plugin` dependency (500 lines of bun.lock; local types instead). Cost: one `plainCode` entry for two files, one export, about 2 kB of dist. Left: the package-name form (`plugins: ["@cssints/devtools"]`) is untested until a publish; a reused pid can keep a stale file alive until the dev server restarts.

## The devtools prompt says the page, the app, the display and what the element is (cssints-5mwm, 2026-10-12)

The coordinator got two prompts from the devtools panel in an attached session and had to guess the page from the element's text. With an element picked the prompt had no page (`pagePrompt` added the URL only when nothing was picked), no app (paths are relative to the Vite root, so `src/landing/page.ts` is ambiguous in a monorepo of three apps), no display state, and only tag, DOM path, text and classes of the element. Both prompts now have a header after the Instruction: `Page:` (path, query and hash), `Title:`, and a `Display:` block (viewport, devicePixelRatio when not 1, the `class` and `data-*` of `<html>`, the colour-scheme and reduced-motion queries, and for an element its box and hovered/focused/disabled state). An element also gets `id`, `role`, `aria-label`, `href`, `src`, `alt`, `type`, `name`, `placeholder`, `title` and the `data-*` of itself and its three nearest ancestors, never a `value` (a test checks it). The dev server, which knows the root, the git root and its address, adds `App: apps/docs (http://localhost:5173/); file paths below are relative to it` in `ask()`, where every prompt passes. The plain `slice(0, 16000)` cut stays: the App line, Instruction and header come first, and the instruction is capped at 4000 characters. The origin is not in `Page:` (the App line has it). A typical prompt grew by about 350 characters (581 to 931 for `p#p`). Left: the inline styles of `<html>` are not copied, only `class` and `data-*`.

## The Install page: the README's example is the example (2026-10-12)

Asked through the devtools panel itself. The Install page had a Result panel at its top (the project of examples/install) and the same code again in its text, a Frameworks block. Now the page has no panel at its top, and the README's example block, with its hovers kept, is wrapped as an example of its code and the "Open in playground" link, no result frame (`.example.code-only`, markdown.ts matches the block by the project's source). The project stays in the playground's picker and the README equality test. Tests: build.mjs checks one example on the page, the link and no frame; the example frame tests (frames.mjs, browser.mjs) use basic-usage instead of install. The landing's logo has a square top-left corner (four longhands, `src/landing/page.ts`). Found on the way: two quick edits of `plugin/markdown.ts` start two overlapping restarts of the Vite dev server and it dies with ERR_SERVER_ALREADY_LISTEN (Vite's race, not ours); and playground.mjs times out ("evaluating … took more than 30 seconds", then a second, consequent difference) when the machine's load is above 30, which a rerun alone clears.

## Readable class names in dev (cssints-12tp, 2026-10-12)

Asked by the user: classes with the names of components in dev, so an element is easier to find. With `devtools` on in the dev server, the plugin appends one readable class, `cs-<owner>[-<label>]`, to the class string of each `cn(...)` and `cv({...})` site. The owner is the nearest PascalCase function or class, else the file name (`index.ts` takes its folder, `[id].tsx` becomes `id`, an anonymous default export `cs-anon`); the label is what the call is assigned to (a variable, property, class member, a returning helper, a non-class JSX attribute), dropped when equal to the owner. `const logo = cn(...)` in `Landing` gives `cs-Landing-logo`; `<div class={cn(...)}>` in `Button` gives `cs-Button`. Ancestors are collected on the existing `findSites` walk (a push/pop stack only when names are on). The token is text added at `writeSite` and never enters the sites map, hashes, `drops`, sheet or table: in `cn` it is inside the string, in `cv` at the end of `base`, in `__cx` in the static head. A build, a dev server without devtools and the `ssr` environment (it holds calls, not class strings) are byte-identical (a test cuts the names out and compares). The panel shows the name first in its bar and hover tag; the prompt's `Classes:` line already lists it. The prefix `cs-` keeps clear of the app's classes; no ordinal for same-named calls (it would change under unrelated edits). CPU time of `instrument()` per module: 0.2406 ms before, 0.2402 ms names off, 0.2423 ms on; the Quint model is unchanged. Left: a bare `css.p(4)` gets no name; two calls in one place share one.

## Docs: twoslash popups no longer leave a blank scroll (2026-10-12)

Asked through the panel on the Install page ("too much empty space at the bottom"). A code block's invisible twoslash popups were `position: absolute` inside the `<pre>` and counted in its scrollable area: the Install example (capped at 18rem) scrolled 771 px for 421 px of code, and ordinary blocks had a scroll height of 795 for 151. hovers.ts already makes a popup `fixed` on hover; the rule in src/prose.ts now makes it fixed from the start (it leaves the scrollable area, and the hover still places it beside its token). The example's scroll height is now 460 for 288, the others equal their client height.

## The reset drops the border of buttons (cssints-rw4e, 2026-10-12)

Asked by the user, from the devtools panel on /overview: the example's buttons looked as if they had shadows. The base made controls inherit font and colour but left the UA border of a button, its bevel. The base now has `:where(button, input[type="button"], input[type="submit"], input[type="reset"]) { border: 0 }` in layer `reset`, so any style of the app beats it. Text fields, text areas and selects keep their borders. Only the border changed; the UA background and padding stay (Tailwind's preflight drops the background, normalize.css does not; a button with only a colour is a flat grey chip). All 29 Baseline variants keep the rule (`border` is in every group). Screenshots before/after: csssky and the demo are unchanged (their buttons set their own border); docs frames with unstyled buttons (overview, layout, runtime-cn-cv, reset) lose the bevel and 2 px in each dimension. All tests stay green, no app style changed. Left: a button with no style of its own has no edge besides its grey fill; an app that wants more sets its own border or background.

## Code blocks through oxfmt, a Format button in the playground (cssints-6vah, 2026-10-12)

The user asked that every code block go through oxfmt and that the playground get a Format button. oxfmt (0.70, through `vp fmt`) formats the embedded code of markdown (`ts`, `tsx`, `css`, `json` fences, `ts skip` too; `bash` and `text` are left alone, and a block that does not parse stays as written), so there is no site-build formatter and no `fmt:docs` script. `vp fmt --check` already covered the markdown files, so `vp fmt` ran on README.md, docs/API.md, AGENTS.md, docs/research/\* and docs/wayfinder.md, and the ignore of the `install` example went. The tab style of API.md is gone, and the check now keeps blocks from drifting. No `// error` line moved, docs.mjs still checks 38 blocks, the site still has 1244 hovers. Blocks that do not parse (fragments with `{ ... }` in the skills and research) stay as written. The cost: whole files are formatted, so markdown tables are padded: `list_plugins` of @cssints/mcp read the plugin table with single spaces and now accepts padding (patch changeset), and every table row of API.md and README.md changed once, which may conflict with branches that add rows. The playground has a Format button and Shift+Alt+F. oxfmt has no browser build (a Node package over native bindings; its CSS and markdown are Prettier's JavaScript), so the button uses `@wasm-fmt/oxc_fmt` 0.2.9, the same `oxc_formatter` crate as wasm, at width 100 (its default is 80). Its output equals the repository's files byte for byte in the 247 files compared, and test/playground.mjs repeats that on the example projects. It loads on first use as its own 8 kB chunk plus a 1.68 MB wasm (647 kB gzip): the docs entry is unchanged (59,241 B), the playground chunk grew by 1.2 kB. The edit is one undo step; a file that does not parse is left alone with a status line; CSS files are not formatted (LightningCSS rewrites rather than prints). Risk: one maintainer, and the package may lag oxfmt. Found on the way: after a merge that adds a dependency, the first run of playground.mjs on a stale `node_modules/.vite` fails with "504 Outdated Optimize Dep" (Vite re-optimizes mid-test); a rerun, and a cold cache, pass. `vp fmt --check` is still red on `.vscode/settings.json`, `package.json`, `tsconfig.json`, `scripts/release.mjs`, `.beans.yml`, `.changeset/config.json` and apps/csssky-tui/test/screens.mjs, none from this change.

## Housekeeping after 0.3.0: flakes of the playground test, the plugin by name, formatting, npmx.dev links (cssints-joex, 2026-10-12)

Two flakes of `apps/docs/test/playground.mjs`. First: "evaluating … took more than 30 seconds", then a second, consequent difference (`tokens-clash-a.ts: the sheets differ`). The timeout interrupted the Effect but not the import: the old evaluation went on loading modules and registering tokens while the next case ran. The engine now closes the Module Runner when the limit is hit, so the old evaluation fails at the next module it fetches, and the plugin makes a new runner (the cost: one re-evaluation of the library after a timeout). The limit stays 30 s (it is for a user's code); `CSSINTS_EVAL_TIMEOUT` (milliseconds, read once, documented in `docs/API.md`) lets the test run its reference process with 120 s. `packages/cssints/test/eval-timeout.mjs` shows the leak (it fails without the close) and a normal evaluation after it. Second: "504 Outdated Optimize Dep" on a stale `.vite` cache. Vite's scan does not follow workers, so every cold start found `magic-string` (the playground engine's worker) and the TypeScript worker late; each late find re-optimizes and re-hashes shared chunks (`typescript-*`, `tsMode-*`), and a chunk requested with the old hash gets 504. The 504 itself did not reproduce (three cold runs, three more under 12 busy loops), but the cause was in every run. Both are in `optimizeDeps.include` now; no late discovery happens in `playground.mjs` or the whole docs suite, and the first Monaco check on a cold cache fell from about 47 s to about 13 s. Left: a dependency only a lazy page imports must be added to the include list too, and a new page in docs/API.md must be added to `SKIP` in playground.mjs.

The OpenCode plugin by package name. `plugins: ["@cssints/devtools@0.3.0"]` made OpenCode 2.0.27 log "Plugin entrypoint not found": the package installed but had no `.` export (the plugin was only `./opencode`). A copy of the installed 0.3.0 with `".": "./dist/opencode.js"` added loaded as plugin `cssints.devtools` with the command `cssints-devtools`. The package now has that export (patch changeset; the subpath stays), the README says `{ "plugins": ["@cssints/devtools"] }`, and test/opencode-plugin.mjs asserts that the main entry is the plugin. It works from the release after 0.3.0; the published 0.3.0 still needs the file in `.opencode/plugins/`.

Formatting: `vp fmt` ran on the root JSON files and `scripts/release.mjs` (only indentation); `vp fmt --check` is red only on apps/csssky-tui/test/screens.mjs (the other session's). Links to package pages in docs/API.md and docs/research go to npmx.dev (`https://npmx.dev/package/cssints`); npmjs.com stays where it is the interface of the trusted publisher settings (RELEASING.md, release.yml). Found on the way: rebuilding `packages/cssints/dist` under a running dev server kills it (ERR_MODULE_NOT_FOUND for a chunk of the old hash), and an agent's branch committed its engine change without the rebuilt dist (caught by rebuilding after the merge).

## The plugin by package name, checked on the published 0.3.1 (2026-10-13)

0.3.1 is on npm (the Version PR was merged, 23 packages, 23 tags). In an empty git project with `{ "plugins": ["@cssints/devtools@0.3.1"] }` and then `{ "plugins": ["@cssints/devtools"] }`, `opencode serve` 2.0.27 installed the package and loaded the plugin `cssints.devtools` (source: package, version 0.3.1, entrypoint `dist/opencode.js`); `/api/command` lists `cssints-devtools`. 0.3.0 failed the same test with "Plugin entrypoint not found": the `.` export was the fix. The file `.opencode/plugins/cssints-devtools.ts` in this repository stays as the loader for the source tree (it re-exports `packages/devtools/dist/opencode.js`, the built plugin of the source tree, not the package).

## Research after 0.3.1: Typed OM, 2D gradients, unshipped specs (cssints-sh52, 2026-10-17)

Four research notes in docs/research/, one agent each (claude-haiku-5-5). Typed OM polyfill: learn, do not depend (see the corrected reference above). 2D gradients (`mesh-gradient()`, `freeform-gradient()`): the CSSWG adopted both into css-images-5 on 2026-10-14, no browser has them, and no data package names them. A spec group cannot add a function, so the home is a `scope()` plugin; the native switch is a raw `@supports` kernel with the function text in a custom property; the real blocker is that a runtime ships only when a browserslist target lacks a BCD key listed in `polyfills`, and these functions have no key. The user decided (2026-10-17): mesh first, as a plugin, and an own key (BCD `version_added: false`) is fine: cssints-6ctt. Unshipped specs: of 1,886 webref names, 1,268 have a BCD key and 22 of those ship in no engine; the lower bound, since 618 have no key. The examples I gave the agent from memory (`sibling-index()`, `random()`, `contrast-color()`) already ship in BCD 8.1.6. Candidates in the note: `line-clamp` (build-time `-webkit-box`), `@custom-media` (expand names), `if()` with a static `supports()`, `fit-content(L)`. Colour names (docs/research/color-names.md) is still being written.

Colour names (docs/research/color-names.md, 2026-10-17): the Color Name List has 31,938 keys, hex only (the site's `model=oklch` changes the 3D plot; the API matches with CIEDE2000 on Lab). Measured with tsc 5.9: a union of all names in `arg<Name>()` costs nothing measurable (2.0-2.4 s, 19,273 instantiations against 19,268 for `string`), while a DTCG token set of 31,935 leaves takes 15-26 s and 3.6 M instantiations, so it is not a token set. Recommended MVP: `named()` as a value member of a new `@cssints/color-names`, hex out as `CSSColorValue`, unknown names a build error with edit-distance suggestions, `nearest(hex)` build-time only in its own subpath. 63 of the 148 CSS keywords are list names with a different hex (CSS `green` is #008000, the list's "Green" is #00ff00). Not built. Open: licences per source, offensive names, the grammar route.

Checked against the engine (2026-10-17): of the eight candidates of the unshipped-specs note, `line-clamp` (cssints-l54z), `@custom-media` (`css.media({ sm, lg })`), `if()` (`css.supports()`, `firstThatWorks()`), `fit-content(L)` (the warning exists; `min(max-content, …)` is rejected in Chrome 155, `calc-size()` is Chromium and Safari only), `@when`/`@else` (nested conditions, `@supports not`) and `@custom-selector` (a selector is a checked string, so a `const`) are already covered and their beans are scrapped. Open from that note: mesh and freeform gradients (cssints-6ctt, cssints-mmp7), `pointer-timeline` (parked). The research agent had checked the `@cssints/*` packages only, not the engine; the brief for the next one lists the engine's members and docs/API.md.

## `@cssints/gradient-2d`: `meshGradient()` with a native switch and a canvas runtime (cssints-6ctt, 2026-10-17)

`@cssints/gradient-2d` adds `meshGradient()` as a `scope()` style. The CSSWG adopted `mesh-gradient()` on 2026-10-14. No browser has it, and BCD has no key, so a runtime's `polyfills` gate could never fire: a gate ships a runtime only to targets that lack a BCD key, and with no key nothing lacks it. We chose a small table of own keys in css-grammar's `get` (`support.ts`), read only after BCD, so a real BCD node always wins; the entries go when BCD has the keys (cssints-y9v2 is the upstream contribution). BCD's path is `css.types.gradient.<name>`, not `css.types.image.gradient.<name>`. We weighed a data change upstream (slow, and the syntax may still move) and a runtime with no gate (it would ship to everyone). The cost: the runtime (2.9 kB minified, 1.6 kB gzipped) is in every build whose targets include a tracked browser until a browser ships the function. The native branch is `@supports (background-image: mesh-gradient(red, blue; green, yellow))` in the kernel, with the value in a custom property (`--gradient2d-native`), which the engine does not check; the fallback is the average colour in oklab, and the runtime draws the mesh on a canvas at a quarter of the box (Catmull-Rom on oklab: this package's algorithm, not the spec's tensor patch), sets `--gradient2d-fallback` to a `blob:` URL and redraws on resize and on a changed `class`. Chrome 155, 1000×600 box: 49 ms a redraw, pixels within 0.5/255 of the maths at 20 points.

Found: the grammar tokenizer cannot read the spec's glued `;` (`red, blue; green`: `unexpected "blue;"`; only `blue ; green` passes), so the mesh text goes to `arg<string>()` and a build-time parser; a comma list inside one grammar argument works (`args: "<color>#"`). Positions and `by`/`with` are build errors, as is `in oklch` (the grid is regular; warping it is not drawn). The package's `dist/` is not tracked (only cssints, css-grammar, icons and mise-en-mode are); css-grammar's `dist/support.mjs` is. `diff:check` warns on two key files for this change, `bun.lock` and `vite.config.ts` (plainCode and the fixtures list), both intended. The docs page of the README is in `SKIP` of `apps/docs/test/playground.mjs`: the result frame has no script, so it would show the flat average colour. The fixed group is 24 packages now; the first publish of the new name is by hand, with a trusted publisher set up on npmjs.com (cssints-gvco). Left: `freeformGradient()` (cssints-mmp7), the tokenizer gap, redraw on a condition (a hover changes the data but not the drawing), print.

## `freeformGradient()` in `@cssints/gradient-2d` (cssints-mmp7, 2026-10-17)

`freeformGradient("red top left, gold 4 60% 40%, yellow bottom right")` joins `meshGradient()` in the same package (no new package, no count changes). css-images-5's freeform syntax is points only: one string of `,`-separated `<color> <number>? <position>`. The engine cannot grammar-check it (the twin splits on whitespace, so a glued `,` is one token: the same gap as mesh's `;`), so the member takes `arg<string>()` and parses at the call, with a build error for a point without a position, two points at one position, fewer than 2 points, a colour it cannot read, a length (the build has no box), a line (a point with several positions, the spec's own future extension) and a shape. Unlike mesh, freeform has a first paint without JS: a stack of radial gradients, one layer per point, in the custom property the runtime later overwrites with its canvas, and it survives a `var()` point, which mesh's average-colour fallback cannot. Its own `@supports (background-image: freeform-gradient(...))` branch, its own marker class `_gradient2d-ff` and its own `--gradient2d-ff-*` properties keep a browser with one function and not the other from taking the wrong branch. The rule is inverse-distance weighting, weight `spread / d²`, in oklab or srgb, distances in the box's pixels so a point's influence is a circle, not an ellipse: the spec's own rule is not public (Josh Tumath, 2026-06-25) and the name may become `diffusion-gradient()`, so the README claims only "this package's algorithm". IDW was kept over the spec's suggested Delaunay after looking at both: a Bowyer-Watson triangulation paints only the points' convex hull and leaves the rest of the box undefined (the hard hull edge the research spike saw), while IDW gives every pixel a weight. The canvas, blob URL, `var()` probe and observers moved from `src/runtime.ts` to `src/canvas.ts`: one `ResizeObserver` and one `MutationObserver` for both rules, mesh's output and tests unchanged. Cost: the runtime module 3.9 kB minified (1.9 kB gzipped) against 2.9/1.6 for mesh alone; in Chrome a 1000×600 freeform box redraws in 33 ms (mesh 49 ms, median of three resizes, the canvas 250×150), and the blob matches `src/points.ts` at 20 points within 1 of 255. Minor changeset. Left: mesh's positions and control points, freeform's lines and shapes, and a real engine to compare against: no browser has either function, so both branches and both first paints are tested against this package's own maths.

## `@cssints/color-names`: `named()` and ten hue sectors (cssints-smjd, 2026-10-17)

The 25th package adds `named(name)` as a value member of `scope("colornames", ...)`: a key of the Color Name List (31,939 keys, `color-name-list` 14.61.0) becomes its hex as a `CSSColorValue`, so `color(named("tangerine"))` is `color:#ff9300`. Names are checked in the types through one `Name` alias; an unknown name is a build error with the nearest key within three edits. `named("green")` resolves the list name (`#00ff00`) and a CSS keyword stays a string (`color("green")`); of the 148 CSS named colours 63 match a list name's hex, 63 do not and 22 have none. Because `named("|")` would offer all 31,939 keys, the names are also split into ten sector members `colorNames.<sector>(name)`: the colour word in a name decides when it has one (whole words: `ferrari-red` is in `red` though its oklch hue is orange; `chocolate` is in `brown`), else the oklch hue; low chroma is `neutral`, and a dark orange or yellow (hue 40-105 below 0.7 lightness) is `brown`. `brown` is the tenth member and a judgement call: the coordinator's rough cuts left `yellow` at 6,657 and `neutral` at 7,677, too big to scan, and tuning the cuts only moves the bulge (`orange` 6,169), because a colour with a hue cannot be called neutral. With `brown` every sector is under 5,000. The measured cost: the union costs types, not instantiations (the `arg<Name>()` member and the biggest sector's member share the engine's 37,214 instantiations and check in the same time), and the sectors buy the completion list: 4,828 names in 1 ms against 31,939 in 10 ms. The package commits 1.5 MB of generated data (`src/<sector>.ts`; `bun run generate` reads the dependency and writes each sector's key-to-hex record and key union), which is an 865 kB data chunk and a 548 kB declarations chunk (the union written out; `keyof typeof` emitted 2.2 MB), and the tarball is 480 kB. `@cssints/color-names/nearest` is the CIEDE2000 reverse lookup (`#3b82f6` gives `dodger-blue #3e82fc`) in its own subpath, so the data never reaches a client. The docs page has an example of its own (`examples/cssints-color-names`, ten swatches) rather than a `SKIP` reason. Left: the grammar route for the names (an alternative per key in one ~500 kB grammar string, not built), the user's trusted publisher, then the first publish by hand. Not done on purpose (user, 2026-10-17): the per-source licences of the list and a slur search. meodai's list is trusted as it is; the README keeps the MIT attribution (copyright David Aerne, 2017) and the list's own note that it removes offensive and protected names and that some may remain.

## `@cssints/tokens/madoromi`: the madoromi ink palettes as a fifth set (cssints-bm7a, 2026-10-19)

`@cssints/tokens/madoromi` exports `madoromi`, generated by `scripts/generate.ts` from the-moonwitch/madoromi `palettes/madoromi.json` at commit f8bcc5a (`const MADOROMI`), as Flexoki is. Shape: one group per flavour (`haruHiru` .. `fuyuYoru`, the upstream ids in camel case), each the same 82 colour tokens: the 12 neutrals and 14 inks with their upstream names in ASCII, `roles` (the 40 uses of the style guide) and `ansi` (16). Because every flavour has the same paths, one flavour is the tokens and any other is a `createGlobalTheme` override as it is (DTCG leaves; the theme skips `$type`): day and night under a media query, seasons under a selector. The roles are the values of their colours, not `{path}` aliases: an alias is absolute from the `createTokens` root, which the data cannot know (`createTokens({ madoromi: madoromi.akiHiru })` or `createTokens(madoromi.akiHiru)`). Found: the ANSI colours were first keys `0`..`15`; the tokens take them as `_0`, and docs/API.md says a DTCG file as a theme maps a `500` to `_500` (the Figma bullet), but the types of `createGlobalTheme` do not (`createGlobalTheme(t, dm, { ansi: { $type: "color", "0": { $value: "#000" } } })` is TS2345, "has no properties in common"), so they were named `black` .. `brightWhite` at first; with that fixed (cssints-twtp) they are numbers again, `ansi._0` .. `ansi._15` (`--madoromi-ansi-0` .. `15`), the terminal's own indices. License: madoromi is MPL-2.0, which applies per file, so the generated `src/madoromi.ts` starts with the MPL Exhibit A notice and the source URL at the commit, as a `/*! @license */` comment that tsdown keeps in `dist/madoromi.mjs` and `.d.mts`; the package stays MIT (the release check wants `license: "MIT"`; nothing else to change). Cost: one flavour and another as a theme, 0.20 M instantiations, 0.13 s (tsgo); `test/fixtures/madoromi-tokens.ts` checks `sumi`, `usuzumi0` and `kasure2` on `kami` in all eight flavours (7, 4.5 and 3; the day flavours are the low end). The mixer of madoromi is not ported.

## Digit keys in a theme override (cssints-twtp, 2026-10-19)

Found with `@cssints/tokens/madoromi` (cssints-bm7a). docs/API.md says a DTCG file used as a theme maps a key such as `500` to the set's `_500`, and the run time does. The types did not: `Overrides<X>` listed only `_0`, so `createGlobalTheme(t, ".x", { ansi: { "0": { $value: "#000" } } })` failed with TS2353 (an inline object) or TS2345 (a variable whose group has only digit keys: no key in common with a weak type). It worked before only when the group had another key too. In `CheckOverrides`, a digit key was also not checked: `{ "1": "12px" }` on a colour passed. Now `Overrides` takes `0` beside `_0` (the same `Digit` mapping `Tokens` uses), and a digit key goes through the same value check as a named one (one shared `CheckOverride`). `scope()` themes use `CheckOverrides` and get the check too. Cost: +25 instantiations on each cssints bench file, palette.ts and tui.ts stay below their budget. No data in `@cssints/tokens` changes.

## `tsc-rs` as the typechecker, with the Effect diagnostics in one pass (2026-10-19)

Asked by the user: adopt [pingdotgg/ts-rust](https://github.com/pingdotgg/ts-rust) with Effect checking. `tsc-rs` 0.7.0 is
a Rust port of tsc 7 pinned to `microsoft/TypeScript@fed0bf24` (7.1.0-dev.20261008.1) with the Effect language service
diagnostics built in (codes TS377xxx, the rules of Effect-TS/tsgo 0.51.1). It reads the same plugin entry as
`@effect/language-service`, so `tsconfig.effect.json` moved over unchanged apart from the three items below.

**One pass instead of two, 7x.** `bun run typecheck` now runs `tsc-rs -p tsconfig.json --noEmit` per workspace instead of
`tsgo -p … --noEmit && effect-tsgo diagnostics --project … --format pretty`. Summed over the 30 workspaces: 46.3 s → 6.6 s
(cssints 4.6 → 0.7, tokens 6.0 → 0.6, docs 3.2 → 0.5, mcp and the plugin packages the like). The full `bun run typecheck`
is 21.7 s wall; the rest is the tsc 5.9 pass of the four apps, which stays. The diagnostics are the same: 0 everywhere
before and after, and a probe file with `try/catch` in `Effect.gen` gives the same `tryCatchInEffectGen` error as
effect-tsgo (`TS377012` instead of `effect(tryCatchInEffectGen)`). `tsc-rs` is pinned to `0.7.0`, not a range: it is an
experimental port and 0.7.0 is the version that was verified.

**Three things the port does differently, all documented in the config and the script.**

- `anyUnknownInErrorContext` is off. `tsc-rs` reports TS2590 ("a union type that is too complex to represent") with no
  file and no position while running the rule over the recognizer's unions and the variadic-property types
  (`css-grammar/src/api-typed.ts`, `cssints/test/types/errors.ts`). `@effect/tsgo` 0.48.0 and 0.51.1 report nothing on the
  same config, so it is a port bug; a per-file `overrides` entry silenced it in cssints but not in css-grammar. Nothing in
  the repo has an `any` in an error channel today, so the rule has found nothing so far.
- `scripts/typecheck.mjs` fails on errors only. `tsc-rs` 0.7.0 fails the run on a warning (`tsc` and `effect-tsgo` exit 0).
  The docs app type-checks the engine's sources through its `cssints-src/*` path mapping, and under the app's defaults the
  engine's three `@effect-diagnostics` directives have no effect: three warnings on every run, printed and not fatal.
- `unstableApiUsage` and `experimentalApiUsage` are off. They arrive with the 0.51.1 rule set (0.48 has neither) and
  report 53 uses of effect/http and effect/ai in `@cssints/mcp`, as warnings upstream. Their policy is a separate
  decision; turning them on means `allowedUnstableApis` or the calls changed.

**What stays.** `@effect/tsgo` remains a devDependency for the editor: `prepare` runs `effect-tsgo patch --typescript`,
which patches the native TypeScript 7 package and takes over `.bin/tsc` (so `vp check`'s type-check and the editor see the
Effect rules, and TypeScript 5.9 is called by path in css-grammar's `test` and `bench/budget.mjs`). `tsgo` stays for the
instantiation budgets (`bench`) and the language-server bench, whose numbers are tsgo's.

**Left.** Revisit with a tsc-rs release: the TS2590 and the exit code on warnings, then turn `anyUnknownInErrorContext`
back on, and decide the API-stability rules. `--fast` is 2.9x on top on the project's own benchmark, but it can move
TS2589/TS5115 near the 5M-instantiation limit, and this repo lives at that limit, so it needs its own verification run
before it is used here. `bun run diff:check` warns on `bun.lock` (tsc-rs and its six platform packages, nothing else) and
on `tsconfig.effect.json` (the runs above), as it does for every change to a key file.

## A Clay target: `cssints/clay` (cssints-iwey, 2026-10-19)

The question was a native UI on cssints and Solid 2 that renders on a GPU and, on an ESP32, on the CPU. The esp32 repo already lays out its firmware UI with Clay (`firmware/clay-test`), and its bean esp32-8j6y measured the JS side: QuickJS cost 38 ms a UI turn and was retired, scriptc has no Xtensa or RISC-V target (checked again here: scriptc 0.3.6 segfaults on a module of one Solid 2 `createSignal`), porffor is alpha, and the tree build plus Clay's layout is under 1 ms of a frame. Its verdict: no JS on the chip, evaluate the layout at build time, emit C. `cssints/clay` is that: a subpath in the shape of `cssints/tui` (members build `{ __clay }` nodes, `registry.clay` in macro.ts replaces the site), whose object literal mirrors `Clay_ElementDeclaration` field for field, and `header()` prints those literals as C initializers. Checked against the firmware's own `clay.h`: the generated declarations compile under `-std=c99`, and the generated Units pill gives render commands byte-identical to the one `ui.c` writes by hand. Weighed: reading the web sheet of ordinary `cssints` styles and translating it (all of the grammar for free, but a property Clay cannot draw would be a build error only, not a type error; the same reason `cssints/tui` is a subpath). Cost: no change on a web site (the branch is reached after `tui`'s); `bench` not rerun, since no web member changed. Left: states, tokens and themes, min and max sizes, floating, `fontSize` to the firmware's `fontId`, a generator the esp32 build calls. On the board (2026-10-19): a copy of clay-test whose Units pill is `units` of a generated `styles.h` (the pressed colour still set in C, by `Clay_PointerOver(CLAY_ID("Units"))`: `Clay_Hovered()` before `CLAY()` reads the parent) built and flashed, booted with `clay errors 0`, layout 3.3 ms and raster 17.8 ms a frame, and the Sensors page drew and worked by eye.

## `cssints/clay`: states, tokens and themes, fonts (cssints-iwey, 2026-10-19)

Step 3 of cssints-native's map. **States** are `hover`, `focus` and `active` as in `cssints/tui`, but C must not merge: the literal keeps an overlay per state (the fields the state's own props produce, at their values over the base, so a `pt(8)` overlay carries all four padding sides and a `justifyContent` reads the base's direction), and `header()` prints the base with it applied as a whole declaration, `<name>_active`. The page asks `Clay_PointerOver()` and the pointer and picks one. A picking macro in the header was weighed and left out: which state wins (pressed over hovered, a press that left the element) is the page's rule, and a ternary says it. **Tokens and themes** run the web's `createTokens`/`createGlobalTheme` on a third set of tables (`registry.clayTokens`), with the same guard as tui's in both directions (`TokenSet.clay`); a theme is named by a C identifier, not a selector. Resolved at build time: the site carries the token values and, under `themes`, the colours each theme changes. The C shape chosen is a declaration per style per theme, the name last (`units_light`, `units_active_light`, `title_text_light`), printed for every style of a module that has a theme, so `page.c` switches at run time with one `#define T(name) (light ? name##_light : name)`. Weighed: colour constants per theme (smaller, but a `static const` initializer cannot read another constant in C99, so the declarations would become mutable and the page would patch fields it would have to know), and arrays indexed by theme behind a macro per style name (no change to the page, but a `#define value` breaks any C that has a `value`). The cost of the choice is flash: one more `Clay_ElementDeclaration` (248 bytes on the Mac; 40 for a text config) per style, state and theme, in rodata. **Fonts** are `fonts("Roboto", "Mono")`: a style per name setting `fontId`, and an enum in the header that gives the font array's order, so host and styles share one list. A style sees only the themes evaluated before it, as tui's; derived tokens (`color-mix()`) are not read; a web token and a Clay token of the same variable name are not told apart at a member (the tables are keyed by name). Tests: test/clay.mjs (literal and header of states, a theme, fonts; nine more errors), test/types/clay.ts; in cssints-native the Sensors page uses all three, its two stored frames unchanged pixel for pixel, a third frame for `THEME=light`, and the header asserted in C99 against esp32's clay.h.

## `cssints/clay`: floating elements, `css.float` (cssints-iwey, 2026-10-19)

The base of menus, popovers and dialogs: `css.float({ attach, parent, root, offset, expand, zIndex, capture, clip })` fills `Clay_ElementDeclaration.floating`, and `header()` prints it as `.floating = { ... }`. **The name**: `float`, as the CSS property; it is not reserved in a module (it was in ES3 only), `css.float` is a property access anyway, and nothing else in Clay's members has the name. **An options object** instead of positional values (the other members take one value): a float is nine fields of one struct that go together, and an object names them. **Values** are Clay's, spelled as the other members spell them: a point is `"left top"` (x, then y, as `CLAY_ATTACH_POINT_LEFT_TOP`; CSS writes `left top` too), lengths are pixels (`offset` may be negative, `expand` may not), `capture: false` is `PASSTHROUGH`, `clip: "parent"` is `ATTACHED_PARENT`. **Defaults are Clay's zero**: `left top` on `left top`, attached to the element it is a child of; a dropdown says `attach: { parent: "left bottom" }`. Weighed: defaulting to below the parent (the usual menu), which would make `float()` differ from `.floating = { .attachTo = CLAY_ATTACH_TO_PARENT }` and every printed value a decision of ours instead of Clay's. **Attaching** has three targets, `attachTo` of Clay: no option (`PARENT`), `parent: "id"` (`ELEMENT_WITH_ID`), `root: true` (`ROOT`); `NONE` is no float. **The id**: Clay wants `parentId` as a `uint32_t`, and `CLAY_ID("x")` is a call to `Clay__HashString`, which a `static const` initializer cannot hold (found by compiling it), so the build computes the hash (JS twin of the function, seed 0) and prints it as `3516868942u`; a test holds a value read off clay.h. Only ASCII ids: `char` is signed on x86 and unsigned on ARM, so another byte would hash differently per target. A misspelt id is Clay's own `FLOATING_CONTAINER_PARENT_NOT_FOUND` at run time, as it would be by hand. **Merging**: a `float` entry says the element floats and the rest are flat entries (`floatOffsetX` ...), `attachTo` among them only when a parent or root is named, so a later `float({ offset })` in a `cn()` does not reset an earlier `parent` (found while writing the first version, which did). **Errors** at the call: an unknown option or key, a bad point, a negative `expand`, a `zIndex` outside `int16_t` or not whole, a `capture` that is not a boolean, an empty or non-ASCII id, `parent` with `root`; and in the literal, `clip: "parent"` on a root float, which Clay does nothing with (it has no clipping parent). Checked against esp32's clay.h: the generated header compiles under `-std=c99 -Wall`, and a page of a button, a menu attached to it by id, a tip as its child and a dialog on the root gives render commands identical to the same four elements written by hand (boxes, z indices, 0 Clay errors); the tip with `capture: false` leaves the pointer on the parent under it, the same tip by default takes it. Left: `expand`'s meaning beyond passing it through (the box of the float grows, its children's layout does not), auto-flip and side placement (Clay does not do them), `CLAY_IDI` and local ids as a parent (the hash would need the index and the parent's id), the generator the esp32 build calls.

## `cssints/clay`: images, `css.image` (2026-10-21)

`image(src, { width, height, fit })` fills `Clay_ElementDeclaration.image`: an element that draws a picture and has no children. **What Clay 1.0 actually keeps** in `Clay_ImageElementConfig` is one field, `void *imageData`, passed to the renderer untouched: older Clay's `sourceDimensions` is gone (sizing and `aspectRatio` took its place, as the debug view's own image preview shows). So the path of the image travels in `imageData` — printed as a C string, `(void *)"examples/sensors/glyph.png"` — and is the renderer's contract: the desktop ThorVG renderer loads it as a file (`tvg_picture_load`), and Clay's SDL3 renderer, unchanged, would read the same pointer as an `SDL_Texture`; the image frames here are ThorVG's. **The size**: `width` and `height` are the image's own pixels, and since 1.0 has no field for them they are the element's fixed box (`CLAY_SIZING_FIXED`), so the picture starts at 1:1. **`fit`** is how the picture meets a box another style gives it: `fill` (CSS's `object-fit` default) leaves the box alone and a renderer stretches into it, `contain` also sets Clay's `aspectRatio` to width / height, which Clay applies where it has one side to derive the other from. Weighed: a renderer hint for letterboxing (the command carries only `imageData`, so it would need a second protocol beside Clay's struct, and a path-prefix or a private struct both hide in the pointer); passing the source size to the renderer (it loads the file and knows); a `src:` option instead of the first argument (the other members take values positionally, options objects only for a struct's fields that go together). **Errors** at the call: a path that is not a non-empty string or holds control characters, a missing or non-positive or non-whole `width`/`height`, an unknown option, a `fit` that is not `fill` or `contain`, a style as the path; two images merge in a `cn()` like the rest (a later `width` wins, the ratio stays). **The desktop renderer** (`cssints-native`): a `Tvg_Paint` per path, loaded once and cached by the `imageData` pointer (the style's own string, so two elements of one style share it), drawn as a duplicate scaled into the command's box; PNG and SVG are both ThorVG's to load, the cache holds 32 paths. The page's image is the `IMAGE=1` variant of the Sensors page (a committed 32×32 PNG, a frame of its own, `expected-thorvg-image.png`), so the plain SDL and ThorVG frames are untouched; breaking the box in the renderer fails that frame (528 pixels). Left: the Solid path (`pack.ts`/`ui.c` carry a 45-float box with no image fields, and a pointer does not fit a `Float32Array`, so a Solid page would need the picture loaded on the JS side and passed as a handle), letterboxing a `contain` image into a box of another ratio (Clay's box takes the ratio instead), the esp32 firmware's own image renderer, and the WebGPU canvas build (same renderer file, not built here). Checked against esp32's `clay.h`: the generated header compiles under `-std=c99 -Wall`, and `assert`s in `examples/sensors/header.c` hold the path and the 32×32 box.

## Resizable panels: a pattern spec on top of the window splitter (cssints-pyit, 2026-10-23)

`@cssints/headless` had APG Window Splitter only (one separator, keyboard, no drag, no min-size), and a panel group needs the rest of react-resizable-panels. **Where a non-APG spec lives**: `specs/patterns/`, not `specs/apg/` — the APG directory is a contract with the APG pages, and its scenarios are ports of upstream tests; a group of splitters has no APG page, so its scenarios say `source: spec` and `scenarios/patterns/README.md` says what that means. The generator and the bridge do not care about the directory (the layout convention is `specs/<service>/<machine>.qnt`). **The two-pane case was not added to `windowsplitter.qnt`**: that spec is the APG keyboard oracle, the APG text has neither a drag nor a min-size, and its ported APG scenarios are frozen against it; the group spec carries both, and `separator:0` of the group is the two-pane splitter with bounds. **The model** is the three-pane instance (percent on a 10% grid, sum 100, MIN 10 / MAX 80, pane 0 collapsible at 0, step 10). A move changes only the separator's two neighbours, clamped by both bounds; collapse gives the space to the nearest pane and cascades outward, restore takes it back in the same order (prev is the size the pane left, so a restore always fits). The drag is snapshot + delta with the delta bounded (generator: no collections, no parameterised actions, so `dragNext`/`dragPrev` step a bounded int), the newest pointerdown takes the drag over, a host write cancels it, and the keyboard is inert while it runs — all three needed to keep the DOM and the model in step in the differential walk. Request vs commit is windowsplitter's (map ticket rt1p) applied to the whole layout; `hostEqual` / `hostWide` / `hostNarrow` / `hostCollapsed` are the only commits while controlled. **Weighed**: a cascade past the neighbour on every move (react-resizable-panels takes from the pair too; a cascade would make `DragMovesOnlyNeighbours` false and the spec's state space bigger for nothing), collapse-on-drag threshold (a drag stops at MIN; Enter or the host collapses), F6 (with three panes a Tab is enough). **The primitive** (`createResizablePanels`, N panes, any bounds) keeps the states that the model cannot: pointer capture, the group length measured off the separator's parent, localStorage under `storageKey`, and the remembered expanded size derived from the committed layout (so a collapse by any route remembers, and a pane mounted collapsed restores to its own min). `createControllable` gained a `same` comparator: a layout is an array. **Checked**: 12 invariants and a bounded exploration in `packages/apg-specs`; 11 scenarios and four differential walks (uncontrolled, horizontal, controlled accepting and holding) plus drag and persistence in packages/headless, against real Chromium. **Left**: the widgets in `native/headless` (the spec and bridge are there for it), pane bounds in px, nested groups, and a persisted layout's version/namespace (the key is the host's).

## `effect-tsrs` instead of `tsc-rs` (2026-10-24)

Asked by the user: adapt tsrs through [yielded-dev/effect-tsrs](https://github.com/yielded-dev/effect-tsrs), since tsc-rs is on its way into tsrs and tsrs into oxc. Supersedes the tsc-rs entry above. `@yielded/effect-tsrs` 0.2.0 (published the same day, MIT, prebuilt binary for five platforms, Node ≥22.14) is the Rust port of the Effect language service: all 130 rules of `@effect/tsgo` 0.56.0, on tsrs 0.19.0 (TypeScript 7.1.0-beta bundled), as a CLI (`effect-tsrs diagnostics --project tsconfig.json`) and as an oxlint adapter. It reads the same `@effect/language-service` plugin entry, so nothing about `tsconfig.effect.json` had to move; refactors, quick fixes and completions stay in `@effect/tsgo`. **The swap** is one script: `scripts/typecheck.mjs` now runs `effect-tsrs diagnostics --project tsconfig.json` and passes the exit code through, because the port already exits 1 on errors only and prints a warning without failing (`--strict` is there if we ever want the opposite); the five-line "fail on errors only" hack is gone. `tsc-rs` 0.7.0 left devDependencies and `@effect/tsgo` went `^0.48.0` → `^0.56.0` (0.56.1), so the `$schema` of the tsconfigs and the editor's patch match the rule set that now runs. **Cost**: summed over the 32 workspaces 15 s, cssints's 188 files 1.3 s against tsc-rs 0.7.0's 1.0 s on the same config, `bun run typecheck` 24 s wall (the tsc 5.9 pass of the four apps and the two token checks are the rest). **The two tsc-rs bugs are gone, checked on 0.7.0 and 0.8.0 rather than assumed**: TS2590 with no file and no position under `anyUnknownInErrorContext` (rule now `error`, 0 reports across the repo), and a TS2790 false positive on `packages/cssints/src/clay.ts` 606/607, a `delete` on `Shape`, which is an index signature `{ [k: string]: number | string | Shape }` — tsc-rs reports it with the new rule names in the config and not with the old ones, tsrs and TypeScript 5.9 report neither. **The 0.56 rule set adds 15 rules**, so they are now named in the config instead of silently falling back to their defaults: 10 as `error` with 0 reports (`catchIfTagToCatchTag`, `catchRefailToTapError`, `effectSleepZeroToYieldNow`, `errorPayloadShadowsName`, `flatMapIgnoredParamToAndThen`, `flatMapToTap`, `preferBarrelImport`, `preferNamespaceImport`, `schemaClassMissingBrand`, `schemaClassObjectLiteral`), 5 `off` with the count beside each (`preferEffectArray` 1034, `preferEffectString` 570, `preferEffectRecord` 193: plain code and hot paths keep native methods; `preferSchemaTaggedError` 15: AGENTS.md mandates `Data.TaggedError`; `apiStabilityLeak` 8: `@cssints/mcp`'s `tools` and `layer` carry effect/ai's own types by design). The old follow-up is closed the other way: `experimentalApiUsage` is on (0 reports), and `unstableApiUsage` is an error with `allowedUnstableApis: ["effect/ai", "effect/http"]`, the 53 reports all being `@cssints/mcp`'s use of those two modules, so any other unstable API is still flagged. **Checked**: `bun run typecheck` 0 across the 32 workspaces, a probe file with `Effect.context<unknown>()` and `Effect.fail<any>()` gives TS377030 and a plain `const n: number = "x"` gives TS2322 with exit 1, and the three `unusedDirective` warnings of the docs app are printed and not fatal. **Left**: the port is young (first release today, `^0.2.0`), so a bump that moves tsrs is re-verified with `bun run typecheck`; the oxlint adapter is unused (our lint is the anti-slop plugin of `tools/ai-automation`); the editor keeps its two patches, `@effect/language-service` 0.87.x for TypeScript 5.9 and `@effect/tsgo` 0.56.1 for native TS 7, so only the latter carries the 0.56 rule set; `bun run diff:check` warns on `bun.lock` (tsc-rs and its six platform packages out, effect-tsrs and five in, @effect/tsgo up) and on `tsconfig.effect.json`, as for every key file.

## Dependency bumps: dev tools now, `vite-plus` 1.4.0 and effect 4.0.6 deferred (2026-10-25)

`bun outdated` on the root listed six dev dependencies behind; the ones that cannot reach a published manifest went in: `@effect/language-service` 0.87.3 → 0.87.5, `@effect/tsgo` 0.56.1 → 0.57.0, `@yielded/effect-tsrs` 0.2.0 → 0.2.2, `@types/bun` 1.3.10 → 1.4.4, `@types/node` 25.2.3 → 25.9.9 (25.x: 26 is a major, not taken), `eslint-plugin-playwright` 2.5.1 → 2.12.1. Checked before committing: 0.57.0 is the same 130 rules as 0.56 (no new name in `tsconfig.effect.json` to decide on), and after the install `bun run typecheck` is 0 across the 32 workspaces, `vp check` is green, `tools/ai-automation` 243 tests and `packages/apg-specs` 908 tests pass. **`vite-plus` 1.0.0 → 1.4.0 is deferred, tried and measured rather than guessed**: it is green too (oxfmt 0.74 formats the 1155 files identically, vitest 5.0.5, typecheck 0) and it carries oxlint `=1.89.0` with `oxlint-tsgolint =7.0.2004`, exactly the range the effect-tsrs oxlint adapter accepts — but tsdown 0.23.1 rebuilds `packages/cssints/dist` into 169 changed files, 11124 deletions as the shared chunks stop being shared, while the same `bun run build` with 1.0.0 reproduces the committed `dist/` byte for byte. That is a rebuild-and-release of the four tracked-dist packages with the browser suites, not a dependency bump, and the oxlint Effect rules can ride along with it (or wait for an oxlint upgrade inside vite-plus). **`effect` 4.0.0 → 4.0.6 is deferred for the same reason**: it is pinned in six published manifests (`4.0.0`, `^4.0.0` in apg-specs), so it is a release of the fixed group that wants the full suite, not a line in the root devDependencies. Wall times on this machine are not a criterion either way: `vp lint` measured 67 s and later 146–157 s on the same 1.0.0, so it is load, not the toolchain.

## `dist/` out of git, `vite-plus` 1.4.0 and effect 4.0.6 everywhere (2026-10-25)

Asked by the user: bump Vite and Effect everywhere, and stop sending `dist/` to git. The two are one change, because `vite-plus` 1.4.0's tsdown 0.23.1 rebuilds the tracked folders (169 files on cssints alone, the shared chunks stop being shared: −11124 lines). **What actually needed the tracked `dist/`** — three things, all found by reading instead of assuming: `.github/workflows/docs.yml` deploys without building a package ("Vite bundles the tracked `packages/*/dist`"), because an app's production build resolves the packages through their default export condition (`dist`), the sources being the `development` one; `scripts/release.mjs` refused to stage when a tracked `dist/` differed from a fresh build; and `apps/demo`/`apps/csssky`/`apps/docs` bundle `reset` and the devtools overlay's prebuilt `dist/` in CI. So the deploy now runs `bun run build:packages` before `alchemy deploy` (+89 s on the job: 27/27 packages), `.gitignore` loses its six `!packages/*/dist/**` exceptions and the 275 files leave the index, the release check's staleness rule and its two mentions in RELEASING.md are gone (`dist/` is now simply the build made by `release:check` just before staging), and AGENTS.md says where the build has to happen. The `development` export condition means nothing is lost in development or in the tests: they read the sources. **The bumps**: `vite-plus` and its `vite` alias 1.0.0 → 1.4.0 (Vite 8.3.5, rolldown 1.2.15, vitest 5.0.5, oxfmt 0.74.0, oxlint 1.89.0, oxlint-tsgolint 7.0.2004, tsdown 0.23.1) and `effect` 4.0.0 → 4.0.6 in the seven manifests that name it (`4.0.6`, `^4.0.6` for apg-specs' peer), with a changeset: the built bundles change shape, no API does. **Checked**: `bun run typecheck` 0 across 32 workspaces with effect 4.0.6; `vp check` green (oxfmt 0.74 formats the 1155 files identically despite the version jump); `bun run build:packages` 27/27 in 89 s and `bun run release:check` green on the untracked `dist/`; `tools/ai-automation`
243 tests on vitest 5.0.5, `packages/cssints` green, `@cssints/apg-specs` 907/908 (below). The aggregate `bun run test`
is not a trustworthy gate on this 16 GB machine, so the numbers are per package: with the apps' Chromium suites and the
Quint walks beside it, one run ended in SIGKILL (137) and 5 GB of compressor, the next killed the same walk at 300 s
while it takes 135 s alone. **Three red tests surfaced, and none was a dependency regression** — each was chased to its cause on a pristine
`origin/master` worktree with a fresh `bun install` before being touched: (1) `test/eval-timeout.mjs` was already
red there: the test lowers `CSSINTS_EVAL_TIMEOUT` to 300 ms, and after the timed-out evaluation closes the runner the
_next_ evaluation starts on a fresh runner whose cold start alone exceeds 300 ms, so the fixture that must prove the
new runner works timed out too and crashed the process (`tokens-clash-a.ts took more than 0.3 seconds`); the test's
own limit is now 1.5 s with the wait fixture at 2 s (three runs green, `bun run test` of cssints green); (2) the diff-check integration tests spawn git, node and oxlint in
a temp repository and had vitest's 5 s default, which the CLI alone (4.5 s on the whole repository, over the tool's
own pinned oxlint 1.85, not vp's) crosses on a busy machine, so `tools/ai-automation/vite.config.ts` sets
`testTimeout: 30_000`; `@cssints/apg-specs`' bounded explorations hit their 120 s ceiling beside the eight other
tasks of `vp run -r test` while the same file takes 32 s alone, so that ceiling is now 300 s (a quiet machine sees no
cost). Chasing that one further was worth it: a run of the carousel exploration measured 79 s on effect 4.0.6 against
35 s on 4.0.0 and looked like a 2.2x regression, but repeating it on a settled machine gave 32 s on 4.0.6 — the
first number was the load average (127–204 from the suite's Chromium and Quint workers) decaying, not effect.
**Left**: the oxlint `=1.89.0` that arrives with 1.4.0 is the top of the range the effect-tsrs oxlint adapter accepts, so the Effect rules can now also run in lint (`effect-tsrs patch --oxlint`) if the editor-side duplication ever becomes worth it; `vp lint`'s wall time measured 67 s and 146–157 s on the same 1.0.0, so load, not the toolchain, is what moves it.

## `sx()`: a style built by chaining properties (cssints-ysyp, 2026-10-25)

The user's decision: a new named export beside `css`, `import { sx } from "cssints" with { type: "cssints" }`, where `sx().flex().bg("red")` is one style and needs no `cn()`, and setting the same property twice in one chain is a type error, so the later-wins rewrite that `cn()` allows cannot be written by accident.

**The instrument needed no change.** A site root is any binding of an import `with { type: "cssints" }`, and `rootIdent` walks a callee back through member expressions and calls, so `sx().flex().bg("red")` is one maximal call rooted at `chain`, replaced by its class string; a bare `sx()` with no method is a site too. The spike fixture (`test/fixtures/chain.ts`) compiles to `"_1s47490 _1dahwue"` with no `cn()` and no leftover call. The only change in the eval-time library was `chain` in `named` (macro.ts), which is what the plugin's rewrite of the import destructures.

**Runtime**: `sx()` is a node whose chain call is `chainStep`: `toDecls(name, args)` for every member (so `.flex()` with no argument is `display` and `.flex(1)` is the `flex` property, and `.bg`/`p` are the short members), the declarations appended through `merged()`, so the later value of a property wins and two that overlap without containment are still a build error, and `carried()` for the kernels of a `keyframes()`/`positionTry()` name and for a plugin's markers and plugs. `css.flex()`/`grid()` and `chainDecl` are untouched: a plain `css.*` style still does not chain.

**Types**: a second generated member list (`src/chain-members.ts`, from `scripts/members.ts`, 547 members) declares each property as a method whose return is `this & { <every name of the property>: never }`. `this` is the polymorphic receiver, so the used set accumulates in the intersection and no mapped type over the members is built per step; a used name is `never`, so the second call is `This expression is not callable. Type 'never' has no call signatures.` (the encoding the ticket named as the fallback, chosen after measuring). `.flex()`/`.grid()` with no argument carry a conditional rest parameter (`[display: never]` once `display` is set), so a second display context is `Expected 1 arguments, but got 0` while `.flex().flex(1)` stays legal — a flex container that is also an item.

**The duplicate rule is by property, not by containment.** `bg`/`backgroundColor` and `p`/`padding` mark the same names, in either order, and so do `pt`/`paddingTop` and the other ten short names. A shorthand and its longhand are different properties, so `sx().p(4).paddingLeft("0.5rem")` and `sx().bg("red").background("blue")` are legal: both declarations stay and the sheet puts the longhand after its shorthand, exactly as `cn()` does. Catching containment would forbid a combination the engine orders deterministically.

**Cost.** The chain surface is a second 547-member list that is checked whenever `cssints` is imported, so the import floor grows by about 6.7 k instantiations: `bench/unused.ts` 46 297 → 53 029 (+14.5 %), `bench/plugins-defs.ts` 55 391 → 62 146 (+12.2 %); those two rows of `budget.json` were re-baselined, and a new `bench/chain.ts` (12 chains of five properties) holds the surface at 273 741 (tsc) / 284 664 (tsgo). The same 60 declarations as `cn()` calls are 264 798 (tsc) / 275 791 (tsgo), so a chain is 3.4 % dearer than merging member calls. Editor latency in this worktree (its own install, about twice the main checkout): initialize 296 ms, first diagnostics 1.9 s with the project load, an edit 0.76–1.2 s, hover 125–409 ms. Weighed and left: a mapped type over the members per step (more per step, no cheaper when unused), deriving the member-to-property map from `typeof members` in the type system (no generated file, but a 542-name camel-to-kebab transform per member), and marking only member names (would miss `p` then `padding`).

**Tests**: `test/chain.mjs` with `fixtures/chain.ts` (the spike, one site), `chain-use.ts` (a chain in `cn()`, `hover()`, `media()`, `cv()` base and variant, the runtime half of a `cn()`, a function, and a `keyframes()` name whose at-rule reaches the sheet), `chain-dupe.ts` (the later value wins at build time), and the overlap and unknown-method build errors with their call site; `test/types/chain.ts` (a duplicate, an alias in either order, `p` then `paddingLeft` legal, `flex` then `bg`, `.flex(1)` as the property, `.flex().grid()`); `docs/API.md` "sx()".

Left: plugin members (`frame()`, `surface()`, a scope's) and conditions are not chainable, so `cn(frame(), sx().p(2))` and `hover(sx()...)` are the spellings; the import-floor cost is paid by every module, not only by those that use a chain; and a second `.flex()`/`.grid()` says "Expected 1 arguments" rather than naming `display`.

## `scv()`: slot variants, one class string per slot (cssints-43rj, 2026-10-25)

The user's decision: `scv({ slots: { base, label, icon }, variants, defaultVariants, compoundVariants })` is one function,
and `button({ size: "lg" })` gives the class string of every slot (`{ base, label, icon }`), the slot recipe users know
from tailwind-variants. A variant value that is a style styles the slot named `base`; a record of styles is by slot, so
one variant can style several slots; in a compound, `class` is the base slot and a slot's own name styles that slot.

**The build is one `cv()` config per slot.** Rather than a second engine, `scvOf` (macro.ts) builds, for each slot, the
config `cv()` already takes: the slot's base, the variant values that style it, the compounds that style it, and the
config's `defaultVariants`, then calls `cvOf` on it. So the rules are `cv()`'s by construction — a variant wins over the
base, a compound over both, drops are computed by `settled()`, an overlap without containment is a build error — and a new
cv rule arrives in `scv()` for free. Two things were added to `cvOf`: a variant value may be `undefined` (a slot an scv
value does not style: the value is left out of that slot's config, while the variant keeps its key, which is what a
compound matches the props on), and a compound entry may have no style for a slot (it keeps its index in the `whens` of
`settled`, so the errors still name the entry as written). `settled` and `styleOf` take the name of the engine for their
messages (`cv()` by default, `scv() slot base:` from scv), so an overlap reads `cssints: scv() slot base: base and
variant active.yes: border-bottom and border-color overlap ...`, at the `scv()` call site.

**The client** holds `__scv({ base: { base, variants, defaultVariants, drops?, compound? }, label: {...}, ... })`, class
strings only, and `import { _scv as __scv } from "cssints"`; `_scv` (runtime.ts) builds each slot's `_cv` runtime once
and returns `(props) => ({ slot: classes })`. Nothing else ships. `scv()` is a build-time member in `named` (macro.ts), in
`group-common.ts` (every export group has it) and in `BUILDERS`, and the plugin finds the site by the import's binding as
it does for `cv()`; `runtimeImport` adds `_scv`.

**Types** (types.ts): `ScvValue<S> = Style | Partial<Record<keyof S, Style>>`, `ScvConfig<S, V>` with `slots: S` required
and the compound entry `CvProps<V> & { class: Style } & Partial<Record<keyof S, Style>>`, and
`scv<S, V>(config) => (props?: CvProps<V>) => { [K in keyof S]: string }`. Props come from `variants` exactly as `cv()`'s;
an unknown slot in a record, an unknown variant or value, and a compound without `class` are type errors, and the build
repeats the unknown slot (`cssints: scv() variant size.sm styles labl, which is not a slot: base, label`) and the missing
`base` slot for a bare style (`cssints: scv() variant size.sm is a style, and slots has no slot named base: ...`).

**Cost.** The import floor did not move measurably: `bench/unused.ts` 53 412 against the recorded 53 029, the drift every
row shows on this machine (`chain.ts` 273 741 → 274 124), so no row was re-baselined; a three-slot `scv` with three
variants and a compound in `bench/users.ts` costs 1 972 instantiations (967 380 → 969 352, +0.2 %). Editor latency on
`bench/lsp.mjs`: initialize 49 ms, first diagnostics 494 ms, an edit 221–292 ms, hover 27–79 ms (this worktree's own
install).

**The dev server's model is untouched.** No await point moved and no existing site's output changed: `scv()` is one more
kind of replacement, so `spec/runner.qnt` and its replays still describe the plugin as it is.

**Tests**: `test/scv.mjs` with `fixtures/scv.ts` (three slots, a bare-style value and a record, a boolean variant, two
compounds, drops per slot, the compound's placeholders, the call at the top of a module and an `scv()` inside a function),
`fixtures/scv-group.ts` (an export group has it), and the build errors with their call site: an overlap per slot, an
unknown slot in a variant and in a compound, a bare style with no `base` slot; `test/types/scv.ts` (props, slots, a bad
slot, a bad value, a bad default, a compound without `class`, `css.scv`) and a `wide.scv(...)` line in
`test/types/groups.ts`; `docs/API.md` "scv()". Finding: `bun run typecheck` (effect-tsrs) in this worktree reports no
TypeScript diagnostic for `test/types/*.ts` at all — a blatant `export const x: number = "x"` added to the existing
`chain.ts` is missed too — so the type tests were also checked with `tsc` 5.9
(`node ../../node_modules/typescript/bin/tsc -p tsconfig.json`) and `bunx vp lint`, which do report them (on the property
line of a multi-line call, so an `@ts-expect-error` sits inside the object, above the property).

**Left**: a `cv()` function as a slot value and an `scv()` in `compoundVariants` (both deferred by the decision); a slot
may not share its name with a variant, since a compound entry would name both with one key and the types make that entry
impossible; an `scv()` site gets no readable `cs-` class in the dev overlay, which a `cn()` or `cv()` site has; and
`scv(...)(props)` in one expression is a call of a site-root call, which the plugin evaluates as one site (name the
function first, as `const kit = scv({...}); kit(props)`).

## A lab instead of Storybook, with CSF 3 stories and the headless shell (2026-10-27)

Asked by the user ("maybe we need a Storybook variant with a cssints panel, mostly for styled UI on headless", then "CSF?",
then "and the Storybook shell itself on headless components"). **Storybook itself was ruled out by reading, not by taste**:
`@cssints/headless` is Solid 2.0.0-rc.13 and Storybook's Solid renderer targets Solid 1, so its canvas would be a port and not
a week; and the CSF Next API it links to (`preview.meta`, `meta.story`, from `definePreview` of the framework package) is a
**preview** feature that only means something inside a running Storybook — a lookalike factory here would add a fake layer and
buy no portability, since the file would still import `.storybook/preview`. Storybook 11 keeps CSF 1–3 supported ("None of
these prior formats are deprecated"), so the lab reads a **CSF 3** file: a default `meta` (`title`, `component`, `args`) and
one object per named export (`name`, `args`, `render`), which is `src/csf.ts`, ~30 lines of types. Two things the loader does
that no plain component gallery would: it builds each story's id the way Storybook does (`button--primary`: the file and the
export, kebab-cased) and puts it in the hash, so a link is a link to a story and the id survives a reload or an HMR update;
and it merges the meta's `args` with the story's and renders the component through `createComponent`, so the widget's own
state (which panel is open, which tab is disabled) comes from the args. The order inside a component is the module namespace's,
which is alphabetical — Storybook's default order too. **The shell is on headless**, as asked: the rail is a `createListbox`
(single-select, follows focus, roving tabindex, no wrapping at the ends), the dark switch a `createSwitch`, and both are styled
by the ARIA state they announce — `attr("aria-selected", "true")` on a row, `attr("aria-checked", "true")` on the track, and
`group()`/`within(attr(...))` for the knob that follows its track — so the shell exercises the same headless-to-styled path the
stories are about, instead of being a second unstyled harness. A `hashchange` listener feeds a pasted link back through the
listbox's own `clickOption`; the rail writes the hash with `replaceState`, so the back button is not a walk through the rail.
**What makes it worth existing** is the overlay, and the test proves that rather than the clicks: `apps/lab/test/lab.mjs` runs
the dev server (the overlay is dev-only) in Chrome, picks the primary button, and asserts the properties table says
`background-color: var(--color-accent)` won by a `cv()` variant class whose computed value is the button's, `padding: 10px 16px`
from `size.md`, and the classes by call at `src/components/Button.tsx:17`. Also checked: the 11 rows of three CSF files, the
story id in the hash, the meta's args reaching the widget, the arrows, and the switch flipping every token at once (light
`#ffffff`, dark `#0f1115`). **Left**: no controls panel from `args` (the devtools overlay is the panel; a controls table would
be a second one), no grouping in the rail (labels carry `Title · Story`), no deploy (the lab is a dev tool: `vp dev` and
`test:browser`, nothing in `bun run test`), and `scv()` stories are not written yet — `Button` shows `cv()` variants.

## Tokens: a leaf may be its value, and no value constructors (2026-10-28)

Asked by the user after the lab shipped: "typed utilities for tokens", something like
`createTokens({ color: t.color({ bg: t.hex("fff"), edge: t.colorMix() }) })` — or is it not worth it, or another API? **Three
things were on the table and two were turned down by reading the code, not by taste.** `t.hex("fff")`, `t.colorMix(...)` and
their like would be a **second, weaker grammar**: a value is already CSS text that the engine checks against the grammar built
from mdn-data (`#fff` through the shortcut for hex colours, `color-mix(in oklab, {color.accent}, black 15%)` with each
`{path}` in place as a value of its target's type), that gets support warnings for the targets, that flows into `check.contrast`
and into the fallbacks LightningCSS writes — a constructor would have to re-implement that per colour syntax and would not
cover `calc()`, `none`, nesting or whatever ships next, so the typed path would be the one with fewer guarantees. A
`t.color({...})`/`t.dimension({...})` group builder is a **second input format** for one thing: it cannot carry
`$description`, `$deprecated`, `$extensions` or a DTCG object value, it does not survive `{ ...primitives, ...semantic }` of two
JSON imports, and every reader would have to know which of the two a given file uses — the type walk of `Tokens<G>` and the
`collect` walk would both double for punctuation. **What was done instead is the smallest thing that removes the noise, and it
is not a new API: a leaf may be its value when a `$type` is in scope.** `color: { $type: "color", bg: "#fff", link:
"{color.accent}" }` — the form `createGlobalTheme`'s overrides already took, since there the token set is the type. That
asymmetry was the real wart the user felt: one file wrote the same colour as `{ $value: "#ffffff" }` and, four lines down,
as `"#0f1115"`. A string or a number is the leaf (a number only for `number` and `fontWeight`, so `dimension: 12` is still an
error); a DTCG object value and a token with its own `$type`, `$description` or `$extensions` stay `{ $value }`. A bare value
with no `$type` in scope is an error in the types and at build time ("a type is not guessed from the value"). **Evidence:**
`packages/cssints/test/fixtures/themes-bare.ts` writes the tokens of `themes-tokens.ts` as values and `themes.mjs` asserts the
token part of the sheet (the `@property` rules, the aliases on `:root`) is byte-identical with the names put back; the lab's
theme lost 17 `{ $value }` wrappers and now reads like its own override theme. Two type fixes came out of it: `KindAt` learned
bare leaves (an alias `"{color.bg}"` to one resolved to no token), and `Tokens<>`/`ValidGroup<>` now fold a group's own
`$type`, so a root-level `$type` reaches its leaves — a gap that only mattered once the root could hold values. **Left:** no
`token.<type>` change (a standalone token builder already exists), no value constructors, no `$root`/`$extends`/`$ref` of
DTCG, and arrays are still `{ $value }` (a `cubicBezier`, a shadow list): the rule is one sentence, "a string or a number".

## vitest browser mode and the evaluation: `cssints/eval` and an evaluation server (2026-10-29)

Asked by the user ("can anything be done about vitest browser mode not running cssints sites?"), after a styled component of
`apps/ui` could not be imported by a vitest browser test at all: even `export const box = cn(bg("#f00"))` failed, with
"the plugin helpers run at build time, once the cssints library is loaded" and later `__at is not a function`. **The cause is a
condition, not a runner**: the plugin prepends `import { __at, __site, … } from "cssints"` to every module with sites, which it
evaluates in the app's **ssr** environment; vitest's browser mode puts `browser` in that environment's `resolve.conditions`
(its own default for the client, merged into both), so `cssints` resolves to its browser runtime (`_cx`, `_cv` only) — no
`__at`, no registry, and `globalThis.__cssints` never set. A prebuild does not help: `browser` is an export condition, and the
built `dist/` carries the same `browser` branch (`dist/runtime.mjs`). **Two changes, both in the engine**: a `cssints/eval`
subpath (development → `src/index.ts`, default → `dist/index.mjs`, no `browser` key) that `instrument.ts` prepends instead of
`cssints` — the client copy of a module is pure data (`export const box = "_ajndqy _dku3ci"`), so the browser never sees it —
and an **evaluation server of the plugin's own** for a runner whose ssr environment is not one: when that environment's
conditions contain `browser`, the plugin starts `createServer({ configFile: false, root, …resolveOf })` with the app's
`resolve.alias`, `dedupe`, ssr `conditions`/`externalConditions` and `noExternal`, and evaluates there (the app's server keeps
HMR and the watcher; a build already did this). The second half took two measurements to get right: **`ssr.noExternal` must be
copied** — it is what makes Solid resolve its client build (`solid.dev.js`) when inlined, and without it the evaluation loaded
`solid-js/dist/server.dev.js` and crashed (`OBSERVE.server` with `OBSERVE` undefined) — and a runner sets that field to `true`
(vitest inlines everything), which cannot be copied because inlined CJS breaks (`require is not defined`, `lightningcss`), so the
plugin takes `cssints({ evaluation: { inline: ["solid-js", "@solidjs/web", "@solidjs/signals"] } })`: the named packages stay
inlined, the rest is external and Node loads its CJS. **On the test side**: `test.css: true` (vitest drops CSS imports, and the
sheet arrives as one), the sheet (`virtual:cssints.css`) loaded in a `beforeAll` — its content is the CSS of the modules transformed
so far, and a static import can be resolved before the components (a sheet loaded first is just the `@layer` statement) — and the views in a fixture module, since a test
file that imported `cssints` would be evaluated at build time too. Verified: `apps/ui`'s suite is 199 passed, 7 files, with
`combos.browser.test.tsx` asserting the frame radius (16/3 px through a wrapper), the mode (`data-mode="dark"` moves the card's
colour), the size cascade (`data-size="sm"` on a `group()` ancestor), `render` (props, tag, live state), and the field's ids and
`aria-invalid` on an `Input` and on a `textarea`; `packages/cssints`' own suite and `apps/lab` stay green. **Left**: the copied
item's `vitest.browser.config.ts` does not carry `evaluation.inline` yet (the registry ships the old config to the compiled
starters), and nothing reminds a project to import the sheet in a test — a copied styled item would need both.

## `appear()`: scroll-triggered presets beside `reveal()` (cssints-wyoy, 2026-10-29)

Found by `@cssints/reveal`, after [utilitybend's article on CSS animation triggers](https://utilitybend.com/blog/scroll-triggered-animation-as-the-missing-piece-for-scrollytelling-on-the-web): `reveal()` scrubs an entrance with the scroll (`animation-timeline: view()`), so a slow scroll makes the entrance slow too — it oozes. A scroll-_triggered_ animation is the missing piece: the scroll only decides _when_ a normal time-based animation plays, with its own duration and easing. `appear()` is a second chain member of the same scope, not a new package: the presets, the keyframes, the runtime entry and the IntersectionObserver fallback are `reveal()`'s, and a package for one more member would duplicate all of them. It takes the same `preset()`, `range()`, `duration()` and `easing()`, and adds `inOut()`: `play-forwards play-backwards`, so an entrance can play back out; the default is `play-once none`, which is what an entrance wants and exactly what the fallback does.

The mechanism is `timeline-trigger: --reveal-t view() var(--reveal-enter-g)` + `animation-trigger: --reveal-t var(--reveal-enter) var(--reveal-leave)`, plus `trigger-scope: --reveal-t`. **The scope is not optional.** All elements of one class share a trigger name, and without the scope the last element in the document drives every card; with it, two boxes of the same class trigger independently (measured in Chrome 156). Two different styles on one page do not collide: each kernel has its own name. The default range is `entry 100% exit 0%`: the element is fully in when the animation plays, not while it is entering.

Where a target lacks triggers (Firefox and Safari today; Chrome/Edge 146+ and Opera 130 have them, a candidate for Interop 2027) the runtime holds the animation paused at its first frame until an `IntersectionObserver` marks the element in, then it plays once — exactly the default, so `appear()`'s fallback adds no behaviour, only the pause. One script now has two gates: `._reveal-core` when `CSS.supports("animation-timeline:view()")` is false, `._reveal-enter` when `CSS.supports("animation-trigger:none")` is false, and no work when both hold. The reveal path and its tests are unchanged.

**An engine rule shaped the first version of the kernel, and was then changed.** `addKernel` failed when two kernels declared one custom property, across scopes too: `motion()` and `reveal()` could not sit in one app (`kernels motion.core and reveal.core both declare --motion-o`). The rule is now "a scope may declare a name another scope owns, but not one of its own short names beside another kernel of its scope, nor a name neither of them owns" (cssints-yi5e, below). So `appear()` runs motion's keyframes and sets motion's names (`--motion-*`), like `reveal()`, and only its own properties are its own short names (`--reveal-enter-*`), because `reveal()`'s kernel declares the scope's (`--reveal-k` and the rest) and two kernels of one scope may not share one of them. Its kernel key is `#enter`, not `#appear`: the engine refuses a private key and a member of the same name ("#appear and appear share a name"), and `uses` resolves an unhashed name to the member first. The class is `._reveal-enter`. **Cost:** none in the sheet (motion's two keyframes rules are motion's, printed once); **Left:** a `.from("--name")` method and a separate trigger element as API (a tall section triggering its children is `css.timelineTrigger()`/`css.animationTrigger()` by hand); the fallback ignores the range and `inOut()`.

## Kernels of different scopes may share a custom property one of them owns (cssints-yi5e, 2026-10-29)

`addKernel` refused two kernels that declare one custom property, across scopes too: `@cssints/motion`'s kernel sets `--motion-*` and `@cssints/reveal`'s kernel sets them as well (its presets write motion's names), so `motion()` and `reveal()` in one app was `cssints: kernels motion.core and reveal.core both declare --motion-o: a plugin picks its own short custom-property names` — a build error for a legitimate combination, measured while `appear()` (cssints-wyoy) was written: its first kernel carried a copy of motion's keyframes and values to get around it, one extra `@keyframes` pair and five properties.

The rule is now ownership. A scope's names are its namespace (`--reveal-*`); `--motion-*` is motion's. Two kernels of **one** scope may not declare one of that scope's own names: they are alternatives of one plugin, and a shared short name is an authoring mistake (`kernels twin.a and twin.b both declare --twin-w: two kernels of one scope may not share one of its custom-property names`). Two kernels of **different** scopes may not declare a name **neither** owns (`--bx-w`): two plugins picking the same free name would interfere without a word (`seams.mjs` keeps `box.core` + `ring.core`); a name one of them owns is reuse, and allowed. And a scope **may** declare a name another scope owns: that is reuse, and the two kernels can sit on one page. `appear()` now names motion's keyframes rules and sets `--motion-*`, like `reveal()`; only its own properties are its own short names (`--reveal-enter-*`), because `reveal()`'s kernel declares the scope's. One keyframes pair for the whole page, the preset classes shared between the members, and `motion()`, `reveal()` and `appear()` coexist (on different elements: each still sets the `animation`, so two of them on one element is the older "both set animation" error). The API.md paragraph on kernels, its build-error list and its reuse sentence say the same; the changeset is `cssints` minor.

## The kit is one shape: every starter styles itself, and a toolbar is a context (2026-10-29)

The six starters that still shipped a compiled sheet (`switch`, `disclosure`, `checkbox`, `radio`, `tabs`, `accordion`) now
style themselves like the four before them — `cn()`/`cv()` with the theme's tokens, states off the ARIA the widget announces
(`attr()`, and `group()`/`within()` for a chevron, a thumb, a check), and no `.ts` skin, no `.css`, no
`scripts/component-css.ts`: the sheet a copy needs is the one its own `.tsx` produces, and `theme.ts`/`tokens.ts` arrive with
the item (`theme.css` stays as the same theme for a project without the plugin). The registry generator lost the `styled`
split: every component is `kitFiles`, and `tested` decides whether the conformance test (fixture, DOM driver, browser config)
travels with it — the six keep theirs. **`Toolbar`** is the first container of the kit: `role="toolbar"` with a name,
`data-size`/`data-orientation`, and `group()` — a control inside reads `within(attr("data-size","sm"))`, so a compact toolbar
makes the buttons it holds compact without a prop on each (`combos.browser.test.tsx` holds it to 8px and 4px of padding-top).
**Left**: sibling geometry — a button group whose inner corners collapse, dividers between adjacent items — is the one thing the
contexts do not carry: `frame()` passes a radius down the tree, not sideways, and a user class has no `:first-child` (`nest()`
is kernel-only). The two ways are parts (`ButtonGroup.Item`, the container knows the index) or a small `@cssints/group` member
whose kernel uses `nest("& > * + *")`; not chosen yet.

## Sibling geometry is the child's, read off an ancestor's marker (`ButtonGroup`, 2026-10-30)

The two ways considered for a button group were parts (`ButtonGroup.Item`, the container knows the index) and a small
`@cssints/group` member with `nest("& > * + *")`. Both are wrong here, and the reason is the layer model. A kernel's rules
live in `_.k`, below every class layer, so `nest("& > *")` in a kernel **cannot** square a corner or collapse a border the
child's own class sets — the child always wins. And a container cannot count or clone its children either (Solid creates
them after the container's function runs; JSX is already a node).

What works is the third thing: the **child** carries the sibling rules, and an **ancestor marker** gates them. `ButtonGroup`
marks itself `group("row")` or `group("column")`, and `Button` has

```
within(attr("data-part", "button-group"), "row")(…, firstChild(…), lastChild(…))
```

which compiles to `:where(._g-row[data-part="button-group"]) ._b:first-child` — a condition on the button's own class, in a
later layer than its base, so the corners it shares with a neighbour are the group's. `data-part` is what keeps any other
`_g` ancestor (a toolbar, a disclosure) out of it. The container draws nothing at all: no frame, no background, so a `quiet`
tone keeps its look and the focus ring is not clipped (which is why `overflow: clip` on the container was rejected).

Two rules the button gives up inside a group: every corner is square first, then `:first-child` brings back the two on the
start side and `:last-child` the two on the end side (one child is both, so a lone button in a group keeps its radius); and
every button after the first slides 1px into its neighbour (`margin-inline-start: -1px`), so the two 1px borders between two
buttons become one line. **Left**: the first button slides 1px too, so the row sits 1px left of the group's box (invisible,
but it is 1px); a nested `ButtonGroup` inside a group is read as the same group, since the marker inherits down the tree.

The same shape is what the kit's other containers already use (`Toolbar`'s `data-size` via `within()`), so the kit has no
container that selects a child: it has classes that read the container. `ButtonGroup`'s size cascade works the same way, and
it needs both markers (`group()` for `data-size`, `group("row")` for the geometry).

## The native targets that need no graphics stack run in CI (`native`, 2026-10-30)

`bun run test:native` was local-only, and eight commits of `native/browser` work (Dialog, List, Field, notifications) landed
on master with nothing but `release:check` behind them. The suite cannot simply move to `ubuntu-latest`: it needs brew's SDL3,
SDL3_ttf, SDL3_image and ThorVG (not in Ubuntu 24.04's archive), its stored frames are a Mac rasteriser's, the termbox2 checks
are `script(1)` with BSD flags, and the Sensors page's C is generated through the Solid renderer, whose `libui` is a `bun:ffi`
dylib built from SDL3 and ThorVG — so even `generator/page-to-c.ts` fails on a machine without it (measured: the generator
imports `solid/src/ffi.ts`, which `dlopen`s the dylib at module load).

What is left is the half that runs anywhere, and it is the half that rots silently: the Clay header of a styles module, the C
compiled and run against `clay.h` (now `native/check.sh`, one source for `test.sh` and CI), the focus manager's Tab order and
walk, and the headless widgets against the ported Quint scenarios (1084 tests). `.github/workflows/native.yml` runs
`native/ci.sh` on every push and pull request that touches `native/`, `packages/cssints/src`, `packages/headless` or
`packages/apg-specs`. **Left**: the frames keep their Mac-only check, so a rendering regression on another platform is
still found by a person; a `libui` on Linux (SDL3 and ThorVG built from source) would change that.

## The generator opens `libui` at its first call, so CI checks the committed C (2026-10-30)

`native/generator/page-to-c.ts` is a Solid page rendered at build time, and the page imports `solid/src/entry.ts`, which
imported `solid/src/ffi.ts`, which called `dlopen` on `build/solid/libui.dylib` **at module load**: the dylib is built by
`solid/native/build.sh` from SDL3 and ThorVG (brew, macOS only), so on a machine without that build the generator died
before it generated anything — `error: Failed to open library ".../native/build/solid/libui.dylib": dlopen(...): no such
file ... at native/solid/src/ffi.ts:5:24`. That is why `native/check.sh` covered only the Clay headers, and the step that
catches a stale golden — regenerate the Sensors page's five files, `cmp` them with `examples/sensors/*.c`, compile and run
`gen.c` against the hand-written `page.c`, compile `InlineDemo.tsx`, grep the `--text` hook — ran on a Mac only. The fix is
in `ffi.ts`, which every page module passes through: `dlopen`'s table moved into `open()`, and the exported `ui` wrappers
go through `lib()`, a memoised open, so the library loads at the first call that needs it and never at import; the six
members that were the symbol itself (`begin`, `wheel`, `close`, `end`, `draw`, `windowPresent`) are one-line forwarders,
because a stored function reference would have opened it while the `ui` object was built. A missing library is still
fatal where it is used: dlopen's own error, naming the path, on the first native call, so nothing degrades silently. The
cost is one nullish check per FFI call and one memo slot; the wrappers are the same closures as before. Chosen over
installing SDL3 and ThorVG on Linux, which would make a graphics stack a build dependency of a text generator and would
still leave the frames a Mac rasteriser's: nothing the generator does needs the dylib, so the load was in the wrong
place. `native/check.sh` now holds the page-to-C steps (moved out of `native/test.sh`, which calls the shared script and
keeps the frames), `native/ci.sh` runs it unchanged, and the workflow's header says so. **Left**: the frames still need
SDL3 and ThorVG on a Mac; a `libui` that builds on Linux would move those too.

## The kit's `data-mode="dark"` is a mise-en-mode look (apps/ui, 2026-10-30)

The kit's theme wrote the dark mode twice: `createGlobalTheme(t, media("(prefers-color-scheme: dark)"), darkTheme)` for the
system preference, and `createGlobalTheme(t, '[data-mode="dark"]', darkTheme)` for the scope a page sets. Both rules landed
in `_.k`, so a host that wanted its own theme on the same marker was at the mercy of sheet order: with the kit's module
evaluated later, `createGlobalTheme(t, '[data-mode="dark"]', { color: { page: "#000" } })` still painted the kit's
`#1b1b1b`. The scope is now `look(t, "dark", "app", darkTheme)` of `@cssints/mise-en-mode`: the sheet declares
`@layer app, author, viewer` after the engine's layers, so a host's `author` or `viewer` look on `dark` fills over the
kit's value by value instead of racing it, and `data-mode="dark/color"` moves the colours alone (the overrides split by
aspect, one theme rule each). The media query keeps `createGlobalTheme`: a look is a `data-mode` scope, and the system
preference is not one, so there is nothing to write as a look there. Weighed and left: `theme.css` (the same tokens as
plain CSS for a project without the plugin, from `node scripts/theme-css.ts`) carries no `data-mode` scope and still does
not; a faithful one would put the whole plain theme in layers, because an unlayered `:root` beats a layered look on
`<html data-mode="dark">`, and the flat file is right for its purpose (every token on `:root`, the media queries beside
it). Cost: every registry item now depends on `@cssints/mise-en-mode` (`apps/ui/package.json`,
`scripts/registry-json.ts`), the dark scope prints three theme rules instead of one, and the sheet gains the `@layer app,
author, viewer;` statement. `combos.browser.test.tsx` ("follows the mode the card sits in") and the contrast checks are
unchanged and green.

## The kit's first overlay: a layer, a wash and a panel (apps/ui, 2026-10-30)

The kit had no element above the page — no `z-index`, no `position: fixed`, nothing to open over a card — so `Dialog`, the
first APG pattern of `@cssints/headless` that needs one, is also the kit's overlay decision. Three boxes, not one: a layer
(`position: fixed; inset: 0; z-index: var(--z-dialog); display: grid; place-items: center; padding; overflow: auto`) holds
the page still and centres; the **backdrop** sits in it as an absolutely positioned box with the wash, and takes
`createDialogModal`'s `backdropProps` — a click on it is a dismiss, and it must not be an ancestor of the panel, because the
headless closes on any click it sees; the **panel** is `position: relative` (a positioned box paints over a plain one) and is
a `surface()` and a `frame()` like a card. The panel scrolls inside itself (`max-height: calc(100dvh - 2 * 16px)`), so a long
dialog never grows past the viewport.

The wash is a token (`color.scrim`, `oklch(0 0 0 / 0.35)`), and so is the stacking (`z.dialog: 20`); both are in
`theme.css` — the plain file's dark block stays as it was, because its overrides are the scales, and the flat `page` value
already did not follow the mode there (a pre-existing gap of the plain artifact, unchanged). `z-index` takes an
`<integer>` and a `number` token is not one (`TS2345` from the engine: `grammar auto | <integer>`), so the class reads
`var(--z-dialog)` by hand rather than the token value: the knob is still the theme's, the type is not.

Three smaller decisions, each measured against the kit's own shape. The panel names itself with `aria-label` from the
required `label` prop and **not** with `labelledby`: a look-up of a title id would dangle whenever the host renders its own
heading, while a prop cannot. The description is a prop, not a part (like `Field`'s `hint`), always rendered with the id
passed as `describedby` and `hidden` when absent: an `alert` (role `alertdialog`) needs a description in APG, and a reference
to a missing id is worse than an empty one. `Dialog.Trigger` and `Dialog.Close` render a `Button` by default, as `Field`'s
control renders an `Input`, so the button keeps `data-part="button"` and the trigger is found by `aria-haspopup="dialog"`.
Focus goes into the panel on open (it is `tabindex="-1"` and has no ring of its own) and back to what had it on close, with
the page's scroll locked meanwhile — `combos.browser.test.tsx` covers the name, the description, the stacking, the scroll
lock, Escape, the backdrop click and the focus. **Left** (the portal is done since, "The dialog's layer is portalled out
of the view"): no nested-layer handle: a popover over a dialog wants the next `z` value.

`packages/apg-specs`. **Left**: the frames and the generated C keep their Mac-only check, so a rendering regression on another
platform is still found by a person; a `libui` on Linux (SDL3 and ThorVG built from source) would change that.

## The starter smoke checks every item of the repo's registry (2026-10-30)

The starter smoke (`scripts/starter-smoke.mjs`, the `ui` workflow's last check) added `@cssints/switch` from the live registry
and ran its copied test, so one item stood for thirteen, and an item added in the same commit could not be checked there at
all: `packages.cssints.dev` is deployed from master a few minutes after the run. It now serves `apps/ui/r` from a `node:http`
static server on an ephemeral port, points the copy's `components.json` at that server and adds every item of `r/registry.json`
by its `@cssints/<name>` address (the namespaced form, so `components.json` is part of what is checked). One `npm install`, one
`npm test` for every copied `*.browser.test.tsx`, one `npx tsc --noEmit` over the copy; the live `@cssints/switch` is added
last, so the published JSON and the CDN are still exercised. `tested` is read off the item's files, so a new item is covered
without editing the script. About 1.5 to 2 minutes locally, one browser run.

The first run found the chain broken in five places, none visible with the old live switch (an item from before the starters
were rewritten): every item imported its kit files one level up (`../theme.ts`, `../render.tsx`, `../input/input.tsx`) — true in
`src/registry/<name>/`, wrong in the flat `src/components/ui/` copy, where the plugin could not load `../theme.ts`, so
`registry-json.ts` rewrites those three specifiers when it flattens; the template pinned `@cssints/headless`, `cssints` and
`@cssints/apg-specs` at `^0.6.0`, and npm's caret stops at 0.6.1, which has no `createTokens`, `check` or `media` (the eval
failed with `Cannot destructure property 'check' of … as it is undefined`), so they are `^0.12.1` now, the items'
`@cssints/apg-specs` devDependency with them; the template's `vitest.browser.config.ts` was the pre-skins one, without
`evaluation: { inline }`, `test.css` or the sheet, so the radio's ariakit clicks and the switch's clicks read a state the
page never changed (194 tests pass with the working config, 17 switch
tests fail without the sheet); the tested item shipped apps/ui's own config, whose `setupFiles` names `src/registry/sheet.ts`,
a path a copy does not have — it ships the template's config and `src/sheet.ts` now; and the runner was vite-plus 1.0.0 with
`@vitest/browser-playwright` 5.0.1, which reloaded the page mid-test when it first discovered the `cssints/derived` the plugin
injects, so both are the repo's versions now (1.4.0, 5.0.5) and that subpath is in `optimizeDeps.include`.

**Left**: the live registry still serves the pre-2026-10-29 items until the deploy runs (the live add writes the old
`switch.css`), so that last step proves the CDN and the published JSON, not the current components; the template's test run
still prints "multiple instances of Solid" while every test passes, which is the runner's warning rather than a failure.

## Seven small kits items: a rule, a label, a placeholder, an alert, a meter, a breadcrumb, a tree (apps/ui, 2026-10-30)

The kit had the form controls and three containers, and nothing for the small things a page is made of. Seven items now:
`Separator` (`role=separator` with `aria-orientation`, or a decorative `role=none`), `Badge` (three tones), `Skeleton`,
`Alert` (`createAlert`), `Meter` (`createMeter`), `Breadcrumb` (`createBreadcrumb`) and `Treeview` (`createTreeview`). All
styles are `cn()`/`cv()` over `t`; every state a widget has is read from the ARIA it announces, and no token was added.

Four decisions. **The pill is `999px` in `Badge` and in the meter's track**: `t.radius` stops at 16px, and a pill must be
rounder than half of its own height whatever that height is, so it is a value by hand rather than a step that would be wrong
at a larger size. **The meter has no thresholds**: `createMeter` does not take `low`/`high`/`optimum`, so there is no state to
paint beside the value, and the fill's width is an inline percentage from the primitive's `percent()` because CSS cannot do
arithmetic on `aria-valuenow` — the attribute and the fill are two reads of one number, and `combos.browser.test.tsx` drives
both at once. **The alert's message is read at mount**: `createAlert` takes its first message as an initial value and `show()`
for a later one, so the item documents a mount as the announcement and hands the controller to `onReady`; parts are
`AlertTitle`/`AlertBody`, and `tone="invalid"` paints the rule and the title with `t.color.invalid` through the root's group
marker. **A decorative separator is styled from `data-orientation`**, not from `aria-orientation`: `role="none"` may not carry
it (ARIA on a presentation role is ignored), so the ARIA is only on the real separator and the look reads the prop on both.

The tree stayed in the batch: the primitive owns the roving tabindex, the expanded and selected flags and the levels, so the
port is a flat list of `treeitem`s painted from `aria-level`, `aria-expanded` and `aria-selected`, plus the focus sync the
headless fixture also needs (the primitive moves its roving node; the host moves the DOM focus). **Left**: a row deeper than
the third level keeps the third level's indent; the alert has no dismiss button (the primitive's `dismissProps` waits for a
page that wants one); the skeleton's pulse is the only motion in the kit, and the item reads `prefers-reduced-motion` once.

## The plain `theme.css` carries the whole theme again (apps/ui, 2026-10-30)

`scripts/theme-css.ts` walks the token data and writes a custom property per leaf, but it only took leaves spelled
`{ $value }`. A theme override is a plain value (`darkTheme.color.page = "#1b1b1b"`, and every entry of
`forcedColorsTheme`), so `theme.css`'s dark block carried the scales only — `--color-page` and `--color-surface` stayed
light on a dark page — and the forced-colors block was empty. The generator now writes a string leaf too, so the file a
no-plugin project reads is the whole theme: 194 lines instead of 148, with `--color-page: #1b1b1b` in the dark block and
`--color-page: Canvas` under `forced-colors`. Found while the guide pages documented the limit as a fact
(`#theming`, "theme.css, the plain twin"); the paragraph now says what is genuinely missing, the layer model, which a flat
file cannot express. `theme:check` compares bytes, so the regenerated file is the one CI sees.

## A red release that had already published (2026-10-30)

`0.14.0` went out complete — 27 packages on npm, each with a provenance attestation, 27 tags pushed — and the next two release
runs still failed, on 4 packages at a time: `E409: Cannot publish over previously staged version "0.14.0"`. The cause is two
pushes in a row. Each runs the workflow (`concurrency: release`, not cancelled), and the second one reads the registry ~50 s
after the first published: `changeset publish` decides those versions are still unpublished (the stage entry still exists) and
publishes again, which npm refuses. A release that is on the registry is not a failure, so `release:publish` is now
`scripts/publish.mjs`: it asks the registry for every package's exact version first (all there: print, push tags, exit 0), runs
`changeset publish` otherwise, and after a failure asks again — only a version that is genuinely missing makes the job red. The
probe is 27 `HEAD` requests, about a second. **Left**: the underlying npm behaviour is staged publishing, which is why a publish
can be "staged but not yet on the registry" at all; a trusted publisher allowed to `npm publish` directly (the "Allowed actions"
box, unset on connections created after 2026-09-03) would remove the race instead of tolerating it.

## Menus and tooltips float from an anchor, not from a measured rect (apps/ui, 2026-10-30)

`Menu` and `Tooltip` are the kit's first elements that must sit next to their trigger rather than in the flow, and the kit
still has no portal (the Dialog entry's "left"). The two honest ways to place one were weighed. Measuring
`getBoundingClientRect()` and writing `position: fixed` needs a read on every open plus a listener on scroll and resize (a
scroll with the menu open would leave it behind), and it still loses inside a transformed ancestor; it also needs an effect
that writes styles before the first paint, or the menu flashes in the corner. The anchor wrapper needs none of that: one
`<div data-part="menu-anchor">` (or `tooltip-anchor`) around the trigger and the content, `position: relative;
display: inline-flex`, and the content is `position: absolute` at `inset-block-start: 100%` with one `space-1` of margin. No
JavaScript reads a rect, there is no listener, and the content follows the trigger through any scroll or layout change for
free — which is what a copy-paste component should do.

**Cost**: the caller gets a box the layout did not have (a wrapping element around the trigger, in the flow), and an
ancestor with `overflow: hidden` clips the content — in this kit that is the Dialog panel, which scrolls
(`overflow: auto`), so a menu opened near the panel's edge is cut off rather than repositioned. The content also cannot flip
above the trigger when the viewport ends.

Stacking is a token, next to `z.dialog`: `z.popover: 10` under `z.dialog: 20`, and `theme.css` carries both. A tooltip over
a dialog or a menu inside one still paints over the page, because the dialog's layer (`z-index: 20`) is the stacking context
and everything in it paints above the page. `z-index` takes an `<integer>` and a `number` token is not one, so the two
classes read `var(--z-popover)` by hand, as Dialog does for `var(--z-dialog)`.

**Left**: a real floating layer — collision handling (flip, shift), viewport clamping, a portal — and the max height a long
menu would need to scroll inside itself instead of running past the viewport.

## Menu and Tooltip: the primitive owns the state, the kit owns the DOM (apps/ui, 2026-10-30)

`createMenu` declares its items up front (`items: string | MenuItemInput[]`, because typeahead searches their labels) and
announces one roving tab stop, `tabindex="0"` on the highlighted row. So `Menu` takes the items once and a row names its item
by `index` (`<MenuItem index={0} />`), its content defaulting to the declared label: the label is written once, and the row
is still a part with `render` and `data-part="menu-item"`. The highlight is that tab stop — `attr("tabindex", "0")` — not a
`data-highlighted` of the kit's own, so a pointer hover and an arrow key move the same thing. `<MenuContent />` with no
children renders one row per declared item; children are the custom list. As in Tabs, the kit moves the DOM focus to
whatever the primitive reports as focused (`focusLevel`/`focusIndex`), and Escape then lands on the trigger because the
primitive goes back to level 1. The dismiss the primitive does not own is one `pointerdown` listener on the document,
ignoring anything inside the anchor. `createTooltipGroup` takes the trigger elements and returns props, so `Tooltip` is one
group of one trigger.

Two decisions inside the tooltip. The bubble is `t.color.text` on `t.color.page` — the inverse of the page in both modes,
already gated at 7:1 — rather than two new colour tokens. And the hide is delayed by the primitive's own `hideDelayMs` (300
ms), scheduled by the host: the bubble sits one `space-1` under the trigger, so a pointer crossing that gap leaves the
trigger and the primitive's built-in `hideTimer` would drop the bubble before the pointer reached it, which fails WCAG
1.4.13 (hoverable). `Tooltip.Content`'s own `pointerenter` cancels the timer and keeps it up.

**Left**: no controlled open for the menu (`createMenu`'s `value` is the packed checked state, a different axis, and the open
state is uncontrolled), so there is no `open` prop to offer; no submenus, no checkbox or radio items, no separators (the
primitive has none of those in the plain menu); no show delay (both open immediately on focus and hover; `showDelayMs` and
`showTimer` are exposed for a page that wants the 600 ms default). Typeahead is not an addition here: it is the primitive's
own buffer, fed by a letter key in the content's handler.

## The select reuses the menu's anchor, the textarea is the input on many lines (apps/ui, 2026-10-30)

`Select` is the kit's third floating element, so it takes the anchor decision of the first two rather than a second
mechanism: one box around the trigger and the list (`position: relative`), the list `position: absolute` under it, and the
`z.popover` token. Nothing measures a rect, there is no scroll or resize listener, and the list moves with its trigger. It
inherits the cost the Menu entry states: the wrapper is a box the caller's layout did not have, and an `overflow: hidden`
ancestor clips the list. The list comes from `items`, as on `Menu`, not from a children-based `SelectOption`: `createListbox`
needs every label and id up front (typeahead searches the labels, the option ids come from the base id), and the trigger needs
the label of the chosen index to show it. A row is still a part — `<SelectOption index={0} />`, with `render`, its
`data-part`, and the declared label unless `children` says otherwise — so a custom row is a custom row and not a second list.

`createListbox` is a listbox, not a combobox: it owns the selection, the one roving tab stop, the arrows, Home and End, Enter
and typeahead, but it has no open state and no Escape. `Select` therefore owns the open signal, Escape (which closes and hands
the focus back to the trigger), Tab (which closes without moving the focus) and the `pointerdown` outside the anchor (which
closes without stealing the focus from what was clicked), the same split as `Menu` for its dismiss. The content moves the DOM
focus to the row that holds the tab stop, and a chosen row closes the list and returns the focus to the trigger. The
highlight is read off the roving tab stop (`attr("tabindex", "0")`), the choice off `aria-selected` and the disabled row off
`aria-disabled`: the kit keeps no copy of the active index.

`Textarea` is small on purpose: the same skin as `Input` — border, padding, radius, focus ring, `aria-invalid` border — plus
`resize: vertical` and a minimum height, in its own file. Importing `Input`'s class would have made a registry copy pull
`input/input.tsx` in for a few declarations, and the registry flattens a kit import into the copy. The duplicate is the cost:
a change to the field skin is two edits. `Field.Control render={(props) => <Textarea {...props} />}` hands it the id, the
described-by ids and `aria-invalid`, and the component paints the invalid state from that attribute.

**Left**: no controlled open for the select (`Menu` has none either; `defaultOpen` and `onOpenChange` can come with a page that
needs them); no max height or scrolling inside a long list, no portal and no flip above the trigger (the same "left" as the
menu); the placeholder has no colour of its own; a space typed into a typeahead buffer still closes the list as a choice; the
textarea does not grow with its content (no `field-sizing`).

## Three form controls: slider, spinbutton and a checkbox group (apps/ui, 2026-10-30)

The kit had `Checkbox`, `Switch` and `RadioGroup` but no control that holds a number, so three registry items now sit on the
headless primitives: `Slider`, `Spinbutton` and `CheckboxGroup`, each one `.tsx` with `render` on its parts, `data-part` on
every box and the states read off the ARIA the widget announces.

The slider. The rail is the `data-part="slider"` box and takes `createSlider`'s `trackProps`; the fill and the thumb are
decoration over it, the thumb being the announced `role="slider"`. CSS cannot compute a share of the rail from
`aria-valuenow` (an arithmetic turn of `attr()` inside `calc()` is not shipped), so the fill's width — a height when
vertical — is an inline percentage of the same `aria-valuenow`/`aria-valuemin`/`aria-valuemax` the thumb announces, as
`Meter` does with the primitive's `percent()`. A box cannot read an attribute of its child either, so the rail copies the
announced `aria-orientation` to `data-orientation`: the fill's vertical geometry reads it through `within()`, and the thumb
paints its own from `aria-orientation`. The primitive has no disabled state: the kit adds `disabled`, announces it as
`aria-disabled` on the rail and the thumb, and drops the key and rail presses.
Multi-thumb (`slider-multithumb.ts`) is left out on purpose: the primitive has no `trackProps` — a rail press names the
thumb — so the port is not the same component, and a two-thumb range waits for that.

Spinbutton. The primitive owns the text draft (Enter commits, Escape reverts, blur commits), the stepped keys and the
steppers' labels; at a bound it announces `aria-disabled` on the stepper, and only that announced state sets the native
`disabled` and paints it. Composition with `Field` needed one thing: `Field.Control` hands its id (`<base>-control`) to the
control, and `createSpinbutton` makes `<base>-input`, so the kit lets the caller's `id` win on the input — the label's `for`
resolves without a second prop. The field's `aria-invalid` is OR-ed with the primitive's draft-invalid rather than
replacing it, and `aria-describedby`/`required` cross unchanged. There is no `disabled` in the primitive here either, and
the item does not invent one.

CheckboxGroup. `createCheckboxGroup` is the APG tri-state controller: exactly three child values, the derived
all/none/mixed parent, and the "remember the last mixed combination" cycle. Its `childProps` are a `role="checkbox"` with a
focus model of its own, so the kit uses the primitive's state (the checked subset, `parentChecked`, `click`) with the
kit's existing `Checkbox` per value instead: the `aria-checked` of each box is the primitive's bit (the item lists
`@cssints/checkbox` in `also`). The primitive has no label and no error state: `label` names the group with `aria-label`,
as `ButtonGroup` and `Toolbar` do, and a form-level error stays the host's element. The primitive's wrapping Tab is not
wired — the kit `Checkbox` owns focus and the boxes keep the browser's tab order.

`combos.browser.test.tsx` proves the three compositions: an arrow key on a focused thumb moves `aria-valuenow` and the fill
together, the spinbutton stops at its maximum with the stepper disabled there and takes `Field`'s id, and a box toggles in
the named group without the others. **Left**: no drag on the slider (the primitive models a rail press only), a vertical
rail has a fixed `space.10` height a page overrides with its own class, and the spinbutton's steppers are not tab stops
(the primitive's `tabindex="-1"`).

## The select is a select-only combobox, and the kit no longer owns the popup (apps/ui, 2026-10-30)

`Select` was written on `createListbox`, which is a listbox and not a combobox: it has no open state and no Escape, and
it announces a roving tab stop. So the kit owned the open signal, Escape, Tab, a `pointerdown` listener on the document
and the DOM focus on the active row. `@cssints/headless` has the pattern the APG specifies for exactly this component —
`createCombobox` with `filter: false` and `autoComplete: "none"`, mirroring `specs/apg/combobox-select-only.qnt` — so
the item now sits on it and all five mechanisms are deleted. What the primitive owns: the open state,
`aria-expanded`/`aria-controls`, the active option as `aria-activedescendant`, the arrows, Home/End, PageUp/PageDown,
typeahead, Enter/Space/Tab/Alt+ArrowUp, the blur that commits and closes, Escape, and the commit from an option click.
What the kit keeps: the anchor the popup floats from (the menu's `position: relative` box and `z.popover`), the surface
and the highlight, the label, `items`, `value`/`defaultValue`/`onValueChange` as indices, `SelectOption` with `render`
and `data-part`, and the label on the trigger. The primitive's value is a string, so an option's value is the kit's
index as a string and `onValueChange` maps it back.

The button is the combobox. A select-only combobox has no text input, so `SelectTrigger` passes `comboboxProps` to the
same `Button` — `role="combobox"` replaces the button's implicit role, which ARIA allows for a select-only combobox, and
the button keeps the native focus, so `tabindex="0"` comes from `Button`. `value`, `onInput` and `aria-autocomplete` are
an input's and are left out: a button has no editable value, and the typeahead runs off the key handler the button does
receive. The props go through `merge()`, not a spread, so the primitive's getters stay live.

The highlight is `aria-selected`. The primitive marks the visually focused option with it while the popup is open (that
is the APG example's contract), so the row's class paints `attr("aria-selected", "true")` and the kit keeps no copy of
the active index; the roving tab stop and its `:focus-visible` rule are gone because no row is ever a DOM tab stop. The
click outside is no longer a listener: a press outside moves focus, the combobox blurs, and the primitive's blur commits
the active option and closes. `onFocusRelease` is wired to blur the active element for Tab, as the primitive asks of a
DOM host.

`combos.browser.test.tsx` follows the new mechanism: DOM focus stays on the button, the arrow key moves
`aria-activedescendant`, Enter puts the label on the trigger, Escape closes with focus where it was, and a click outside
(the blur) closes and commits.

**Left**: no `disabled` options and no `SelectProps.disabled` — the primitive has no notion of one, and announcing
`aria-disabled` while Enter still commits it would be a lie; the chosen option has no mark while the highlight is
elsewhere (its label is on the trigger); no controlled open; Tab follows the primitive, which commits, closes and
prevents the browser's own tab move, so the focus lands on the body rather than the next control — a real fix belongs in
the primitive.

## Slider and spinbutton: `disabled` in the primitives (apps/ui, 2026-10-30)

The three form controls above exposed the gap: the kit's `Slider` announced `aria-disabled` on the rail and the thumb and
dropped the key and rail handlers one at a time, and the `Spinbutton` item said a host disables the control by not
rendering it. Both primitives now take `disabled`.

It is a plain option, not a controlled one: a host toggles its own signal and the primitive reads it on every attribute
read and every event, so `aria-disabled` and the guards move together in the same tick; there is no `setDisabled`.

The slider's thumb announces `aria-disabled="true"` and keeps `tabindex="0"`, because the APG slider's tab stop is the
thumb and `createButton` already answers "disabled" the same way (focusable, inert). Every key and every rail press is
dropped before it becomes a request, so `onValueChange` never fires and `keyDown` returns `false`, which leaves nothing
for the host to `preventDefault`.

The spinbutton's field announces `aria-disabled` **and carries the native `disabled`**: its documented element is an
`<input>`, so the platform's form-control rule applies (not focusable, not submitted) and the primitive still guards
typing, spin keys, the Enter/blur commit and both steppers for a host that renders a non-native `role=spinbutton` element.
Both steppers announce `aria-disabled` whenever the widget is disabled, on top of the spec's at-bound rule.

The kit dropped its shims: `Slider` no longer wraps `onKeyDown` / `onPointerDown` and no longer writes `aria-disabled`
itself — the rail copies the announced value off the thumb, the same way it already copied `aria-orientation` (a box
cannot read an attribute of its child) — and `Spinbutton` passes `disabled` through and paints the field and the
steppers from the announced attribute.

**What the specs cannot carry.** `specs/apg/slider.qnt` lists disabled under its deliberate omissions, and
`spinbutton.qnt` models the steppers' at-bound state only (`DisabledOnlyAtBound`). Neither machine has a `disabled` var,
so neither carries the invariant this adds: **while disabled, no key, typed draft or click changes the value, and both
steppers announce `aria-disabled`**. Expressing it means a `disabled` var in every action of both machines (every action
assigns every var), a `setDisabled` configuration event and a bridge step; the smaller honest thing is the DOM test,
`packages/headless/test/slider.browser.test.tsx` and `spinbutton.browser.test.tsx`, which hold the primitive to it (an
arrow key, a rail press, a typed draft, both steppers, and `aria-disabled` on the announced props). `DisabledOnlyAtBound`
stays true of the widget, because a disabled widget has no value at a bound that changes it: the model does not
contradict the extension, it just does not see it.

**Left**: `disabled` is not a scenario config, so the differential walk always runs enabled (the bridges throw
`Unsupported` for it), and a disabled slider still cannot be dragged, because dragging is not modelled or shipped.

## Tabs: close and rename (docs playground, 2026-10-30, cssints-gdv2)

The docs playground's file tabs add, close and rename files, and `createTabs` only selected. The choice was an
**extension of the one primitive**, not a second one and not a flag soup in `createTabs`'s core: `closable` and
`renamable` are off by default, so the plain tablist and every scenario file are untouched, and the capabilities ride on
`closeProps` / `renameProps` plus the requests `onClose(index)` / `onRename(index, label)`.

**The primitive owns no list.** It has never known tab contents and still does not: a close or a rename is a request,
the host removes or renames and passes `items` / `label` again. `label(index)` was the one new read the buttons needed —
"Close <label>", "Rename <label>", and the draft the inline input starts with — and both it and `items` are read lazily,
so shrinking the host's list moves the bounds, the roving tab stop and `firstEnabled` with it. That last part is a
behaviour change to the plain widget: `items` used to be captured once at creation.

**Close.** The close button is `tabindex=-1`: a tablist's stops are its tabs, so the button must not add one. The
keyboard path is Delete on the focused tab. Focus after a close is decided here, not left to each host: the tab that slid
into the closed one's place (the following tab, so the index is unchanged in the shortened list), or the previous tab when
the last one closed; `focusAfterClose(index)` returns that index and the host focuses it after its removal lands. Closing
the last remaining tab is refused, as `tabs.qnt` already refuses an empty tablist, and closing the selected tab asks for
the tab that takes the focus, the spec's "a deleted selected tab hands selection to the tab that receives focus". What the
primitive cannot do is keep index identities across a removal before the selection (the host's list is names/ids to it),
so a host that closes a tab before the selected one adjusts its own selection; the playground selects by name.

**Rename.** A double click starts it; the tab renders `inputProps` (a text field) instead of its label. Enter commits,
Escape reverts, and blur commits — the click that leaves the field is the commit, the same rule `createSpinbutton` uses,
and an empty label cancels instead of leaving an unnamed tab. While editing, the input owns the keys: `keyDown` returns
before the roving switch, so arrows and Home/End do not move the tablist under the caret, and the same guard covers a
keydown that bubbles from the input to the tab. The tab cannot be a `<button>` while it holds the input (interactive
content), so the README's sketch swaps it for a `role="tab"` element; `begin(index)` starts a rename programmatically for
a tab the host has just added, after `focusTab(index)`.

**What the spec carries.** `tabs.qnt`'s `deletable` flavour already models the Delete key, the focus to the following tab
(previous when last), the refused last tab and the selected hand-off, so those decisions follow the model; the rename, the
callbacks and the close button are not modelled at all. The spec's `Delete` step is not in any ported scenario file
(`deletable` is always false in them), so `packages/headless/test/tabs-close.browser.test.tsx` is the oracle for the whole
extension: the buttons' tab order, Delete, both focus cases, the refused last tab, Enter / Escape / blur, arrows while
editing, and the plain tablist still walking and ignoring Delete.

**Left**: no `deletable` scenario file (the model can carry it, the ported scenarios do not), no controlled close, and
add-a-tab stays the host's (append, then `focusTab` + `begin`); nothing about the model or a `setItems` was needed.

## The two ARIA gaps the form-controls kit hit: a menu's open state and a group's name (packages/headless, 2026-10-30)

The kit shipped `Menu` and `CheckboxGroup` with host-side workarounds: a menu that could not be controlled, and a group
whose `label` the kit applied as `aria-label` itself because the primitive had no name and no error state. Both are ARIA
plumbing, not new behaviour, and both are now in the primitives.

**`createMenu` takes the open state as a request/commit pair.** `open` (+ `onOpenChange`) for a host that owns it,
`defaultOpen` for the one that does not, built on `src/controllable.ts` as `createCombobox`, `createDialogModal` and
`createListbox` do. Every intent that opens or closes is a request: the trigger's click, Enter / Space / ArrowDown /
ArrowUp, Escape, an item's activation, Tab, and the programmatic `openMenu` / `closeMenu`. `menu-button.qnt` already
models exactly this axis (`controlled`, `accepting`, `valueProp`, `requested`, `outcome`, `requests`, and
`ControlledFollowsProp` / `RejectedRequestUntouched` / `AcceptedRequestCommits`), so **no spec change was needed to add
it** — the walk was simply not wired to it, and the fixture's `setValue` / `hostToggle` were inert. Both are wired now:
`menu-button.browser.test.tsx` runs the differential walk uncontrolled, accepting, holding, and controlled-open, plus two
plain cases (a holding host ignores a close and Escape / an activation, an accepting one moves the focus with the state).

The spec's invariant `ExpandedIffFocusInMenu` decided the implementation: the focus level is derived from the open state
(2 exactly while open), so there is one state to request and one place to move the focus. A rejected request reverts the
whole transition, focus included, which the walk checks; a request is a no-op when the intent equals the state, so
`onOpenChange` fires only for a real change (the spec's `moves`). One spec change _was_ needed, and is minimal: the model's
`setValue` moved the focus to the first item / the trigger even when the host wrote the value it already had, and no widget
can observe that write — a signal set to its current value notifies nothing. The focus assignment is now guarded by
`v != menuOpen`, which keeps every invariant; regenerated with `generate:all`, and only `menu-button.{qnt,model,scaffolding}`
moved.

**`createCheckboxGroup` gets `createField`'s contract for its name, its description and its error.** `label` is
`aria-label`, `labelledby` names the host's own label element (a `role="group"` is not a `<label for>` target, so the
field's `labelProps.for` is not reused), `describedby` is appended after the error id, and `invalid` / `error` are the
field's: an error implies invalid, a string `invalid` is the flag and the message, `invalid: false` wins over a message,
`aria-invalid` only while invalid, the error id in `aria-describedby` only while it is shown, and an `errorProps` element
that is `role="alert"` while shown. The group element gets an `id` (`<base>-control`) so a controller can name it with
`aria-controls`. The checked set, the tri-state derivation and the mixed memory are untouched. `checkbox-group.qnt`
deliberately omits labelling ("shift+Tab, accessible names, fieldset/legend or role=group labelling" in its header), so
nothing there changed; the field contract is checked by plain assertions in `checkbox-group.browser.test.tsx`.

The kit keeps its shapes: `CheckboxGroup` still takes `label` (now optional and passed through), and gains `labelledby`,
`describedby`, `invalid` and `error`, spreading the primitive's group ARIA and always rendering the error element the
primitive names; `Menu` gains `open` / `defaultOpen` / `onOpenChange` and its outside-click dismiss (`menu.leave`) is a
request too, so a host that holds `open` keeps the menu. **Left**: the checkable menu's `value` and the open state are two
independent request pairs with one `onOpenChange` each, so a host that controls both passes both (the kit's `Menu` does not
expose the checkable variants); the group's children keep their bare `"0"`/`"1"`/`"2"` ids, so two groups on one page
collide until that becomes a bug worth the fixture churn; and the parent controller still has no `aria-controls` on its
children, which the spec's header names but does not model.

## The dialog's layer is portalled out of the view (apps/ui, 2026-10-31)

The kit's first overlay entry left the dialog inline: a caller whose ancestor has `transform`, `filter`, `contain: paint` or
`overflow: hidden` — a card with a hover lift, a scroll box in a layout — either clipped the layer or became the containing
block of its `position: fixed`, so the layer was as tall as that ancestor and its `top: 0` was the ancestor's top, and the
modal was broken through no fault of the caller. `DialogContent` now renders the layer inside `@solidjs/web`'s `Portal`,
which appends it to `document.body`; `Dialog` gained an optional `mount` for a host that names its own root (a `#modal-root`,
a shadow root's host), and the context carries it so the `mount` stays live.

Only the layer moved. The trigger, the context, the ids (`dialogProps.id` is still how the panel is found for the focus and
the Tab cycle), the focus save/restore (`restore?.focus()` reaches the trigger across the portal), the scroll lock on
`document.body.style.overflow`, Escape on the panel, the backdrop's click and the panel's focus are unchanged; the layer,
the backdrop and the panel are the same three boxes, and `z-index` still reads `var(--z-dialog)`. `Portal` sits inside
`DialogContent`'s `Show`, so an unopened dialog renders nothing anywhere and the portal is disposed with its parent scope.

The cost is client-only: `Portal` renders nothing on the server, so an `open` dialog at mount is not in pre-rendered HTML and
appears once hydration settles — a layer cannot exist in server output without a second implementation of it, and hoisting
data above the portal is the wrong trade for a dialog. `apps/ui` is a client SPA (`index.html` mounts `Docs` only when
`import.meta.env.SSR` is false) and `apps/docs` does not import the kit, so neither build changes; a host that prerenders
and opens a dialog at mount loses only its server paint. `combos.browser.test.tsx` adds "covers the viewport from a
transformed, clipped ancestor", which mounts the dialog inside `transform: translateZ(0); overflow: hidden` and asserts the
layer's `getBoundingClientRect` is the viewport, its `offsetParent` is null and `document.body` contains it — inline, the
`offsetParent` was the transformed ancestor and the rect was the ancestor's box. The existing dialog case reads the panel,
the backdrop and the layer off the document instead of its mount root, which is where they now live. A second case passes a
host's own root (`mount`) and asserts the layer's parent is that element, with the focus restored to the trigger across the
portal as before.

## The kit's menu has checkbox and radio items (apps/ui, 2026-10-31)

`Menu`'s own comment said "no checkbox or radio items (the primitive has none)". That was half true: `createMenu` has had
`menuitemcheckbox` / `menuitemradio` since `menu-checkable.qnt` — the packed checked value, the twin-state memory and the
radio group — and only the kit did not expose it. `Menu` now takes the primitive's `variant` (`plain`, `checkbox-items`,
`radio-items`, `mixed`, which decides each item's role by index; the `kind` and `checked` fields of `MenuItemInput` are inert
there), the controlled pair `value` / `defaultValue` and `onValueChange`, all in the readable `MenuChecked` =
`{ checked: ReadonlyArray<number>; radio?: number }` (`-1` or absent is no radio). A row paints the mark from its own
announced `aria-checked`: an `aria-hidden` `✓` inside the row, hidden unless `within(attr("aria-checked", "true"))`, with
`group()` on the row for the `within()` marker; `MenuItem.render` also sees the row's `state.checked()`. Space toggles a
checkbox or radio without closing, Enter toggles and closes (APG's optional variant, the primitive's reading), and a radio
clears the others in its group.

**Why the readable view, not the pack.** The primitive's controlled value is one number (`checkboxItem0 * 5 + radioChoice`,
1-based), and the kit's job is the recognisable surface: as `Select` exposes an option index instead of the primitive's
string, `MenuChecked` names the indices and the kit packs and unpacks at its boundary. The pack has exactly one checkbox
bit, so a controlled menu controls item 0 (the `mixed` variant's checkbox) and a `value.checked` beyond 0 does not survive
the round trip; an uncontrolled menu, whose primitive state is a `Set`, may check any item. Multi-checkbox control would
need the primitive's value to grow, not the kit's API.

**Stays out:** submenus and separators (`createMenubar` has them, `createMenu` does not), and the split of the events —
`onItemClick` for a plain item, `onValueChange` for a checkable one. A caller must know the variant decides roles by index
rather than per item, and that the trigger's open state, the anchor, the focus sync and the outside click are unchanged.

## A form's disabled state and a group's child ids (packages/headless, 2026-10-31)

**`createCombobox` takes `disabled`.** The slider and spinbutton rounds left the combobox out (the kit's `Select` is the
only other consumer), and a disabled select is the commonest disabled control there is. It is a plain,
non-controllable option, read lazily in every getter and every handler, like theirs: `comboboxProps` and `triggerProps`
announce `aria-disabled` and the combobox keeps its tab stop (the APG pattern puts the state on a `role="combobox"`
element, a button in the select-only example, so no native `disabled` is carried). A key, a click, a typeahead character,
a filter input and an option click are dropped before they become a request, so `onOpenChange` / `onValueChange` never
fire and no popup opens; `setOpen` / `setValue` stay host requests, so a programmatic write still applies. The spec's
machine has no `disabled` var — adding one would mean a var in every action, a `setDisabled` event and bridge work — so
`combobox-select-only.qnt` records the extension in its omission list, comment only, and
`packages/headless/test/combobox.browser.test.tsx` is the oracle. **The invariant the model does not carry**: "while
disabled, a key, a click, a typeahead character, a filter input and an option click change nothing, no popup opens, and
the combobox (and the trigger) announce `aria-disabled`". Left: a filter input's DOM text can still change under a
disabled combobox (the primitive's `query` does not), which is the host's rendering concern; a controlled host's
`open` / `value` props still write through, as every request pair does. The kit's `Select` passes `disabled` through and
hands the primitive's `aria-disabled` to its `Button`, whose own rule paints a dimmed, `not-allowed` trigger: a disabled
select keeps the tab stop the pattern gives it, opens nothing and fires no change; `combos.browser.test.tsx` asserts it.

**`createCheckboxGroup`'s children stop colliding.** They were `"0"`, `"1"`, `"2"`, so two groups on a page shared ids —
the previous wayfinder entry named it as left over. The group already resolves a base (`id`, else `createUniqueId`) for
`<base>-control`; the children now take `<base>-0`..`-2`, the shape `menu.ts` gives `<base>-item-<i>`. `checkbox-group.qnt`
omits ids, so no spec change; the kit passes no `id` by default, so its unique base keeps both groups apart, and a second
`createUniqueId` is not made. Checked by a plain assertion in `checkbox-group.browser.test.tsx` (two groups, distinct ids,
the named base's exact ids).

## CSS-first interactions: `@cssints/reactive` (packages/reactive, 2026-10-31, cssints-zrt2)

The model comes from [Reactive CSS](https://reactivecss.com/): state as custom properties, events and conditions in the
stylesheet. The strictness comes from Solid 2.0's
[RULES-FUNDAMENTALS](https://github.com/solidjs/solid/blob/next/packages/signals/docs/RULES-FUNDAMENTALS.md) and
[ReactiveScript](https://github.com/ryansolid/reactivescript): only sources are writable (E-1), a write happens in
imperative scope (W-1/W-2), state belongs to an owner element (O-\*), one flush paints one whole frame (F-1/F-10), and v1
has no async, so no loading or error boundaries.

`:on(click)` does not port: it is not a valid selector, and cssints ships compiled class strings, so the event program
travels as data. Three non-inheriting custom properties carry it — `--reactive-owner` (the states), `--reactive-on` (the
program) and `--reactive-binding` (the DOM output) — each registered with `@property { syntax: "*"; inherits: false }` in
its kernel, so an element sees only its own program and list. The state values themselves (`--reactive-<name>`) inherit, so
any descendant can read them in CSS. The runtime writes `data-reactive-<name>` on the owner for the conditions (`when()` is
`attr()`, `inside()` is `within(attr(), "reactive")` over the owner's `_g-reactive` group marker) and the same value inline
as the custom property for derivations.

**Two engine gaps.** (1) `needed()` (delivery.ts) answered false for a runtime with no polyfills, so a plugin whose script
_is_ the feature was never delivered: with a target set that has every CSS feature, `virtual:cssints/runtime/reactive.run`
was `export {};`. A runtime with `script` (or `css`) and no `polyfills` is now needed for every target; plugins.mjs covers
both sides (a polyfilled runtime still ships nothing where every target has the feature). (2) A site could be a style, a
condition, a Typed OM value or a plugin value with no replacement (a definition, `icons()`), but not an object:
`state()` must return its owner style _and_ its sources, and a plain object was a `SiteMissingError` in a client module,
because the engine writes only class strings. `ship(entries)` (`cssints/plugin`) marks an object as the site's value: the
engine writes an object literal, each `Style` as its class string, arrays and objects recursively, the rest as JSON. At
build time the object _is_ the entries, so `ui.owner` is the style and `ui.open` the source. A marker only, not a general
serializer: a value that is none of these still fails, so a plugin value cannot silently ship as JSON.

**Decisions.** Actions (`toggle()`, `set()`) are opaque and only `on()` takes them, so a write at module level does not
typecheck; `Source<T>` is branded and only `state()` makes one, so a derivation has nothing in JavaScript to write to.
State names are idents and string values have no commas or spaces because the protocol is a comma-separated list; both are
build errors at the call site, as are an unknown event and an attribute name. `on()` takes an object of events so two
`on()`s on one element are visible (a merge of class strings would be silent). The event set is the fixed ten that bubble;
the listener is one per event on `document`, so nothing is retained and no disposal is needed, and it walks from the target
up so an ancestor's program runs for its descendants (one flush per owner touched). A nested owner's elements bind to the
nested owner (`closest`), which the browser test checks. The runtime is 1.75 kB minified, 0.87 kB gzipped; with
`polyfills: []` the engine ships it to every target, so the cost is unconditional and the model has no fallback CSS to
decide.

**Left.** No persistence, no counters or gestures (`calc()` over a state is CSS, not a source: nothing increments it from
JavaScript), no async (the Solid async boundaries are the reference for v2), one `state()` and one `on()` per element by
rule, and a condition on an initial value may paint a frame late because the script writes the attribute. The plugin writes
attributes, not ARIA behaviour: the author pairs `aria-expanded` (or `aria-current`) with the pattern they are building.

attributes, not ARIA behaviour: the author pairs `aria-expanded` (or `aria-current`) with the pattern they are building.

## A two-thumb range slider in the kit, on the primitive that already models it (apps/ui, 2026-10-31)

The kit's slider entry left multi-thumb out because `createSliderMultiThumb` has no `trackProps`, so the port is not the
same component. Reading it again, the missing rail press is the whole of that gap: it already owns the whole APG Slider
(Multi-Thumb) contract — the pair, the neighbour bounds (a thumb's `aria-valuemax` / `aria-valuemin` follow the other, so
the thumbs cannot cross and equal values are allowed), the constant tab order (lower, then upper), the arrows with the RTL
flip, PageUp/PageDown, Home/End to the neighbour, the `value` + `onValueChange` request/commit pair, and each thumb's
`role=slider` with `aria-valuenow` / `aria-valuemin` / `aria-valuemax` / `aria-valuetext` / `aria-orientation`, verified
against `specs/apg/slider-multithumb.qnt`. The item is therefore a skin: two `data-part="thumb"` divs that take
`thumbProps(0)` and `thumbProps(1)`, a name per thumb derived from one `label` (`Price lower thumb`, `Price upper thumb`),
a `data-part="track"` rail and a `data-part="fill"` that the kit alone owns.

The interval is the one thing the primitive does not announce, and it is painted without measuring the DOM: the outer
announced bounds are the range (the lower thumb's `aria-valuemin` is the range's minimum, the upper thumb's
`aria-valuemax` is its maximum; the inner two follow the neighbour), so a thumb's position is
`(now - min) / (max - min)` of the range and the fill spans from the lower thumb's share to the higher one —
`inset-inline-start` / `width`, or `inset-block-end` / `height` when vertical, the same arithmetic the single `Slider`
uses for its fill. A thumb's position, the fill's two edges and the value a reader hears are one set of numbers, and no
rect is read. The rail is the anchor of those percentages: it copies the announced `aria-orientation` to
`data-orientation` (a box cannot read an attribute of its child), the fill reads it through `within()`, and each thumb
paints its own from `aria-orientation`.

The primitive deliberately has no rail press (the spec's event names its thumb), so the kit adds one thing: a
`pointerdown` on the rail measures the rail's rect and the nearer thumb takes the press and the DOM focus. That is the
only measurement in the component, and only because a pointer has a position while the primitive wants a 0..1 fraction.
Ties go to the lower thumb, and a press that starts on a thumb is left to the primitive. The tokens are the single
`Slider`'s, so the two siblings look the same: `buttonBackground` for the rail, `highlight` for the interval, `surface` /
`border` / `borderHover` for the thumbs and `focusRing` for the focus ring.

`slider-multithumb.browser.test.tsx` ships with the item: the primitive's ported scenarios (all `Unsupported`, since the
spec fixes values `[3, 7]` over 0..10) and the differential walk over seven configs — plain, vertical, RTL, both, and
controlled hosts that accept or hold — then the kit's own three points: the fill is 30%..70% for `[3, 7]` and moves with
the upper thumb's arrow key, the vertical fill grows from `inset-block-end`, and a 90% rail press lands on the upper
thumb and focuses it. `combos.browser.test.tsx` is untouched.

**Left**: no dragging (the primitive models one press, not pointer move), no `disabled` (the primitive has none, as in
`Spinbutton`), a rail press measures from the physical left under RTL as the single slider's `trackProps` does, the
vertical rail is `space.10` tall until a page sets its own, and `aria-valuetext` stays the primitive's low/medium/high
with no units.

## The checkable menu's readable checked state (packages/headless, 2026-10-31)

The kit round found that a controlled `Menu` could only ever control item 0's checkbox: `createMenu` took the checked
state as one packed number, `checkboxItem0 * 5 + radioChoice` (1-based), so `MenuChecked.checked` beyond 0 did not survive
the round trip and `apps/ui` packed and unpacked at its own boundary. The pack is the spec's own shape, not an accident:
`menu-checkable.qnt`'s `checked(wrap, choice)` is `b2i(wrap) * 5 + choice`, folded with `wrapFrom` / `choiceFrom`.

**The primitive now takes the readable pair additively**: `checked?: ReadonlyArray<number>` + `choice?: number` (the
checked checkbox indices and the chosen radio, `-1` for none) and `onCheckedValuesChange(checked, choice)`, next to the
packed `value` / `defaultValue` / `onCheckedValueChange`, which are unchanged. Names follow the package's request pairs
(`value` / `onValueChange`, `open` / `onOpenChange`); `onCheckedChange` and `onValueChange` were already the per-item
events, so the pair's request needed its own name. `checked` / `choice` are also the primitive's accessors, matching the
existing `defaultChecked` / `defaultChoice`.

**One store, two views.** The readable pair is the store and the packed number is derived from it (`Menu.value()` is the
computed view), because the pack cannot express the new case and the readable pair can express every state the pack can.
Each field falls back to the packed one, then to the local uncontrolled state, so an old caller with `value` keeps its
exact behaviour: the local state does not commit, `onCheckedValueChange` carries the intent, and the pair's accessors
unpack it. A host that owns the readable pair hears `onCheckedValuesChange`; where both views are passed the readable pair
wins. A write from either side is the same commit (`requestChecked`), so the machine does not fork.

**The spec is unchanged.** `checked(wrap, choice)` is still the oracle: the bit is item 0's checkbox and the modulo is the
radio, so the readable pair is a view over it and no `specs/` file moved. The model cannot express a second checked
checkbox (its fixture has one checkbox item), and it does not need to: the readable pair is not new behaviour, only a wider
name for the same two state variables. **Left**: the packed value stays lossy for a checkbox other than item 0 by
definition (that is why it is a derived view, not the store), and `defaultValue` still starts only the packed side.

**The kit dropped its packing.** `apps/ui`'s `Menu` passes `checked` / `choice` straight through and forwards
`onCheckedValuesChange`; `MenuChecked` keeps its shape (`{ checked, radio? }`) and now reads well because the primitive
takes the same pair. `combos.browser.test.tsx` checks a `checkbox-items` menu's third row — the case the single-bit pack
could not control — and the headless tests mount a readable host that accepts and one that ignores, asserting both views
stay consistent.

## The slider drags (cssints-headless, 2026-10-31)

`createSlider` modelled a rail press — pointer down jumps the value to where it landed — and nothing after it, so the kit's
`Slider` told people to click and the two earlier entries recorded dragging as Left. A real slider follows the thumb while
the pointer is held, and a rail 300 px wide that only jumps is a control a user drags and thinks is broken (the thumb stays
where it was pressed). The primitive now starts a drag on `pointerdown` at the rail **or the thumb** and follows the pointer
until `pointerup`, `pointercancel` or a lost capture.

**One mapping, reused.** The press already turned a pointer into a value; the drag calls that same `positionOf` /
`pointerDown(position)` pair per move, so a drag cannot land where a press would not, and the four orientation/direction
combinations have one definition. That definition now reads `flipped()` — the key rule (horizontal under rtl) — which it did
not before: a rail press on an `rtl` horizontal slider landed on the mirrored value of the one it should, and no test could
see it because the differential walk hands `pointer` a 0..1 fraction and never the geometry. Up is more on a vertical rail;
direction flips only the horizontal axis, as the arrows do.

**Who owns the drag.** The rail does, whichever element took the press: the thumb's press bubbles to it, and the rail is the
box both the capture and the rect come from. So `trackProps` carries `onPointerDown` / `onPointerMove` / `onPointerUp` /
`onPointerCancel` / `onLostPointerCapture`, and the thumb's own `onPointerDown` only marks the press so the rail does not
jump (the thumb is already at the value). Weighed: a `ref` or an id in `trackProps` so a thumb press could find the rail —
more contract for the same answer, and a thumb that is not inside the rail is not a slider a host can lay out anyway (the
kit's is a child of the rail). Weighed too: a document listener with `onSettled` — pointer capture already retargets the
moves off the rail, so there is no listener and nothing to dispose; `lostpointercapture` ends the drag when the browser takes
the capture away.

A drag is a request, not a write: every move goes through `createControllable`, so a controlled host that ignores
`onValueChange` keeps its value, and `request`'s equality check makes one request per distinct value — three moves inside one
step are one call. `disabled` is checked before the capture, so a disabled rail captures nothing, moves nothing and asks
nothing.

**What the spec cannot carry.** `specs/apg/slider.qnt` fixes a discrete press and has no pointer position var; carrying a
drag would mean a position var and a `setPointer` event in every action that assigns every var (the generator's shape), a
second machine rather than a line. So the spec's header records the extension and names the invariant it does not carry —
**DragFollowsPointer**: while the pointer is held, `aria-valuenow` is the value of the pointer's current position (not an
accumulation, so a move back to the press position returns the value), and a move after the release changes nothing — and
`packages/headless/test/slider.browser.test.tsx` is its oracle, as it already is for `disabled`. The model still holds:
`ValueOnStepGrid` and the clamp are the same rule the drag uses, `ControlledFollowsProp` and `RejectedRequestUntouched` are
what the drag's request path goes through.

**Tests.** Seven new cases in the real DOM: a press and drag to the middle moves `aria-valuenow` and asks for one value per
step (three moves inside a step are one request), a drag past either end clamps to `0` / `10`, a vertical rail increases
upward under `ltr` and `rtl` alike, a horizontal `rtl` rail counts from its right edge, a press on the thumb does not jump and
still drags, a controlled host that rejects the requests keeps `5` while the callbacks arrive, and a lost capture or a
`pointercancel` ends the drag so a later move changes nothing. The disabled case now also drags after its press.

**The kit** gained two declarations and a comment: `touch-action: none` so a touch drag moves the thumb instead of scrolling
the page, and `user-select: none` so a mouse drag does not select the text it crosses. The primitive carries no CSS, so this
is the host's decision; the handlers and the geometry are the primitive's and the kit's `Slider` was otherwise unchanged.

**Left**: no `dragging()` accessor (a host that wants to hide a tooltip while dragging has no read), the multi-thumb slider
still has no drag and no rail (its own entry's reason), a thumb that is not inside the rail starts no drag (documented, not
checked), and a pointer that leaves the window without a `pointerup` relies on the browser's capture release.

## The multi-thumb slider takes a rail press and a drag (packages/headless, 2026-10-31)

The kit's two-thumb range slider shipped with its own rail press because `createSliderMultiThumb` had no `trackProps`: it
measured the rail, picked the nearer thumb and called `pointerDown`. That is widget behaviour in a skin, and the single
slider's last round had just put the same press and a drag on the primitive, so the siblings disagreed twice (the
multi-thumb had no drag and no `disabled`, and its kit measured from the physical left under `rtl`, where the single
slider's rail already flips). The primitive now owns both.

**One geometry, two sliders.** The four-case mapping (up is more on a vertical rail; a horizontal rail under `rtl` mirrors,
as the arrows do), the "no length yet" guard, pointer capture and the drag's end are now `packages/headless/src/rail-pointer.ts`,
imported by `slider.ts` and `slider-multithumb.ts`. The single slider's behaviour is unchanged: its tests pass untouched.
The drag's _state_ stays per slider, because the multi-thumb's carries the thumb index.

**How a press picks its thumb.** The measured pointer position is the value axis's fraction (the flip is already in it), so
the target value is `min + position * (max - min)` and the thumb whose current value is nearer takes the press. A tie goes
to the lower thumb: it is the pair's floor and the first tab stop, and a press that cannot say which thumb it means should
move the start of the interval, not its ceiling, which would shrink the interval instead of shifting it. A press that starts
on a thumb names that thumb (the APG's rule) and starts the drag where the value already is, so it does not jump by half a
thumb; the rail learns which thumb from the thumb's own `onPointerDown`, exactly as the single slider marks its press. The
chosen thumb moves to the pointer, `focused()` names it, and every `pointermove` asks for that thumb's value again; it
clamps at its neighbour, so a drag cannot make the thumbs cross, and moving back follows the pointer back.

**`focused()` is synchronous.** Solid 2 applies a signal setter on its next flush, so a host that reads `focused()` inside
the same press (the kit moves the DOM focus to the named thumb) would read the old thumb. The accessor now keeps a local
and a version signal, the pattern `createControllable` already uses for a value requested in the same tick; the signal
still notifies, the local is fresh. The single slider's `focused()` was left alone: nothing reads it mid-press.

**`disabled`** is the single slider's rule: a plain option read on every attribute read, `aria-disabled="true"` on both
thumbs, both tab stops kept, and every key, press and drag dropped before it becomes a request (nothing is captured, so
nothing moves).

**What the spec cannot carry.** `slider-multithumb.qnt` models a discrete press per thumb (`pointerLo` / `pointerHi` carry
a value, not a position) and has no `disabled` var. So the header now records the two extensions and names the invariants
the machine does not hold: **NearestThumbTakesPress** (a press beside the thumbs moves the nearer one, and a thumb press
starts from the value it has) and **DragFollowsPointer** (the thumb's `aria-valuenow` is the value of the pointer's current
position, on the step grid and within the neighbour bounds, so it does not accumulate and nothing moves after the release),
with `packages/headless/test/slider-multithumb.browser.test.tsx` as their oracle. The model is otherwise untouched: the
neighbour clamp and the step grid the drag uses are its own rules, and a regenerate moved only the spec hash.

**Tests.** Six new real-DOM cases in the primitive's test: a press near either thumb moves that one, a tie goes to the
lower, a thumb press drags from where it is, a drag follows the pointer with one request per value and stops on release,
the upper thumb clamps at the lower one and follows back, a vertical rail increases upward, a horizontal `rtl` rail counts
from its right edge, and a disabled pair ignores a key, a press and a drag while announcing `aria-disabled` on both. The
kit's conformance test keeps its 90% press case — now through the primitive — and adds the drag (the fill closes when the
upper thumb clamps) and a disabled view; the demo shows one disabled pair beside the live one.

**The kit dropped its press arithmetic** and now spreads `trackProps`; it keeps the interval, the anchor, the labels and
the focus move, which the primitive cannot do because it owns no elements. Its `touch-action: none` / `user-select: none`
and the disabled colours are the skin's, as on the single `Slider`.

**Left**: no `dragging()` accessor (same as the single slider), the drag is still one thumb at a time (a press names one
thumb), there is no keyboard equivalent for moving a whole interval, and a thumb that is not inside the rail starts no
drag (documented, not checked).

## Reactive round two: the field's value, and programs that append (packages/reactive, 2026-10-31, cssints-674d)

The round-one note left two limits: one `on()` and one `state()` per element, and a `set()` with a literal only. Both
blocked the obvious widget — a `<select>` or a checkbox driving a panel, a button that answers a click and a key — so this
round removes them, with one engine change.

**The engine: a declaration that is a list.** `merged()` (lib.ts) kept the later of a same-property declaration, which is
right for `p(4), p(2)` and wrong for two `on()`s: both set `--reactive-on`, and the first program vanished without a word.
`Decl` gains a fifth element, `join`, and `append(prop, value)` (`cssints/plugin`) makes a declaration a list: two lists of
one property under the same conditions join with the separator, a third still appends, and a list beside a plain value is a
build error — appending would be wrong, replacing would drop a program. A list with `firstThatWorks()` is an error too (a
list has no alternatives). The separator is part of no printed or hashed form: the sheet prints the joined value, and
`hashClass`, clay, tui and the devtools read the four elements they always did. `cv()` is deliberately not changed: a
variant is an alternative, so a list declared there replaces the base's as any declaration does.

**The protocol: `@value` and `@checked`.** `value()` and `checked()` are branded `Payload<T>` values, and only `set()`
takes one: `set(open, value())` and `set(tab, checked())` are type errors, as are a payload in `bind()`, `toggle()`,
`when()`, `on()` or where a `Style` goes. The build writes the token into the set segment (`change set tab @value`), and
the runtime resolves it against the event's target: `String(target.value ?? "")`, `target.checked ? "true" : "false"`. A
literal is written as it was. A literal value now has no `@`, a build error at the `set()` call, so a string can never be
mistaken for a payload.

**One element, several programs.** `state()`, `on()` and `bind()` emit their properties with `append()`, so two `on()`s in
one `cn()` are one `--reactive-on` (`click toggle open,keydown set tab two`), two `bind()`s one `--reactive-binding`, and
two `state()`s one owner's list. The runtime splits the list and drops an identical segment before applying it: a program
written twice would otherwise toggle twice. No JavaScript event handler, no source of its own: still one delegated listener
per event, one flush per owner.

**Cost.** No type budget change (the payload brand is one interface), no runtime bytes of note (the dedupe is a `Set` over
the segments of one program; `field()` is two branches). The browser suite grew from five cases to nine on one page
(select, checkbox, two programs, a repeated program); Chrome 156, Firefox 157 and WebKit 27.2 pass.

**Left.** Persistence, counters, gestures, async and `event()` callbacks stay out. A list is a build-time join of string
values, not a general list type: the protocol is still a comma-separated string on one element, and a payload is read only
off the event's own target, never an ancestor's.

## Persistence: a state that survives a reload (packages/reactive, 2026-10-31, cssints-3ydy)

The round-two note left persistence out, and a disclosure that reopens every visit is the obvious request for a state
that already lives on one element. This round adds the constructor, not a store: `persist(value, key)` wraps a state's value

```ts
const ui = state({ open: persist(false, "demo-open"), tab: persist("one", "demo-tab") });
```

and returns a branded `Persisted<T>`. Only `state()` accepts it: `set()`, `toggle()`, `bind()`, `when()`, `on()` and a
`Style` position refuse it (a `Persisted` is none of a source, a value, an action or a style), so a write still goes
through the source, and `persist()` without a value is a type error too. The key is a build error at the call site when it
is empty or has anything but letters, digits, `-`, `_`, `.` and `:`: the protocol is a comma-separated list, so a comma or a
space would split it. Two states may share a key on purpose (one slot, kept in sync), and the docs ask an app to prefix its
keys (`demo-open`).

**Protocol.** A fourth non-inheriting property on the owner, `--reactive-persist: open:demo-open,tab:demo-tab`, from a
kernel `#persist` (the same empty `&{}` plus `@property { syntax: "*"; inherits: false }` as `#owner`, `#events` and
`#binding`). `state()` emits it with `append()`, so two `state()` calls in one `cn()` join their states, and a state without
`persist()` never appears: the property, the kernel and its `@property` rule are all left out of a file that persists
nothing.

**Runtime.** The value lives under `"reactive:" + key` in `localStorage`. When an owner is initialised (the same `setup()`
that writes the declared value, one `MutationObserver` pass for added nodes), a stored value replaces the declared one, so
`data-reactive-<name>` and the inline `--reactive-<name>` already hold it by the time the harness reads the page after
`load`; the module still runs after parsing, so a persisted state has the same frame-late caveat the initial value has. Every
`write()` of a persisted state stores it, including the setup write, so a click needs no extra call. The parsed protocol is
cached on a `WeakMap` per owner: a write would otherwise call `getComputedStyle` on every event. `localStorage` may be
missing or throw (private mode, quota, a page without storage); `load()` and `save()` swallow it, so the state stays
interactive and simply does not survive. A stored value reaches the page only through `setAttribute` and
`style.setProperty`, never as a string of CSS or HTML, so it cannot inject anything — the note is in `write()`.

**Cost and tests.** The runtime grew from 1.75 kB to 2.48 kB minified (0.87 to 1.16 kB gzipped): the cache, a colon split,
two `try` guards and one map per initialisation. No engine change, no type budget change (one brand interface, `Sources` maps
through `ValueOf`). `test/reactive.mjs` checks the property and its kernel in the sheet, the joined list of two `state()`
calls, a file without persistence leaving both out, and the key and missing-value errors at the call site;
`test/types/reactive.ts` checks the refusals; `test/browsers.mjs` clears storage at the start, clicks a persisted
disclosure and reloads (open before the harness reads it after `load`), writes `reactive:test-tab` and sees the stored
value win over the declared `"one"`, clicks a state without `persist()` and finds the key list unchanged (and the state
back to its declared value after a reload), and fails on a console error. Chrome 156, Firefox 157 and WebKit 27.2 pass.

**Left.** No cross-tab sync (a second tab keeps its own copy until it reloads), no versioning or expiry (a stored value is
a string the current build may no longer expect), no `sessionStorage` choice, and no JavaScript read of a stored value: it is
still a state, not a store. Storage failures stay silent by design. Counters, gestures, async and `event()` callbacks remain
out as before.

## Computed attributes in `bind()` (packages/reactive, 2026-10-31, cssints-ac3o)

The lab's adoption of `@cssints/reactive` found the one thing the plugin could not say. On a tab strip, `bind()` writes a
state's value, so `aria-selected` could only be one boolean per tab (three writes a click); a string state would write
`aria-selected="one"`, which is invalid HTML and read as false; `aria-controls` is a constant and had no way in at all; and
the APG roving `tabindex` (`"0"` for the selected tab, `"-1"` for the rest) was out of reach. `attr()` is a selector
condition, not a declaration, so `when(ui.tab, "one")(attr("aria-selected", "true"))` writes nothing.

**Four kinds of binding.** `bind()` now takes a source (the state's value, as before), a `Comparison` from
`equals(source, value)`, a `Choice` from `either(comparison, whenTrue, whenFalse)`, or a literal string. `equals` refuses a
value that is not of the source's type and `either` refuses a bare source (type errors); a comparison is not a `Source`, so
`set()`, `toggle()`, `when()` and `inside()` refuse it and `persist()` does not store it. A literal is a build error at the
call site for a comma, a space or a leading `=`/`?`/`!`, with the attribute and the value in the message. The protocol keeps
one property, `--reactive-binding`, now with a kind per pair: `aria-expanded open` (a source), `aria-controls =panel-one`
(a literal), `aria-selected ?tab one` (a comparison) and `tabindex ?tab one 0 -1` (a choice). The planned `!` before each
literal of a choice does not parse in a custom property: lightningcss reads it as a broken `!important` and rejects the
sheet, so the five-token form carries the choice instead. The runtime splits each pair once and caches the list per element
on a `WeakMap`; a comparison reads the nearest owner, like a source, so the pair names a state, not an owner.

**Why the runtime computes.** Every other derivation in the plugin is CSS (`calc(var(--reactive-count) * 2)`, `inside()`,
`within()`). An attribute on the element itself cannot be: `attr()` reads, it does not compute, and a comparison holds no
value of its own. Sources stay the only writable things; a comparison is an equation, and a binding is the only place the
runtime evaluates one, on the flush of that owner.

**Cost and tests.** The runtime grew from 2.48 kB to 2.73 kB minified (1.16 to 1.26 kB gzipped): a `WeakMap` cache, a
`split(" ")` per pair and two branches. No engine change and no type budget change (two brand interfaces, `Bindings` widens
to a union). `test/reactive.mjs` checks the four kinds in one `--reactive-binding`, the client class list, and the three
literal errors at the call site; `test/types/reactive.ts` checks the refusals; `test/browsers.mjs` drives a tab strip
(three tabs, `aria-selected`, a literal `aria-controls`, roving `tabindex`, `aria-pressed` from a boolean comparison): one
click rewrites all three attributes before a frame, nothing is stored, and a reload shows the declared tab. Chrome 156,
Firefox 157 and WebKit 27.2 pass. The lab's tabs story is now one string state with three comparisons (and its caveats are
gone); the disclosure writes its literal `aria-controls`.

**Left.** No ordering or arithmetic: `equals()` is equality and `either()` picks two literals, so `count > 2` waits for a
real derived expression. The runtime still evaluates one comparison per binding, not a general expression tree.

## The kit's menubar, and the nested submenus it gains (apps/ui, 2026-10-31)

The kit's menu is one level: a trigger and a list on `createMenu`, which has no submenus, and `menu-button.qnt` does not model them either. The bar's primitive already existed and is the whole contract: `createMenubar` in `packages/headless/src/menu.ts` owns the roving tab stop (`barStop`, one `tabindex="0"` on the bar), every part's id, role and announcement (`aria-haspopup` / `aria-expanded` on a parent row, `tabindex` as the roving stop), the arrows with Home and End, Escape that closes one level at a time, Tab that leaves the widget, the typeahead buffer over the bar, and a hover that opens a submenu once its menu is open. Its behaviour is `specs/apg/menu-menubar.qnt`, and `packages/headless/test/menu.browser.test.tsx` replays the model, the ported ariakit and base-ui scenarios and the seeded walk. The focus rule the spec names is the APG note: with a menu open, Right/Left on a bar item moves along the bar and opens the next menu _without moving focus into it_ — the focus stays on the bar item, level 1; Right on a parent row inside a menu opens that submenu and takes the focus to its first row, level 3; Down from the bar is what enters a menu, level 2. `focusLevel` (0 outside, 1 the bar, 2 a menu, 3 a submenu) and `focusIndex` are that state, and nothing else is.

The item is `apps/ui/src/registry/menubar/`, a skin over it: `Menubar` (`role="menubar"`), `Menubar.Menu` (one top-level item: the anchor box), `Menubar.Trigger` (`role="menuitem"`), `Menubar.Content`, `Menubar.Item`, `Menubar.Sub` (the parent row, which is also its submenu's anchor), `Menubar.SubContent` and `Menubar.SubItem`; every part takes `render`, `data-part`, `class` and the primitive's own props through `merge()`. One `position: relative` box per bar item holds the trigger and the menu, which is absolute under it; the submenu is absolute beside its parent row (`inset-inline-start: 100%`, so the writing direction is the browser's), and both surfaces are `z-index: var(--z-popover)`. That is inline positioning: an `overflow: hidden` ancestor clips a popup and nothing is flipped at the viewport's edge — the cost the component's comment states. The chevron is the row's announcement painted, not a kit copy: hidden by default, visible only under `aria-haspopup="menu"` and turned under `aria-expanded="true"` through `within()` and `attr()`, so the kit keeps no open state. One effect moves the DOM focus to the level the primitive reports (the bar item, the row of `openTop`'s menu, the row of its open submenu), and a pointerdown outside the bar closes everything, which the primitive does not listen for.

`menubar.browser.test.tsx` ships with the item (`tested: true`): the ported scenarios replay with the divergences `packages/headless/test/menu.browser.test.tsx` already pins; the differential walk runs the horizontal, always-wrapping bar (the bridge rejects the other config keys, so vertical, `wrap` and a controlled top menu are skipped with the reason), and the kit's own assertions cover the bar's one tab stop, the anchors, a click opening a menu and Down entering it, Right opening the submenu with the chevron turned and the focus on its first row, Down inside it, Escape closing one level at a time, Right along the bar keeping the focus out of the menu, and the outside press.

**Left.** The plain menu button is still one level: `createMenu` has no submenus and `menu-button.qnt` does not model them. `createMenubar` stores a per-item `disabled` but announces no `aria-disabled` and does not skip it, so the kit paints nothing for it and the declared flag is inert — the checkable menu's `aria-disabled` paint has no menubar counterpart to read. `wrap` is accepted but never read, so the bar always wraps as the spec does. The spec's controlled `openTop` (its value / request pair) is not exposed, so a host cannot own the open menu. `orientation: "vertical"` only changes `aria-orientation`; vertical navigation is not modelled.

**A driver belongs to its item.** Every tested item ships a scenario driver under `src/components/ui/`, and the copy flattens
them into one directory: the seven identical generic drivers overwrote each other harmlessly (same file, same export), and
the menubar's — which maps the spec's nested labels (`menuitem:0/1/0`) onto the kit's parts — was a different file with a
different export, so whichever item was added last won and the other's conformance test failed to import
(`does not provide an export named 'menubarDriver'`). The driver's target is now `<item>-driver.ts`, so no item can claim
another's, and `scripts/starter-smoke.mjs` fails before installing when two items ship one target with different content —
the silent version of the same bug.

## `@cssints/reactive`: a Quint model of owners, programs and the flush (packages/reactive, 2026-10-31, cssints-tm9j)

The rules branched in the last three rounds — comparisons and choices in `bind()`, two owners where one is nested in the
other, and one flush after the event's actions — and the browser test is scenario-shaped but hand-written: it checks the
sequences somebody thought of (a nested toggle, a tab click, a select, a checkbox) and never two owners driven across each
other for several steps, a program on an ancestor element, or an event with no program at all. The model is the third oracle
beside `test/reactive.mjs` (the build's protocol) and `test/browsers.mjs` (the fast hand-written cases).

**The instance.** `specs/patterns/reactive.qnt`, in the `patterns` group as `resizable-panels.qnt`: two owners, the outer
with an inner nested in it, each declaring `open` ("false" | "true") and `tab` ("one" | "two"), opposite at setup (outer tab
one, inner tab two) so a value read from the wrong owner shows at once. The outer subtree carries a source binding, a two-tab
strip with a comparison (`?tab one`), a choice (`?tab one 0 -1`) and a literal (`=panel-1`), a `<select>` whose change sets
`tab` from `@value`, a `keydown set open true` program on the owner element itself, and an `inside(open)` condition; the
inner carries the same strip, a click, a checkbox (`@checked`) and its own condition. A step is one event on one element: from
the target up, every program for that event applies each action to its element's nearest owner, then every binding of each
touched owner is written once (the flush). Payloads ride in the action name (`changeOuterFieldTwo`, `changeInnerCheckOn`), so
a step stays deterministic; 14 actions, 30 vars, and the generator's no-collections/no-parameterised-actions gap is met the
way resizable-panels meets it (fixed owners and elements, every action assigns every var).

**The invariants** are the reason for it: `Nearest` (every binding equals what the nearest owner implies — a source's value, a
comparison's "true"/"false", a choice's two literals, a literal as written), `Setup` (after the first step each owner carries
exactly its declared `data-reactive-<name>` attributes), `Isolated` (snapshots of both owners at the step's start: a step
whose programs sit in the inner subtree leaves the outer alone, and one whose program sits on the outer owner element leaves
the inner alone), `Deep` (the conditions), `ComparisonReadsNearest` (while the owners' `tab` differ, a comparison and a choice
follow their own owner — writing "true" from the outer owner fails it), `Atomic` (when a state moved, the owner's attribute
and its bindings show the new value, not the value the step started from) and `ScopeKnown`. A bounded exploration finds 282
states at depth 4 and 319 at depth 5 with no violation; `test/patterns/reactive.test.ts` pins the invariant list and gives each
one a hand-built bad state.

**The replay** is `packages/reactive/test/scenarios.mjs`: it reuses `test/browsers.mjs`'s build and serve harness, maps the
model's parts to the ids of `test/fixtures/model.js`, and reads every probed attribute and computed `display` after each step.
The scenarios (`scenarios/patterns/reactive.spec.json` and `reactive.owners.spec.json`, 12 in all) run through
`@cssints/apg-specs/scenario` with the spec driver checking every invariant after every step, then two seeded differential
walks send the same random steps to the model and the page. One flush is checked as an observation: the page is read
immediately after the event and again two frames later, and the two must be identical (a late paint fails), and the first must
equal the model. Chrome 156, Firefox 157 and WebKit 27.2 pass.

**The model found one thing.** Its first statement of `deep` — a descendant's `inside()` condition reads the nearest owner —
failed in the replay on the first ancestor case: with the inner owner closed and the outer open, the inner panel showed.
`inside()` is `within(attr(…), "reactive")`, i.e. `:where(._g-reactive[data-reactive-open="true"]) .el`, an ancestor match,
so a nested owner that declares the same state as an outer owner is also matched by the outer one (API.md already says
`within()` reads any ancestor with the group class, not the nearest; the plugin has one group name per scope). The runtime
writes the attribute on the nearest owner, so bindings are nearest — a comparison is computed off `closest()` — but a CSS
condition cannot be. The spec now states the union (`insideDisplay(outerOpen, innerOpen)`), `Deep` proves the nearest-owner
write and the outer match, and the README's Limits say to give nested owners different state names.

**Left unmodelled**: persistence (`persist()`, localStorage, a reload restoring a value), the `MutationObserver` (a binding
added to an owner that already stands), a sibling owner (the instance is two owners, one nested), the ten events beyond the
ones used, more than two values per state, and a payload read off anything but the event's own target. Atomicity is a Quint
step by construction; only the browser replay can show the page paints once, and the hand-written `test/browsers.mjs` stays
the fast oracle.

## A Quint machine for the drop zone (packages/apg-specs, 2026-10-31)

`createDropZone` was the one widget in `@cssints/headless` with no machine, and `dropzone.browser.test.tsx` was its
only oracle. The rule of `specs/apg/STATIC.md` (a machine exists where state changes over time) does not close the
case: a knob's value is one arithmetic decision per pointer event, a toast's announcement is `alert.qnt`'s live
region, and panzoom's camera is `canvas/camera.qnt`; the drop zone keeps two pieces of state that only exist over
time and that a browser test can reach only one path at a time. The first is the hover depth: `dragenter` and
`dragleave` bubble, so the zone counts every nesting level and clears only when the drag leaves the zone itself (or
on a drop). The second is the last delivery's summary (`total`, `accepted`, the refused reasons), which drives the
live announcement and must not change on an empty drop, a folder-only drop or a drop while disabled. Both are the
known bug class: a highlight stuck on after a child's `dragleave` or a drop, and an announcement for a batch that
never arrived.

`specs/patterns/dropzone.qnt` (not `specs/apg/`: there is no WAI-ARIA APG pattern for file dropping, the accessible
contract is a `role=group` zone plus a `role=status` region, and the patterns family is where a non-APG machine
goes — the same reasoning as `resizable-panels`, recorded at line 1854). The source of truth is the HTML
drag-and-drop model and MDN's `DataTransfer`. It models depth 0..2 (none, the zone, a child; a grandchild is the
same column because only `depth > 0` is read), `dragging()` as its own variable so `DraggingIffDepth` has teeth,
`disabled`, the summary (`batch`, `batches`) and three per-action flags (`dropped`, `delivered`, `exited`) that make
the transition invariants checkable: `DepthClearsOnDrop`, `DepthClearsOnExit`, `DisabledNeverDelivers`,
`OneDropOneBatch`, `DepthNeverNegative`, `AnnouncementOnlyAfterBatch`. Leaving the zone clears the depth in one
model step, which is what the browser does across two events (the inner element's leave, then the zone's); a zone
disabled mid-drag keeps a highlight the handlers ignore until the next drop — that is the primitive's behaviour, and
`DepthClearsOnExit` speaks about the leaves the zone honours. The machine cannot see the per-file decision (`accept`
grammar, `maxSize`, `maxFiles`; a property test in `dropzone-spec.browser.test.tsx` checks the arithmetic — every
file accounted for once, one reason each, `accepted <= maxFiles`, a fitting file never refused) or the async upload
(`onFiles` is the host's). The picker path, a null `dataTransfer`, a transfer with no file items, a folder-only
drop and the deeper nesting are DOM details the existing browser test keeps.

The differential walk needed one engine change: a probe compared `attrs` and `events`, and neither exists for
`dragging()` or `message()` (the primitive deliberately has no `data-dragging`). `Probe` gained an opt-in `value`
flag, on only for this pattern, so the walk compares the primitive's two observables against the model's after
every step. That surfaced a driver detail worth keeping: Solid 2 lands a signal write per turn, so the two
`dragleave` dispatches of "leave the zone from inside the child" must be a tick apart or the second one reads the
old depth and leaves the highlight on. Checked: 45 specs typecheck with Quint; `test/patterns/dropzone.test.ts`
(invariants, their teeth on hand-built bad states, a bounded exploration and the scenarios against the spec),
`packages/apg-specs` 925 tests; nine scenarios and two walks (plain, disabled) plus the property test in real
Chromium. Left: the primitive's disabled-mid-drag highlight (the machine models it rather than fixing the
primitive), a persisted announcement, and porting the machine to `native/headless`.

## The one hand-off: `emit()` and `listen()` (packages/reactive, 2026-10-31, cssints-4s8d)

The plugin's thesis is that a state is CSS and JavaScript never reads it, and four rounds kept it: a write is an `Action`,
a comparison is an equation, a value is a custom property. The thesis meets a wall at the first form that must submit:
`on({ submit: set(ui.sent, "true") })` can write a state, but the app never hears that a save was asked for, and no state
may be read out to tell it. The round adds one hand-off and only one — the event leaves the CSS world through the DOM,
already carrying the nearest owner.

**The API.** `emit(name)` is an action of `on()`, as `toggle()` and `set()` are, and returns a branded `Emit` that only
`on()` takes: `set()`, `toggle()`, `bind()`, `when()`, `inside()`, `state()` and a `Style` position refuse it at the type
level, and the name is an ident checked at build time with the call site. It writes no state and reads none, so it is not
an `Action` and does not appear in the owner's protocol. The app hears it with `listen(target, name, handler)` from
`@cssints/reactive/runtime` (the module the engine ships — the package's build-time entry imports `cssints/plugin` and
cannot be imported by client code), the same string `emit()` was given; it returns a disposer.

**The event.** `reactive:<name>`, a `CustomEvent` with `bubbles: true` and `detail: { event, owner }`, where `event` is the
native event and `owner` the nearest reactive owner of the element it fired on (or `null`). It is dispatched from that
element — the native event's target, not the element whose program ran — for two reasons: a listener sits on the form or
the page, and the owner in `detail` must be the one nearest the control that fired, not the nearest the program. An
ancestor program is the case that proves both: a click program on a panel still emits from the button, so the form hears
it and `detail.owner` is the button's owner. The dispatch happens in the native event's own turn, so a `submit` listener
can call `detail.event.preventDefault()` before the browser navigates.

**Why nothing recurses.** The runtime listens to a fixed ten events, and `reactive:<name>` is not one of them, so a
hand-off cannot trigger a program. No state is in the event: a program cannot answer it, and `emit()` is not a write, so
the runtime neither flushes the owner nor stores anything. `detail.event` exposes the native event as it is, which is what
makes `preventDefault()` possible; it is also the only value in the event that is not a string or an element.

**Cost.** The runtime grew from 2.73 kB to 2.99 kB minified (1.26 to 1.38 kB gzipped): a three-line dispatch, the
`listen()` wrapper and two exported types. No engine change and no type budget change (one brand interface, `Program`
widens to a union). `test/reactive.mjs` checks the `submit emit save` segment in the sheet and the class string, a program
with a hand-off and a write in order, a bad name at the call site, and an `Emit` in a style's place; `test/types/reactive.ts`
checks every refusal and types `listen` from the runtime module; `test/browsers.mjs` submits a form whose program is written
twice (one dispatch), hears it on the form and on `document` with `detail.owner` the form and `detail.event` a
`SubmitEvent`, disposes the form's listener and hears the page's again, and clicks a button under an ancestor's program to
see the hand-off leave from the button. Chrome 156, Firefox 157 and WebKit 27.2 pass.

**The Quint model does not see it, on purpose.** `specs/patterns/reactive.qnt` models states, bindings and the flush; a
hand-off changes none of them, so every invariant would pass whether or not it is modelled, and a var for it would be a var
the actions all assign unchanged. The spec's NOT MODELLED list says so, and `test/browsers.mjs` is the check — the same
division as persistence. A comment-only change leaves the generated model byte-identical, so nothing was regenerated.

**Left.** No return value, no acknowledgement and no state written from JavaScript: an app that must change a state has no
way to, on purpose. No async or `preventDefault` helper (the native event is in the detail), no custom `detail` payload
(a name is the whole protocol), and no bubbling control (it always bubbles). One engine gap, recorded: a plugin value in a
style position reports `SiteMissingError` ("site N in X was not evaluated") rather than naming the mismatch, because the
engine reads any plain object at a site as a definition with nothing to ship; the type error is the real guard, and a build
that ignores it still fails at the site.

## The kit's toast, and what the live region already owns (apps/ui, 2026-10-31)

`createToast` already decides everything about a queue: one timer per toast, `timeout` and `max`, a pause on hover and
focus that resumes with the time that was left rather than restarting, `onDismiss` for every departure, and the live
region — a `role="region"` landmark in which each row is its own `role="status"` (`role="alert"` for `tone: "error"`)
with `aria-atomic="true"`. The skin therefore owns no timer and no copy of the queue: `Toaster` is the landmark, `Toast`
is one row, and both read `toast.toasts()`, `regionProps` and `toastProps(id)`. The row writes the tone the primitive
queued (`item.tone`) as `data-tone`: the primitive announces no `data-tone` of its own, and `role="alert"` is the only
tone it announces, so `error` is painted from its own `data-tone` and its title from the same attribute through
`within()`. The theme has one accent and one invalid colour, so `success` takes the accent, `info` the plain border, and
the row's leading edge is the only thing the tone moves.

The stack is `position: fixed` in the viewport's bottom inline-end corner with `z-index: var(--z-toast)`, a new token
(`z.toast`, 30) that sorts over `z.dialog` (20): a toast can arrive while a modal is open and must still be read. A fixed
box is still trapped by an ancestor with `transform`, `filter`, `contain` or `overflow: hidden`, which becomes its
containing block or clips it, so the stack is portalled with `Portal` into `document.body` (or `Toaster`'s `mount`), the
same decision as the dialog's layer. The landmark is always in the DOM and empty when there is nothing to say; it is
`pointer-events: none` and `tabindex="-1"` (the F6 target the primitive's docs describe) so an empty stack over the page
takes neither a click nor a tab stop, and a row turns the pointer back on.

The skin paints no paused or leaving state, because the primitive announces neither: a paused countdown is not an
attribute (the row's `:hover` / `:focus-within` is what a page can style), and a leaving toast is removed from the queue
in the same commit, so there is no exit to animate. Only the entry is painted (an opacity fade under
`prefers-reduced-motion: no-preference`), and the close button is a labelled glyph, since `aria-atomic` reads the row's
whole text. `apps/ui/src/registry/toast/toast.browser.test.tsx` is the conformance test — a plain browser test, no
scenario driver, because a toast has no APG pattern and no Quint spec (`packages/headless/test/toast.browser.test.tsx`
is the primitive's oracle); it checks the announced region and row roles, the close button, the auto-dismiss, the hover
pause and the corner geometry inside a transformed ancestor. Left: no stacking limit of its own (the primitive's `max`
is 3), no swipe-dismiss or direction, no exit animation, no F6 binding (the host's, bean cssints-h0d5), and the close
label is English — a translating host replaces the row with its `render`.

## The docs' sidebar drawer (apps/docs, 2026-10-31, cssints-jzwx)

The docs' mobile nav was hand-rolled in `apps/docs/src/Shell.tsx`: an `open` signal, Escape bound in `createHotkeys`, the
`hidden` attribute for the landing page and a CSS transform with `visibility` for the closed drawer. There was no focus
trap, no backdrop, no focus return to the trigger and no scroll lock. It is `createDrawer` now: `triggerProps` on the menu
button (the trigger's `aria-haspopup`, `aria-expanded`, `aria-controls` and the toggle are the primitive's), `contentProps`
on the panel, `backdropProps` on a backdrop the primitive hides itself, `modal: () => !wide()` from a
`matchMedia("(width >= 900px)")` the host watches (the primitive has no viewport, so `breakpoint: 900` only documents the
number), and a controlled `open` so a route change and a crossing of the breakpoint close it. Escape, the Tab cycle, the
counted scroll lock on `<html>`, the outside `pointerdown` and the focus into and back out of the panel are the shell's,
shared with `createConfirm` (`packages/headless/src/overlay-shell.ts`).

**The column is a second element.** `contentProps` are a dialog's: `hidden` is `display: none` and `role` is `dialog`. One
element cannot be a modal below 900 px and the page's plain `<nav>` above it, so the desktop column stays the nav it was
(`#sidebar`: same width, sticky, no backdrop, no lock, no `role`) and the drawer's panel (`#sidebar-content`) is rendered
below the breakpoint only; a `Groups` component gives both the same list. Without JavaScript a built page is its static
copy (`plugin/docs.ts`), whose nav is its own, so neither the drawer nor the column is the document's way into the docs.

**`hidden` is not spread on the panel.** `display: none` would cut the slide the panel had, so the host keeps hiding the
closed panel with `visibility: hidden` (which already keeps it out of the tab order and the accessibility tree) and gives
it `hidden` only for the landing page, which has no sidebar. The first attempt kept the old
`transition: transform 0.2s, visibility 0.2s` and lost the focus: the class lands after the drawer's own effect, and at
that instant a transitioned `visibility` is still `hidden`, so `focus()` on the first link did nothing (the phone case of
`apps/docs/test/browser.mjs` timed out on "the focus moves into the panel"). The open variant now says `visibility 0s` and
the closed one `visibility 0s linear 0.2s`: the panel is visible when the focus arrives and still visible while it slides
out, and `prefers-reduced-motion` still turns both transitions off.

**What the tests pin.** The phone case of `apps/docs/test/browser.mjs` (390 × 844) opens the drawer and reads the
trigger's `aria-expanded` and `aria-controls`, `aria-modal`, the backdrop, the scroll lock on `<html>`, Tab and Shift+Tab
staying in the panel, Escape closing it with the focus back on the trigger, a wheel behind it not scrolling the page, an
outside pointerdown closing it, and a link navigating and closing it. The desktop case pins the column: no `role`, a hidden
backdrop, no lock and no panel. No package changed: `packages/headless` and its `createDrawer` are as they were.

**Left.** Kocharin's artwork popup is the drawer's other host and lives in another repository (another session's), so
`cssints-jzwx`'s adoption item stays half open.

## A popover and a date picker: the primitive places, the skin portalls (apps/ui, 2026-10-31)

`@cssints/headless` already had both widgets and no skin. `createPopover` owns the open state (controlled or not), the
trigger's `aria-haspopup` / `aria-expanded` / `aria-controls`, Enter, Space and ArrowDown to open, Escape to close, a
`role="dialog"` with no `aria-modal`, the placement with its flip and shift at the viewport's edge, focus into the panel
and back to the trigger on close, and light dismissal on an outside `pointerdown` that leaves the page's focus where it
was; there is no APG pattern for it, so its own browser test is the oracle. `createDatePicker` composes that popover with
`createGrid` and `createStatus`: the day-number calendar, the six weeks around the month (neighbouring days are real cells
because a blank cannot hold the roving focus), the keys (arrows, Home and End, PageUp and PageDown, Enter and Space,
Escape), `min` / `max`, the roving stop and the polite announcement of a chosen day.

The two starters are `apps/ui/src/registry/popover/` and `.../date-picker/`. `Popover` has `Popover.Trigger` (the kit's
`Button`, which owns `data-part="button"`) and `Popover.Content`; the latter takes the accessible name (`label`), because
the primitive's `role="dialog"` has none of its own. `DatePicker` has `DatePicker.Trigger` (the chosen day's text, the
month's name while nothing is chosen), `DatePicker.Content`, `DatePicker.Header` with `DatePicker.Title`,
`DatePicker.Previous` / `DatePicker.Next`, `DatePicker.Grid`, `DatePicker.Week`, `DatePicker.Weekday`, `DatePicker.Day`
and `DatePicker.Status`; the grid and the header render themselves by default, so a demo is the trigger and the content.
Every part takes `render`, `class`, `data-part` and the primitive's props through `merge()`. State is painted from the
announcements: the chosen day from `aria-selected`, today from `aria-current="date"`, a day outside the bounds from
`aria-disabled`, the trigger from `aria-expanded`; the status region is the primitive's `role="status"` made visually
hidden instead of absent, since a hidden live region is not announced.

**Where it floats, and the cost.** Both panels are portalled to `document.body`, not placed in a `position: relative`
anchor as the menu, the select and the tooltip are. The reason is the primitive: `attach` measures the trigger against the
viewport, adds the scroll and writes page-space `top` / `left` for a `position: absolute` element, which is only true in
the initial containing block. A relative anchor would make the panel absolute in that box and put it at the page's
top-left. The portal also keeps the panel out of an ancestor's `overflow: hidden` or `transform`, which breaks every
inline layer. The costs are the ones the dialog already pays: the panel is a client-only island (nothing in server HTML),
it leaves the trigger's DOM subtree (the test reads it off the document), and the trigger is measured once per open and
again on resize, scroll and a `ResizeObserver`. `ref` travels inside the parts' props, so a `render` that spreads them
still wires `attach`, and the teardown runs with the root.

**The date picker carries its own parts.** It does not reuse the kit's `Popover`: `createDatePicker` owns a popover
instance inside itself, so a skin over both would run two controllers on one id. One primitive gap had to close first:
the picker measured and flipped its popup but exposed no `contentStyle`, so a host could put the panel nowhere — the
primitive's own browser test rendered no style at all. `DatePicker.contentStyle()` is now the popover's accessor (an
additive change with a changeset and a test that the panel starts one gap under the trigger), which is what lets the
calendar use the portal and the flip instead of a second, inline anchoring rule. The skin also finishes the nav's focus:
a click on the month arrows moves the roving tab stop but the primitive leaves the DOM focus on the button, so the nav
parts move it to the roving day on the next task, after the cells re-rendered; without it the arrows only work after a
day has been clicked.

`popover.browser.test.tsx` and `date-picker.browser.test.tsx` ship with their items (`tested: true`) and each has its own
`<item>-driver.ts`. There is no APG spec and no Quint model for either, so the tests assert what the skin adds rather
than replaying behaviour: the panel is a portal outside a clipping, transformed ancestor, its real
`getBoundingClientRect` sits one 4 px gap under the trigger's bottom edge and aligned to its left edge
(`placement="bottom-start"`), the surface is opaque with a 1 px border, a radius, a shadow and `z-index: 10`;
`aria-modal` is absent and `aria-label` names the dialog; a closed panel is `display: none`; opening focuses the first
control and Escape closes and returns the focus, while an outside press closes and leaves the page's focus alone. The
date picker's test adds the dialog around a `role="grid"` named by the month with 6 rows and 7 columns, one
`role="row"` per week plus the weekday row of `role="columnheader"` cells, 42 real cells, the roving `tabindex` on today
and the DOM focus on it, ArrowRight / ArrowDown moving both, Enter choosing the focused day, closing, writing the ISO day
on the trigger and announcing it, the nav buttons paging October to November and back with the focus on the new roving
day, `aria-selected` / `aria-current` painting differently from a plain cell, and `aria-disabled` days outside `min` /
`max` taking neither a click nor a selection.

**Left.** The popover is not a menu: `Menu` owns a menu's roving focus and can sit inside the panel; there is no arrow-key
navigation between the panel's controls beyond the browser's own Tab. The date picker is one month: no multi-month view,
no week numbers, no time zone or versioned calendar (a host with real calendars passes ISO strings and its own labels),
and the days outside the shown month are not dimmed, because the primitive announces no "outside" state and the skin
will not guess it from the ISO prefix. There is no text date field (a segmented field is a host composition of
`createField` + `createSpinbutton` over the same day numbers) and no time. The status region is visually hidden with a
clip path rather than a shared `sr-only` utility, which the kit does not have yet.

## The drop zone in the kit (apps/ui, 2026-10-31)

`createDropZone` already owns the behaviour of a file drop target: the drag depth behind `dragging()`, the last
batch summary behind `message()`, the `accept`/`maxSize`/`maxFiles` decision, the hidden native input the picker
opens, and `disabled`. Its machine is `specs/patterns/dropzone.qnt` (the depth and the last delivery), and
`packages/headless/test/dropzone-spec.browser.test.tsx` replays it in Chromium. The kit's `dropzone` is the skin
and the copy only: a dashed surface on the surface token whose `role=group`, `aria-disabled` and four drag handlers
come from `zoneProps`; the visible label (`aria-labelledby`) and an always-present description
(`aria-describedby`, hidden when absent); `DropzoneBrowse`, which spreads `browseProps` onto the kit's `Button` so
it clicks the primitive's one input and not a second `<input type=file>`; and the `role=status` region with
`message()`, rendered by `Dropzone` itself so it is mounted before the first batch and stays the same element.

The active look is a second class computed from `dragging()`. The primitive deliberately has no `data-dragging`:
`dragging()` is the one hook a skin may read, and a `data-dragging` or a copied depth in the component would be a
second source of truth that can disagree. The disabled look reads the primitive's real `aria-disabled` with
`attr()`. Neither the zone nor the status is portalled: the zone is a target in the page's layout, and a live
region has to be present and stable in the document, so a floating copy would be a region the reader was not
watching when it filled. The conformance test is a plain browser test (`driver: false` in the registry): the
primitive's own test already walks the machine, so the kit asserts what a copy can break — a real `DragEvent` with
a `DataTransfer` paints the computed border and clears it only on the zone's own leave (through a child and on a
drop), an accepted batch reaches `onFiles` with the sentence in the same status element, a refused one reaches the
status with its reason, the browse button opens the one hidden input, and a disabled zone takes neither a drop nor
a click. Left: no preview of the accepted files and no upload progress (the page's `onFiles`), only the summary
sentence (a page that wants one line per file uses `onReject`), the accept grammar and limits live in the
primitive rather than in the copy, and the demo's fake-file buttons are the page's, not the component's.

## The table and the pagination in the kit (cssints-03li, cssints-3by9, 2026-10-31)

`createTable` and `createPagination` were the two headless widgets the kit's registry had no styles for. The primitives
own the state and the ARIA and render nothing: the table carries the sort descriptor, `aria-sort` on the sorted column,
`aria-selected` per row, a `role=checkbox aria-checked=mixed` select-all, the row ids the host renders, and the labels; it
never reorders a row. The pagination computes the page list and its elided runs, marks the current page and its item
`aria-current="page"`, and owns the single `role=status` count. The skins add the elements and the paint, and nothing
else: `table` is `TableScroll` (a box with `overflow-x: auto`), `Table` (the `<table>` with its caption and the context),
`TableHead` (the header row and, in multiple selection, the select-all cell), `TableHeaderCell` (a sortable one gets the
primitive's button; the arrow is a child of the `th`, hidden or turned from the `th`'s `aria-sort` through `within()`, so
the skin keeps no copy of the sort), `TableBody`, `TableRow` (with the row's control in front), `TableCell`, and the two
checkboxes, whose boxes and marks are painted from `aria-checked`. A numeric column's `numeric` hint becomes
`data-numeric`, right alignment and tabular figures on the header and the cells: HTML has no attribute for it, so the
primitive leaves it to the skin. `pagination` is a nav, its list, the page controls, the edges and the count; the current
page is painted from `aria-current`, so it cannot disagree with what a screen reader hears, and each target is 24 px
square at AA. A page control is an `<a>` when `hrefFor` gives it an address and a `<button>` when it does not, so a
keyboard reaches it either way; the scroll wrapper deliberately has no `tabindex`: a focusable region with no name is a
tab stop that says nothing, and focusing a control inside the table scrolls it into view.

The two compose on one page signal: the demo sorts its own array from `onSortChange`, slices the page, passes the slice's
ids as the table's `rows`, and gives the same page to the pagination. No id or label hand-off is missing for that, because
the table names itself (a caption) and the nav names itself; the one thing the primitives do not offer is an
`aria-controls` from the nav to the table, which the demo leaves out rather than inventing an id. The selection covers
exactly the rendered rows, which is the primitive's documented rule for a windowed table, and it survives a page change
because it is over ids.

One primitive bug came out of the skins: `previousProps` and `nextProps` were built once, with the page at creation, so a
host that spread them onto an anchor could not step past the first move (the second click on Next targeted the page it was
already on). They are getters over an offset now and their `onClick` resolves the page when it runs, with a browser test in
`packages/headless/test/pagination.browser.test.tsx` and a minor changeset. Left: virtualisation and column resizing (the
primitive only announces `aria-rowcount`/`aria-colcount`/`aria-colindex` for a window the host already computes, and the
kit adds no virtualiser or resize handles), a keyboard-only way to scroll the wrapper on a browser that does not make
scroll containers focusable, and a column offset for a horizontally windowed table, which the kit's selection column would
otherwise be left out of.

## The kit's command palette, and the dialog it is (apps/ui, 2026-10-31)

`@cssints/headless`'s `createCommandPalette` is a composition over `createDialogModal`, `createTextInput` and
`createStatus` rather than a new pattern, and the kit's item is a skin over it: `CommandPalette` (the primitive and the live
region), `CommandPaletteTrigger` (a `Button`, the element with `aria-haspopup="dialog"`, `aria-expanded` and
`aria-controls`), `CommandPaletteContent` (the layer), `CommandPaletteInput`, `CommandPaletteList`,
`CommandPaletteItem` and `CommandPaletteEmpty`, every part taking `render`, `data-part` and `class` through `merge()`.

**The primitive owns the behaviour**: the filter (`results()` is a case-insensitive substring match over the label and the
keywords, in the host's order), the dialog and its Escape, the query and its reset on close, the focus into the field and
back to whatever had it, the active option (`aria-activedescendant`; `-1` means the field holds the highlight), the
arrows, Home and End while the field is empty, Enter (`runActive` closes before it runs) and the hotkey. The skin renders
`results()` and nothing else: it keeps no query, no index and no filter, and it handles no key. A row's `aria-selected` is
the highlight — the same rule `Select` uses, so the skin paints the announcement and keeps no copy of the active index —
and a heading is the primitive's `group` as a `role="group"` labelled by the heading it renders.

**A palette is a dialog with a search field, not a combobox**, and the skin follows the primitive:
`input[type=text][role=searchbox]` with `aria-controls` and `aria-activedescendant`, and no `aria-autocomplete` or
`aria-haspopup`, because choosing a row runs a command and does not complete the field. Writing `role="combobox"` on the
input in the skin would announce a popup and an autocomplete the behaviour does not have. The field's name is the dialog's
title (`aria-labelledby`), and the title is in the panel, visually hidden, because the primitive names both the dialog and
the listbox by it.

**The skin adds the layer**: the scrim and the panel (`frame()` + `surface()`, as `Dialog` does, so a palette inside a card
keeps the concentric radius), the field's look (borderless in the panel, the caret as the focus indicator), the grouped list
that scrolls under the field, the row's highlight and the `role=status` region, which lives in the root and is always
mounted so the count is announced when it changes. The layer is portalled into `document.body` (`mount` overrides it): a
`transform`, `filter`, `contain` or `overflow: hidden` ancestor would otherwise clip the layer or become the containing
block of its `position: fixed`, the same reason `Dialog` portals. The body does not scroll while the palette is open.

**The chord is the host's.** The item takes the primitive's `attach` chord (`hotkey`, `"mod+k"` by default, page-wide) or
`false` for no binding; the docs demo passes `false` and binds `createHotkeys` scoped to its own box, so a reader's ⌘K on
the docs page is not taken, and it opens the palette through `onReady`'s primitive. The trigger part is the ordinary way
in; a host that wants a scoped or a different chord binds its own and calls `openPalette()`.

`command-palette.browser.test.tsx` ships with the item (`tested: true`) and walks the kit's DOM: there is no spec to replay
(a composition is not a pattern), so `command-palette-driver.ts` is a small DOM driver, not a scenario one. It asserts that
the trigger opens a `role=dialog` with `aria-modal` (the layer is a child of the body, the title names the dialog and the
listbox, the field is focused and names the first option with `aria-activedescendant`, four rows say `option` with one
`aria-selected`), that typing shows the primitive's `results()` and nothing else (`"roll"`, `"production"`,
`"PREFERENCES"`, `"zzz"` with the empty state and `"No commands"`), that the arrows move `aria-activedescendant` and repaint
the rows (`-1` at either end, and ↓/↑ from there re-enter), that Enter runs the highlighted command and closes and returns
the focus to the trigger, that Escape does the same and resets the query, that a click runs a row and keeps the focus in the
field (the primitive cancels the mouse-down), and that the layer stands outside a `transform` + `overflow: hidden` ancestor
(`offsetParent` null, the viewport's width) and moves to a host's own `mount`.

**Left**: no controlled `open` — `createCommandPalette` reads its `open` option once when it is created (`value:
options.open`), so a host that writes a signal afterwards would not move the dialog; the item exposes the request half
(`onOpenChange` as a notification) and the trigger and hotkey instead. No fuzzy ranking, recents or scopes: the filter is
the primitive's substring match and ranking is the host's policy. No per-row slot beyond `render` (a command's icon would be
a `render` on the item, so it is the same for every row), and no `defaultOpen` (the primitive has none).

## A DOM virtualiser in `@cssints/headless` (packages/headless, 2026-10-31)

The native renderer already had the rules (`native/solid/src/virtual.ts`): `fixedWindow` is arithmetic over one row
height and a gap, `measuredWindow` is a height per index with a fallback, both measure once and then virtualise (while
any height is unknown the whole column is declared, so the frames after the pass have exact heights and the content,
the clamp and the thumb do not move), the spacers take their own gap out (`above = first·slot − gap`) and an end has
none, because a zero-height box still adds the gap, and `OVERSCAN` is two. `app/List.tsx` consumes a window as one
`For` of cells with sentinel spacers, which is why a DOM host renders spacers and rows in one gap-spaced column.

The DOM version (`createVirtualizer`) keeps that arithmetic verbatim and adds what the platform brings. The scrollport
is the host's element, passed to `attach`: `createScrollspy`'s shape (a passive listener, a teardown) plus a `ResizeObserver`
for the scrollport's height and, in the measured mode, for each declared row — the native renderer reads a row's box
from `ui.bounds` after layout, and the DOM has no equivalent read, so the heights must arrive from an observer. `attach`
creates no computation, and the element goes into a signal, because this repo just paid for the other order:
`createPopover.attach` was called from a `ref`, Solid 2 runs refs in the effect phase, and the dev build threw
`PRIMITIVE_IN_EFFECT_CALLBACK` (`popover.ts`'s fixed version is the pattern followed here). ARIA is the accessibility
floor: every declared row carries `aria-setsize` (the whole count) and `aria-posinset` (index + 1), so a screen reader
announces "row 4,321 of 10,000" while only a screenful exists; a table host adds `aria-rowindex` itself because it
counts the header row, which the primitive cannot know. Focus stays the host's: a row that leaves the window unmounts,
so the host calls `scrollToIndex` when its keys move focus, and the doc says so.

The tests are the oracle (there is no APG pattern and no machine: the state is pixels): `test/virtual.browser.test.tsx`
drives a 10,000-row list in a 600 px scrollport, checks the content is `count·item + (count − 1)·gap` and that every
declared row's `offsetTop` is its index's arithmetic at the top, in the middle and at the end (where there is no
spacer), that `scrollToIndex(9000)` declares the row, that a feed of two heights converges to exact offsets after the
one measuring frame and drops from 200 declared to a window, and that flipping `count` down keeps the offsets and drops
only the heights past the new count.

Left: horizontal virtualisation (a second axis, and a column of rows whose widths differ is a different window);
a sticky header inside the scrollport (the arithmetic starts at the content's 0, so the header is the host's sibling
above the scrollport); padding on the port or the column (the host uses none); and a persistent prefix sum, which the
native module's own note already names as the upgrade for hundreds of thousands of rows. The measured pass still
declares the whole column on one frame — the native note's element-count ceiling applies here as DOM nodes.

## The kit's virtual list, and a table with a window (apps/ui, 2026-10-31)

`@cssints/headless` gained `createVirtualizer` and the kit had no consumer of it. `apps/ui/src/registry/virtual-list/virtual-list.tsx` is one: the primitive owns the arithmetic (fixed `itemSize`, gap-compensated spacers, no spacer at an end), the declared range, the `aria-setsize`/`aria-posinset` pair on every row, `scrollToIndex` and the `attach` wiring; the skin adds the scrollport (`overflow: auto`, the caller's height or 24rem), the `role="list"` column with the column's `row-gap`, the token-coloured surface, `data-part` on every part (`virtual-list`, `virtual-list-column`, `virtual-list-spacer`, `virtual-list-item`), a `render` on the scrollport, the column and each spacer, and `renderItem(index)` for the row content. `renderItem` is the whole point of a virtual list: the item is built per declared index, so 10 000 rows build a few dozen elements. `aria-setsize` is the whole count and `aria-posinset` is `index + 1`, so the place in the whole list is announced while only a screenful exists.

**Focus is the host's, and the jump waits for the declaration.** `scrollToIndex` only scrolls: a row outside the window has no element. The kit exposes the primitive through `onReady` and `useVirtualList()`; the host keeps the focus index, calls `scrollToIndex(index)`, and focuses its own element from an effect whose source includes `window()` — the demo does exactly this for "Jump to 9 000" and for ArrowDown/ArrowUp, and a second jump or a hand scroll that leaves the row out never runs the focus. The item's `ref` and `tabindex` stay the caller's: the skin's wrapper carries the primitive's size and the `listitem` role, not the focus.

**The measured mode's jump was approximate, and the primitive now fixes it.** `scrollToIndex` adds up the heights it has; beyond the measured range they are estimates, so a long jump landed on the estimate and shifted silently once the `ResizeObserver` delivered the real heights. `packages/headless/src/virtual.ts` now keeps the target while any height is unknown and lands again on each measurement, clears it when every height is in, and drops it when a scroll reports an offset the jump did not write (the reader took over). `test/virtual.browser.test.tsx` jumps to row 1 900 of a measured 2 000-row feed and asserts the exact `scrollTop` and `offsetTop` after the pass; without the pending target that assertion fails (64,030 against 102,040). It is a second line in the existing `@cssints/headless` minor changeset.

**The table windows itself.** `Table` takes `virtualized: { height, rowHeight, overscan }` and `renderRow(row, index)`, creates the primitive in the same setup as `createTable`, wraps the `<table>` in a `data-part="table-viewport"` scrollport (the table element and its `render` are untouched), and `TableBody` renders two spacer `<tr aria-hidden="true">` rows and the declared window from `renderRow`. `createTable` still receives the full row ids for `aria-rowcount` but the window's slice as `rows`, which is the primitive's own documented rule: **the select-all covers the rendered window**, never 10 000 rows the reader cannot see, and selection stays by real id, so a row selected before the window moved is still selected when it comes back. `TableRow` reads its index from the window and announces `aria-rowindex = index + 2` (the header is row 1); it also takes the window's `rowHeight` as its own height, because the arithmetic and the rendered rows must agree. The pagination keeps its own demo with the small dataset; the table's demo is 10 000 issues with the sortable header and the selection, no pagination.

The oracle is a plain browser test, not a scenario: there is no APG pattern and no Quint machine for virtualisation (the state is pixels), so `virtual-list.browser.test.tsx` mounts 10 000 rows in a 600 px port and checks the declared count, the `aria-setsize`/`aria-posinset` pair, the whole `scrollHeight`, a middle scroll's different window at exact `offsetTop`s, and `scrollToIndex(9000)`; `table.browser.test.tsx` adds the window: `aria-rowcount` 10 000, `aria-rowindex` per row, a scroll that re-renders another window, and a select-all that covers only it. The registry item is `tested: true` with no `<item>-driver.ts` (nothing to replay), and the generated item now also ships `render.tsx` for the table, which it imported but did not list.

Left: horizontal virtualisation, a sticky header inside the scrollport (the arithmetic starts at the content's 0, so the header is a sibling above the port), a measured table window (a `<tr>` whose height differs per row is the measured mode, and the primitive would need the table's rows to carry its `ref`), and a visible count of the selection outside the window — the demo says "N selected" but the table itself does not announce how many of the whole set are selected. The measured window still rebuilds a prefix sum per call, fine for a feed, not for a dataset.

## A Quint machine for an animated disclosure (packages/apg-specs, 2026-11-01)

The repo's primitives keep their logical state in a signal (`open`), and a signal is enough until the component
animates. Then five things appear that no signal can hold, and each is a known bug: two intents arriving in one
frame (`open` then `close`, or the reverse) must end at the last one with one live effect, not two; leaving a
transition must cancel its effect and the cancelled effect's late `finish` must move nothing; an interrupted close
must continue from where the box is, not from `open`; a transition that supersedes another must replace the effect
handle; and a burst of `pointerenter`/`pointerleave` must coalesce into its last intent without losing it. A signal
also cannot express the split that makes the pattern: `aria-expanded` follows the intent at once, the box animates,
and the machine's own state settles one effect later.

`specs/patterns/animation.qnt`. Not `specs/apg/` — there is no WAI-ARIA APG page for "animate the disclosure", and
the patterns family is where a non-APG machine goes (the same reasoning as `resizable-panels` and `dropzone`). No
CSS specification is the model either: the source of truth is the protocol itself, the five properties above, and
the spec says so plainly. A real implementation runs `Element.animate` (WAAPI), settles on the animation's
`finished` promise or a `transitionend`, cancels the old animation before starting the new one, and short-circuits
on `prefers-reduced-motion: reduce`; that is the protocol, and the browser detail is the DOM test's.

Four states (`visual`: `closed`, `opening`, `open`, `closing`) and no `direction` variable: `opening`/`closing` are
the direction, and a reversal is a `visual` change that keeps `progress`, so a second variable would only be a name
the invariants have to keep in sync. `progress` is the box's position on a five-point grid (0 closed .. 4 open);
`logical` is the exposed intent (`aria-expanded`), `committed` the state the machine has settled at, `optimistic`
the split between them, `visible` the content's `hidden`. `handle` is the live effect's id (0 none), `last` the id
of the effect the live one replaced, `live` the count of running effects (0 or 1), `pending` the debounce window.
An intent that arrives at rest starts an effect; one that arrives during the opposite effect reverses it, keeps
`progress`, and replaces the handle (`last` keeps the cancelled id, which is what a stale `finish` carries and what
`CancelledFinishIgnored` and `StaleCarriesCancelled` reject).

Fifteen invariants, each with the bug it rules out: `LastIntentWins` (a settle that landed anywhere but the intent),
`OneEffectPerState` (two live effects), `OptimisticIsSplit` (an `optimistic` flag that disagrees with the exposed
and committed states), `OptimisticLeadsOnIntent` (an intent whose effect moved the committed state before settling),
`OptimisticReconcilesOnSettle` (a settle that left the split open), `OptimisticRollsBackOnCancel` (a superseded
intent that committed anyway; the aborted intent leaves nothing in `committed` and nothing in `aria-expanded`, only
the box's own continuity), `NoStaleOptimistic` (a box animating towards an intent the machine no longer holds, or an
optimistic exposure with no live effect to reconcile it), `CancelledFinishIgnored` (a late completion that moved the
box or the handle), `StaleCarriesCancelled` (a stale completion carrying the live id), `ReversalKeepsPosition` (a
reversal that restarted from an end, did not flip the direction, or kept the cancelled handle), `NoStuckState` (an
in-flight box with no handle that can finish it — the test walks from every reachable state to closed or open
rather than trusting the local witness), `DebounceKeepsLast` (a commit that took an earlier intent of the burst, or
left the window open), `CoalescingHolds` (a pointer intent that moved the box), `ReducedMotionSkips` (a transition
entered with the preference on) and `Atomic` (a `hidden` that disagrees with the box — a close cut from the
accessibility tree while it is still painted). A Quint step is already one flush, so the model cannot carry the
"two frames" half of `reactive.qnt`'s `Atomic`: `Atomic` here states what a step can state (the host's attributes
are this state's own values) and the header says so; the real two-write hazard is the reactive spec's for its
owners, and the browser replay's.

**The optimistic half is the runtime package's.** `@cssints/reactive`'s Solid bridge exposes `createOptimistic` /
`createOptimisticStore`: a value that leads a committed one and reconciles when the async work settles. An animated
disclosure is that store with an animation as the work, and `animation.qnt` is its oracle — the intent leads, the
settle commits, a superseded intent rolls back and a cancelled completion cannot commit. `REQUEST VS COMMIT` is
that split with the effect's settle as the commit, not a host's acceptance: the machine starts after an intent is
accepted, and a host that rejects one is the reactive spec's business.

Checked: `bun run generate:all` regenerated 47 specs byte-identically apart from the new model and scaffolding (46
stood before this branch; AGENTS.md's count still says 45, already one behind, and that line is the coordinator's
to bump with the parallel `packages/machine` work). Quint's own typechecker accepts all 47; `test/patterns/animation.test.ts`
carries the invariant list, teeth for every invariant on hand-built bad states (including the multi-invariant ones,
stated as such), the reachable-state checks for the race, the reversal, the stale handle, the window and the split,
the liveness walk over the explored states, and the 15 scenarios through `specDriver`; `packages/apg-specs` 973
tests. **What it cannot see**: real timing (durations, easing, frame pacing — `tick` is one arbitrary frame),
WAAPI's own completion ordering (`finished` after `cancel()`, a rejected promise, `transitionend` per property),
the CSS (`grid-template-rows`, `opacity`, `translate`, `@starting-style`), the hover plumbing and `display: none`.
**Left**: no runtime — `packages/headless` has no disclosure yet, so there is no implementation for a differential
walk, and the machine is the oracle a `createDisclosure` would be written against; the `createOptimisticStore` call
site in the Solid bridge; and the port to `native/headless`.

## @cssints/machine: a state machine for UI protocols (cssints-im52, 2026-11-01)

The repository hit the same class of bug often enough to name it: a signal holds a value, not a protocol. An animated
disclosure has a `closing` and an `opening` in one frame, a cancelled animation that still fires its completion, an
interrupted close that must reverse from where the box is, a burst of `pointerenter`/`pointerleave` that must not
produce five effects, and a debounce that must not swallow the last intent. Each is an invariant over state and time,
and `@cssints/headless` already answers questions of that shape with Quint (`packages/apg-specs`), but a Quint model
proves the protocol, it does not run it. `@cssints/machine` is the runtime half: `defineMachine` (states, events,
guards, `assign`, effects, `after`), `createMachine` (an instance on an injected clock), and a harness that drives a
fake clock and asserts the five properties in plain node. Events are a union derived from the states, a payload map
types the payloads, the context is inferred from `initial`; a send no state accepts is a type error.

No dependency is deliberate. The package is the small piece a host composes with its own animation and DOM, and
`effect` would be a runtime to learn (and a megabyte) for data the host already has; `solid-js` is only an optional peer
of `./solid`. So its files are plain code in the root `vite.config.ts` `plainCode` list, with a reason, as with
`packages/reactive` and the browser runtimes. Effects are data with handles: `{ type: "animate", to: "closed" }` is
issued as `{ id, spec, state }`, a `finish` carries the id back, and leaving the state (or a superseding transition)
cancels the handle, so a stale completion is dropped rather than applied to the new state. The harness records
`{ at, event, from, to, effect, context, cancelled }`, delivers queued events in any order (`race` at one instant,
`interleave` round-robin), and `flushEffects()` returns only the handles still live, so "two events in one frame produce
at most one effect per state" is a count.

The Solid bridge taught two things that changed the design. Its first version used `createSignal`-style selector
subscriptions and a hand-rolled pending flag; Solid 2 rc.13 has the vocabulary (`createStore`, `createProjection`,
`createOptimistic`/`createOptimisticStore`) and mixing the two would be a second store layer that does not share the
transaction. The bridge now writes one `createStore` per transition, mutating only the fields that changed, so a reader
of `state.phase` does not re-run when `progress` changes; `createProjection` gives a derived view with the same
granularity. The optimistic view is the derived `createOptimisticStore` form: its authoritative value follows the
committed store, and an intent written inside a Solid `action` is an override that reverts at settle — a superseded
intent rolls back to the committed state instead of sticking, and a settle reconciles by construction. One thing it
cannot do: a `createProjection` reads the committed frame, not an optimistic override (Solid holds the frame whole for a
projection), so the visual phase is read off `optimistic` directly and a projection is the logical view. The bridge
writes in one store update per transition, the same atomicity `packages/reactive` gets from its one flush and the
`Atomic` invariant of `specs/patterns/reactive.qnt` states for CSS writes; `test/store.mjs` collects every pair the
store delivered and asserts each is a snapshot the machine actually held. That test runs in plain node with
`--conditions=browser --conditions=development`: Solid's store layer needs no DOM, but the node default is the SSR build,
where an action's optimistic override has no client transaction to live in. No browser test was needed.

The cost: one package in the fixed group (29), no type-instantiation budget of its own (it is dependency-free and
small), and one release by hand for its first version, like the other new packages. Left: parallel and history states
are not modelled (two regions are two machines), an `invoke` that owns a promise is the host's job, there is no Quint
spec for this runtime (the harness's five assertions are the oracle), and no host adapter for the Web Animations API —
the README's example is the shape, not a package.

## The animated disclosure in the kit: the machine's first real user (apps/ui, 2026-11-01)

`@cssints/machine` and `specs/patterns/animation.qnt` landed without a host: the spec's own entry said "no runtime —
`packages/headless` has no disclosure yet, so there is no implementation for a differential walk". The kit's
`disclosure-animated` is that host, and the first component whose conformance test is a protocol rather than an APG
pattern. It is a new item; the static `disclosure` is untouched.

The machine is in the component: `closed`/`opening`/`open`/`closing`, a context of `logical` (the intent), `committed`
(what a settle landed on) and `reduced`, and six events — `open`, `close`, `toggle`, `hover { open }`, `finish { id }`,
`motion { reduced }`. The transitions are per state, so a same-direction intent has no transition at all and the running
effect is not cancelled and restarted; the opposite one reverses. Leaving a state cancels its handle, which is what
makes the animation's late completion stale: `Animation.finished` rejects after `cancel()`, and the rejection handler
sends `{ type: "finish", id }` with the dead handle's id, which the machine drops before it looks at a transition. On
`onCancel` the host reads the running animation's `currentTime` first (a cancelled animation's `currentTime` is null)
and starts the replacement at that fraction, with a duration proportional to the distance left, so the spec's `progress`
— `floor(fraction * 4)` — keeps its position through the reversal and moves one grid point per quarter of a full
duration. A burst of `pointerenter`/`pointerleave` is the machine's own debounce (`hover`, 120 ms), and a click cancels
the window before its toggle. `prefers-reduced-motion` is the machine's initial context (a reduced page never enters a
transition, even for its first intent) and a `motion` event settles an effect that was already running. The animation is
linear on purpose: the five-point grid is a sample of real `currentTime`, and easing would make it a non-linear read of
time; `fill: "none"` with the panel's `data-state` styling as the end of either direction, so a finished animation can
be cancelled in the same task that writes the next state without a frame at the wrong end.

The Solid bridge exposed one thing the package's own README does not say: `store.send` with an `intent` starts an
optimistic action, and the open action holds the committed store until the machine settles. The panel's `data-state` is
the machine's transient phase (`opening`, not the intent's `open`), so the kit reads the **committed** store and passes
no `intent`; the spec's optimistic split is the context's `logical` against `committed`, which is exact without the
action, and `createMachineStore(machine)` still gives one `setState` per transition with only the changed fields written
— a reader of `phase` does not re-run when `logical` changes, and `hidden` is a `createProjection` over `phase`. A write
from a Solid `createEffect` (the `open` and `reducedMotion` props) is refused as `REACTIVE_WRITE_IN_OWNED_SCOPE`, so
those two deliver on the next microtask; event handlers and animation completions write directly.

The test is the spec. The 15 ported scenarios replay through the DOM, and a differential walk over `{ reducedMotion:
false }` and `{ reducedMotion: true }` compares every probed attribute and the value against the generated model after
every step; both configs are driveable, so there is no `Unsupported` entry. The driver's `click` is synthetic
(`element.click()`), not a pointer, and the fixture is parked outside the viewport: a real pointer left by another test
file's `user-event` fires an unasked `pointerenter` at a newly mounted trigger, and the fresh fixture then opens from a
pending hover the scenario never asked for (alone the file passed; the whole suite failed, which is what found it).
`debounce`
advances the fixture's fake clock, `finish` calls `finish()` on the real `Animation`, and `frame` advances a paused
animation exactly one grid point using the `from:to` the host writes into `animation.id`; the fixture's `onAnimate`
pauses every animation, so the walk is deterministic without faking `currentTime`. A zero-distance reversal (the box is
already at the end it heads to) has no point to advance, and the model's saturated tick says the same. The kit also turns
the motion preference back off, which the spec latches on; one DOM-only test checks that the next animation starts at
the settled end rather than at the fraction where the settle interrupted the box (it failed on the first version of the
carry, which is why it is there).

Cost: no type budget and no dist; the item adds `@cssints/machine` to the kit's dependency list and to `apps/ui`, and
regenerating the registry reformatted 25 other items because the template's browser config gained the iframe timeout on
master. Left: durations and easing are the component's constants, not tokens; there is no nested disclosure; the hover
intent is implemented but the demo does not advertise hover-to-open; the machine definition has no `after` fallback (a
completion is the settle, and a host that never gets one can cancel); focus and `inert` on the closed panel are not
managed; and the kit reads the committed store, leaving the bridge's optimistic lead to a host that wants to expose the
intent even earlier than `aria-expanded` already does.

## The toast's row lifecycle, and what stays in the queue (apps/ui, 2026-11-01)

The kit's toast painted one state — `visible` — and left the DOM the moment the primitive dropped it. The row is a phase
machine now (`apps/ui/src/registry/toast/toast.tsx`): `entering` runs an `element.animate` opacity fade, `visible` is the
rest, `leaving` runs the fade out, and `gone` is the step past the animation in which the stack removes the row. The
machine is per row, so a second toast cannot cancel the first one's animation, and its `data-state` and `hidden` read its
own `createMachineStore`, so a reader of one row is never re-run by another row's phase (the test counts the re-runs, as
`packages/machine/test/store.mjs` does).

**The queue did not move.** `max`, the timeout, the pause on hover and focus with the remaining time, `dismiss`,
`dismissAll`, and the live regions are `createToast`'s, and the skin asks nothing of them. Only one thing had to change
there: the countdown used to remove the toast itself, which unmounted the row before any exit could paint. Its expiry now
calls the `onDismissRequest` handlers and waits for the renderer's `dismiss(id)`; with no handler it removes at once, as
before, so the primitive's own oracle is unchanged. `requestDismiss(id)` is the same ask for a page that dismisses
imperatively (the demo's "Dismiss while entering" button), and `dismiss`, `dismissAll` and the ceiling still remove
immediately — the ceiling replaces the dropped row with the new one, so animating it would only delay the replacement.
That is the whole reason for the minor changeset on `@cssints/headless`: the primitive gained a channel, not a policy.

**Reversal, stale finishes, bursts.** A `dismiss` in `entering` transitions to `leaving`, which cancels the enter effect;
the host reads the box's own computed opacity before it cancels the animation, so the leave starts where the box is
instead of snapping it to visible. The cancelled animation's `finished` promise rejects, and its completion is a `finish`
carrying the enter's handle id, which the machine has already dropped — the state does not move. A second `dismiss` in
`leaving` is not a transition at all: `leaving` declares no `dismiss` handler, so the close button after the timeout (or
two close clicks in one frame) produce one leave effect and one `onDismiss`, and the running leave is never restarted.
That is why there is no `debounce` on this machine: the state the first intent entered is the coalescer, the second intent
is already decided, and a debounce window would only delay a leave that has begun. `prefers-reduced-motion` builds the
machine at `visible`, so a dismissal goes straight to `gone` and there is no effect to run or skip.

**The harness proves it in the same file**, with no browser and no real time (`harness(toastRowMachine(false))`): a dismiss
during `entering` cancels the enter handle and issues exactly one leave ending `gone`; the cancelled enter's `finish`
leaves the state and the live handle alone and is logged as a dropped delivery; two dismisses in one frame produce one
effect and one departure; the timeout's dismiss and a close click in the same frame are that one dismissal; and the
reduced machine starts at `visible`, logs no effect, and reaches `gone` in one step. The DOM tests check what only a
browser can: the row enters and settles at `visible`, a close during the enter reverses (the leave's first keyframe is
below the enter's end, and the row is never `visible`), `hidden` is never set while the row is in the document, a second
close leaves the same `Animation` object running, and reduced motion removes the row with no `data-state="leaving"` and no
animation.

**Why the animation spec's bridge does not fit.** `specs/patterns/animation.qnt` is a disclosure: its protocol opens on a
trigger, its bridge names that trigger, and its DOM driver clicks a `data-part="trigger"` and reads a `data-part="content"`.
A toast has no trigger, no `aria-expanded`, no closed panel to keep in the DOM, and its exit is chosen by a queue the
spec does not model (a ceiling, a countdown, a close button). Driving it through that bridge would mean inventing a fake
trigger and a `Unsupported` for every fourth of the spec's alphabet, so this row keeps the machine and the harness and no
second bridge. The protocol properties it does share — reversal, a stale completion, one effect per state, reduced motion,
`Atomic`'s "never hidden while painted" — are the ones asserted above.

**Left.** `dismissAll` and the ceiling remove rows without an exit (the primitive's policy, and the replacement reason
above); a host that calls `dismiss(id)` itself skips the animation too, and `requestDismiss(id)` is the animated path. The
queue still counts a leaving row against `max` until `dismiss(id)` lands, so a burst of pushes while a row leaves drops
one more than the visible stack suggests. There is no swipe or drag dismissal, the enter and leave durations are constants
rather than tokens, and the motion preference is read once per row rather than followed live. Two of this entry's lefts
were closed by the next one: the stack now moves as a stack, and the leave starts from the running animation's fraction
rather than from the computed opacity.

## The toast stack closes its own gap (apps/ui, 2026-11-02)

The row lifecycle (the entry above) moved the opacity only, so the stack was a list of frozen boxes: when a row left, the
rows around it jumped by its whole height in one frame, and a new row appeared with no room made for it. The primitive's
queue does not know about layout, and a FLIP pass over the siblings would have to measure every neighbour before and after,
keep the transforms in step with an animation it does not own, and re-measure whenever a title wrapped. The collapse rides
the two effects the machine already runs instead: `entering` grows the row's own box and `leaving` shrinks it, so the
stack's flex layout closes and opens the gap continuously and the sibling rows move only because layout moved them. No
phase, no effect and no listener was added — the machine still decides, and the harness case "carries the box's growth and
collapse inside the two effects the phases already had" pins that down.

**What the box is.** The enter reads the row's rest geometry off the DOM once, synchronously, before its animation exists
(`getBoundingClientRect().height` plus the computed block padding, border and margin), and animates from zero to it. The
leave runs the same frame function the other way, so the two keyframe sets are symmetric. The padding and border are in the
keyframes because `box-sizing: border-box` floors a zero block size at them: a size-only collapse would leave a 26 px
strip behind and jump the stack by it at the unmount. The space between rows moved from the region's `gap` to each row's
own `margin-block-start`, for the same reason — a container gap outlives the row it separated — and the row clips its
content with `overflow: clip` so the text does not spill out of a box going through zero. The animation is linear and its
`animation.id` is `from:to` (`0:1`, `1:0`, `0.5:0`), as the kit's overlay motion does.

**The reversal is one number.** A `dismiss` in `entering` cancels the enter; the host reads the cancelled animation's
`currentTime` before cancelling it and keeps it as the fraction of the box, so the leave's first keyframe is the box at that
fraction for every property: a row dismissed halfway through its enter leaves from half its height, half its space and half
its opacity, and the box does not snap open. The easing is linear for exactly this reason (the house rule the disclosure and
the overlay motion already set): the fraction is `currentTime / duration`, not an eased guess. A dead finish still moves
nothing, because the machine drops a completion whose handle id it already cancelled.

**The tests prove both halves.** The harness owns the protocol: one enter effect, one leave effect, no state or effect for
the box, `gone` issues nothing, and a late finish is logged as a cancelled delivery. The browser tests hold the animations
with `onAnimate` (a `pause()`), step `currentTime` and read the real box: the enter's first keyframe is `blockSize: 0px` and
the row grows through two stepped samples; the leave's ends are the rest box and nothing, the row shrinks through the
samples, a sibling's `offsetTop` changes while the leave runs and not after the unmount, and the region closes by exactly
the row's share (its box plus its margin). A new row's enter moves the row above it in more than one step, by the new row's
whole share. A reversal at half the enter produces the leave id `0.5:0`, a first keyframe of half the box and half the
margin, and no snap. Finally the rows are asserted to be `position: static`, sharing the region's column, with the region's
height equal to their shares — the stack is a flow, not a set of positioned boxes. Reduced motion is unchanged: `visible`
at the start, straight to `gone`, no animation and no `leaving`.

**Left.** `dismissAll`, the ceiling and a host's own `dismiss(id)` still remove rows without an exit, so a stack emptied by
one of them jumps once: they are the primitive's policy and their animated path is `requestDismiss`, one row at a time. The
stack reflows a row at a time; it has no stack-level pass for a bulk removal, it does not scroll when the ceiling is raised
past what the viewport holds, and a row that is leaving still counts against `max` until `dismiss(id)` lands. The durations
are constants, the motion preference is read once per row, and a resize while a row is settled does not re-measure it — the
leave reads the box again when it starts, so only a resize _during_ an enter would be kept at the old size.

## The modal overlays close on a machine: the Escape-during-close race (apps/ui, 2026-11-01)

`specs/patterns/animation.qnt` landed with one host, the animated disclosure. A dialog has the same five problems the
moment it animates, and one more that the disclosure does not: the layer must stay in the page while the panel leaves,
which is a second reader of the same state. `Dialog` and `Drawer` now take `animated` (read once), and
`apps/ui/src/registry/overlay-motion.ts` is the box they share: `closed`, `entering`, `open`, `leaving`, the context
`{ logical, committed, reduced }`, and the events `open`, `close`, `finish { id }`, `motion { reduced }`.

**Two questions, two owners.** `specs/apg/dialog-modal.qnt` is the primitive's and it is unchanged: whether any dialog is
open, the request/commit split (`createControllable`), the stack, focus in and back to the invoker, the Tab cycle,
Escape, the backdrop, `aria-modal`, the counted scroll lock. `specs/patterns/animation.qnt` is the machine's: the box,
its one effect per state, reversal, the stale completion, reduced motion and the optimistic split. `data-state` is the
box's phase and the layer's presence is the same store's other field, so neither is a second copy of `open()`; a reader
of `phase` does not re-run when `logical` or `reduced` changes, which the browser test asserts with a counter: a real
`createMachineStore` under `createRoot`, one reader per field, and the preference moving while the box is still.

**The machine follows the primitive, not the intent.** The disclosure animates from an intent; a modal cannot. A
controlled host may refuse a close, and an optimistic close would slide the panel out and back for a request the host
answered no. So the box's `open` and `close` events come from `open()` changing, delivered on a microtask (an effect runs
in an owned scope, where a Solid store refuses a write). One consequence is visible: for the one flush that mounts the
layer, the machine has not followed yet, so `data-state` shows where the box is heading — `entering`, or `open` at once
under reduced motion — and a mounted layer is never shown at the `closed` end. The layer mounts on `open() || not
closed` for the same reason: the primitive moves the focus into the panel in its own effect, and a panel that is not in
the page cannot take it.

**Each race.** An Escape during the close is a superseded intent: `leaving` has no `close` transition, so the machine
takes nothing, issues no second effect and the focus returns once (it returned at the start of `leaving`, as before). An
`open` during the close reverses from the box's own position: `onCancel` reads the running animation's `currentTime`
before it cancels it, the replacement starts at that fraction, and the panel is never unmounted on the way (`closed` is
the only state without a layer). A backdrop click and an Escape in the same frame are one dismissal — a superseded
intent, not a debounce: `leaving` drops the second `close`, and `@cssints/headless`'s `createControllable` now asks the
host once for an intent it is still waiting on (`queueMicrotask`, because a controlled host's value is applied on the
flush; a later, separate intent is asked again). A cancelled animation's own completion carries the dead handle's id and
the machine drops it before looking at a transition, so the phase after a reversal stays `entering` instead of landing
at `closed`. Reduced motion lands an intent in one step — no `leaving`, no animation, the layer gone at once — and the
same preference turning on mid-flight cancels the effect and settles the box. `Atomic` is the layer's rule: a leaving
panel keeps no `hidden` attribute (the primitive's `hidden` is `!open()`, which is exactly that frame) and the leaving
layer takes no clicks (`pointer-events: none`), so no frame paints an invisible panel over a live one.

**Cost.** `@cssints/machine` is a dependency of the dialog, drawer and shortcuts items (the drawer's copy runs the
animated test; the dialog's item is not `tested: true`, so its box is covered by the drawer's copy and by this repo's
test). One `@cssints/headless` minor changeset for the `createControllable` frame window. The static drawer keeps its
CSS transition and its always-mounted panel: `animated` is a second, opt-in presentation, and without it nothing about
either component changed.

**Left.** A refused request still moves nothing, which means a controlled host that refuses a close shows no feedback
the box could give; the close is not led optimistically, by design. Drag-to-dismiss on the sheet is still the host's
`scroll-snap` (`packages/headless/docs/bottom-sheet.md`) and is not the machine's business: a gesture that the platform
runs off the main thread is not a transition. Nested modals animate independently and each layer is unmounted on its own
`closed`, so the scroll lock is the primitive's count, not the machine's. The dialog's own kit still has no cleanup for
the scroll lock when a host unmounts an open dialog (the drawer's primitive does), which the animation makes easier to
hit but does not cause.

## The workspace: nested panel groups (apps/ui, 2026-11-02)

react-resizable-panels' workspace example is a sidebar beside a group that stacks the editor over the terminal — the case
the panel-group entry left open ("nested groups"). **The nesting needed no engine change**: the drag measures the
separator's `parentElement`, which for an inner group is that group and not the workspace, so a pointer delta is a share
of the group the bar belongs to. The kit's `ResizablePanels` nests as a pane's content, and the composition contract
(`apps/ui/src/registry/combos.fixture.tsx`, `Workspace`) proves in Chromium that a tenth of the inner group's height moves
the inner split by ten points while the outer layout stays put, that moving the outer bar resizes the inner group without
re-solving its percentages (`65fr auto 35fr` follows its pane), that each group keeps its own ids, `aria-controls`,
orientation and keyboard, and that collapsing the sidebar with Enter and restoring it leaves the split where it was.

**One engine bug found by the composition.** A `defaultSize` on one pane and none on the others did not mean "24% and
share the rest": the unset panes each took `100 / count`, and `fit()` pushed the residual into the first pane, so the
explicit 24 came back as 50. The start is now the sizes the panes name plus an equal share of what is left
(`createResizablePanels`'s `defaults()`), with a headless test for both cases and a patch changeset; all panes naming a
size, or none naming one, behave as before.

**Left.** Sizes stay percentages (as upstream), a persisted layout has no version or namespace (the key is the host's),
and `native/headless` still has no panel-group widget.

## The walks' time budget, and what the red suite was (packages/headless, 2026-11-02)

`bun run test` in `packages/headless` failed 8–11 files of 65 on a host whose load average sat at 50 on eight idle CPUs
(an I/O-starved shared volume, not CPU): every failure was either the default 15 s test timeout, or a stale read after an
action (`focus`, a `tabindex`, an `aria-valuenow` differing between the model and the DOM). Every failing file passes
alone under the same load (`slider`, `menu-button`, `treeview`), so the stale reads are intra-suite concurrency rather
than a primitive; a treeview walk alone then took 236 s for 43 tests, about 5.5 s each, so 15 s was never a correctness
guard. The package now sets `testTimeout: 60_000`, the same reasoning as `tools/ai-automation`'s 30 s and
`@cssints/apg-specs`' 300 s: a walk is bounded by `runs` x `steps`, and a genuinely stuck one still fails, later.
**Left**: the stale reads under concurrency have no reproduction file-by-file, so nothing was changed for them; if CI
ever shows one, the first suspect is the DOM driver's settle (`flush()` plus one macrotask in `test/dom-driver.ts`), which
deliberately avoids a frame because a frame perturbs the focus fixup (bean 209r).

## The carousel's clock on `@cssints/machine` (apps/ui, 2026-11-02)

The kit's carousel shipped paused because nothing advanced it. `createCarousel` exposes `tick()` — one rotation interval,
deliberately without a timer — so the skin passed `autoRotate: false`, and the control that starts a rotation nothing
advances was hidden rather than allowed to lie. The clock is the machine's now
(`apps/ui/src/registry/carousel/carousel.tsx`): `idle` and `waiting`, a `play` event carrying the primitive's
`rotating()`, and a `wait` effect (`{ type: "wait", ms }`) whose `elapse { id }` calls `tick()` and issues the next wait.
The machine follows `rotating()` exactly as the overlays follow `open()`: the pointer pause, the focus pause, the sticky
focus and the control's intent are `specs/apg/carousel.qnt`'s and stay in `@cssints/headless`, and the clock only reads
their result. That is also why the control's label and the clock's phase cannot disagree: the label is `rotating()`'s and
the phase is the clock's copy of it.

**What stays in the primitive.** Everything the pattern is about: `rotating()` (the hover pause, the sticky focus and the
explicit Start), `toggleRotation()`, `next` / `prev` / `selectSlide`, the `aria-live` that flips to `off` while rotating,
the rotation control's label, and `tick()` itself, which already refuses when not rotating. Nothing in
`@cssints/headless` changed, so there is no changeset, and the carousel's ported scenarios and differential walk still
drive the same primitive.

**A tick, a pause, a resume.** Leaving `waiting` cancels the wait, and the host's `onCancel` clears the timer it started.
An `elapse` that arrives after its wait was cancelled carries the dead handle's id, and the machine drops it before
looking at a transition, so a timer that was already due when the pause landed moves nothing. A resume enters `waiting`
once, with one new wait; a repeated `play` in the same direction has no transition at all, so there is no second timer —
and no debounce is needed, because one pending wait is the coalescer. A manual next or previous sends the machine no
event, so the wait handle stays live and the interval ends when it was going to end.

**The harness proves it without a browser or a real interval.** The tests in `carousel.browser.test.tsx` drive the shipped
`watchCarouselClock` wiring on `createFakeClock`: one wait and one timer while rotating, one tick per elapse (and one new
wait, never two), a pause that clears the timer so no tick can ever arrive, the stale elapse logged as `cancelled` and
moving nothing, exactly one wait and one tick per elapse after a resume, a repeated play keeping the same handle, no
effect at all when the primitive reports `rotating() === false` (reduced motion), and an unmount that cancels the last
wait. The DOM tests pass the fake clock to the component's `clock` prop, so the same wiring moves slides in Chromium with
no real interval: autoplay advances after the interval, a hover pauses and the leave resumes, the control's label and the
phase agree at every step, reduced motion starts paused with no timer, and a manual next leaves the wait's handle and its
deadline alone. One test takes the system clock with a 40 ms interval and asserts only that time passed (the shown slide
is `ticks % 5`), so a loaded machine that runs the timers late still passes.

**Cost and the choices.** Auto-rotation is on by default, as in the primitive and the APG's example; a page that wants
the old paused carousel passes `autoRotate={false}`, which also hides the control as the APG asks. The interval is
`CAROUSEL_INTERVAL = 6000`, a constant rather than a token (`ponytail:` note in the file: a token would let the theme
retime the autoplay, and the `interval` prop already retimes one carousel). The preference is read once at mount and
starts the carousel paused; the store is `createMachineStore`, and the test counts the re-runs — a phase reader is not
re-run by a tick, as in `packages/machine/test/store.mjs`.

**Left.** There is no tab-hidden pause: the clock has no visibility event and the APG carousel does not ask for one, so a
carousel in a background tab keeps waiting and ticking at the browser's throttled rate. There is no rotation direction
in the machine — `tick()` always advances forward, so a swipe or a previous during a wait moves the slide back and the
next elapse moves forward from where the reader left it, and the clock is not paused by a gesture. The interval is not a
token, and a live change of `prefers-reduced-motion` does not reach a mounted carousel. An explicit Start under reduced
motion still rotates, because the primitive allows it and the clock follows `rotating()` rather than a second opinion.

## The headless API, completed in the docs (docs/API.md, 2026-11-02)

`docs/API.md` documented 24 headless primitives and named 19 others not at all — every one of them published in
`@cssints/headless`. The 19 now have sections in the house style (what the host renders, the spec or the test that is
the oracle, controlled vs uncontrolled, the keyboard, the limits), placed after `createRearrangeableListbox` so the
headless group stays one run of the file rather than a tail after "Browser support": disclosure, accordion, switch,
radio, tooltip, toolbar, text input/area, link, listbox, meter, pagination, breadcrumb, treeview, treegrid, window
splitter, resizable panels, carousel, feed, player. Every signature was copied from the source and every options block
is fenced `ts skip` — the doc test type-checks `ts` blocks, and a pseudo-signature has no business passing it.

**What the exercise turned up** — four batches, three kinds of drift. Options declared and never read
(`SwitchOptions.id`, `TooltipTriggerInput.label`, `PaginationLabels.gap`, and the textbox's `onValueChange` comment
promising `change` where only `input` is wired; bean `cssints-rghf`). A real conformance bug: treegrid's Right expands a
collapsed row and lands in its first cell in the same press, while the APG keeps the row focused, and all 86 ported
treegrid scenarios skip, so nothing caught it (bean `cssints-qw4q`). And text that outlived the code: the headless README
still called nested groups the host's and omitted the `defaultSize` rule, the carousel header promised CSS scroll-snap
while the primitive hides every non-current slide, and `docs/player-aria-contract.md` described volume and rate controls
and a dragged seek rail that never shipped. The three text drifts are fixed here; the two code findings are beans.

**Left**: the dead options need either an implementation or a removal from a published type (its own changeset), and the
treegrid fix needs its test.

## The bottom sheet's drag, and why it is the kit's (apps/ui, 2026-11-02)

`packages/headless/docs/bottom-sheet.md` recorded a decision that still holds: the **primitive has no drag**. `createDrawer`
is the Dialog (Modal) shell (`specs/apg/dialog-modal.qnt`), its `handleProps` are `aria-hidden` decoration, and a drag is
not a dialog interaction — a pointer gesture on the panel's body is a scroll claimed as a gesture, and the primitive has
no oracle for it. The **kit owns presentation**, so the gesture is `apps/ui/src/registry/drawer/drawer.tsx`'s and it
starts **only from the grab handle** (`Drawer.Handle`, `data-part="drawer-handle"`, `pointer capture`,
`touch-action: none` on that element alone). The panel's body keeps `overflow-y: auto`, its scroll and its `pointer-events`;
the handle is the one surface that moves the sheet, which answers the recorded objection instead of ignoring it. The
handle stays decorative for assistive technology, and the keyboard path stays the primitive's (Escape, `Drawer.Close`).
The drag exists only for `side: "bottom"` **and** `animated`: a side rail has no downward drag, and a static sheet keeps
its CSS transition and gets no handle.

**Two machines, composed.** The overlay's box is unchanged (`overlay-motion.ts`: `closed → entering → open → leaving →
closed`, the primitive's `open()` as the intent, one effect per state). The drag is a second machine beside it
(`rest → dragging → settling`, context `{ offset, velocity, reduced }`, events `grab { offset }`, `move { offset }`,
`release { velocity }`, `cancel`, `reset`, `finish { id }`). A release past `SHEET_DISMISS_DISTANCE` (96 px) or
`SHEET_DISMISS_VELOCITY` (0.5 px/ms) issues a `dismiss` effect; everything else settles back to 0 through a `settle`
effect the host runs on `element.animate`. **The dismissal is the overlay's leave, not a second animation**: the effect
asks the primitive to close (`drawer.triggerProps.onClick`, the same channel `Drawer.Close` uses, so a controlled host may
refuse), and `createOverlayMotion` gained a `current` option — its leave starts at the fraction a drag left the sheet at
rather than at 1, read once, so a refused request leaves nothing behind and the sheet snaps back instead. There is one
leave animation on a dismissal, and the harness asserts the drag machine issues a `dismiss` and no `settle`. The
suggested single `settle` effect became two because the threshold decision is the machine's: deriving "dismissed" in the
host after `send` would be a second copy of the same rule. The drag writes the panel's `translate` property (the overlay
animates `transform`, so the two never race one declaration), and it is linear for the same reason the overlay's slide
is: a grab during the snap-back reads the running animation's `currentTime` and continues from the fraction, which is
only the visual position when the easing is linear.

**Each race.** A release below the threshold snaps back from the offset the context holds (the harness pins 40; the DOM
test reads `0px 45px` in the effect's first keyframe), keeps `bottom-open` and starts no close. A release past it
dismisses through the overlay's `leaving` — one new `Animation`, whose `id` carries the start fraction, whose first
keyframe is the drag's position and whose last is `translate(0%, 100%)` — and the panel is unmounted only at `closed`. A
grab during the snap-back cancels that effect and continues from the position the host hands it (`ReversalKeepsPosition`):
the host reads `positionOf(live)` before cancelling, the DOM test seeks halfway and asserts the next move is
`22.5px + 5px`, not a jump to 0 or 45. The cancelled animation's `finished` still rejects and its host callback sends a
`finish` carrying the dead id, which the machine drops before it looks at a transition (`CancelledFinishIgnored`,
`StaleCarriesCancelled`); the harness logs it as `cancelled` and the DOM test asserts the drag is still `dragging` at the
same offset. Escape during the drag is the drag's, not the drawer's: the kit registers a document keydown listener in the
capture phase **before** any open (the primitive registers its own when it opens) and stops the event — so the snap-back
runs and the overlay stays open; with no finger down the listener does nothing and Escape is the primitive's, unchanged.
A tap (a `pointerup` at offset 0) is a release the machine guards to `rest` with no effect at all. `prefers-reduced-motion`
is in the drag's start context (a snap-back lands at `rest` with no effect) and read live by the host (an effect that
somehow arrives is not animated); the DOM test opens, snaps back and dismisses with `animations()` empty throughout.
`Atomic` is the panel's: `data-state` is the overlay store's phase, `data-drag-state` the drag store's, and the offset is
a third field of the same store read by one effect — a phase reader does not re-run when the offset moves, which the
browser test counts. **No debounce.** `dragging` has one live move stream (the pointer), and `settling` declares no
`release`/`cancel`, so a second intent is already decided: the state is the coalescer, and a debounce window would only
delay a snap-back that has begun. The host does coalesce the _sampling_, not the events: velocity is measured over the
last 100 ms of moves, and an interval under 8 ms is no sample, so a burst of synthetic moves is a distance and not a
flick.

**What stayed in the primitive.** Whether the drawer is open, the request/commit split, the focus in and back to the
invoker, the Tab cycle, Escape, the backdrop, `aria-modal`, the counted scroll lock, and the modal contract of
`specs/apg/dialog-modal.qnt` — none of it moved. `@cssints/headless` has no source change and no changeset; the only
headless edit is the new paragraph in `docs/bottom-sheet.md` (docs are not in the package's `files`). The animation
spec's bridge was not reused: it names a disclosure's trigger and content and watches `aria-expanded`, and the sheet's
drag has its own alphabet (a grab, a move stream, a release), so its oracle is the harness in the same file, like the
toast row's.

**Left.** Velocity decay is not modelled: a release's measured velocity only decides dismiss-or-snap-back, and the
snap-back is a fixed 180 ms linear track — a spring or a rubber band would need a per-frame solver the machine does not
have. A drag pulled above the open position clamps at 0 instead of overscrolling, and a release below the threshold
always animates from the current offset (there is no "it is close enough, snap it" threshold pair). The body does not
participate: a drag started on the panel's body scrolls it, and a sheet whose body is scrolled to the top does not hand
the gesture to the drag (the nested-scroll question is unanswered, deliberately). The handle is inert while the sheet is
`entering` (the overlay's animation still owns the transform) and during `leaving`; the drag exists only for an animated
bottom sheet, so `side` changing to `right` at a breakpoint drops the handle rather than converting the gesture. The
motion preference is read by the drag machine once at creation (the host also reads the live value, so a snap-back under a
preference that turned on mid-session is still one step). Multi-touch is not modelled: one pointer id, the first one
down. The distance threshold is a constant in px rather than a share of the panel's height, and the sheet's height is
measured only for the dismissal's fraction. The drag ignores `dismissable`: that prop turns off the backdrop and the
outside press, and a pull past the threshold is neither, so a sheet whose backdrop is disabled still drags away — a
separate switch would be a separate decision.

## The treegrid's Right arrow, and three options that never were (packages/headless, 2026-11-02)

Found while writing the API docs: `createTreegrid`'s `right()` expands a collapsed row and then re-reads `canExpand` to
decide whether to enter the first cell — which reads like it sends the focus into the cell on the expanding press. It did
not: on Solid 2 the expansion write is not observable in the same tick, so the re-read still saw the collapsed row and the
focus stayed where the APG wants it (measured in Chromium: the row carries the tab stop after the first press, `cell:0,0`
after the second). The behaviour was correct by timing, not by construction, so `right()` now decides once and returns,
and two browser tests pin both presses and the Left collapse. The same pass removed three options that were declared and
never read — `SwitchOptions.id`, `TooltipTriggerInput.label`, `PaginationLabels.gap` — and corrected the textbox's
`onValueChange` note (it is the `input` event). One minor changeset for `@cssints/headless`, because the removals change a
published type.

## The 0.28.0 release: a red run, a green rerun, a lagging registry (2026-11-02)

The first publish run after merging "Version Packages" put 22 of 29 packages on npm and failed the rest with
`TLOG_CREATE_ENTRY_ERROR (409) an equivalent entry already exists in the transparency log` — npm's Sigstore log already held
the entry for those tarballs because their earlier `PUT` was retried, so `npm publish` never reached the registry.
`scripts/publish.mjs` classifies only `previously staged version` as "nothing left to do", so the job went red; re-running
the failed job published the remaining six (`skeleton`, `layout`, `mcp`, `reveal`, `fonts`, `icons`) and reported success.
`@cssints/color-names@0.28.0` then answered publish-API `E403: cannot publish over the previously published versions` while
the read side still 404'd; the version document appeared about fifteen minutes later. All 29 are on 0.28.0. **Recorded**:
RELEASING.md has the tlog recipe (rerun, do not bump) and the registry-lag check; the publish script is unchanged.

## The virtualizer's pending jump is a machine (packages/headless, 2026-11-02)

`createVirtualizer`'s measured jump was a protocol written as two mutable variables: `pending` (the target
`scrollToIndex` accepted) and `requested` (the `scrollTop` the last landing wrote, so the browser's echo of our own
write could be told from the reader's scroll), an effect (`jump`), a completion (`reapply` after every height batch), a
cancel (`sync`), a staleness rule that was implicit (the target could change under a landing's feet) and a count shrink
that dropped the target in `prune`. Every branch was a `pending = undefined` in a different place. It is now
`settleDefinition`, a `@cssints/machine` definition in `src/virtual.ts`: states `idle` and `landing`, context
`{ target, requested }`, events `seek { index, settled }`, `measured { settled }`, `landed { id, offset }`, `manual`,
`count { total }` and `reset`. Effects are `{ type: "land", final }` — the row is `context.target`, because an effect
spec is static data and the index belongs to the event. The host runs `jump`, reports the offset it wrote as `landed`,
and the machine issues another `land` while `settled` is false and exactly one `final` landing when every height is in.
`@cssints/headless` now takes `@cssints/machine` as a dependency, not a peer: the machine's core is plain code, no
browser and no Solid, and both packages are in the same fixed release group.

The races are the machine's: a second `scrollToIndex` is the last intent (a `seek` out of `landing` cancels the live
handle and issues one `land`; the first landing's late `landed` carries a dead handle id and is dropped before any
transition — the package's rule that a numeric `id` is reserved for a handle); a repeated `seek` of the same row is a
transition with no effect, so the protocol does not restart; `landing` ends on `manual`, on a `count` that no longer
names the target, and on `settled`, which issues the one final landing and drops the target; a jump that is already
exact (`settled` true, or the fixed mode) lands once and drops the target in its completion. No state is a trap:
`idle` holds no target, and `landing` holds one and a landing, live or reported. `test/virtual.browser.test.tsx` has
the harness half: a host that runs `land` exactly as the primitive does, one test per race, each closed by the
`NoStuckState` check (`noStuckState`);
its DOM half asserts the same in Chromium (a long jump lands on the estimate, then on the exact height, then stops; a
hand scroll during the landing keeps the reader's offset; two jumps end on the second target; a count shrink drops the
target; an exact jump moves once; a repeated jump does not move twice).

Cost: one machine per virtualizer, created at setup; the teardown `attach` returns destroys it, and a host that attaches
again gets a new one. `createMachineStore` is not used — the engine path takes the machine and `onEffect` only — and the
window memo reads no machine state (the `count` event is sent from `prune`, which already ran there, and the transition
writes no signal). A scroll frame reads `getState()` once to compare `scrollTop` with `requested` and sends `manual`
only when the two differ while `landing`; a frame that echoes our own landing sends nothing, and no frame sends while
`idle`. `scrollToIndex` is one `seek` plus the completion its effect reports; a height batch is one `measured` while
landing.

Left: the measured window still builds an O(n) prefix sum per computation (`layout`); a persistent prefix sum, or a
binary search over a running total, is the upgrade for very large feeds. The estimates still converge only as fast as
the `ResizeObserver` delivers heights — a better per-row estimate would land closer on the first try. Horizontal
virtualisation and a sticky header are still absent. There is no Quint spec: the state is pixels, and the harness is the
oracle.

## The lab becomes the reactive lab; the site becomes the storybook (2026-11-02)

Asked by the user ("we started ramping up our own storybook; as I understand it, it lives in the lab now", then "merge with
apps/ui and make it a real one — controls from args, static deploy, story links", then "and the storybook itself on the new
styled components; maybe extract something into packages"). **Two galleries with one idea became one gallery and one
lab.** The site already had everything a storybook needs except the stories: a page per registry item, hash routing, a
tint picker, the preflight result and a deformable static deploy (Cloudflare, `alchemy.run.ts`). The lab had the CSF
reader, the story ids and the devtools overlay. So the CSF reader moved to `apps/ui/src/stories/` — `csf.ts` is the CSF 3
types plus `argTypes`, `load.ts` is `entries()` — and the lab kept the stories the site cannot have: `@cssints/reactive`
holds no component of the registry, so a page for it would have nothing to add.

**Controls without inference.** Storybook derives a control from a component's props; a Solid component carries none at run
time, and a hand-written props→control inferencer would be a second type system. A story declares `argTypes` instead
(`{ tone: { type: "select", options: [...] } }`), and `Controls` renders the declared rows with the kit's own Field,
Select, Switch and Slider. A change writes the arg and **remounts the story** rather than patching props: a component that
reads a prop once (`createTabs({ items })`) is exactly the case a patched prop would silently miss. Stories for the four
items that left the lab — button, switch, tabs, accordion — declare them; the rest still show `demos.tsx` until they get a
story file.

**Not a package.** The shared part is the loader, ~120 lines; the shell deliberately is not shared, because the lab styles
its rail with its own tokens and the site uses the kit's components. Two consumers, one file, and the repo's own precedent
for sharing app code is a relative import (csssky-tui over csssky) — so the lab imports `apps/ui/src/stories/load.ts` and
`csf.ts`, and the extraction waits for a third consumer or a non-Solid renderer. **Evidence:** `apps/ui/test/site.mjs` in
Chrome — `#button` draws `button--accent` (the namespace's alphabetical order, Storybook's), the tablist lists every story
of the file, `#button--quiet` is a link, the tone select changes the canvas, the disabled switch disables the story's
button, the tabs story's `count` slider still arrives after the change, the theme switch is a `data-mode` scope and the tint
group moves `--hue-tint`; `apps/lab/test/lab.mjs` still passes on the five reactive stories. **Left:** a story file for the
other 30 registry items, `demos.tsx` gone, and the `STRICT_READ_UNTRACKED` warnings the kit's Select emits under a `Show`
(read directly in the component body; the storybook is the first host with a Select inside a switchable panel).

## The picture glides: pan-zoom momentum as a machine (apps/ui + packages/headless, 2026-11-02)

The kit's `Panzoom` stopped dead when the finger lifted, and a fast drag of a large picture wants a glide. The primitive
had no way in: it owned the pointer drag, the clamp and the live offset, and exposed `reset`, `zoomIn/Out` and `setScale`
but nothing that moves the pan. It gains one method, `panBy(dx, dy)` (`@cssints/headless` **minor**), which calls the same
bounded `move` a drag and the arrows take, so the clamp and `onPanChange` cannot disagree between sources.

**Why a machine, not a `requestAnimationFrame` in the skin.** The animation itself is four lines; the races are the
protocol. A pointer down during the glide must take the picture from the frame the last tick wrote, not from the release;
a frame already dispatched when the grab cancels the loop must move nothing; a key or the double-click reset must end the
momentum; an unmount must cancel the loop; `prefers-reduced-motion` must never start one. In the skin those are a handle
compared in three places and a flag that is easy to miss; as a machine they are `rest | gliding`, `fling | grab | frame |
stop`, one `glide` effect, and the harness asserts each race without a browser. The offset stays where it already was —
in `@cssints/headless`'s primitive — and the machine's context is the velocity (`vx`, `vy`, px/ms) only, so the offset is
never copied through the store.

**The grab-during-glide rule.** `grab` enters `rest`, which cancels the glide effect; the host's `onCancel` cancels the
queued frame, and the primitive's own `pointerDown` then snapshots `offset()` — exactly the value the last `panBy` wrote.
No frame can land between the two because Solid events are synchronous and a frame is a later task, so
`ReversalKeepsPosition` holds by construction rather than by reading the animation's time. A frame that was already
dispatched carries the dead handle id: the machine drops it before looking at a transition (`StaleCarriesCancelled`), and
the host checks the handle before its own `panBy` so a lost cancellation still moves nothing. The store is per-field:
`data-gliding` reads the phase, the frames write only `vx`/`vy`, and the browser test counts that a phase reader does not
re-run when the velocity decays three times.

**The clamp and reduced motion.** The host stops when the clamp swallowed a frame's move (`after === before`) or when the
speed reaches the friction floor, so the glide lands at rest at the bound rather than overshooting and returning; the DOM
test ends on `translate(240px, 0px)` at scale 2 and asserts the image still covers the frame's four edges. Under
`prefers-reduced-motion` the definition's `fling` guard lands at `rest` with no effect: there is no loop to cancel, which
the DOM test checks by seeing `data-gliding` absent and a frame queue of zero. The primitive's hint now says "drag or
flick"; the demo mounts at scale 2 and says to flick it and grab it to stop, because at 100% the clamp leaves nothing to
pan.

**Velocity sampling is the skin's** (the primitive has no business knowing about flings): the last 100 ms of pointer
samples, a hold before the lift is no velocity, an interval under 8 ms is not a sample, and a second pointer marks the
gesture as a pinch so it never ends in a fling. The threshold (0.3 px/ms) is the machine's, so the harness proves a slow
release lands at rest and a fast one glides. The decay is one multiplier per frame (0.92), not per millisecond: an
`assign` has no clock, and a frame is the machine's tick. On a 120 Hz screen the same flick travels half as far; passing
the frame's elapsed time in the `frame` event is the upgrade if that matters.

**Left.** Momentum on touch versus mouse is one curve: a finger flick and a trackpad flick both arrive as pointer samples,
and neither is tuned separately. There is no rubber band at the bounds (the clamp simply ends the glide) and no spring
back — a spring would need a per-frame solver and a target, which is a different machine. The decay does not read the
current scale, so a glide at 4× covers the same pixels as one at 2× — the offset is in CSS px, which is what the primitive
clamps. A wheel zoom during a glide is not a take-over: the glide keeps panning at the new scale; only a pointer, a key and
a double click stop it, because those are the cases the protocol names today.

## Every demo is a story, and the loader is a package (2026-11-02)

Asked by the user ("run the 30", then "can the storybook be for native too? then the package would be worth it"). **The
site's 27 hand-written demos became 27 CSF story files** in `src/registry/<name>/<name>.stories.tsx`, and
`src/docs/demos.tsx` is gone: a page draws a story, the story switcher is `Tabs`, and an item with no story file says "No
story yet" instead of falling back to a second source. Splitting each demo into stories is what makes the variants legible
on the page — the treeview's collapsed and expanded files, the checkbox's mixed state, the alert's dismissible form — and
what gives each one a link. The 28 registry items that never had a demo (carousel, drawer, combobox, timeline, …) still
have none: their pages are the source and the add command until a story is written.

**`@cssints/stories` is a package now.** It was `apps/ui/src/stories/load.ts` plus `csf.ts`, and the lab imported it by
relative path; a native storybook is the third reader, which is the criterion the previous entry named. The move is one
file (`src/index.ts`), and the one design question it forced is the renderer: `Node` is a type parameter —
`entries<JSX.Element>()` on the web, `entries<NativeNode>()` in `cssints-native` — so the loader never names a DOM type and
`createComponent` stays the only import from `solid-js` (a peer). The panel and the chrome stay the app's: the site's is
the kit's Field/Select/Switch/Slider, the lab's is headless widgets in its own theme, a native window will be Clay's.
**Evidence:** `packages/stories/test/stories.mjs` on the loader alone (ids, the arg merge, the exports the plugin adds and
the loader skips, the order, a component view through `createComponent`, a render view, the hash split, the error a
component-less file throws); `apps/ui/test/site.mjs` also draws a composed story (card), the treeview's six rows, the
select's four options and the checkbox group's parent box; `apps/lab/test/lab.mjs` is unchanged and green. **Left:** the
28 items without a story, and the native storybook itself (next).

## The first publish of a package, in the order that works (2026-11-02)

`@cssints/stories` became the 30th package, and its first publish was done by hand before merging the "Version Packages"
pull request, as RELEASING.md says. Two details were not written down and cost a round each: **`npm trust github` needs the
package to exist**, so before the publish it answers `404 POST /-/package/@cssints%2fstories/trust` (the trust endpoint
validates the name against the registry) and the publish has to come first; and **`scripts/release.mjs` asks the registry
for the packument**, not the version, so `release:check` — and with it the whole release job, which runs it before
`changesets/action` — stays red while npm's read side lags: the version document answered 200 about two minutes before the
packument did. Both waits are recorded in RELEASING.md. 0.29.0 then published all 30 through OIDC in one run, with no tlog
retry, and `@cssints/stories@0.29.0` carries a `provenance` attestation from `release.yml` (its hand-published 0.28.0, from
a token, does not).

## The docs' code leaves Shiki for Pierre (2026-11-03, cssints-sbce)

Asked by the user, continuing the highlighting decision of `native/docs/map.md`: the terminal's code pane is tree-sitter's,
and the docs' code was to read `@pierre/highlights`. It does now, at build time: `plugin/code.ts` paints the files of an
example's Result/Code panel, the README blocks that the type-check skips (css, bash, the package READMEs) and the landing
page's three samples; Shiki renders only the ts blocks twoslash type-checks, because the hovers are its transformer's, and
those blocks now use a Shiki theme built from the same table. **One palette, two highlighters:** each kind's colour is the
default palette's RYBitten cube at the accent's hue (`keyword` at 0°, `string` at −90°, `tag` at +90°, …) at a contrast
floor — 4.6:1 light, 7:1 dark — on the code's own paper, and both emit the same `--shiki-light-*`/`--shiki-dark-*`
custom properties, so `src/prose.ts`'s existing mode switch paints either. The paper is fixed (`src/code.ts`: the default
palette's `bgSubtle` in each mode) rather than a token: Munsell's warm `bgSubtle` takes fixed syntax colours to 3.5:1, and
the site promises 4.5 for small text in every palette. **Evidence:** `test/code.mjs` measures every colour and pins the
paper to the palette; `test/build.mjs` asserts the paper's two rules and the font-style switch; frames, browser and build are
green. **Cost:** the 276 kB wasm runs at build time only and is not in the client; the pages' size is unchanged. **Left:**
highlighting in the browser — a live pane (fetch a file, highlight on demand) is what the wasm in the client is for, and
nothing yet needs it. `toCSS` was not used: the variables are already ours, and a CSS-variable theme would have put the
colours beyond `test/code.mjs`'s reach.

## The storybook reaches the native target (2026-11-03)

Asked after the loader became a package ("can the storybook be for native too? then the package would be worth it"). **The
third reader exists**: `bun solid/main.ts storybook` draws a rail of the stories in `native/solid/stories/*.stories.tsx` and
the picked one in the canvas, over `@cssints/stories` — imported **by relative path** (`../../../packages/stories/src/index.ts`),
the way native already imports `native/headless`, because native runs Bun and the Solid compiler, not Vite: there is no
`import.meta.glob`, so `solid/stories/index.ts` lists the files, and no `dist/` is needed.

Three things the target forced, and they are the design:

- **The storybook hands its input down as an args.** A native story is not a component in a void: the keyboard and the
  pointer belong to the page (`createInput`, the focus manager). So the page calls `view({ ...args, input, motion })`, and a
  story that needs them asks for them by name — the first two stories are a headless switch and a headless disclosure, wired
  by the story itself. A story's own args stay controls-shaped for the web.
- **`Node` earns its place.** `entries<Node>(modules)` with `Node = El | Txt` from `solid/src/renderer.ts`; the loader names
  no renderer and the story file type-checks against the native tree.
- **One process, one token namespace.** A first attempt made the stories two pages (`InlineDemo`, `Sensors`); it failed
  because both, and the Sensors page's `examples/sensors/styles.ts`, declare `--color-surface` with different initial
  values, and one native process compiles every module it imports. So the stories are self-contained (literals, no
  `createTokens`), and **`main.ts` imports the storybook only for its own page** — a static import put the story files, the
  loader and InlineDemo's tokens into _every_ page, which broke the sensor page's build and the watch check. Found by
  running `sh solid/test.sh`, not by reading.

**Evidence:** three stored frames in `solid/frames/` compared by `solid/test.sh` — the page at rest (`storybook.png`), Tab,
Tab, Enter picking the switch (`storybook-keys.png`), Tab×3 and Space opening the disclosure (`storybook-open.png`) — and
`sh solid/test.sh` green end to end (89 stored frames, watch and hot checks included). **Left:** the rail is the native
headless button, so a story is one Tab stop rather than an arrow-navigable list; the controls panel does not exist in
native (a story's args are the page's own); and the native component library the stories would document is still the pages'
inline styles.

## Every item has a story, and two bugs the last 27 found (2026-11-03)

Asked ("the remaining items"). The 27 registry pages that had no story file — the overlays, the pickers, the data and time
starters — now have one, so **every one of the 54 pages draws a story** (`theme` is the 55th registry entry and is not a
page). The pieces that cannot be honestly shown in a preview say so in their story's comment: a drop zone cannot receive a
real OS drop, a command palette must not bind `mod+k` on the site, a drawer's sheet drag and a carousel's swipe are real
pointer gestures, and panzoom's picture and the player's audio are a `data:` SVG and a silent WAV the story builds, because
the repository has neither an image nor a film.

**Two bugs fell out of writing them.** (1) The carousel's rotation control is hidden by the primitive with the `hidden`
attribute when `autoRotate: false`, and the skin's `display: inline-flex` defeated the UA's `[hidden] { display: none }`:
the control stayed on screen, and the conformance test only asserted the attribute. The control now carries
`attr("hidden")(display("none"))`, and the test reads the computed display. (2) The docs page scrolled sideways on wide
stories: the source block's `<pre><code>` sized its grid track to max-content, so one long line pushed the whole page —
`minmax(0, 1fr)` on the main column, the sections and the preview, plus `max-width: 100%` on the code block, and the story
that is wider than the column scrolls inside it. `apps/ui/test/site.mjs` now fails if the page overflows by a pixel.

**Evidence:** typecheck and build clean, `node test/site.mjs` green (it also counts a table's rows, a virtual list's window,
and the page's own overflow), and each story page driven in Chrome with its interaction: knob arrow, listbox selection,
menubar open, pagination move, panzoom zoom, player play, popover open, reorder Alt+Down, combobox filter, palette command,
date pick, carousel next, disclosure toggle, drawer Escape, diagram activate, feed load.

## The native storybook's rail is a tablist, not N buttons (2026-11-03)

Asked by the user: the rail was one headless `createButton` per story, so a story was one Tab stop, the arrows did
nothing and Enter did what a click did — "make the rail a vertical tablist of stories, like the web site's story switcher".
**Decided: `createTabs` from `native/headless`** — `orientation: "vertical"`, `activation: "automatic"`, the page's own
`focus` manager — each row `<box {...input.bind(tabs.tabs[i])} {...a11y(tabs.tabs[i])} style={...}>` with the look it
already had (`row` / `rowOn`, `rowOn` on `tabs.selected()`), the canvas drawing `stories[tabs.selected()]`. Nothing new in
`native/headless`: it is the part the Widgets page and the web site's switcher (`apps/ui`'s `Tabs`) already use, so the
arrows, Home/End, wrap-around and the roving `tabindex` are the focus manager's, not the page's — and the rail is one Tab
stop, entered on the selected story.

Two details the page had to get right:

- **The panels are declared `focusablePanels`.** The canvas is the picked story's own box, not a `tabpanel`, so without
  it Tab would land on `stories-tabpanel-<n>` — an id no box carries — between the rail and the story. It is the call Sky
  and Profile already make for the panels they draw no box for, and it leaves the story's own controls as the stops after
  the rail: one Tab from the rail reaches the disclosure's trigger.
- **`--story ID` is `defaultSelected`.** The page passes it straight into `createTabs`, so the story is picked before the
  first frame (a stored frame with no key pressed) and `tabs.selected()` is the page's only selection state — no second
  signal to keep in step.

**Evidence:** `sh solid/native/build.sh`, then `--expect` on three re-stored frames, all "identical": `storybook.png` at
rest, `storybook-keys.png` after `--keys Tab,ArrowDown` (the rail's second row focused and the switch drawn — no Enter),
`storybook-open.png` after `--keys Tab,Tab,Space` (Tab to the rail, Tab to the disclosure's trigger, Space opens it). Read
back from the PNGs: `rowOn` follows the arrow, the focus ring stays on the rail row, and the canvas swaps the story with it.
`--story widgets--switch` still opens the switch, and `--click` on a row still picks it (press = focus + select). The
`SB()` block of `solid/test.sh` states the new keys, and `sh solid/test.sh` is green end to end.

**Left:** there is still no controls panel in native (a story's args are the page's own); the selected story is not in a
URL or a scene's target; and the rail has two stories to show, so the wrap-around is the tested-in-headless behaviour rather
than a frame of its own.

## The rail's search, and the grouping it did not get (2026-11-03)

Asked ("the rest"): a rail of 54 pages is a list to scroll, not to find in. **The search is the kit's `Input`**, above the
components list, `/` reaches it from anywhere but a field and Escape clears it. An item matches by its title **or by one of
its stories**: typing `toggle` finds Button, whose `Toggle` story is the thing the reader remembers. The query filters the
list only — a query that hides the drawn page leaves it drawn, so a reader does not lose what they were reading, and the
empty state names the query. **Grouping was left out on purpose**: the registry has no category (`r/<name>.json` carries a
title and a description, and the 54 items are one flat list), so a group would be a second taxonomy to keep in step with
the files — the search answers the same question with no data to maintain. If a category arrives in the registry build,
grouping becomes a `For` over it. **Evidence:** `apps/ui/test/site.mjs` — `/` focuses the field, `car` leaves Carousel and
drops Tabs, `toggle` reaches Button, a nonsense query shows the empty line, Escape restores the list — plus a screenshot of
the rail with `ta` typed.

## The native storybook grows a controls panel (2026-11-03)

Asked (the user): "add a controls panel to the native storybook — one row per arg a story declares, a native headless
switch / radio group / slider, each a real focus stop after the rail, and the story re-renders with its args", plus
`--arg name=value` so a stored frame can show a control moved.

**Decided: the panel is the story's `argTypes`, and each row is the headless part the Widgets page already uses.** A
`boolean` is `createSwitch` (registered with `input.add`, as the Widgets page's Wi-Fi row), a `select` a
`createRadioGroup({ orientation: "vertical", focus: input.focus })` of the options, a `number` / `range` a `createSlider`
with the control's bounds, and a `text` a `createTextField` — the Field page's part, with the caret put after the arg so
that Tab in and typing appends. Nothing new in `native/headless`. Every row is a Tab stop of the page's manager, after the
rail and after the story's own control (the canvas is drawn first), and each row carries `a11y` + `labelledBy`, so the
accessibility snapshot reads it as a switch, a radio group, a slider or a textbox.

**A control writes the arg, and the story is mounted again with it.** The args are one signal per story
(`{ [storyId]: Args }` over `picked().args`), and the canvas is `<Show keyed when={`${id}:${serial}`}>`: a write bumps the
key, the old story's subtree is disposed and the view is called with the new args. A story is a function of its args —
`createSwitch({ defaultValue: args.on })` reads them once — so a view that did not remount would keep drawing the old
state. A story's _own_ widget state is not written back (flipping the story's switch does not move the `on` arg): the arg
is what the story was rendered with, as in Storybook.

Two things fell out of the remount, both fixed at the cause:

- **The story's parts stayed in the focus manager after it.** The leak was already there for a rail switch: before this
  change `--keys Tab,ArrowDown,Tab,Space` focused the previous story's trigger, and Space did nothing. The canvas's
  expression was replaced but its Solid owner was never disposed. The page now hands the story a facade `Input` whose
  `add` / `bind` unregister the part on the display's cleanup, so the keyed canvas disposes the story's registrations with
  its tree (a group, a slider and a text field already unregister on their own disposal).
- **A remounted part came back after the panel's.** `createFocus` kept an entry's `order` only while it was registered, so
  the story's `add`s after an unmount got fresh sequence numbers past the panel's, and from the first keystroke on Tab
  went rail → panel → story. `createFocus` now remembers an id's order after `unregister` (one map), which covers any
  subtree that remounts, and a test states it.

Also refused: reading the args reactively in the panel's rows. The controls read their starting values once, when the
panel mounts; a row rebuilt on every write would lose focus mid-keystroke, and the panel is keyed on the _story_, not on
the args.

**And a mount reads its story from the key it is given, never from the rail.** The first version had the panel's rows read
`picked()` themselves; with a logged `picked()` the frame was right and without the log the switch's panel drew the
disclosure's args (an empty `label` field) — a read of `tabs.selected()` inside a mount can still see the selection of the
flush that replaced the tree, because Solid 2's setters land on the next flush. Both the canvas and the panel now take the
story id from their keyed `<Show>`'s value (`argsOf(id)`), which is the one thing the key guarantees. Found by the frame
check, not by reading: `storybook-keys.png` differed by the 258 pixels of the missing text.

`--arg name=value` (repeatable) types the value by the control the story declares (`true` / `false` a boolean, a number
for `number` / `range`, the string otherwise) and applies it to the opened story before the first frame. The **stories**:
the switch declares `on` (boolean) and `label` (text); the disclosure `open` (boolean); and because a `select` and a
`range` had no honest arg, two stories joined the file — `Tempo`, a headless radio group of speeds with `speed` as a
`select`, and `Volume`, a headless slider with `volume` as a `range` (0..100, step 5). Their names sort after `Switch`, so
the first two frames still open on `Disclosure` and `Switch`. Declaring controls per story needed one line in the loader:
CSF 3's `Story.argTypes`, merged over the meta's, otherwise one meta's panel would show every story's args
(`packages/stories`, with a changeset).

**Evidence:** the `SB()` frames of `solid/test.sh`, each read back from the PNG: `storybook.png` (Disclosure at rest, the
panel's `open` off), `storybook-keys.png` (Tab, ArrowDown: Switch and its `on` / `label` rows), `storybook-open.png`
(Tab, Tab, Space: the trigger opened), `storybook-arg-on.png` (`--arg on=true`: both switches on),
`storybook-arg-text.png` (`--arg label=Wi-Fi`: the story's title and the field), `storybook-arg-select.png`
(`--story widgets--tempo --arg speed=16x`), `storybook-arg-range.png` (`--arg volume=70`: both rails at 70, the readout
70), `storybook-controls.png` (three Tabs from the rail, Space: the panel's switch has the ring, both switches are on —
the arg reached the canvas), `storybook-rail-tab.png` (Tab, ArrowDown, Tab, Space: the leak above is gone, the switch
story's own switch flips). Then `sh solid/test.sh` green end to end, and `packages/stories`' loader test with the new
story-level case.

**Left:** a slider's drag is not wired (a press jumps to the point, a key steps; the Widgets page's drag needs the host's
`motion.onPointer`, and the panel would need one flag per slider); an unbounded `number` is drawn as 0..100 (a slider
needs a range, a typed number field is not there) and shares the slider's path, so it has no stored frame; the arg is the
story's starting state, not its live one (a widget's own change is not written back, so a control and the story's part
can disagree once both are used); and `text` has no IME, the primitive's own gap shared with the Field page.

## A story as a file: the scene learns `storybook` (2026-11-03)

The last piece left by the controls round: a native story had no address. A web story is its hash; a native one had only
`--story` on the command line, which is a frame, not a link. **The scene format carries it now**: `"page": "storybook"` is
one of the pages a scene may name (`PAGES` in `solid/src/scene.ts`), and an optional `"story": "widgets--switch"` says which
one opens — so a story's state and the keys that reached it are one small file, replayable into the same frame by every host,
the way `sensors-click.json` already is. A `story` on any other page is a **parse error**, not a silently ignored field: a
page that has no stories saying it has one is a file that lies. `solid/scenes/storybook-switch.json` opens the switch story
and tabs into its controls; `solid/frames/storybook-scene.png` is stored from it, and `sh solid/test.sh` compares it with
the other 102 frames. The page's own `story` is the starting state (`defaultSelected`), so the file is the state _and_ the
route to it — the native equivalent of `#widgets--switch`.

## A story as a file: the scene learns `storybook` (2026-11-03)

The last piece left by the controls round: a native story had no address. A web story is its hash; a native one had only
`--story` on the command line, which is a frame, not a link. **The scene format carries it now**: `"page": "storybook"` is
one of the pages a scene may name (`PAGES` in `solid/src/scene.ts`), and an optional `"story": "widgets--switch"` says which
one opens — so a story's state and the keys that reached it are one small file, replayable into the same frame by every host,
the way `sensors-click.json` already is. A `story` on any other page is a **parse error**, not a silently ignored field: a
page with no stories saying it has one is a file that lies. `solid/scenes/storybook-switch.json` opens the switch story and
tabs into its controls; `solid/frames/storybook-scene.png` is stored from it, and `sh solid/test.sh` compares it with the
other 102 frames. The story is the starting state (`defaultSelected`), so the file is the state _and_ the route to it — the
native equivalent of `#widgets--switch`.

## The first chart: a sparkline, and what CSS can and cannot say (2026-11-04)

Asked ("cut the beans and start with the first"), from Keith Cirkel's html-graphs: charts as semantic HTML and CSS. The kit's
first is `sparkline` (`cssints-1wx2`): an `<ol>` of samples, the line drawn by the items' own segments. **What the engine
said on the way:** `hypot()` and `atan2()` are accepted inside `calc()` (`css.rotate("calc(atan2(...))")` builds), the values
in `--a`/`--b`/`--y0`/`--y1` are conditions-free custom properties, and `container-type: size` on the item gives the segment
its `cqw`/`cqh` units. **Three things the article's approach needed adapting to this engine:**

- **No `::before`.** Pseudo-elements are not part of the API (`docs/API.md`), so the segment and the dot are real spans
  (`data-part="sparkline-segment"` / `-point`), and the hover that reveals a sample's value is `within(hover)` on the item's
  `group()` — the ancestor-state helper, not a descendant selector.
- **`sibling-index()`/`sibling-count()` are not used.** The caller knows how many samples there are, so the count arrives as
  `--n` and the first column hangs back `calc(-50% / var(--n))`; no browser-support question and no numbered markup.
- **The scale is the caller's or the samples' own** (`min`/`max`), because CSS cannot find a maximum; the normalised heights
  are computed in CSS from those two numbers, so the markup keeps the numbers a reader wants.

**Evidence:** five conformance tests (one item per sample with `<data value>`, a segment turned by an
angle and as long as the step, the value shown on hover and the head's dot always, the scale from the samples and from the
page, a flat line given a range), the site page, and a screenshot of the drawn line. **Left:** the registry's `r/*.json`
were stale against the source (the carousel's `[hidden]` fix and the table's grid change were not regenerated), which the
`node scripts/registry-json.ts` run beside this one brought up to date.

## Charts are held to Chartability, not to "it has a table" (2026-11-04)

Frank Elavsky's [Accessibility in Data Visualization](https://openvisualizationacademy.org/courses/accessibility-in-data-visualization/introduction/introduction/)
(Open Visualization Academy, September 2025) is the framework the charts epic is judged by, and Chartability is its testable
form. **The decision: every chart starter gets an accessibility pass before the epic closes**, as its own bean
(`cssints-xww8`) rather than as prose here — the checks a new chart can copy, the five charts held to them, and a test per
gap. The sparkline already has two: its value is hover-only (a keyboard user sees the line and cannot read a sample), and it
has no summary of the series in words. Its markup is already the right shape (an ordered list of `<data value>`, so the
numbers are the data and the line is decoration) — which is the article's own first principle, and the reason this kit can
meet the bar without a second, accessible view.

Recorded so a chart written later does not have to rediscover it: **the picture is decoration over a list, table or meter**;
hover may be an enhancement but never the only way to a value; colour never carries the meaning alone; motion asks
`prefers-reduced-motion`; and 320px at 200% text must not clip a number.

## Pseudo-elements are wrappers (2026-11-04)

The user, on the first chart: "there are no pseudo-elements in the API — that's strange, there should be." They were right,
and the doc said it twice ("not part of 0.1"): the engine's conditions were pseudo-classes, `attr()`, `within()` and the
at-rules, and a `::before` could only be written as a `global()` rule or a plugin's kernel. The chart article that started
the charts epic leans on `::before`/`::after` for every segment, so the gap was in the way.

**Now `PSEUDOS` holds the standard pseudo-elements too** (`lib.ts` reads them from the same mdn-data `selectors.json`,
without arguments), each with `element: true`. They join the subject itself, so the chain decides the selector: an element
must be **innermost** and there is one of them — `hover(before(x))` prints `.k:hover::before`, and `before(hover(x))` is a
build error at the `before` call naming the selector it would have printed. An at-rule wraps either way (it becomes the
block around the rule), and `within()` stays outside (`:where(._g:hover) .k::before`). `::marker` collides with the `marker`
property, so its wrapper is `markerElement`, mirroring `Fn` for functions named like a condition. The class hash already
includes the chain, so a state on a pseudo-element is a different class from the element's own rule.

**Evidence:** `packages/cssints/test/pseudo-elements.mjs` — the names (and that functional ones are not wrappers), the place
in the chain, the sheet (`.k::before{content:"•"}`, `.k:hover::before`, `[aria-invalid="true"]::after`, `::placeholder`,
`::selection`, `::marker`, an at-rule around all of it) and the order error; the existing `test/conditions.mjs` names check
updated. **Left:** the charts can now use `::before` as the article does (the sparkline's segment spans are one `before()`
away from being the source's own markup), and the `content` of a pseudo-element is still the caller's to declare.

## The sparkline on pseudo-elements, as the article writes it (2026-11-04)

Follow-up to the engine change: the sparkline's segment and dot were `<span data-part=…>` because `::before` was not
expressible. Now they are the item's own `::before` and `::after` — the markup of the item is one `<data>` and nothing else,
which is the source article's markup and the reason the pseudo-element wrappers were worth adding. The two state rules read
the way the source does: `hover(after(...))` is `.k:hover::after` (the dot under the pointer) and `lastChild(after(...))` is
`.k:last-child::after` (the line's head, always drawn). One thing stayed: the value label is a `<data>` element, because it
is text and a pseudo-element's `content` is not (and `group()` stays on the item for its `within(hover)`).

**Evidence:** the five conformance tests now read the pseudo-elements (`getComputedStyle(row, "::before").content` is `""`,
the segment's `rotate` is an angle, the dot's opacity 0 → 1 on hover and 1 on the head), the site test, and a screenshot with
a sample hovered (`1510` above its point). `r/sparkline.json` was regenerated with the source.

## The second chart: a heatmap, and a style key Solid drops (2026-11-04)

`cssints-mrew`, the epic's second: a heatmap as a table — one row per day, one cell per hour, every value the cell's own text,
and the colour `color-mix(in oklab, var(--heat-hot) <share>, var(--heat-cold))`. `display: contents` on `thead`, `tbody` and
`tr` makes the cells the grid items of the table itself, so the columns stay aligned without a table's boxes; the label column
is `minmax(2.5rem, max-content)`, the rest `minmax(0, 1fr)`.

**Two findings worth the entry.** (1) **The grid's column count is the caller's**, and `repeat()` cannot take a custom
property, so `grid-template-columns` is spelled out in the element's style — and a **camelCase key in Solid's style object is
dropped**: `gridTemplateColumns` never reached the element while the `--min`/`--max` keys beside it did. The kebab-case key
(`"grid-template-columns"`) is written and works; the component says so where it happens. (2) **A token is build-time text**:
`t.color.highlight` inside a run-time `style` getter is erased with the import, and the page fails with `t is not defined` —
the colours come in as `var(--color-highlight)` and `var(--color-button-background)`, which is what the theme actually
declares.

**Evidence:** four conformance tests (a header per column, a label per row, one cell per pair with its number; the scale on
the table and two cells of the same value family a different colour; the value shown on hover without moving the grid; an
empty cell empty and the scale in words), the story (a week of the article's own data, a wider `max`, a small map, a gap), the
site page, and a screenshot of the week at rest.

## The third chart: columns, built to the accessibility checklist (2026-11-04)

`cssints-bxdp`'s first half — a column chart — and the first chart written _to_ the Chartability checks rather than fixed
afterwards, which is what the user asked for while it was being written. The shape that satisfies them without a second view:

- **A named figure over a list.** `<figure>` + `<figcaption>` names the chart and says what it is; the `<ol>` under it is the
  data: one `<li>` per category, in reading order the name and then its value.
- **No hover-only value.** Every number is text above its bar (`--columns-height` less 1.5em of headroom, so the tallest bar
  never pushes its own number out of the frame) — a pointer adds nothing a reader needs.
- **The name wraps, it does not clip.** `overflow-wrap: anywhere` instead of `text-overflow: ellipsis`: a truncated category
  is a lost value. `order: 1` puts the name under the bar for the eye while the DOM keeps "name, value".
- **Colour is never the only channel**, and the bar is `aria-hidden`: the height is the value and the value is written.
- **A flat chart still stands**: the scale is `1` when every value is equal, instead of dividing by nothing.

**Split, and recorded:** the bar chart (several series, the header row as a legend, checkboxes hiding a series) is its own
bean (`cssints-d266`) — a different table and a different test, sharing only the name. **Evidence:** four conformance tests
(the figure and the reading order, the heights' ratio, the page's `max` and `format`, a flat chart and a wrapping name), the
story (the article's latency distribution, a short chart, a flat one), `r/columns.json`, the site page, and a screenshot.

## The charts' accessibility bar, applied to the first three of them (2026-11-04)

The epic's `cssints-xww8`, started while three more charts were being built in parallel. **The bar lives in
`apps/ui/README.md`** — nine checks a new chart copies (the data is the markup; no value is pointer-only; a named figure; the
reading order; colour never alone; contrast; nothing truncates a value; motion asks; the test reads the page). The sparkline
and the heatmap, both shipped before the bar existed, had the same gap: their values were readable by a screen reader (the
numbers are the cells' and the points' text) but **not by a sighted keyboard user**.

- **Sparkline**: a `<figure>` with a `<figcaption>` that says what the line shows in words — "from 1310 to 1350; lowest 1310,
  highest 1490" — computed from the samples. A pointer still gets a sample's value; nobody needs it.
- **Heatmap**: a "Show the numbers" toggle (`aria-pressed`, the component's only state). It swaps the squares for the same
  table read as a table — every value in place, rows grown, colour set aside. A `<details>` was tried first and does not work:
  it _hides_ its content, so the chart's own squares disappeared while the numbers were shown.
- **Columns** was written to the bar from the start (see its entry): the figure, the reading order, wrapping names, no
  hover-only value.

**Evidence:** the sparkline's six and the heatmap's five conformance tests (the caption's sentence; the toggle's `aria-pressed`,
its two labels, the value's font size and position and the cell's aspect ratio before and after), the site test, and the
README section itself. **Left:** the bar over the three charts being written in parallel (bars, donut, stat), and one honest
sub-check — a heatmap cell's colour pairs two theme tokens that `check.contrast` cannot compare a rectangle against; the
scale line says "darker is more" and every value is in the table, which is the argument this kit makes.

## Three charts at once: bars, donut, stat (2026-11-04)

The epic's last three, built in parallel by three agents in their own worktrees, each told to meet the README's accessibility
bar from the start and to leave `r/`, `llms.txt`, the docs and the site test to one hand (they share the generated registry,
so three regenerations would have fought). **Merged one by one onto master**, the only conflict the `STARTERS` array — resolved
by keeping every entry; then one regeneration for all of them and the two charts whose sources the accessibility pass changed.

- **`bars`** (`cssints-d266`): a table whose header row _is_ the legend — one checkbox per series — with each bar a
  `linear-gradient` background sized by the value and `padding-inline-start: min(…, 100% - 4.5rem)` so the number starts at
  the bar's end and never leaves the plot. Hiding a series is state (the component's, or the page's with `onHiddenChange`);
  the cells and the header leave the table rather than sit there empty. Rows are grids with one computed track list, so a
  hidden column collapses without breaking the alignment.
- **`donut`** (`cssints-udc5`): a list whose slices are the items' `::before` — `conic-gradient()` between two angles, masked
  to a ring and `clip-path`ed to its own wedge (without the clip the transparent pixels catch the pointer and the last circle
  wins every hover). `--from`/`--to` come from the component: CSS cannot total earlier siblings. At 320px it stacks.
- **`stat`** (`cssints-c0dg`): an article with a heading, the value as `<data>`, the change in words with its sign
  ("▲ Up 3 % — better"), and the line reused from `sparkline.tsx` rather than copied — which is why its registry entry lists
  `sparkline/sparkline.tsx` in `with`.

**Two findings.** (1) **The `@counter-style` sign cannot be written by this engine**: the browser takes `system: fixed -1` and
prints `−±+`, but `css.global()` takes a selector and an at-rule has none, so the sign is the component's; the values
(`--value`, `--previous`, `--better`, `--pct`) are still on the element. (2) **A token as a string in `color-mix()` does not
ship the token's rule**: `color-mix(in srgb, var(--color-invalid) …)` left the colour unresolved (the engine warns "pass the
token itself"), so the tile's tone is a `data-tone` attribute with the theme's tokens used as tokens.

**The accessibility pass over all six (`cssints-xww8`) closes here.** Reading the three new charts against the bar: each is a
named figure over the data (a `caption` for the two tables, a `figcaption` for the donut and the tile), every value is text,
the legend's controls are real checkboxes, a hidden series leaves the table, colour is never alone, names wrap, and the
charts were checked at 320px with 200% text. **Evidence:** bars 6, donut 6 and stat 5 conformance tests; the site test now
draws a page of each (the legend's boxes, the donut's five rows, the tile's `<data value>`); `r/` regenerated for all six;
screenshots of the bar chart (12:00 hovered, a series hidden, 320px), the donut (at rest, hovering Asia, 320px) and the tile
(light, dark, a row of three).

## Declarative dragging: the idea we keep, the library we do not take (2026-11-04)

Sent to look at: [Declarative Dragging](https://declarative-dragging.github.io/) (Horowitz, Blinn, Heer; UIST 2026 best paper)
and its library Dragology. The inversion is the interesting part: instead of writing the geometry, the feedback and the
animations of a drag, the author declares **which future model states dragging should lead to**; the engine speculatively
renders them, reads where the dragged element lands in each, and synthesises the interaction from those landing places.

**Why it is not a dependency for this kit.** Every drag we ship is a _widget value_ with APG keyboard semantics: a slider's
number, a splitter's ratio, a knob's angle, a list's order (`reorder`'s handle drag writes the same order its Alt+Arrow
moves write). Their models are one number or one array; Dragology's is a view tree it renders speculatively, in SVG — a
second rendering model under components that are plain DOM and attribute objects, and the copy would not carry the
keyboard path, which is the half we have to own.

**What is worth keeping.** The rule "declare the reachable states, synthesise the feedback" is a good way to describe what
`reorder` and `resizable-panels` already do by hand, and it is the right frame for a starter whose drag is free-form
placement rather than a value — a card pile, a kanban, a node canvas — where the demo gallery's card piles are the shape to
copy. Recorded as `cssints-2cxd` (low priority, deferred): an experiment, not a plan, and only if such a starter is wanted.

## The starter pins its Solid compiler to its runtime (templates/solid-vite, 2026-11-04)

The starter smoke went red on one item, `bars`, with a message naming no file of ours: `The requested module
'@solidjs/web' does not provide an export named 'setStatefulProperty'`. The name is a Solid **rc.17** helper: dev builds
write `value`/`checked`/`selected` bindings through it instead of `el.name = value`. The template pinned `solid-js` and
`@solidjs/web` at `2.0.0-rc.13`, but `@solidjs/vite-plugin` 3.0.0-next.47 depends on `@solidjs/compiler` with the range
`^2.0.0-rc.13`, which npm now resolves to **rc.21** — so a fresh install compiled the kit with rc.21 and ran it on the
rc.13 runtime, and only a component that actually binds a stateful property noticed (`bars` is the one item with a
checkbox; the other charts do not, and the repo's own `bun.lock` still pinned rc.13 for both, which is why `apps/ui`
never saw it).

The fix is the boring one: the template names `@solidjs/compiler` and `@solidjs/babel-plugin` at rc.13 as its own
devDependencies. They satisfy the plugin's range, so npm dedupes onto them instead of floating; the alternative — bumping
the runtime to rc.21 — would have meant shipping a starter on a Solid the repo does not test, and rc.17 changed effect
and cleanup semantics beyond this helper. The smoke is the guard, at the honest granularity: one item that renders an
input fails loudly if the pin ever stops applying.

**Left out, and true.** The repo's own installs still rely on `bun.lock` for this, not on an override: a regenerated lock
would float the compiler the same way, and the kit's own `bars` test would then fail in `apps/ui` before the smoke did.
Nothing checks that the four Solid versions match (a `npm ls` assertion in the smoke would); only a rendered stateful
binding reveals a skew.

## A board, and the four references it was handed (2026-11-06)

Four links arrived as "a set of references for a board" — the starter the dragging note (`cssints-2cxd`) named as the right
home for free-form placement, and the one thing `panzoom` (one image) and `diagram` (fixed nodes) do not cover: a plane you
build on. What each reference is, and what this kit takes or refuses.

- **sktch** (Gabriel Suchowolski, Canvas2D, MIT, 2021; two demos, a ball pit and an electronic sketchbook). Its one idea is a
  "loose grid" that works out which regions changed and repaints only those. **Refused** — it is the receipt for what you
  rewrite once you leave the DOM: dirty-rect compositing, hit testing and text layout, all of which the browser gives a DOM
  board for free. Worth keeping as the argument, not the code.
- **pave** (baku89, MIT, 88★). An environment-agnostic SVG/Path2D toolkit: primitives, positions/normals/tangents, offset and
  stroke, boolean operations, resampling, curve fitting and simplification, node-tool editing of anchors and handles, dashes,
  convex hulls, raycasts, and layout helpers such as repeat-along. Paths are immutable plain objects and every function is
  pure, so it works the same in the browser and in Node; circular arcs (`A`) survive offsetting, stroking and booleans.
  **Take** — the connector maths. `diagram` trims a straight line to two borders by hand; the moment an edge bends, needs an
  offset copy or an arrowhead on a tangent, this is the library, and it costs no rendering model: plain data in, plain data
  out.
- **glisp** (baku89). "A vector drawing app, whose drawing is a program": the document is Lisp forms and the canvas is their
  evaluation, so a design is diffable, parametric and reproducible. **Take** — the document shape, not the language. A board's
  items are data (id, box, kind, values) and the style over them is a program; in this kit that program already exists as
  `css.*`, so the board needs no second syntax and its file diffs.
- **zoah**. An infinite **DOM** canvas where "everything you design is already production code": real blocks, form elements,
  SVG and iframes on the plane, variables that are real CSS and JS variables, hover and focus styled live rather than mocked,
  typed props, variants and slots, and components published from the canvas to npm. **Take** — the thesis and the checklist.
  The most credible tool on this list bet against canvas rendering, which is this kit's bet too.

**The shape that follows** (recorded as `cssints-ezpl`): a DOM plane, not a canvas — `createPanZoom`'s gesture and key maths
is reusable but its `imageProps` is one image, so the board is scale + translate on a container; a card is a real kit
component at `x/y/w/h`; the document is a node list and the styles are tokens; edges are SVG paths behind the cards, trimmed to
the borders as `diagram` does. The keyboard path is the board's own (a roving tab stop across cards, arrows move, Shift+arrows
resize, Escape drops the selection, Delete removes, one live region announces), plus an outline view, because a 2-D plane is
not a document. Refused: the constraint solver, the shader layers, CRDT sync, and any canvas renderer.

## The board, as built: a design system map on a DOM plane (2026-11-06)

The references above, the tldraw sketch and one instruction ("a board attached to the styled components, for managing the
design system") produced `apps/ui/src/registry/board/`. It is not a general canvas: it is **the design system as a map** —
token cards on the left, cards that hold real components on the right, a line per use.

- **A token card carries three things.** The painted value (a swatch), the value as text or the role a colour has no number
  for, and **the rule behind it**. That third line is Design Book's argument (meodai: tokens that keep their reasons): a card
  that says only `#3b5bdb` keeps the answer and drops the reason. The story's cards read "The one accent." / "Controls inside
  a card."; the sentence is the design system's, not the board's inference.
- **The tldraw sketch is the model.** On `effects-of-atmosphere/docs/map.tldraw` the token cluster is text nodes: "colors
  palette → beans constrains dimensions ramps constrains mode = settings dark/light theme colors in view by intent, mode,
  user role, user preference", and a second cluster for fonts. So tokens are grouped by **dimension**, a theme is a **mode**
  over them, and which token applies depends on context — which is exactly a `data-mode` scope here. The board is a view over
  the theme (`var(--color-…)` strings), never a second copy of the palette: the dark story is the same nodes under
  `data-mode="dark"`, and the tint switch moves it too.
- **The cards are the data, the lines are decoration.** A token card says "Used by Button, Badge", a part card says "Uses
  color.highlight, radius.on-highlight", both derived from the edges so they cannot drift from the picture; the SVG is
  `aria-hidden`. With the stylesheet off the board is a list of names, values, rules and relationships.
- **The current card is the management view.** Click a token, or open the story with `defaultSelected`, and the cards and
  lines it reaches stay lit while the rest step back; the status line says it in a sentence. The lines are z-ordered above
  the dimmed cards and under the lit ones, so a stroke that crosses a card reads as one reach instead of vanishing behind it.
- **The plane is `createPanZoom` with `bounds: "free"`.** The primitive's gesture, key and live-value contract is reused as
  is; its `aria-roledescription="zoomable image"` is overridden to "board" by the skin (the one place a board is not an
  image), and a card stops the pointer before it reaches the viewport, so a drag moves the card and a drag on the empty plane
  pans. Cards are clamped to the plane, nudged 8 px (24 with Shift) when focused, and the plane's arrows pan only when the
  plane has the focus. A preview is `inert`: a card is not a control, and a real Button inside a card would otherwise nest a
  second control inside the first.
- **`route.ts` came out of the diagram.** Its border-to-border route, arrow head and label placement are now one module both
  drawings import (the diagram's 11 tests did not change). The board's lines are still straight: routing around a card, an
  offset copy or an arrow along a curve is where **pave** would enter, and it is not needed yet.

**Evidence:** the board's 6 conformance tests (named figure and reading order; every relationship as text; current + dim +
Escape; pointer drag and the clamp; arrow nudge against plane pan; zoom and the live value), the extracted diagram still 11,
the site test driving `#board--design-system` (7 cards, a token made current, the Badge in and the radius card out), the
build, `bun run typecheck` and `diff:check`. Screenshots: the map at rest, the same map in dark, and `color.highlight`
current. **Left:** the management action itself (editing a token's value on the board), an outline view for a plane that
grows past one screen, and curved routing if a real map needs it.

## The board, round two: perfect-arrows, on top, one canvas, and the mode switch (2026-11-06)

Three notes from the owner ("we have the mise-en-mode layer; use perfect-arrows for the arrows; they should be over the
cards, or mermaid style; and one big canvas with all the connections and settings") turned the board from a seven-card
sketch into the whole system.

- **The arrows are perfect-arrows'**. `getBoxToBoxArrow` from [perfect-arrows](https://github.com/steveruizok/perfect-arrows)
  (Steve Ruiz, MIT) computes the curve and the head's angle from both boxes, so a line leaves and enters a card at a place
  that follows the layout instead of a centre that points through it. **The npm package is broken**: `0.3.7` ships only its
  `src/index.ts` with no `dist/` and no sibling modules, so an import fails at build time; `0.3.5` has a working `dist/` and
  types, and that is the pinned version (`apps/ui` only — the library is not a dependency of a published package).
- **Over the cards, thin, no halo.** A connection is a fact about the map, so it is never hidden by a card it crosses; a
  casing in the page's colour was tried first and read as damage to the cards, so the line is 1.25 px and the head is a
  small filled triangle. The SVG is `aria-hidden` and `pointer-events: none`: the relationships live in the cards' text.
- **One canvas.** The plane's content has its own size (`width` / `height` props; the frame is still the viewport), so the
  map is 1354 × 808 with a world wrapper centred on the plane, and pan, the wheel, the keys and Fit work over all of it. The
  plane's smallest scale is `0.5`, so `0` (and Fit) is the overview; the stories open at `0.5` — the whole system first,
  detail by zooming.
- **The settings bar is the mise-en-mode layer.** A mode switch sets `data-mode` on the viewport, so every card, swatch and
  arrow follows the theme's registered look (`look(t, "dark", "app", darkTheme)` in `theme.ts`) with no second dataset. The
  Dark story opens under it. Fit and the zoom value sit beside it.
- **All of it is data.** Nineteen tokens (the ten colours and the nine steps and type sizes the theme publishes) and five
  parts (Button, Badge, Switch, Input, Tabs) with twenty-three uses; positions come from the lists, so a token added to the
  theme moves the map. Each part card holds the real component, `inert` (a card is not a control).

**Two things learned the hard way.** A `css.*` call cannot read a signal — `css.fill(live ? a : b)` is a build error, the
variants must be precomputed classes. And `overflow: hidden` on the transformed plane clips to the _scaled_ box (366 px at
half scale), not to the frame: the viewport clips, the plane must not.

**Evidence:** 8 conformance tests (the reading order and the name; every relationship as text; current + dim + Escape; a
pointer drag with the clamp; the arrow nudge against the plane pan; the dark look on the plane and back; Fit at 50%; zoom and
the live value), the site test driving the page (24 cards, a token made current, the mode switch), build, typecheck,
`diff:check`. Screenshots: the whole map, its dark look, `color.highlight` current, and Fit.

## Numbers from layout: the noscript.ing reference for `reactive` (2026-11-06)

[Computing with CSS Layout](https://noscript.ing/compute) (Agustin Capeletto) is the read side of everything `reactive`
does: **layout itself as the calculator**. One element is a query container (`container-type: inline-size`) whose width the
browser already computed, and `round(100cqw / 1px)` into an `@property`-registered `<integer>` turns that width into a
number a stylesheet can use. The article's primitives: an auto grid column is `max()`, a hug-width flex row is a sum,
`order` sorts (the median is the middle column read), `anchor()` gives a distance and therefore a rank, `sibling-index()` an
index; a counter prints the number. The cost table is the argument: for 300 changing numbers, item-by-index is 99 ms and
31 KB of generated CSS in `calc()` against 3.9 ms with layout helping, rank 95 ms and 5 MB against 6 ms.

**Why it is a reference and not a change.** `reactive` writes state into the DOM and computes attributes from it; this
computes _derived values from content_ with no state at all. The kit already divides `100cqw` / `100cqh` in the sparkline, but
only as lengths inside `hypot` / `atan2` — it never reads a length back as a number, and the engine has no member for a
typed `@property`, though `surface.ts` emits one by hand. The fit is a starter, not a package: a meter or a column chart whose
scale is `max()` of its siblings, read back and printed, would prove the pattern on real components. Recorded as
`cssints-rl3n` with that one experiment as its done-when — and **not** taken as a dependency or a rewrite.

## The focusgroup contract as one adapter, and the toolbar as its first widget (2026-11-06)

Eleven headless modules were transcribing the platform's `focusgroup` contract by hand — a `delta` / `step` /
`landing` / `escape` table, a roving `tabindex`, a memory of the last item — in eleven slightly different
spellings. `packages/apg-specs/shared/focusgroup.qnt` already models that contract once (one tab stop, arrows
along the axis, Home / End, wrap, last-focused memory, Tab-escape out of a native key-conflict control) and
`specs/apg/toolbar.qnt` imports it, so the copies were the machine's contract re-implemented beside it.

**The adapter** is `packages/headless/src/focusgroup.ts`: `focusGroup(owner, { definition, items })` returns
`{ attribute, update, destroy }` and picks the provider with `'focusGroup' in HTMLElement.prototype`.

- Native (Chromium 150+): only the owner's `focusgroup` attribute, derived token-for-token from the same
  definition object the polyfill would use (`focusGroupAttribute`); the browser is the group.
- Else: `@microsoft/focusgroup-polyfill` 1.6.0's low-level `FocusGroup` over a plain array-backed item
  collection (the minimum the README names), not `polyfill()` and not `MutationObserver`, so Solid's
  reconciliation drives `update()`. It is now a dependency of `@cssints/headless` (MIT, no deps, 5.5 KB gz).
- `destroy()` is `update({ definition: {} })` then `disconnect()`, in that order: measured, because
  `disconnect()` alone leaves the polyfill's `tabindex` rewritten over the authors' values. Idempotent.
- `focusGroupPolyfill` is the second export: the same thing without the feature detect, so a test can prove the
  fallback in a run whose Chromium has the native feature. The polyfill's own constructor bails where the
  feature exists, so that path also hides the `focusGroup` IDL property for the one call (restored right after)
  and removes the owner's attribute, which is what a native engine reads.

**What each widget keeps.** `createToolbar` is the first move: the platform owns arrows / Home / End / wrap /
memory / the item `tabindex`, the primitive owns `aria-orientation`, the wrap choice (it feeds the definition),
disabled-but-focusable items (`aria-disabled`, never the native attribute, which the platform skips),
embedded `text` / `spin` consumers (`preventDefault` on the owner's keydown, registered _before_ the provider's
listener — a delegated Solid `onKeyDown` runs at the document, after the polyfill has moved focus), Tab out of
a text field, activation and the menu-button composition. `focus` / `tabStop` are now readings of the DOM
(`focusin`), not a second source of truth.

**What the work found.** The native engine writes **no** `tabindex`; the tab stop lives in the focus
controller. The model's `fgTabIndex` is therefore a _rendered_ contract that only the polyfill satisfies, and
the native engine ignores an untrusted `keydown` — so the toolbar's differential walk (whose key steps are
programmatic and whose probe reads `tabindex`) runs on the forced polyfill, while the adapter test
(`packages/headless/test/focusgroup.browser.test.tsx`) proves both providers over the same markup: one tab
stop, the axis, wrap, block, Tab out and back with memory, a re-reconciled item set, and the authors' values
after `destroy()`. The walk itself did not change; two fixture details did, both because a real event now
reaches the composed menu: the trigger is focused before its menu opens, and a vertical toolbar's own Up/Down
no longer reach the menu's trigger handler (the model opens on the perpendicular axis only).

**The break.** `ToolbarItemProps` no longer carries `tabindex` (the provider writes it) and `Toolbar.keyDown`
is gone (the platform moves); `toolbarProps` gained `focusgroup` and `ref`, and `onKeyDown` left it. Migration:
spread `toolbarProps` on the owner and `itemProps(i)` on each item, and delete any `tabindex` you bound; a
`minor` changeset, since `@cssints/headless` is 0.x.

**Left out, and true.** The other ten widgets (tabs, listbox, radio, treeview's roving half, menubar,
menu-button, feed, grid, checkbox-group, command-palette) still compute their own movement; each migration is
the same rung, and `createTabs` is next because its spec already imports the shared module. Item eligibility —
disabled / hidden / `tabindex=-1` / `focusgroup="none"` — is deliberately not modelled by the shared spec (it
needs collections, not pure defs), so the collection hands the platform every item and lets it decide.
Segments, nested groups, insert/remove of _widget_ items (the toolbar's list is fixed) and the ariakit /
base-ui divergences (disabled items skipped in roving navigation) stay as they were. And the toolbar walk's
provider is forced: a native run of it would need trusted keys and would lose its `tabindex` probe, which is a
model question (is the tab stop markup or focus?) for the NEXT person, not a fixture one.

## The listbox on the focusgroup adapter: the roving half moves, selection stays (2026-11-06)

`createListbox` was the second widget computing the platform's roving tabindex itself: `delta` / `stepIndex` /
`firstEnabled` / `lastEnabled`, a reactive `tabindex` (`0` on the active option) and the host moving DOM focus to
whatever carried the `0`. It is now on `focusGroup` the way `createToolbar` is: the owner's `ref` builds the
provider (native Chromium 150+, the low-level polyfill elsewhere) and registers the primitive's keydown listener
_before_ it, the owner props carry `focusgroup="listbox block nowrap"`, and arrows, Home / End, the no-wrap edges
and the last-focused memory are the platform's. `focus` / `active` are readings of the DOM — an option's `focus`
is the move — so a platform arrow, a click and a host's `element.focus()` all land in the same state, and the
primitive's movement helpers are gone.

**What stayed, and is the library's.** The selection model (`single` / `multiple` / `none`), `aria-selected`,
the request/commit split, range selection (Shift+Arrow, Shift+Space, Ctrl+Shift+Home/End), Ctrl+A, type-ahead
(`type` plus the host's `clearTypeahead`), `aria-disabled` options, and `focusOnHover`. Two details follow from
the DOM being the state: a pointer press's focus must not also commit the follows-focus selection (the click is
the one intent), so the owner's `pointerdown` marks a gesture the focus handler does not act on; and a
keydown the platform ignores because it is already at an edge still owes the model its follows-focus request,
which the primitive commits itself. A controlled active option that refuses a move gets the DOM focus put back
on the option the state names, because the platform has already moved it.

**Item eligibility had to be ours, not the platform's.** The shared module leaves disabled / hidden /
`tabindex=-1` / `focusgroup="none"` items to the platform, which is right for the toolbar (disabled but
focusable). The listbox's contract says a disabled option cannot be reached by navigation, and it has two
providers to satisfy: the polyfill decorates exactly the array it is handed, so the collection holds only the
enabled options; the native engine reads the DOM, so a disabled option wears `focusgroup="none"`. The other
half of the same finding: the native engine writes no tabindex and cannot focus a `<div>`/`<li>` it cannot
focus, so every enabled option keeps a constant `tabindex="0"` — the polyfill's own documented recipe — and the
platform owns _which_ one is the stop (both providers keep one: Tab enters on the remembered row, Tab leaves the
group). `-1` for a disabled option keeps it out of the sequential order too.

**The `aria-activedescendant` model is untouched.** A focusgroup is a roving model that moves real focus; a
listbox whose host keeps focus on the container (a combobox popup, `createRearrangeableListbox`, whose list is
its own `tabindex="0"` stop) moves a highlight instead, so the adapter does not apply there and that mode keeps
its own arrow handling. `listbox-rearrangeable.ts` needed no change — it never read the option `tabindex`.

**What the walk proved, and caught.** The differential walk is unchanged and still runs on the forced polyfill
(its `key` steps are untrusted keydowns, which the native engine ignores), and it immediately caught the two
places the split is real: the pointer gesture's double request, and the edge key whose no-op still asks for the
selection. The native half is a focused test with real keys (`Tab` in and out, ArrowDown/Up, Home/End, the
no-wrap edges, the memory, a disabled option skipped, selection-follows-focus) because a walk cannot produce a
trusted key.

**The break.** `listboxProps` gained `focusgroup` and `ref` and lost `onKeyDown` (a delegated handler would run
after the polyfill has moved focus; without the `ref` nothing moves at all); `optionProps` gained `focusgroup`
and `ref`, and its `tabindex` is no longer the roving value — it is the constant focusability value (`0`, `-1`
when disabled). `keyDown` still drives the library's keys but no longer moves. Migration: spread `listboxProps`
on the owner and `optionProps(i)` on each option, delete any `tabindex` bound after them, and stop reading
`[tabindex="0"]` to find the active option (use `active()` or `aria-activedescendant`); keep the host's mirror
that focuses the active row for programmatic moves. A `minor` changeset, since `@cssints/headless` is 0.x.

**Left out, and true.** `tabs`, `radio`, `menu`, treeview's roving half, menubar, menu-button, feed, grid,
checkbox-group and command-palette still compute their own movement (another four are in flight in parallel); the
listbox's own `disabled` mask is static (an item's own `disabled` field may change, and the collection re-reads
it on `update()`); and hidden options are still handed to the polyfill rather than filtered, which is the
adapter's documented limit, not this widget's.

## The V2 grid as our own runtime, on the attribute the platform will read (2026-11-06)

The other half of `focusgroup`: the V1 linear behaviours (toolbar, tablist, radiogroup, listbox, menu, menubar) are
shipped by Chromium 150+/the polyfill and modelled once in `shared/focusgroup.qnt`, while **V2** — `grid` and
`grid manual` — exists only as an explainer (last updated 2026-08-10) and in `microsoft/polyfills`' `main`. So we
wrote the runtime and its contract instead of waiting, with the attribute kept exactly the one a native
implementation will read.

**Why it is ours, with the pins.** No engine reports `focusGroup.supports("grid")`. npm's latest
`@microsoft/focusgroup-polyfill` is 1.6.0 (2026-07-30) and carries no `grid` at all — measured against the
installed tarball: its `BehaviorToken` stops at `menubar`, `focusgrouprow` does not appear, and there is no grid item
collection. `main` merged grid in `53d8a15` (PR #64, 2026-09-29) and `focusgroupstart` for grids in `f2584a5`
(PR #78, 2026-10-23), but has no built `dist`, so it cannot even be a git dependency. And the published polyfill
would not help anyway: its low-level `FocusGroup` navigates a `grid` definition **linearly** unless it is handed a
`GridItemCollection`, which is the unpublished part. `itemcontrols` — the `grid` default modifier — is unsupported
upstream (PR #66).

**The contract** is `packages/apg-specs/specs/patterns/focusgrid.qnt`, a pattern spec (not an APG one: the APG grid
is the widget, `specs/apg/grid.qnt`, whose selection/edit/ARIA it does not touch and which does not import it yet).
State: the current cell and the tab stop as row-major linear indices, the focus bit, `focusgroupstart`, memory, the
manual flag, one edge per axis, and an `outcome` (`none` / `moved` / `blocked` / `ignored`) with snapshots so the
invariants have teeth. Events: `focus_in`, `focus_out`, `click(cell)`, `key(k)`, and the host props `set_memory`,
`set_manual`, `set_row_edge`, `set_col_edge`, `set_start`. Fourteen invariants, each of which a hand-built bad state
violates: `CurInRange`, `StopInRange`, `StartInRange`, `ExactlyOneTabStop`, `StopIsEntry` (the stop is the focused
cell, else the remembered one, else `focusgroupstart` — one `stopOf` def, so `nomemory` and the entry priority are
one rule), `FocusImpliesCurrent`, `EdgesKnown`, `OutcomeKnown`, `MovedImpliesFocus`, `IgnoredKeepsFocus`,
`BlockedKeepsFocus`, `MovedChangesFocus` (a "moved" outcome is a real move — this is the explainer's "if wrapping
resolves to the starting target, focus does not move and the operation is not consumed"), `ManualDoesNotMove`,
`SnapshotsInRange`.

**The measured rules, read off the explainer and `main`'s `grid-item-collection.js`.** Inline commands move within the
row, block commands preserve the column; `Home`/`End` are the row's ends and `Ctrl+Home`/`Ctrl+End` the grid's (no
PageUp/PageDown — a grid defines none, and that stays the APG grid's extra). The edges are per axis and **hard by
default**: `rowEdge` (rowwrap/rowflow) resolves inline overflow, `colEdge` (colwrap/colflow) block overflow; `wrap`
never leaves the row or column, `flow` continues into the next one and wraps at the outer edge, and the two behave
differently in exactly one place — flow also moves the other coordinate (`rowEdge: flow` from the row's end moves to
the next row's opposite end, `colEdge: flow` from a column's end moves to the adjacent column). A definition here
takes the RESOLVED edges, so the token grammar's broad tokens and conflicts are the caller's parse and the attribute
we emit is canonical (`rowwrap`, never `wrap`).

**The runtime** is `packages/headless/src/focusgrid.ts`: `focusGrid(owner, { definition, items })` →
`{ attribute, update, destroy }`, items carrying `row` / `col` (and `cell` when the target is a descendant).
It renders the attribute, writes the single tab stop over the authors' values (saved, restored by `destroy()`),
moves focus on `keydown` (arrows both axes, row ends, grid ends, per-axis edges, the native key-conflict guard, and
`preventDefault` only when a destination takes focus), follows `focusin` / `focusout` for the memory, marks a
`manual` topology's rows with `focusgrouprow`, and is inert when the coordinates it is handed are not a rectangle.
`supportsFocusGrid(manual?)` is the provider switch: where the engine reports the token, only the attribute and the
row markers are written and the browser owns the movement. No `MutationObserver`, no `@microsoft/*` import, no
`@cssints/machine` (the movement is arithmetic): the only new code is this file and its spec.

**Where the model and the DOM had to agree.** (1) The stop is always the current cell, so the model keeps both as
vars and one invariant ties them — that is what gives `ExactlyOneTabStop` teeth. (2) The coordinate survives a leave
in both memory modes; only the stop follows it, and `nomemory` shows on the next leave (with a start reset if
`nomemory` is switched while focus is outside), which is the explainer's "changes do not move focus merely to repair
state" read literally. (3) A key step names `grid`, never a cell: keys go to the focused element, and a `focus` on a
cell is the model's `click`. (4) The fixture always writes `focusgroupstart` on the entry cell, including the first —
the model's `start` is a cell, so the probe can compare the attribute instead of inferring it.

**What the tests prove.** `packages/headless/test/focusgrid.browser.test.tsx` (31 tests): the twelve scenarios of
`scenarios/patterns/focusgrid.spec.json` on the real DOM; a differential walk of 6 runs x 30 steps for seven
configurations (default, both axes wrapping, both axes flowing, `nomemory`, `manual`, a non-first `focusgroupstart`,
and a mixed one) comparing focus, the owner's attribute and every cell's `tabindex` and `focusgroupstart` after every
step; then the things a model cannot hold — one tab stop in the markup, Tab in and out and back onto the remembered
cell, Shift+Tab, each edge modifier on its own axis, a body with a ragged last row that decorates nothing and moves
nothing, a row added under `update()` reached by `Ctrl+End`, `focusgrouprow` marks written and taken back (an
author's marker kept), the authors' `["2", null, "-1"]` back after `destroy()` and no key moving anything after it, an
`<input>` cell target keeping its own keys, and `supportsFocusGrid` agreeing with the engine's own token table (false
here, so the runtime is the provider). `packages/apg-specs/test/patterns/focusgrid.test.ts` is the spec-only half: the
invariant list, the bad-state teeth, the movements, entry/memory/start, `manual`, and a bounded exploration with no
violation.

**Left out, and next.** Spans, ragged rows, virtualisation, edit mode, selection, sort and the ARIA indices stay the
widget's — and so do `itemcontrols`, PageUp/PageDown and the layout-grid wrapping the APG grid describes, which a
V2 grid simply does not have. Adopting the runtime in `grid.ts` / `table.ts` / `treegrid.ts` is the next step: those
three hand-roll the same movement today (`grid.ts`'s `rightIdx` / `downIdx` / `pageDownIdx` / `keyTarget`), and
`grid.ts` must keep its `mode`, its selection rectangle, its sort, its cell/widget focus target and its page-sized
movement while delegating the roving stop and the four edges. A native implementation needs nothing from us but the
attribute, which is why it is rendered from the same definition object.

## The tablist on the platform contract, and the tab stop it cannot pin to the selection (2026-11-06)

`createTabs` was the second widget migrated onto `packages/headless/src/focusgroup.ts`, and the first whose
selection is decoupled from movement. It now renders the `focusgroup` attribute from `tablistProps` (`tablist
nomemory wrap`, `block` when vertical, plus `dir`) and builds the provider from the same object's `ref`; arrows
along the axis, Home / End, wrap and the single tab stop are the platform's, and `tabProps` renders **no roving
`tabindex`** — the provider owns it. The library keeps the delta: selection, automatic vs manual activation,
`aria-selected` / `aria-controls`, panel visibility, close and rename, plus the static `tabindex="-1"` that
keeps a disabled tab out of the group (the platform skips `tabindex=-1` items; `aria-disabled` alone is still
arrow-reachable, which `shared/focusgroup.qnt` records).

**The definition, and why.** The polyfill's README's tabs recipe — `nomemory` + `focusgroupstart` on the
selected tab + selection in `focusin` — is the whole design. With no memory the group is entered on the
selection, not on the last tab a user happened to visit, which is what a tablist means; `focusgroupstart` (a
`tabProps` member) names that tab, and moves with the selection. Automatic activation selects on the `focusin`
a move causes; manual activation selects only on Enter / Space; a click selects in both modes. Because
selection commits on a focusin, a key that does **not** move focus selects nothing (Home on the first tab while
a controlled host has moved the selection away), and the library therefore asks a controlled host once per
gesture, not twice: a pointer press that moves focus leaves selection to the focusin, a press on the
already-focused tab selects in `onClick`.

**What the work found, and what it cost the model.** Two things the spec had asserted were the _provider's_
behaviour, not the pattern's, and both were the reason `tabs.qnt` needed the import its toolbar sibling already
had:

- **The tab stop follows focus, not selection.** The APG examples move DOM focus by script and never touch
  `tabindex`, so the old spec (`tabIndex` from `selected`, `ExactlyOneTabStopOnSelected`) held `tabindex=0` on
  the selected tab. A focusgroup engine cannot do that: the native engine keeps the stop in the focus
  controller, and the polyfill rewrites `tabindex` to the focused item on every move. In automatic mode the two
  coincide; in manual mode (or with a controlled host that rejected a request) they do not, and the walk's
  `{activation: "manual"}` and `{controlled: true, value: 2}` configs failed on exactly those two tabs. The
  spec now has `var tabStop`, imports `shared/focusgroup.qnt` for `fgTabIndex` / `fgStopInRange`, and its
  invariants say what the platform promises: one stop, in range, equal to `focused` while focus is inside the
  tablist and to `selected` once it leaves (`fgStopOnLeave` without memory).
- **A navigation key selects only if it moves focus.** `pressSelected` used to set `selection = navTarget` on
  any automatic nav key. On the platform selection commits on the focusin, and a key that lands on the tab that
  already has focus fires none — the `{controlled: true, selected: 0}` walk caught it after a programmatic
  `setValue` had moved the selection away from the focused tab. The spec now guards that branch on
  `navTarget != focused`.

**The adapter earned a fix too.** The polyfill clears its remembered item on _every_ `update({ definition })`
when `memory: false`; the adapter re-sent the definition on every `update()`, so a host that changed only its
item set or its `focusgroupstart` lost the focused item to the entry point. `update()` now passes a definition
only when one is given, and `focusGroupPolyfill`'s collection exposes `start` from `[focusgroupstart]` (as the
polyfill's own `TreeWalkerItemCollection` does), so both providers honour the entry point. The tabs primitive
calls `update()` for the item set and the selection and `update(definition())` only for the axis.

**What the tests prove.** `tabs.browser.test.tsx` drives the differential walk on the forced polyfill (its key
steps are untrusted `keydown`s and its probe reads the rendered `tabindex`, which native focusgroup ignores and
never writes), and adds a native suite with real keys in the same run: entry on the selected tab, arrows / Home
/ End / wrap, the block axis, manual activation (arrows move focus without selecting, Enter and Space select),
no memory (leave and re-enter lands on the selected tab after focus moved away), and a disabled tab skipped and
never given the stop. `tabs-requirements.browser.test.tsx` runs the polyfill so its one-tab-stop assertion is a
rendered one, `tabs-close.browser.test.tsx` renders its rename-capable `<div role="tab">` tabs with their own
`tabindex="0"` (a div is not focusable and the primitive no longer supplies the stop), and the registry skin
composes the provider's `ref` with its own.

**The break, and the migration.** `TabProps` no longer carries the roving `tabindex` and `Tabs.keyDown` is gone;
`TablistProps` gained `focusgroup`, `ref` and `dir`, `TabProps` gained `focusgroupstart` and `ref` (plus the
disabled `-1`). Spread `tablistProps` on the owner and `tabProps(i)` on each tab, bind no `tabindex`, and give a
non-button tab its own `tabindex="0"`; the platform still keeps one stop among them. `minor` changeset, as
`@cssints/headless` is 0.x.

**Left out, and true.** `dir` is modelled by the platform (it reads the element's direction), so the primitive
only emits the attribute and `tabs.qnt` stays ltr-only: the ported `direction` scenarios are still skipped. The
walk's provider is still forced — a native run would need trusted keys and would lose its `tabindex` probe.
Which of the remaining widgets with a roving model (`listbox`, `radio`, `menu`, `treeview`'s half, `menubar`,
`menu-button`, `feed`, `grid`, `checkbox-group`, `command-palette`) move next is unchanged, but the shape is now
settled twice over: the pattern keeps selection, the platform keeps the stop, and a spec that pins the stop to
the selection is modelling the provider.

## The radio group: the platform moves, the pattern selects (2026-11-06)

`createRadioGroup` was the first widget on the adapter (`./focusgroup`) whose _pattern_ needs something
focusgroup refuses to own: an arrow **checks** the radio it lands on (selection is explicitly decoupled from
focus in `shared/focusgroup.qnt`). That stayed in `radio.ts`, and it is a `focusin` listener:

- **Selection follows focus.** A keydown on the owner (registered before the provider's, so it runs first)
  marks an arrow / Home / End as a move; the `focusin` the platform causes then requests the radio it landed
  on. A focus that arrives from outside — Tab, a click — only moves the focus state, which is why the flag
  exists rather than "any focusin checks".
- **The tab stop is the platform's, the entry point is the library's.** While focus is inside the group the
  stop is the focused radio, and the primitive does not re-seat it. What it places is the entry marker: the
  definition is `nomemory` with `focusgroupstart` on the checked radio (else the first enabled one), which is
  where the next Tab entry lands and where the platform re-seats the stop once focus leaves
  (`fgStopOnLeave` without memory). Without the marker the polyfill starts every group on its first item, so
  a checked third radio would not be the entry.
- **Activedescendant stays in the primitive.** focusgroup models DOM focus moving between items; this flavor
  deliberately keeps the focus on the group and names the radio in `aria-activedescendant`, which is the
  adapter's own gap ("`aria-activedescendant` focus models are not a focusgroup"). Both flavors still share
  the check, the request/commit split and the callbacks.

**The spec was wrong, and the first version of this entry hid it.** `radio.qnt` pinned `tabindex=0` to the
checked radio in every state (`TabStopIsCheckedOrFirst`). In an uncontrolled group — where an arrow checks
what it focuses — that is indistinguishable from the platform's stop. In a controlled group whose host
_rejects_ the request it is not: the focus moves, the check stays, and the platform's stop follows the focus
(the native engine keeps it in its focus controller; the polyfill rewrites `tabindex` on the item that
receives focus). The first migration read that as a gap the primitive had to close and re-applied the
definition on every `update()`, which with `nomemory` clears the provider's remembered item and re-seats the
stop on the entry marker: green walk, wrong claim — a native engine cannot be asked to keep a stop apart from
the focus it just moved, and the widget is then scripting the tabindex the platform owns. When the adapter
stopped re-sending an unchanged definition (so a host that only moved its item set keeps its focused item),
the walk said so. `radio.qnt` now imports `shared/focusgroup.qnt` like `toolbar.qnt` and `tabs.qnt`: a
`tabStop` var holds the platform's single stop, `radioTabindex` is `fgTabIndex(tabStop, i)`, entry and leave
are `fgEntry` / `fgStopOnLeave` without memory, and the invariants say what has teeth — `ExactlyOneTabStop`,
`TabStopInRange`, `TabStopFollowsFocusOrStart` (the focused radio while inside, the entry marker once outside)
— instead of writing the engine into a state it cannot produce. The runtime keeps a `focusgroupstart` marker,
the disabled-item pinning and the item-set reconciliation, and nothing else; the re-seat after every focus
move and its deferred correction are gone. Users see the same rule as before: Tab enters on the checked radio.

**What this measurement found, and cost.**

- The adapter's array collection is the _whole_ eligibility story: unlike the polyfill's own
  `TreeWalkerItemCollection` it does not check whether an item is focusable, so a radio the group must skip
  (disabled, and never the tab stop per this spec) is simply left out of `items()` — and opted out of the
  native group with `focusgroup="none"`, the token the shared spec prescribes. A radio that leaves the set
  keeps the stop it had (the platform never touches it again), so the primitive pins it to `-1`; the walk
  caught exactly that when a checked radio became disabled and the model still read `-1`.
- **A `<div role=radio>` is not focusable**, and the native engine navigates only items with `tabIndex > -1`
  (measured: a group of `tabindex="-1"` divs is skipped by Tab entirely; with `tabindex="0"` the engine enters
  on the start marker and still leaves one stop). So the native path renders `tabindex="0"` on every radio and
  the polyfill path a constant `-1`, which is also what makes the polyfill's re-decoration harmless: it
  restores the _author_ `tabindex` on every `update()`, and removing it from the focused div blurred it.
- The polyfill does not infer the behaviour token: `wrap` and the axis must be stated on the definition it is
  handed, or a `radiogroup` gets `nowrap` and an arrow at the end stops. `dir` is forwarded to the DOM, so
  both providers read the direction they swap the horizontal pair for (the native engine honours it too).
- `update()` without a definition is the only form a widget should use when only its DOM changed: with
  `nomemory` any definition update clears the provider's last focused item, so a host that re-sends it on
  every reconciliation moves the stop back to the entry marker behind the user's back.

**What the walk proved, and did not.** The differential walk runs unchanged on the forced polyfill — its key
steps are real keydowns on the focused radio, its probe reads the rendered `tabindex` — and the six
configurations agree with the model, including the two where a controlled host rejects the request: the focus
moves, the check does not, the stop follows the focus, and it returns to the checked radio on the next entry.
The native path is a focused test in the same file with `userEvent`'s trusted keys: Tab enters on the checked
radio, arrows move and check on both axes with wrapping, a disabled radio is skipped and never in the tab
order, a rejected request leaves the stop on the focused radio and re-entry on the checked one, Space
requests, and `dir="rtl"` swaps the horizontal pair. The fixture's deferred focus had to `flush()` first
(Solid 2 commits on a flush; a stale `focused()` blurred the radio the walk had just focused), and `key` steps
dispatch on the group in the activedescendant flavor.

**The break.** `radiogroupProps` gained `focusgroup`, `ref` and `dir`; `RadioGroup.keyDown` is gone (the
platform moves) and `RadioProps` no longer carries a roving `tabindex` — what it carries is the author value
the platform needs (`focusgroupstart` on the entry radio, `focusgroup="none"` and `-1` on a disabled radio,
`0` only where the native engine runs). Migration: spread `radiogroupProps` on the owner (its `ref` builds the
provider — a host that has its own `ref` must call it), `radioProps(i)` on each radio, and delete any roving
`tabindex`; a `minor` changeset, since `@cssints/headless` is 0.x.

**Left out, and true.** Home / End come free from the platform and are not in the spec (the roving flavor now
handles them, with a check); the `.qnt` still has no `aria-orientation` axis (the option only sets the
attribute, as before), no RTL (the scenarios' `direction` is proven by the polyfill and the native test, not
by the model) and no Home / End, and no "a disabled radio loses the check when it disables the checked one
mid-walk" beyond the existing re-mount pool. `checkbox-group` does not share this shape (every checkbox is its
own tab stop), so it was not touched.

## The menu family on the same adapter: one segment per level (2026-11-06)

`createMenu` and `createMenubar` were the last big hand-written roving-tabindex machines: a `wrapNext` /
`wrapPrev` pair per container, a `tabindex` computed from `focusLevel` + `focusIndex`, and an `onKeyDown` prop
that read every key from the list's spread — a delegated Solid handler, which runs at the document, so it could
not consume a key before a platform listener on the same element. They now ride the `focusgroup` adapter the
toolbar opened, with **one owner per level**, because the platform's contract is per segment:

- the menu list is `focusgroup="menu"` (block axis, wrap): a menu button's popup, a checkable menu, and every
  top-level menu of a bar;
- the bar is `focusgroup="menubar"` (`inline` for a horizontal bar, `block` for a vertical one, `wrap` from the
  option the primitive always wrapped anyway);
- a submenu is its own `menu` segment, nested in its parent row, so the platform's nesting rules apply and the
  cross-axis keys stay the author's (as the explainer leaves them).

A popup's list is a segment only while the popup is shown, and the platform observes no visibility, so a closed
popup is suspended with `focusgroup="none"` — the polyfill README's own workaround for exactly this. That is
also what keeps a _hidden_ list from holding a tab stop, and what makes the model's "no stop while closed"
reading true again (`menu-button.qnt` derives it from `focusLevel`, not from a stop var of its own).

**What the platform owns now**: the arrows along each level's axis, Home / End, the wrap, the last-focused
memory and the item `tabindex` — native (Chromium 150+) or `@microsoft/focusgroup-polyfill`, behind the same
`provider: "auto" | "polyfill"` seam. **What stays**: activation (Enter / Space), Escape, Tab (close and leave),
typeahead, the cross-axis keys (a submenu, the next / previous bar item, the bar's open keys), the checkable
state, `aria-haspopup` / `aria-expanded`, and the light dismiss the kit owns. The state's focus moved from "what
I computed" to "what the DOM's `focusin` says" (`onFocus`), and the kit now moves DOM focus by the part's id, so
a `render` that renames `data-part` cannot break it.

**What the work found, beyond the toolbar's two measured facts** (the native engine writes no `tabindex`, and it
ignores an untrusted `keydown`):

- A native focusgroup only ever moves to an item that is **tabbable already** (`tabIndex > -1`, or natively
  focusable): a `<div tabindex="-1">` is _not_ an item, and a `<button>` is — while the polyfill decorates
  whatever the collection holds. So a row must be rendered as a focusable control on the native path; the kit's
  rows became `<button>`s (with the resets a button needs) for that reason, and the fixture renders buttons for
  the native test and decorated divs for the walk. It also means the native path keeps its single tab stop with
  _no_ tabindex in the markup: measured, three buttons in a `focusgroup` are one Tab stop.
- The **vertical menubar** works for free once the axis is the definition's: three ported scenarios that were
  divergences ("vertical navigation is not modelled") now pass and their entries left the list. What still
  diverges is narrower and named: the upstream fixtures' rows are native controls (a text input, a link) that
  keep the arrows and whose menus stay open, and `menu-menubar.qnt` gives `Left` / `Right` from an open menu a
  _horizontal_ meaning (move along the bar), where a vertical bar's inline pair means "back to the bar".
- A key dispatched at the **container** rather than at a row is not the platform's business (`#handleKeydown`
  ignores a key whose target is the owner), so the library does not re-implement the movement for it: the ported
  scenario that presses `End` at the menu element is a recorded divergence, and the primitive's own contract is
  "focus on the rows".

**The differential walks** run exactly as they were, on the forced polyfill: their `key` steps become a real
(untrusted) `keydown` on the focused row, and their `tabindex` probe reads what the polyfill rendered. Two
fixture details followed. The walk's rows carry an authored `tabindex="-1"` (what the polyfill restores on
teardown, and what the model's `-1` describes), and the focus effect had to stop deferring the DOM focus by a
macrotask: a _controlled_ open takes one microtask more (the request lands on the host's write), so the deferred
focus ran after the driver's single settle and the polyfill's stop stayed on the row it had. The native path has
its own focused test with **trusted** keys (`userEvent.keyboard`): the flat menu's axis and Escape, the bar's
axis, the open keys, a submenu in and out, and no tabindex anywhere.

**The break.** `MenuItemProps` no longer carries `tabindex` (the provider writes it) and the item props gained
`ref`; `menuProps` / `menubarProps` lost `onKeyDown` and gained `focusgroup` and `ref`, and each menu and
submenu (`menuProps(i)`, `submenuProps(i, j)`) gained the same pair; `keyDown(key)` now takes only the keys the
library owns. Migration: spread the owner props (which build the provider), spread the row props, delete any
`tabindex` you bound, and render rows that are focusable by nature. A `minor` changeset.

**Left out, and true.** Open UI's `<menubar>` / `<menulist>` / `<menuitem>` / `<submenu>` elements are still an
Active Proposal with no implementation, so the split above is `focusgroup` + the library for the visible future.
`itemcontrols` (the V2 attribute that would let a row name the popup it owns, instead of `aria-controls` by hand)
is explainer-only and not in the polyfill. Typeahead remains the platform's gap — a focusgroup never has it, so
`type()` and the buffer stay the library's on every provider. And the menubar has no controlled `openTop` (the
spec's value/request pair), which is why the kit's walk skips the controlled configs; that is the next rung for
this family, not part of this one.

## A controlled prop is read in a compute, not in an effect (2026-11-06)

The starter smoke went red on the three widgets this session moved onto the focusgroup adapter — `listbox`,
`radio`, `menu` — with a message that named no file of ours: `[PRIMITIVE_IN_EFFECT_CALLBACK] Cannot create a
memo, effect or root with no owner inside an effect callback`. Then all of that file's tests failed, because
Solid 2's dev build **halts the reactive system** at the first violation rather than ignoring it. `apps/ui`
never saw it: its tests resolve `@cssints/headless` from source through the module runner, where the dev
checks do not reach — only the copied starter runs the same code with the same Solid the user gets.

**What Solid 2 does.** A component's dynamic prop is compiled into a getter that creates a `memo` **on every
read** (`get activeValue() { return memo(() => …)() ? … : … }`). Creating a computation is legal during a
render and in an effect's _compute_; it is refused in an **effect callback** and in a **ref**. Our primitives
read the host's controlled props from both: the group provider is built in a ref, and a probe reads the
primitive's accessors during the walk's flush. Each crashed differently in the three widgets, which is why
the fix is threefold and the rule is one:

- `createRadioGroup` built its `createEffect`/`onCleanup` **inside** `attach` (the ref): they are now parented
  to the group's owner with `runWithOwner(getOwner())` — the escape Solid names in the message.
- `createListbox`, `createRadioGroup` and `createMenu` read `activeValue` / `value` / `open` from the host at
  call time. Those reads now happen in an effect's compute and are snapshotted into a signal
  (`readHost` + `createEffect(readHost, …)`, `readOpen`), so every other read — accessor, probe, callback,
  ref — is a plain signal read. Uncontrolled stays uncontrolled: the snapshot carries `controlled` beside the
  value, because a `false` is a controlled `false`.
- Nothing in the public API changed; the changeset of each migration still describes its own break.

**How it was found and proved.** The smoke's `--keep` leaves the installed copy, and a copied test can then be
run alone in seconds (`npx vp test run --config vitest.browser.config.ts src/components/ui/<name>.browser.test.tsx`).
Editing one prop out of the copied fixture reproduced the crash, which is what identified the read. One trap:
the optimiser caches the prebundled `@cssints_headless` chunk, so a repacked tarball proves nothing until
`node_modules/.vite` and the lockfile entry are removed — the first “fix” looked broken for exactly that
reason.

**Left out, and true.** The pattern is only applied where a controlled prop is read from an effect, a ref or a
probe; a future primitive that reads one from a callback would hit the same wall, and nothing in `apps/ui`
would catch it. The long-term answer is a kit-level test run with the same dev diagnostics (the app's
`vitest.browser.config.ts` could set the module conditions the starter uses), which is worth doing before the
next widget joins the adapter.

## Two packages from the noscript.ing libraries: `@cssints/gamut` and `@cssints/data` (2026-11-07)

The two repos in `github.com/noscripting` became two packages, and they landed on **different sides of the same line** — which
is the finding worth keeping.

- **`@cssints/gamut`** (from [gamutant](https://github.com/noscripting/gamutant)) is a **build-time value library**, like
  `@cssints/ramp`: `fit(color, { target, method })` brings a colour into sRGB or Display P3 (OKLCH chroma bisected at held
  lightness and hue, or the channels clipped; a hex for sRGB, `color(display-p3 …)` for P3, a no-op inside the gamut),
  `readable(bg, { ratio, toward })` searches lightness on the hex it returns so `check.contrast` sees the same guarantee, and
  `tones(color, count)` is a lightness scale as DTCG data. culori, no runtime, no DOM. The maths is gamutant's; only the
  moment differs — once for a design's colours instead of per element in CSS. **The one limit**: a hex is 8 bits, so under
  ~0.1 chroma rounding moves the hue (a dark yellow at L 0.10 lands 4.1° off); the test holds 1° wherever chroma ≥ 0.1, and
  the README says so.
- **`@cssints/data`** (from [dCSS](https://github.com/noscripting/dCSS)) is a **member that prints a rig**, because dCSS's
  whole point is values that change _after_ the build: `data()` emits a zero-height measuring list, an auto grid column
  (`max`) or a hug-width flex row (`sum`, `count`), and a query container whose children get `--data-result:
  round(100cqw / 1px)` and whose `<output>` prints it with a counter. No runtime, no state; the host's `--value`s stay the
  host's. The DOM contract is `data-data="max|sum|count"`, `<ul><li style="--value: n">`, `<b data-read><output>`. **Two
  limits it cannot design away**: CSS cannot hand a number to a sibling, so the answer only reaches the reader's subtree;
  and the counter's content is not text a screen reader or find-in-page sees, so the host puts the number in a
  `<figcaption>` (dCSS says the same).

**Why not one shape.** `gamut` asks "what is this colour, exactly?" — answerable at build time, so it is data. `data` asks
"what are these values, now?" — only the browser can answer, so it is a rig plus a contract. Porting either wholesale would
have been wrong: 63 dCSS functions and 19 gamutant parts are a library, not a kit member.

**Verified:** both packages' node tests, `@cssints/data`'s Chromium test (40 / 82 / 3 then 100 / 170 / 3) and its engine test,
the typecheck across the 32 workspaces, `release:check` (both packages pack, 5 files each) and `diff:check`. **The release
gate that remains is the hand's**: `release:check` refuses a package that is not on npm yet, so the first version of each is
published by hand (with `npm trust` for provenance) before the release pull request, as `@cssints/stories` was.

## The grid on the V2 runtime: `flow` is not `wrap`, and a `tabindex` probe is not a stop (2026-11-07)

`createGrid` was the V2 runtime's first consumer, and the migration split it where the earlier four widgets split: the
owner's `ref` builds `focusGrid`, arrows/Home/End/Ctrl+Home/End, the edges, the single tab stop and the last-focused
memory are the platform's, and the primitive keeps its delta — edit mode, selection, sort, PageUp/PageDown (a grid
defines no page movement, so the runtime never sees those keys), the mount window and the `aria-*` indices. `row` / `col`
became a reading of the DOM: the owner's `focusin` maps the focused element back to the coordinate, and the host mirror
(the fixture's `focusTargetPart` effect) moves DOM focus for the programmatic moves. The keydown listener discipline is
the listbox's: the primitive's listener is registered on the owner **before** `focusGrid`'s, so a key it consumes is
already `defaultPrevented`, and it consumes exactly Page, edit, the selection modifiers and Shift+Arrow. A plain arrow is
not consumed, so the runtime reads it and moves.

**The wrap mapping is the finding.** Today's `wrapCols` / `wrapRows` are APG's _linear_ wrapping (`data-wrap-cols` /
`data-wrap-rows` in the layout-grid example): passing the last column continues into the next row's first cell. The
runtime calls that **`flow`**, not `wrap` (`wrap` is the opposite end of the same row / column, which APG's grid never
does), so the definition is `{ rowEdge: wrapCols ? "flow" : "none", colEdge: wrapRows ? "flow" : "none", memory: true }`.
The one observable difference from the old hand-rolled `rightIdx` / `downIdx` is the outer edge: the old code stopped at
the grid's corner (`wrapCols && row < LAST_ROW`, else `cur`), the platform's `flow` wraps from the last cell to the first
(`nextRow = row + d < 0 ? rows - 1 : row + d < rows ? row + d : 0`). That is the platform's contract and it is now the
grid's; the spec-only tests that asserted "stop at the grid corners" were updated rather than the runtime. A data grid is
hard on both axes, so the runtime never sees a nonzero edge there.

**Memory is the second finding, and it is the difference from `tabs.qnt`.** A grid is not a tablist: the stop while focus
is outside is the last focused cell, not a selection-derived start (`fgStopOnLeave(true, …)`), and `focusgroupstart` rides
on the current cell so it is the entry only until focus has been inside. `grid.qnt` now imports `shared/focusgroup.qnt`,
adds `var tabStop`, derives `tabindex` from `fgTabIndex`, and pins `TabStopIsCurrent`; the only movement arithmetic left in
it is the platform's `inlineLand` / `blockLand` / `edgeLand` restated, because a deterministic reference model has to say
where a key lands. The bridge reads the new derivation (`cell` targets get the stop only when `focusTarget` is `cell`, the
widgets only when it is `widget`), which is also how the DOM renders it.

**The tabindex recipe, measured against the walk.** Every cell target keeps a constant author `tabindex="0"` (the native
engine only navigates items with `tabIndex > -1`, and a `<div role="gridcell">` needs an author value), the runtime writes
the single stop over it, and with `focusTarget: "widget"` the cells author `-1` and the widgets `0` so that exactly one of
the two sets is navigable. The "constant `0`" the earlier widgets use is per _item set_, not per element: with both sets
authored `0` the DOM would hold two stops in widget mode, which the spec's `ExactlyOneTabStop` cannot describe. A
`tabindex` probe therefore reads the stop only on the forced fallback (our runtime writes it); a native V2 keeps it in the
focus controller, which is why the walk still forces the provider. The `provider: "polyfill"` option now exists exactly
for that, and it also keeps the `focusgroup` attribute off the owner so the two engines cannot both act. The grid walk
stays a differential walk over the same four configurations and alphabet; the focused half uses real keys: Tab in on the
header stop and then on the body stop, arrows on both axes, Home/End, Ctrl+Home/End, hard data edges, each layout option
alone and both together, the memory across Tab/Shift+Tab, the widget target with `aria-activedescendant`, and a moving
`rowWindow` that re-collects and keeps one stop in range.

**The header stays the library's, and outside the group.** The sortable headers keep `headerCol` / `headerKeyCol` /
`onHeaderKeyDown` (`grid-sort.qnt` models the header row; the APG grid deliberately omits Up/Down between the header and
the body). They are `focusgroup="none"`, so neither provider pulls them into the body's collection, and they remain a
separate sequential stop: Tab from the body lands on the header and Shift+Tab comes back. `onHeaderKeyDown` now cancels
only the keys it owns (arrows, Home/End, Enter/Space) instead of every key, which used to cancel Tab and trap focus in the
header. A future native V2 needs a second owner or the header segment of a `manual` topology; this primitive does not
invent one for the host to render.

**The walk's two catches.** (1) After the body focused and Shift+Tab moved focus to a header, `headerFocus` stayed true and
the fixture's mirror kept re-focusing the header on the next cell click; `clickCell` / `focus` / a body `focusin` now clear
it. (2) An edit mode that consumed nothing let the runtime move on arrows (the fixture has no native `<input>` to trip the
runtime's key-conflict guard), so the edit surface now `stopImmediatePropagation`s every unhandled key without
`preventDefault`, which keeps a real input's caret and keeps the runtime out. The plain-arrow selection collapse still has
to happen in the primitive for a key the platform blocks at an edge (no `focusin` fires), and it dedupes with the
`focusin` collapse through the controllable's in-flight intent.

**What stayed out, and what a native V2 needs.** `table.ts` has no navigation to move and `treegrid.ts` keeps its own
model. Spans, ragged rows, virtualisation, edit mode, selection, sort, PageUp/PageDown and `itemcontrols` remain the
widget's (the runtime's header says so); `itemcontrols` is unsupported upstream (PR #66), so nested controls are not
filtered and a cell's own control may take an arrow the grid would otherwise move on. The header segment, a `manual`
topology for it, and a native engine that writes the stop itself are the follow-ups.

## `@solidjs/signals` was pinned two releases behind what a fresh install resolves (2026-11-07)

The previous entry ("A controlled prop is read in a compute, not in an effect") said `apps/ui` never sees Solid's dev
diagnostics because it resolves the primitives from source. That is not why. Both suites load the same sources through
the same configuration; the difference was the **installed `@solidjs/signals`**. `solid-js@2.0.0-rc.13` declares
`@solidjs/signals: ^2.0.0-rc.13`, bun's lockfile had pinned **rc.13**, and a fresh `npm install` — the starter, and a
user — resolves **rc.21**. rc.21's dev build is where `assertNotInEffectCallback` and the rest of the
`PRIMITIVE_IN_EFFECT_CALLBACK` family live (rc.13's `dev-shared.js` has no such name at all), so the repository was
held to a dev build with **fewer** reactivity rules than the one it ships against. That is why the starter smoke was
the only gate that failed, and why the failures read as "the widget does nothing" instead of naming a rule.

Measured, in this order: (1) reverting the radio fix (`createEffect` inside the owner's `ref`) left `apps/ui test --
radio` green; (2) a probe that makes a memo inside an effect callback threw nothing, while the same repo's
`[MISSING_EFFECT_FN]` did fire — two diagnostics from one build, one present and one absent; (3) the starter's kept
project had `@solidjs/signals@2.0.0-rc.21` with three hits for `assertNotInEffectCallback`, ours had rc.13 with zero.

**What changed.** The root `overrides` now pins `@solidjs/signals` at `2.0.0-rc.21`, so the workspace tests run the dev
build a user gets. Bun keeps the old symlink on a plain `bun install` once the store has both versions — `bun install
--force` is what relinks it, and the resolver then hands `solid-js` the rc.21 copy.

**And the suite now fails on an error-severity finding.** `apps/ui/src/registry/diagnostics.ts` (a browser setup file)
subscribes to `OBSERVE.diagnostics` — the structured channel — collects `severity: "error"` events and raises them in
`afterEach`. Subscribing is the part that matters: the first attempt wrapped `console.error`/`console.warn` and threw
from inside Solid's own reporter, which turned every finding into `[REACTIVITY_HALTED]` and hid the one that mattered.
Warning severity (`STRICT_READ_UNTRACKED`) is left to the console: the kit's skins trip it in many places (a `merge()`
result read in a component body) and that cleanup is its own change. With the gate, both reverted fixes fail loudly
with the rule named; on the clean tree the whole suite is green.

**Left out, and true.** `packages/headless`'s own walk does not subscribe to the channel (it inherits the version, not
the gate). The `merge` reads behind the `STRICT_READ_UNTRACKED` warnings are a real follow-up: a warning today is a
"will not update" tomorrow. `bun run diff:check` reports the lockfile as a key-file warning, which is the change
itself and cannot be avoided.

## Solid 2 rc.13 → rc.21: the diagnostics arrive with the runtime, and an action no longer spans a store write (2026-11-07)

The previous entry pinned `@solidjs/signals` at rc.21 while `solid-js` stayed at rc.13 — the cheapest way to get the
reactivity diagnostics. That combination is not one Solid: `solid-js` is a thin layer over `@solidjs/signals`, and mixing
two releases of the pair makes the store's transactions behave like neither. The symptom was in `packages/machine`:
`test/store.mjs` sat on `closing` while the machine was already `closed`. Pinning signals back to rc.13 turned it green,
pinning the whole family to rc.21 kept it red — so the mismatch was not the cause, and the version pair was wrong
anyway. Both halves are now **rc.21** (`solid-js`, `@solidjs/web`, `@solidjs/compiler`, `@solidjs/babel-plugin`,
`@solidjs/vite-plugin` `next.57`), the signals override is gone, and the diagnostics are the runtime's, not an extra.

**What rc.21 changed under us.** `createMachineStore` kept an intent alive by holding a Solid `action` open across the
machine's own transition (`yield gate` until the machine settled). Since rc.21 a pending action holds the store's writes
with it, so the transition the machine performed while the action waited never reached the committed store: the bridge
deadlocked against itself, not against the machine. The `action` is gone; the optimistic view is now a second
`createStore` over the same fields, written from the same `subscribe` callback that writes the committed one, with the
intent's phase on top and dropped as soon as a transition reaches a settled phase. Same semantics the README described
(the lead, the rollback on a superseded intent, one write per transition), one fewer Solid mechanism to be surprised by.
The docs say so (`packages/machine/README.md`, `docs/API.md`).

**The types moved too.** `createProjection`'s and `createOptimisticStore`'s seed is now `NoFn<T>` (`T extends Function ?
never : T`), which TypeScript cannot resolve while `T` is the bridge's own unresolved generic — both call sites cast the
seed, with the reason beside it. `createOptimisticStore` is no longer used at all.

**Verified** on the full family: build of all 32 packages, `typecheck` 47/47, and the suites of `machine`, `headless`
(1380), `apps/ui` (961, one `treeview` walk flaked under load and passes alone), `devtools`, `csssky`, `csssky-tui`,
`stories`, `tui`, `native` typecheck, `apps/lab` in Chrome, `apps/docs`. The starter template ships the same versions, so
the smoke exercises them (not run here; the coordinator runs it).

**Left out, and true.** `vite-plus` stays at 1.4.0: 1.5.0 is out and turns on ~15 more type-aware findings in
`tokens/scripts`, `css-grammar/scripts`, `apps/docs` and two `csssky` assertions, on top of a `bun run lint` that is
already red on master (89 findings, mostly pre-existing) — that bump needs its own pass. `bun run fmt:check` is red on 39
files under both versions (not in CI). `csssky-tui` stays on Solid 1.9: `@opentui/solid` is a Solid 1 renderer.

## `vite-plus` 1.5.0, and the lint baseline it made visible (2026-11-07)

The 1.4.0 → 1.5.0 bump itself changed **nothing** in the gates: the same 962 findings, the same 38 unformatted files, the
same suites passing. What it did was make the measurement worth doing, and the number turned out to be one rule
counted 858 times: `import(namespace)` reported every `css.color(…)` in the repository as "not found in imported
namespace `cssints`". The import plugin does not read import attributes, and every style module is
`import * as css from "cssints" with { type: "cssints" }` — a file that also carries a plain `import type` gets a
namespace, which is why the one finding recorded two entries up was read as a local curiosity rather than as the rule
being blind to the repository's convention. `import/namespace` is now off, with that reason beside it in
`vite.config.ts`: the TypeScript pass is what proves the members exist, and it runs in the same command.

With the noise gone, the remaining 104 findings were real and are fixed: 14 unnecessary type assertions (removed — the
Solid 2 rc.21 types made them redundant), 11 unused imports and variables, the type errors of four files no tsconfig
covers (the `tokens` generator, the `css-grammar` keyword generator, and the `tui` tests: a closed `Colour` union instead
of `Record<string, string>` took 52 of them out in one line, the rest are guards where an index may be absent), 4 JSDoc
tags, and the promise patterns of `scripts/starter-smoke.mjs` (a script waits for `listen`/`close`; `promise/avoid-new`
is off there for the same reason it is off for the machine's store) and `apps/ui`'s overlay completion (renamed, because
the rule reads a call to something named like a callback inside a promise handler). `apps/docs`' playground reads the
engine's sources with `?raw`, which the plugin synthesises: `import/default` is off for that directory. `bun run lint` is
**green** for the first time this session, and `bun run typecheck` stays 47/47.

**Left out, and true.** `bun run fmt:check` is still red on the same 24 files it was red on before (a formatting skew
between the committed files and either oxfmt): reformatting them is a whitespace diff that turns the _existing_ `let`
lines of `rules.ts`, `selector.ts`, `sheet.ts`, `theme.ts` and `devtools/src/core/css.ts` into added lines, which the
repository's own `diff-check` no-let rule rejects — so that pass needs the `let`s rewritten first, not a formatter run.
Files this change touches are formatted. A single `bun run test` across all 65 workspaces is not a gate on this machine:
the workspaces start dev servers on port 24678 and the browser suites collide (four exit 137 under the load); each suite
passes alone, which is how they were checked.

## A formatting pass is not an addition: the diff check reads `--ignore-all-space` (2026-11-07)

The entry above ends with `fmt:check` red on 24 files and the reason: reformatting them makes their existing `let` lines
"added lines", and `diff-check/no-let` rejects those. The conclusion was wrong about where the fault was. A line that
changed **only in whitespace** is not new code, and the check should have known that from the start: it now computes the
added lines from `git diff --unified=0 --ignore-all-space`, so a formatter's re-wrap adds nothing and the rules still fire
on a `let` somebody actually wrote. `packages/.../diff-check/test/integration/cli.test.ts` pins both halves: a whitespace
change to an existing `let compute=():number=>1` reports nothing, and adding a `let` still reports it (the existing test).

With that, `vp fmt` ran over the repository (37 files, the 24 plus the ones a formatter had never touched since the skew
began) and both checks are green: `bun run fmt:check` — "All matched files use the correct format", `bun run diff:check`
— "No violations found". The engine files the pass touched (`rules.ts`, `selector.ts`, `sheet.ts`, `theme.ts`,
`devtools/src/core/css.ts`) are whitespace-only changes and keep their tests: `css-grammar`, `cssints` and `devtools`
suites pass, `typecheck` 47/47, `bun run lint` green.

## Devtools in the console: the page's vitals and the sheet's numbers (2026-11-07)

The capture here is a line, not a feature: **the inspector and the vitals live on different surfaces because they answer
different questions**. The devtools overlay asks "what is this element's style, and who won each property?" — a DOM
question, asked where a DOM exists. The vitals ask "what is this page paying?" — a question whose answer is a canvas page's
too, and the native browser target has no elements to pick. So the report prints to the console, with the characters a
console already knows.

- **`@cssints/devtools/vitals`**, a plain ES module (about 9 kB, no Effect, no Solid, no dev server): `observe()` at the
  entry, `vitals()` from the console (or `window.vitals`). Web vitals are the browser's entries; **long animation frames**
  sit beside them because their `render` is the style and layout time, the part CSS actually pays for. Frames are sampled
  by a rAF loop: p50/p95/max, a sparkline, and a heatmap whose colours are the 16.7 / 33.4 / 50 ms budgets.
- **The CSS report reads the CSSOM, not a parser.** The browser has parsed the sheet; walking `document.styleSheets` gives
  bytes, rules, declarations, layers, specificity, colours, fonts, `!important`, custom properties (declared, used,
  orphaned, undeclared), keyframes in use, and coverage. **No `@projectwallace/css-analyzer`**: its x-ray is right about
  what to measure, but on a _generated_ sheet the measurements are the interesting part and the parser is redundant — the
  numbers land in 150 lines we can explain, and a cssints sheet should be clean by construction, so a drift names what
  bypassed the engine (a raw rule, a `global()`).
- **The one thing the tool cannot do from a cold console**: long tasks and long animation frames are not buffered
  (`buffered: true` yields nothing for them — measured, not assumed), so `observe()` has to run before the work. The paint
  entries are read from the timeline instead, and LCP/CLS/INP are buffered.
- **Two refusals worth keeping.** No second analyzer dependency (above), and no SVG/DOM charts: the console prints a
  sparkline, a row of `%c` cells and `█` bars, which is what `native/terminal`'s figures do in cells. A chart library would
  be a runtime in the one tool that should cost nothing.

**Verified:** the node test (charts, and the sheet reader on happy-dom: classes, coverage, custom properties, keyframes,
specificity), the Chromium test (layers, `@property`, keyframes in use, a long task and its animation frame, the paint
entries, the printed group), `bun run typecheck`, `vp lint`, and the package's `bun run test`. The release PR picks this up
as a `@cssints/devtools` minor.

**Follow-up, same day: the metrics layer is `web-vitals`.** A hand-rolled observer was wrong in two ways the library
already solves — CLS is the largest _session window_ of shifts, not their sum, and INP is the ~98th percentile of
interactions, not the worst — and it cannot name the LCP element or the interaction's target. `web-vitals@6.2.3`
(Google, MIT, attribution build) is that layer now: the five vitals, their ratings and their attribution come from it; the
frame timeline, the long-animation-frame row and the CSSOM report stay ours, because the library has no opinion on them.
CLS remains Chromium-only; the other four come from Chromium, Firefox and Safari. **No second package**: the tool stays
`@cssints/devtools/vitals`, a subpath of the dev-only devtools, because a 33rd published package costs a hand publish and
a fixed-group slot for a 30 kB (9.5 kB gzip) dev module whose only audience so far is this repository.

## A gesture is a task, not a microtask: the duplicate-intent guard in `createControllable` (2026-11-07)

`solid/widgets.test.ts` had three red checks, all of them "Select all" (a click on the mixed checkbox did nothing). The
page was fine and the refactor was not the cause: the guard `createControllable` keeps for a controlled host — "one frame
is one intent", so a press and the focus it causes do not ask twice — was cleared by a `queueMicrotask`, and the native
frame loop runs one gesture after another in the same task. The first click on "Select all" left `inFlight = true`; the
microtask never ran, so the click from `mixed` back to `true` looked like a repeat of it and was dropped. In a browser the
microtask lands between events, which is why the DOM suite never saw it.

The guard now also remembers the value the request was made from: the same request is only a duplicate while that value
still stands. A host that commits inside the click (this "Select all" reads its two children, and a child's uncontrolled
controllable keeps a fresh `local`) moves the value, and the next identical click is a new intent.

**CI does not catch it because the page cannot run there**: `native/solid/widgets.test.ts` needs SDL3, ThorVG and the
Clay dylib (`bun run test:native`, a Mac), and `native/ci.sh` runs only what needs no graphics stack. The regression test
is therefore on the model, where CI does run: `native/headless/test/controllable.test.ts` — a controlled host that answers
in the same task, asked the same thing after the value moved, is asked again (it fails on the old guard). The same fix
went into `packages/headless/src/controllable.ts`, the web original of that port, with a `@cssints/headless` patch
changeset; its own suite is Chromium-only and not in CI, so the port's test is the one a green run reports.

**Follow-up, after native/ moved out to its own repository:** the guard's regression test can no longer rely on the
native port's suite. It now also lives beside the web primitive — `packages/headless/test/controllable.test.ts`, the same
"host answers in the same task" case, which fails on the old guard — and `.github/workflows/ui.yml` runs that file right
after Chromium is installed. It is one targeted file, not the package's whole suite (the Quint walks are minutes and
flake under load), and it is the one place a red run reports the guard: the `ui` workflow already triggers on
`packages/headless/src/**` and `test/**`.

## The X-ray: measurements off the page, not the sheet (cssints-4q3f, 2026-11-11)

Gridray (Chrome Web Store, 0.2.0) is not a CSS-grid overlay: it drags a frame over UI and turns it into a skeleton with
measurements — sizes, spacing, radii, a 4 px grid — read live. The devtools overlay already names the class that won each
property; the other half of design QA ("how tall is this, what is the padding, what is the space between these two") is
page geometry, so it needs no extension and no CDP: `getBoundingClientRect` and `getComputedStyle` answer all of it.

`src/core/xray.ts` measures once per panel tick (600 ms, the overlay's own timer): the border boxes of the picked element
and its subtree (a `depth` and a `max` of 400 for the page), the padding, border widths, corner radii, row/column gap,
and the spaces between adjacent siblings — the margin or gap as the layout produced it, in both axes. The result is data
(no `Element` in it), so the same model serves the overlay and a future DevTools-extension host. `src/ui` draws one fixed
layer under the highlight: outlines, the root's content box dashed inside its padding, the 4 px grid as two gradients
anchored at the border box, a label with size/pad/border/radius/gap, and the sibling spaces in yellow with their size.
The bar's `xray` button cycles element → subtree → page → off, `x` does the same, and the panel repeats the numbers as
text under X-RAY (the same numbers as a table row are what keeps the mode honest when a screenshot is not at hand).

What is left, and why it is fine: a `display: contents` pick has no box (measured as 0 and labelled); a pinned length in
percent (a corner radius) counts as 0; the implicit tracks of a grid are not in computed style, but this mode reads item
boxes, not tracks, so it does not need them; rects are viewport coordinates and the 600 ms tick is what follows a scroll
or an animation, like the highlight above it. The bar wraps to a second row now: seven buttons in a 440 px dock squeezed
the element's name into a column of letters (the class name and the title truncate instead).

**Verified:** `test/browsers.mjs` in Chrome on the demo (the root box equals `getBoundingClientRect`, the panel's size
equals it, the 4 px grid is on the root, the subtree has more than the root, the page has more than 20 boxes and no grid,
and the fourth press removes the layer), the lab in Chrome by hand (the save button with its radius, the header's 12 px
space), `bun run typecheck`, `bun run build` and the package's own tests.

## `shape()` and `border-shape`: a line as a border, and the same curve as a path (cssints-n7jz, 2026-11-12)

The third article of Temani Afif's connector series (blog.master.dev, 2026-11-11) draws graphs with two features no
SVG needs: `shape()`, a path written in CSS with units and `calc()`, and `border-shape`, which makes a border follow it
so a pseudo-element with a 2px border is a curve. Both are Chrome-only (`border-shape` Chrome 147, `shape()` 135) and
both were missing from the grammar: mdn-data 2.27.1 has neither, BCD 8.1.3 has the property and the function, and
@webref/css 8.7.5 has the grammars. LightningCSS passes the property through for every target, with no warning, so the
transpiler was never the blocker.

Added: `border-shape` in `AHEAD_OF_CHROME` (webref's grammar, verbatim) and `shape()` in the `basic-shape` type, which
is mdn-data's list plus the function, so `clip-path`, `shape-outside` and `offset-path` accept it too. The body of
`shape()` is balanced tokens for the types and `src/shape.ts` for the twin, because a `#` list of multi-keyword commands
(`curve to <position> with <control-point> / <control-point>`) fits neither the call grammar nor a separator. The same
file is the fallback generator: `shapePath(value, box?)` returns `{ d, viewBox }`, the commands in SVG letters, with the
`smooth` reflection computed and the spec's arc defaults (`ccw`, `small`, a single radius against the direction-agnostic
size). Two support keys were wrong without a fix: `css.types.shape` is a referenced SVG shape and answered for the
function, so `support.ts` and `scripts/members.ts` point `shape` at `css.types.basic-shape.shape`.

The board's `line: "shape"` edge is the example: `connectorBetween` puts one cubic in percentages of the union box,
`border-shape: var(--_shape)` draws it where the property exists, and `shapePath` turns the very same string into an
SVG path with `vector-effect: non-scaling-stroke` where it does not; `@supports` decides which pair is shown. Refused:
`anchor()`/`anchor-size()` as the positioning of a connector (Chrome-only, no fallback — the boxes are data here), and a
CSS connector as the board's default line (a band cannot route around a card, and perfect-arrows can).

**Verified:** `packages/css-grammar/test/shape.ts` (the article's two shapes, the spec's speech bubble, `by` forms,
`from end`, arcs, keywords, the error messages), the grammar's own suite (the twin and the types agree on new valid cases,
and the invalid shape bodies are in `runtimeOnly`), `packages/cssints` (a fixture with `borderShape`, `clipPath` and a
build error for `curve` without `with`; the docs blocks and the whole suite green), and the board's conformance test
(the connector's box is the union, the path is `shapePath` of the inline `--_shape`, and the one of the two that paints
is what `CSS.supports("border-shape", …)` says it is).

## The board's two management actions: an editable token and an outline (cssints-ezpl, 2026-11-14)

The board's bean had two items left, and they were the two that make it a management view rather than a picture of one.

**A token's value is a field.** A token node may say which CSS property it feeds (`property: "color"`, `"border-radius"`,
`"padding"`, `"font-size"`), and its card then carries the value as an input rather than a chip. A typed value is judged by
`CSS.supports(property, value)` and, where it holds, set on the board's _world_ element as the theme's own custom property
(`color.highlight` → `--color-highlight`): the naming `createTokens` already uses, so no node needs to repeat the variable
name, and one edit moves everything under it — the card's swatch, any token written in terms of it, and the real components
in the previews. Enter or a blur applies, Escape abandons the draft, an empty field is the theme's value again (the override
is dropped, not set to `""`), and a refused value keeps the invalid ring and never reaches the plane.

The field starts from what the plane is _using_ — `getComputedStyle(world).getPropertyValue("--token")` — and not from the
node's `detail`, because a colour's `detail` is its role ("accent", "hints") and its value is only painted in the swatch. The
read is repeated on a mode switch, since the same token is another colour under the dark look; a step's `detail` _is_ its
value, so a step card keeps no second line. A token without `property` stays text: nothing is applied that no property can
judge. The board reports the edit to nobody: the override lives on the plane, and a page that wants to keep it would own the
value (left for a host that asks).

Two collisions the field had to settle, both found by reading the board first: a pointer inside it would have started a card
drag (the card's `pointerdown` now stops at a field, so selecting text is not a drag), and its keys would have reached the
plane's key handler, which pans on arrows and drops the selection on Escape (the field stops `keydown`).

**The outline** is a `<details>` under the plane: every card in document order, with its kind and what it reaches, and one
press makes the card current, centres it and gives it the focus. The centring is `panBy` arithmetic, not a scroll: the world
is centred on the plane and the plane's transform origin is its own centre, so the offset that centres a card is the card's
distance from the world's centre, scaled, less the pan it already has. The focus is `preventScroll: true`, because the plane
is transformed rather than scrolled and a focus scroll would move the plane behind the maths. Collapsed by default — the map
is the star — which is honest for a keyboard reader because the cards themselves are focusable; the outline is the linear
reading of a 2-D plane, the same list in order.

**Verified:** `apps/ui/src/registry/board/board.browser.test.tsx` (11 tests; the new two read the field applied, refused,
abandoned and cleared, a colour's swatch following its token, the outline's order and text, the centring within a pixel, the
`aria-current` and the focus), the page's conformance suite, `bun run test:site` in Chrome, `apps/ui` typecheck, fmt and lint.

## A learned magnet for the resizable panels (snap, 2026-11-15)

Harsh Agrawal's _Snappy resizable panels_ (imharsh.in, November 2026): most people have one width they like for a sidebar
and drag back to it again and again, never to the same pixel, so the hook learns it. Every release leaves a mark, a mark's
weight halves every five drags, marks pile into hills, and the divider sticks to the tallest hill's top once about three
recent drags agree; the point is sticky, and because the widths beside it become unreachable the hook lets go when the
pointer pauses there. The keys never snap.

Adopted in `createResizablePanels` as `snap`, a pointer nicety the model does not have (like the capture and the storage):

- **Hills become a histogram on a half-percent grid.** The kernel's job is to let widths a pointer cannot tell apart stack,
  and half a percent is that distance; a mark's weight halves every five drags (`2 ** (-1/5)`), a point appears at a weight
  of 2 — about three recent drags (1 + 0.87 + 0.76) — and a hill under 0.05 is dropped, so a session cannot grow a map.
- **The zone is in px, off the group's own length.** The primitive lays out in percent; 10 % of a wide group is 200 px, and
  the article's 10 px is the distance a hand means. `zonePercent` divides at drag time, where the length is already measured.
- **Alt replaces the pause.** A timer inside a drag is a behaviour with no spec and a flaky test; a modifier is exact,
  discoverable and testable. Hold Alt for the width under the pointer, which is the same escape the pause gives.
- **The point is sticky and the keys are exact.** A winning hill that stays inside the point's zone leaves the point alone
  (no pixel of drift per drag), and `keyDown` never consults the hills: an arrow is a whole step, by contract.
- **The hills live in memory.** They are a session's habit; `storageKey` already carries the _layout_ across visits. The
  article's option to pass samples back as `initial` is the host's, should anyone want it.
- **`snapPoint(index)`** is on the API so a skin can mark the learned width; the starter's grip turns into the accent when
  its divider has one, which is also what its conformance test reads.
- **The point is the separator's, not a pane's.** The article's hook takes a panel id because its library is panel-shaped; here
  the separator is the widget — the role, the focus, the `aria-valuenow` — and a pane's size also moves when its _other_
  neighbour is dragged, so a per-pane habit would average two boundaries into one.
- **No live region on a stick.** A drag is pointer-only, a keyboard reader never snaps, and the separator's `aria-valuenow`
  already reads the stuck width while the pointer moves: an announcement per stick would chatter about a state the reader
  cannot be in.

Checked: `packages/headless/test/resizable-panels.browser.test.tsx` (two tests: three releases in one hill teach a width, a
drag inside the zone sticks while the pointer moves, Alt lands on the exact width, a drag past the zone follows again; and
the keys never snap, with `snap` off doing nothing), the starter's conformance (the grip's `data-snap`, the sticking drag and
the Alt bypass), `apps/ui` typecheck, and the whole headless suite against the spec walks, which run without `snap` and are
unchanged.

## Numbers out of layout: the scale a chart reads for itself (cssints-rl3n, 2026-11-15)

Agustin Capeletto's _Computing with CSS Layout_ (noscript.ing/compute, November 2026) is the other direction from
`@cssints/reactive`: not state written into the DOM, but a value derived from content with no state at all. The browser's
layout algorithms are the calculator — an `auto` column _is_ a maximum, a hugging flex row a sum, `order` a sort — and a query
container inside the column reads the answer back as a number (`round(100cqw / 1px)`), a registered `@property` turns it into
an `<integer>` where it is set, and a counter prints it.

Adopted as one starter, `apps/ui/src/registry/scale/`: a bar list whose scale is its own largest value. The values are laid
out as zero-high marks sized `value` px in one `auto` grid column, the query container beside them stretches to that column
(its content never widens it), `--scale: round(100cqw / 1px)` is read inside it, and every bar is
`calc(var(--value) / var(--scale) * 100%)` of its track. A new largest value re-scales the chart with no arithmetic in the
page, and a value's number is still the row's text.

**What the engine already holds.** `containerType`, the `auto` grid, the division inside `calc()`, `counterReset("result
var(--scale)")` and `before(content("counter(result)"))` are ordinary members and print checked CSS. The grammar was also right
to refuse two things: `width("round(100cqw / 1px)")` and `width("calc(100cqw / 1px)")` are errors that say what they are —
"`calc(100cqw / 1px)` is number, not `<length-percentage>`" — so the read has to land in a custom property, which is unchecked
by design.

**Two pieces stay raw, and the verdict is that they should.** The registration is a `scale.css` beside the component, the
same shape the hardware skin uses for its own `@property`s, and the read is a plain inline `style`:

- a user-facing `@property` member would be a **global, per-name** thing in an engine whose unit is a class — the conflict and
  de-duplication rules it needs are the theme machinery `token.set()` already owns, and a name registered by two modules
  differently is a build error nobody would see until the sheet was read;
- the read is a **dynamic** value (the browser computes it), and the documented boundary is that a dynamic custom property is
  an inline `style`, while `style()`/`token.set()` are build-time. A class cannot carry it, and it should not pretend to.

What would change that: typed `attr()` would let the value come from markup without a custom property, and `@function` would
name the read once; both are "limited availability" in the article's own table, so they are future work, not a member now.

**Verified:** `apps/ui/src/registry/scale/scale.browser.test.tsx` (3 tests in Chromium 156: `--scale` computes to 420 and the
counter to `result 420`, the four bars are 420/420, 310/420, 96/420 and 42/420 of their tracks, a fifth value of 900 moves the
scale and every share, and the numbers, the caption and the `aria-hidden` decoration are read as text), the page's conformance
suite and `bun run test:site` in Chrome, `apps/ui` typecheck, fmt and lint.

## A pointer timeline, and what a draft costs (cssints-su2g, 2026-11-15)

`pointer-timeline` (pointer-animations-1) is a timeline whose progress is where the pointer is over an element:
`pointer-timeline: <name> <axis>` on the source, `animation-timeline: <name>` on the animated element, `animation-range-center`
for the range. It had been parked on "gradient-2d proves the runtime delivery of an own-key polyfill" — `mesh-gradient()` is not
in BCD either and `@cssints/gradient-2d` ships a runtime for it, so the park was lifted.

Adopted as `pointer()` in `@cssints/reveal`, and the interesting finding is how little of the _spec_ is usable today:

- **The native half is a guess, so it is not written.** No engine has the property (Chrome 156 rejects it in `CSS.supports`),
  and the grammar has no key to warn on. A class emitting `pointer-timeline` would print CSS no browser applies _and_ every
  target would still need the script, so the member emits only `transform-origin` and the marker class, and the runtime is the
  feature. No `AHEAD_OF_CHROME` entry either: the property is one line to add the day a browser (or webref 8.x) has it.
- **`polyfills: []` is the engine's "every target".** The runtime entry `#pt-script` declares no polyfilled key, which the
  entry point documents as the plugin's own face rather than a fallback — exactly what an unshipped feature needs, and it
  needs no own-BCD-key table (`cssints-6ctt`), which was the other blocker in the bean.
- **The scrub fights its own geometry.** Scaling the element shrinks the painted box, so the pointer leaves the element exactly
  when the scrub has made it small: the first implementation moved once and then stopped (found by the browser test, not by
  reading). The runtime measures the **layout** box (`offsetWidth`/`offsetHeight`, untouched by the transform) from the fixed
  edge the origin sits on, and keeps the element it scrubbed last while the pointer is still inside that box. Leaving the
  element holds the last fraction: outside it there is no position to read.
- **The first move starts it.** No inline scale before that, so the element is drawn at its own size until the pointer arrives,
  which is honest for a picture and wrong for a bar (a host that wants a bar starts it at 0 with `scale` of its own).

**Verified:** `packages/reveal/test/reveal.mjs` (the marker's three declarations, the axis switch, the conflict message, and the
script delivered for _every_ target including `chrome 146`), `packages/reveal/test/browsers.mjs` in real Chrome (a box 200 px
wide at (100, 100): 0.25 at the quarter, 0.75 at three quarters with the pointer already outside the painted edge, 0.5 past
it, 0.995 at the layout edge, held after leaving, and a 200 px tall box read down its y axis at 0.25), `bun run typecheck`,
fmt and lint.

**Left:** the native form (a kernel change plus an `AHEAD_OF_CHROME` grammar entry when an engine ships it), a headless half
for a bar that also has to report a value (`createScrollProgress` has no pointer twin yet), and touch: `pointermove` during a
touch scroll is a different gesture, and nothing here reads `pointerdown`/`pointerup` yet.

## Modern Web Guidance: installed, scanned, and what it says about headless (cssints-oeb0, 2026-11-14)

GoogleChrome's `modern-web-guidance` is not a library: it is a 90-line skill that tells an agent to ask an offline CLI
(`npx -y modern-web-guidance@latest search|retrieve`, BM25 plus an embedding index, no network) for a curated guide on a
platform capability, with Baseline status, gotchas and fallbacks. We install the `SKILL.md` alone
(`.agents/skills/modern-web-guidance`), not the 2.3 MB of guide markdown that `npx skills add` copies and no instruction
reads: the CLI fetches what it needs, and `@latest` keeps it current. Its telemetry is off in our runs
(`DISABLE_TELEMETRY=1`); the file says so in its provenance header.

`legacy-scan` over `apps/demo`, `apps/docs`, `apps/csssky`, `apps/lab` (33 guides, 35 deterministic rules) found one
thing and it was real: the playground's file-rename input committed on `Enter` without an IME guard, so a Japanese, Chinese
or Korean composition would create the file mid-conversion. Fixed with `e.isComposing`
(`ime-safe-enter-submit`: "The composition-active check applies to any custom `keydown` handler that acts on `Enter`, not
only to multiline `<textarea>` fields"). The rest is clean.

The same corpus answers the standing headless question — what can move to the platform — and the answer is a delta on
`packages/headless/docs/apg-platform-features.md`: **two moves, not one**. (1) Host recipes and kit markup for the
patterns the summary table already labelled "native" but the kit renders as divs: `<details name>` with
`::details-content` and `interpolate-size` (Baseline newly 2025-09-16), `<dialog showModal()>` with `closedby` as
enhancement (C134 / F141, no Safari), native range and `<meter>`, and the Safari-only `switch` attribute over a styled
checkbox. (2) The overlay half on the **Popover API and invoker commands** (`install` says Baseline newly since
2025-12-12): `popover.ts` keeps its props and loses the dismiss/focus/stack path, the menu family keeps keys, typeahead
and checkable items, and `confirm`/`drawer` on `<dialog>` delete `overlay-shell`'s trap, scroll lock and overlay stack.
Polyfills are not the lever: everything there is Baseline widely or newly, and the two non-interoperable features
(`interestfor`, `switch`) are exactly where the JS state already stays. Three beans: cssints-jr2a, cssints-qyre,
cssints-dvq8.

## The popover moves into the top layer (cssints-qyre, 2026-11-15)

`createPopover` now renders its panel through the Popover API where the engine has it (`popover="auto"` +
`showPopover()`/`hidePopover()`), so the surface lives in the top layer: an ancestor's `overflow` or `transform` cannot clip
it and no z-index can put something over it. What the primitive keeps is exactly what the platform does not give a
non-modal surface: the outside press that does not take focus back, the focus into the panel and back to the trigger, and
the placement with its flip at the viewport edge.

Two platform details cost a measurement each. The top layer's containing block is the viewport, so the placement is
written in client coordinates with `position: fixed` (the fallback's page-space `absolute` would land 470 px low on a
scrolled page). And the UA's `[popover]:popover-open` rule is `inset: 0; margin: auto`: with only left/top set, the box is
over-constrained and the browser centres it — `top: 38px` rendered at 363 px in a bare page until all four sides were
given (`right/bottom: auto`, `margin: 0`). Both were caught by the kit's placement test, not by review.

The API is the same `contentProps` with two changes: `popover` is added and `hidden` is `undefined` under the API (the UA
hides a closed popover; the fallback keeps `hidden`). `date-picker.ts` composes the primitive and needed no code change;
its two browser tests and the popover's own now assert `:popover-open` instead of `hidden`. The menu family is the next
step (its panel is the host's, so it needs an attach first), then `confirm`/`drawer` on `<dialog>` (cssints-dvq8).

**Follow-up, same day:** `createDialogModal` has the native host path the recipe described: `nativeProps` (`role`, the
ARIA labels, `closedby` derived from `dismissable`/`keyboardDismissDisabled`, `onCancel`/`onClose`) and `attachDialog`,
which follows `open()` with `showModal()`, `show()` for `modal: false`, and `close()`. A controlled host that refuses the
request never shows it; Escape fires `cancel` → `close`, and the platform gives the focus back. Five browser tests on a
real `<dialog>` (`test/dialog-native.browser.test.tsx`), and the existing dialog-modal/alertdialog suites (71) are
untouched. `confirm` and `drawer` still use `overlay-shell`; their move needs the tests to become a host fixture first.

**The menu follows:** `createMenu({ overlay: "popover" })` puts the list in the same top layer, and the host's CSS anchor
positioning replaces the anchor-absolute layout (`anchor-name` on the trigger, `position-anchor` + `inset: auto` +
`top: anchor(bottom)` on the list — `inset: auto` is what beats the UA's `inset: 0; margin: auto`). The platform's light
dismiss and Escape come back as `toggle` and the primitive treats them as the same `leave()` a pointer outside asks for,
so a controlled host still refuses them. The kit decides the mode with `CSS.supports("anchor-name", "--a")` and keeps the
inline absolute list elsewhere — no polyfill dependency for the gap. The menubar's submenu levels are the same pattern
repeated and remain.

**The menubar, same pattern per level:** `createMenubar({ overlay: "popover" })` makes every menu and submenu a popover,
and the kit anchors each level to its bar item or its parent row (the submenu opens beside the row: `top: anchor(top)`,
`left: anchor(right)`). Its levels are `popover="manual"`, not `auto`: the menubar moves the focus itself between the bar,
a menu and a submenu, and the UA's close — with its focus restore to whatever was focused before — fought that dance
(scenario walks lost a row of focus and left a menu announced open). With `manual` the platform keeps the top layer only,
and the primitive keeps Escape and the host's outside press, which is the close semantics the model has.

One ordering lesson: the lists are shown and hidden in `bump`, the same function that bumps the state, not in an effect.
The kit's focus effect runs from the same change, and `focus()` on a row inside a popover that is still closed is a no-op
— measured as "the submenu is open and the focus is still on the parent row", which took a `focusin` log to see.

**And the drawer:** `createDrawer` gets the same host path as the dialog modal — `nativeProps` (`closedby` is `any`/`closerequest`
from `dismissable`, `none` for a non-modal rail) and `attachDialog`, which is `showModal()` for a modal drawer, `show()` for
a non-modal one, and `close()`. A modal drawer hands the focus, the Tab cycle, Escape, the outside press and the scroll
lock to the platform (the shell's effects return early when the element is a modal dialog); a non-modal one keeps the
shell's Escape and outside press, because a non-modal `dialog` has neither, and takes only the top layer. Five browser
tests on a real `<dialog>`; the existing drawer suite (14) is untouched. `confirm` still owns its shell: its promise and
view shape are the host's, and changing it is a different design.

**And the confirm:** `createConfirm` passes the dialog modal's `nativeProps`/`attachDialog` through, so a host renders
`<dialog role="alertdialog">` and gets the platform's modal layer, focus containment and return, Escape, light dismiss and
scroll lock. The primitive keeps what is its own: the promise, the Cancel-first focus (the least destructive answer), the
request/answer split and the invoker focus on settle — and the shell's lock, stack and keydown return early when the
element is a native dialog. A platform close (`close()`, Escape, a light dismiss) is `false` through the dialog's
`onClose`, the same path a Cancel click takes. Five browser tests on a real `<dialog>`; the existing confirm suite (20) is
untouched. That closes the assessment's last primitive; the kit's dialog and drawer items rendering `<dialog>` is a
separate, visual step (their motion machine is the JS half).

**And the drawer, on `<dialog>`:** a plain drawer is the platform's too — `showModal()` (modal) or `show()` (non-modal),
`::backdrop` for the wash, and the side classes place it because the top layer's containing block is the viewport. Three
things the platform does not give, found by its tests: the UA dialog's `padding: 1em; border: solid; box-sizing: content-box`
made a 100 % sheet 1318 px in a 1280 px viewport (border-box and a zeroed box), the UA's `top: 0` anchored a bottom sheet at
the top rather than the bottom (`top: auto` in the bottom variant), and `showModal()`'s focus step runs before the panel is
laid out, falling back to the body — the primitive focuses after the flush and the kit marks the close control `autofocus`.
The APG Tab wrap is the fourth: a native modal makes the rest inert but lets Tab leave to the browser's chrome, so the
primitive keeps one capture listener for the wrap (the overlay claim exists for that check alone) while Escape, the stack
and the lock stay the platform's. Motion: a keyframe enters (cssints has no `@starting-style` at-rule), and
`transition-behavior: allow-discrete` on `transform, display, overlay` lets the closed state's transform play the exit.
The drawer's suite (35) and the dialog's (18) pass; the animated drawers keep the machine's tracks.

## xyflow, and the three things it has that we did not (cssints-7hbv, 2026-11-17)

`xyflow/xyflow` is React Flow, Svelte Flow and Vue Flow: node-based UI libraries over one shared core, `@xyflow/system`
(nodes and edges as state, a pan/zoom viewport with `fitView`, drag with a threshold, multi-select, grid snap and auto-pan,
connection handles with `isValidConnection` and a snapping radius, edge routing in four shapes, a minimap, and keyboard
a11y: Tab through nodes and edges, Enter/Space to select, Escape, arrows to move, Shift faster, auto-pan to a focused node,
an assertive live region).

Read against this repo, most of it was already here: `createCanvas` (pan/zoom, drag, marquee, snap, keyboard move, focus
auto-pan, live region, a Quint model), `createDiagramFocus` (one roving tab stop, geometric arrows, an edge cursor), the
board's outline view, `createPanZoom`. Two of ours are _stronger_: a diagram has **one** Tab stop where every React Flow node
is its own, and a canvas keeps a culled node's shell and tab stop.

The delta, taken:

- **Four routing shapes** — `shapeBetween(shape, from, to)` in `apps/ui/src/registry/route.ts`: `straight`, `step`,
  `smoothstep` (a step with rounded corners), `bezier`. All four start and end on the border midpoints that face each other,
  so the shapes are one function of one `facing()` and not four derivations; each returns a `d`, its arrow and its label. The
  diagram takes one as `edge`, and its old `<line>` became a `<path>` (one element for all four).
- **Crossings** — `crossingsOf(routes)` is the standard parametric segment test, once per pair of segments and once per pair
  of edges, over the same polyline the `d` is drawn from (`PathRoute.points`; a cubic is sampled at 1/24 of its length). The
  ends are skipped, so two edges that share a node are not a crossing, and collinear segments overlap rather than cross. The
  diagram draws the **later** edge with a stroke of the canvas colour under its line: a break, which is the oldest convention
  a diagram has for "these two lines do not meet" — no dot, no arc, and nothing painted over the nodes.
- **Making an edge by keyboard** — `createDiagramFocus`: `c` starts a link from the active node, the arrows pick the target
  (the tab stop _is_ the target, so the region says "Link Payment to Pending. Enter to connect, Escape to cancel"), Enter
  fires `onConnect`, Escape forgets it, `canConnect` refuses a pair and leaves it pending so another target can be chosen.
  `startConnect` / `connectTo` / `connectFrom` are the same pending state for a host's pointer drag (a threshold of 6 px, so a
  click is still a click), and the starter draws the pending line dashed. **This is the one thing the mature libraries leave
  out**: React Flow announces and moves nodes by keyboard and makes every connection with a pointer.
- **A minimap and a drag's auto-pan** — a starter (`apps/ui/src/registry/canvas/`), not a primitive change: the minimap is
  `screenToWorld` on the frame's corners and `animateTo({ kind: "centre" })` on a click, and auto-pan is `panBy` in a frame
  loop while a drag's pointer is inside a 48 px margin — `12 px` per frame, scaled by how deep in the margin it is. The loop
  is what makes a _held_ pointer keep pulling, and it is the primitive's own `derive` that makes it work: `panBy` re-derives
  the drag against the new camera, so the card stays under the pointer while the world slides beneath it. Both are _policies
  over the camera_, so the canvas's Quint model does not move for either; the frame uses the primitive's `touch-action`,
  `overflow: clip` and live region as they are, and a release, a cancel or a lost capture stops the loop. The mode is read by
  the frame rather than at the move, because the primitive's writes land on the microtask flush and the very move that starts
  a drag still reads the mode from before it.

Rejected, with reasons: the library itself (a node model and a rendering model over components that are attributes, plus a
weaker a11y story than ours); orthogonal routing that _avoids_ nodes (A\*/ELK is a layout problem, and a break is what a
diagram reads); a handle per port, `isValidConnection` and a connection radius (a graph here is nodes joined by a line, and a
host that needs ports owns them); and `autoPan` as a member (four lines of `panBy` in a frame loop is a policy a skin can
have, and the primitive has no opinion about margins or speeds).

**Verified:** `packages/headless/test/diagram.browser.test.tsx` (26 tests: the six of making an edge, the refusal, the pointer
half, `e` ignored while linking, a source that goes away), `apps/ui/src/registry/diagram/diagram.browser.test.tsx` (16: the
four shapes' `d`, the crossing's break on the later edge only, `c` + arrows + Enter adding an edge, a drag adding one, a click
still activating, a release on nothing dropping the link), `apps/ui/src/registry/canvas/canvas.browser.test.tsx` (4: the
frame's own style, culling that keeps the shell, the minimap's boxes and view rect, a click recentring the camera, a drag at
the edge panning and one in the middle not), typecheck, fmt and lint.

**Modifiers, and what a11y changes about the paper's mechanics:** MuTable's four moves (persistent stack, lock, join,
brush) are one data model — a unit spans columns, holds ordered `parts` with their coverage by position, and one encoding
has one owner, the topmost covering unit. Three of the paper's interactions are pointer gestures with no keyboard
equivalent, so each became a menu item and a key: the brush is the span's checkbox per column, the lock is a radio, the
drag is `Alt`+arrow (plus a move in the unit's menu), and join-with-above replaced multi-select — a joined unit is the
stack's neighbour, so nothing has to be selected, and the rail keeps one tab stop. The announcement is diffed from the
committed stack, not fired by the request: a controlled host that refuses a change must not be described as having made
it (`createControllable`'s split, the same discipline as `createTable`'s sort). The lock stays a descriptor, for the same
reason: what "inherited" means is the host's computation. And the paper's encodings are exactly where a11y usually
breaks — a number that became a bar keeps its number in the tree; `mark` is a smaller rendering, not `aria-hidden`.
Skipped: a Quint spec (pure dataflow, no interleavings — `test/modifiers.test.ts` is the oracle) and the kit's visuals.

**The modifiers, in the kit:** the starter draws exactly what the stack owns — a tint at the bars' strength (22 % of the
highlight, not a solid, so a number sitting on the wash still reads), a bar under the number, and the row order for `Sort`;
aggregation, the paper's other half, is skipped because a table of nine rows does not need it. The unit opens an **inline
panel**, not a menu: checkboxes for the span, radios for the input column, buttons for join/split/move/remove. That made the
primitive drop `aria-haspopup="menu"` from `itemProps` — what activation opens is the host's, and a disclosure that claims to
be a menu is a promise it cannot keep. The add buttons are a plain group; the panel's title is the same sentence as the
unit's `aria-label`, so a screen reader that moved into the panel still knows which unit it is in. Seven browser checks: the
table before the rail touches it, the tint and its transparency at zero share, the bar as decoration, the order, the panel's
span/lock, join/split/move/remove, and `Alt`+arrow with the focus and the panel following the moved unit.

**Vite+ 1.5.0 → 1.7.0, and the lint backend that came with it (2026-11-18):** Oxlint's type-aware pass now runs on `tsrs`
(the Rust port of TypeScript the `effect-tsrs` typecheck already used) instead of `oxlint-tsgolint`, and the numbers are not
subtle: `bun run lint` **116 s → 17 s** on the same 1184 files and the same 200 rules with identical diagnostics (the same two
in `confirm-native`), `bun run typecheck` **292 s → 108 s** of wall (user+sys 231 s → 170 s), `bun run build:packages` 89 s →
37 s (32/32), and oxfmt 0.79 asked for no reformatting anywhere (the same six files were already drifting on master). The
core package also lost its own versioning: `@voidzero-dev/vite-plus-core` 1.5.0 → **8.3.8000** follows Vite's majors, which
brought out two manifests that named `vite` by hand — `packages/cssints`'s devDependency `^1.4.0` (→ `catalog:`, like every
other package) and `packages/mcp`'s published dependency (→ `^8.3.0`, since a `catalog:` range cannot be published). The
first symptom was `vp run --filter "./packages/*" build` refusing mcp's stale nested core (`Expected
@voidzero-dev/vite-plus-core@8.3.8000, but found 1.5.0`). **Checked:** four app builds (ui, docs, csssky, demo),
`release:check` green, and the suites green — the parallel `bun run test` did fail, but only on the documented load-flakes:
two Quint explorations at their 300 s timeout, four browser differential walks, and css-grammar's tsc killed with 137 (OOM);
each passes alone (apg-specs 43, headless 86, css-grammar 33 s).

**Structure, not just the cascade (from React Anatomy):** the devtools prompt and panel name the class that won each
property; React Anatomy (a DevTools panel over React's privates) answers the other question — _what is this region built
of_. For us the vocabulary already exists: `data-part` on every kit part. So `structureOf(el)` (packages/devtools/core/prompt)
walks the subtree, counts repeats (`landing-card ×3`), walks through unlabelled wrappers so their parts keep their level, and
caps at four levels / 24 lines with "the rest is cut"; the prompt gets a `Structure of <main#t>` block and the panel a
`Structure` section. Skipped: the 3D explosion, `auto depth` and reading private internals — none of them says anything the
DOM and the cascade do not, and a component is not a runtime object in Solid the way it is in React.

## A2UI 1.0: the catalog we already had, and the screen it was missing (2026-11-19)

Google's A2UI 1.0 (open protocol for generative UI, stable Nov 2026) is the clearest statement yet of the "the agent
describes, the app draws" model: four messages (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`) on
any ordered transport; a **catalog** per app, JSON Schema, of the components and functions an agent may reference; a data
model a component binds to by reference, so values the model never sees can fill a form; typed function calls back into the
renderer; no theme in the payload — the app's own tokens decide how it looks. Renderers for React, Angular, Lit, Flutter,
SwiftUI and Jetpack Compose, agent SDKs for Python, TypeScript and Dart, and MCP Apps hosting.

Read against this repo, the _catalog_ half was already here in another form: 66 starters with a one-line description each
(`public/r/*.json`, `llms.txt`), CSF stories with Storybook's ids, their args and the controls they declare
(`@cssints/stories`), and the site drawing any story from a hash. The MCP server (`compile`, `check_declaration`,
`search_docs`) is the writing half. What was missing is the one thing A2UI puts at the centre: **the catalog as data** — an
agent could read prose, not a machine list of what it may name and what args each component takes.

Taken, as a page and a file (no protocol):

- **`/catalog.json`** (`apps/ui/scripts/catalog.ts`, run by `bun run build`): every item, its story ids, each story's own
  JSON args, and the args each story declares (its args plus its `argTypes`). A function arg is declared by name and kept
  out of the data. `#catalog` shows the same JSON, and `llms.txt` now states the contract and points at the file.
- **A screen** (`apps/ui/src/docs/surface.ts`, `screen-page.tsx`): `#screen={"blocks":[{"starter":"bars","args":{…}}]}` — a
  list of blocks drawn by the catalog's own stories, each block a starter, one of its stories and the args it is drawn with.
  **Closed by construction**: an unknown starter, a story its starter does not ship, or an arg the story does not declare is
  refused _whole_, with the reasons on the page and the names that would have worked ("`bars` does not declare `colour`:
  `label`, `values`, `format`, `max`"). Nothing is guessed, so a typo cannot become a silently missing prop.
- The rules are plain data (`parseScreen`, `checkScreen`, `catalogOf`, `routeOf`), tested without a browser.

Not taken, with reasons:

- **The wire protocol.** Streaming, `updateDataModel` binding, actions and function calls exist to let _a hosted agent_ drive
  _someone else's_ app. Our agent writes `.tsx` with the engine's members, and the plugin compiles it: grammar, tokens,
  contrast and layers are checked at build time, which is a stronger guarantee than a schema-validated component tree, and
  it needs no renderer SDK. A2UI's payload cannot express a `cn()` that the grammar refused.
- **JSON Schema from the TS props.** That is what would make the catalog complete, and it is a project (unions, render
  props, generics, JSX children). The catalog says what it honestly knows — story, args, declared names — and points at the
  item's `tsx` and the MCP server for types.
- **Streaming and partial surfaces.** One document, one screen; a screen that changes is a new hash.

**Verified:** `apps/ui/src/docs/surface.browser.test.ts` (8: the catalog from a registry and two stories, the parser's five
refusals, the three catalog checks with the names they offer, the three kinds of hash), `apps/ui/test/site.mjs` in Chrome (a
two-block screen draws `stat` and `bars` and its own `label` reaches the story, a `colour` arg and an unknown starter are
refused with the reason and draw nothing, `#catalog` equals `/catalog.json`, 65 items with `bars`' `max`), `bun run
typecheck`, fmt and lint.

## UI SDK's sink, and the same library written the other way round (2026-11-20)

Vercel Labs' **UI SDK** (`ui-sdk.dev`, `vercel-labs/ui`, beta) is the closest thing to this repository's thesis that exists
outside it: "a TypeScript library of UI behaviors, the layers that make up a component library" — keyboard navigation,
focus, selection, popups, drag and drop, and the ARIA those need — with adapters for React, Vue, Svelte, **Solid** and Web
Components, and `@ui-sdk/react` shipping Select, Dialog and Tabs built on them, markup and styles the app's. Their `/sink`
is one page of ~150 live demos, each with a one-line caption of the interaction ("Drag the edge, or press Enter on it —
Fold the sidebar", "Wire the flow. Pan, zoom, move nodes, connect ports", "Ten thousand tracks. Only the rows in view
render", "Will it pass AA? Any CSS color in, a WCAG ratio out").

The overlap is near-total and independent: the same primitives (virtual lists, resizable panels, drag with springs,
`daysBetween`/`monthGrid`, `parseColor`/`contrastRatio`, roving focus, `spatialMove`) and the same discipline (behaviours,
not opinions; ARIA from the state). The halves differ, and the sink is where it shows:

- **They went wide, we went deep.** Five framework adapters against one (Solid, the app's own). In exchange, a component
  here is a `cn()` whose every declaration the engine compiles and checks — grammar, tokens, contrast, layers — and whose
  protocols are modelled in Quint (`@cssints/apg-specs`) and replayed in Chromium. A behaviour library cannot check the
  styles its consumers write; it does not own them. That trade is the whole argument of this repository, and it is the
  reason not to take the adapters: the CSS engine is one per framework, and a second rendering model under components that
  are attributes is what `cssints` exists to avoid.
- **They have a sink, we had a catalogue.** The site was one page per starter (with its stories, controls, code and
  conformance record) and a rail; there was no single page showing everything. Taken: `#sink` — every starter in the
  registry's order, its first story drawn live, a caption from the catalogue and a link into the item's own page. 66
  stories on one page, `content-visibility: auto` per block so an off-screen demo is neither laid out nor painted, and the
  page is driven by the same `items` + `stories` the catalogue and a screen already read, so an item that arrives is on it.
- **Their sink demos are agent-drivable; ours are human-drivable.** One block reads "Let the agent fill it. A scripted
  agent reads the form with `snapshot()`, then fills it with `act()`" — an API over the behaviours' own state, so a test or
  an agent drives what a person drives. Ours is close in shape (a primitive is plain state plus attribute objects) and has
  no such entry point: `@cssints/mcp` inspects and compiles, and the browser tools read a running page; nothing _acts_ on a
  widget's state. Recorded as the one idea to take later (a `snapshot()`/`act()` over a headless primitive, which would
  also make the kit's demos testable without a browser), not taken now: the sink is the page that would make it visible,
  and it landed first.

**Verified:** `apps/ui/src/docs/surface.browser.test.ts` (`#sink` is a route like the other three), `apps/ui/test/site.mjs`
in Chrome (the sink draws as many live stories as `/catalog.json` has items, `button`'s block has a real `button` and links
to `#button`, and the page raises no error), `bun run typecheck`, fmt.

## A controlled prop is a memo, not a signal written by an effect (2026-11-20)

Solid's dev build flagged `createRadioGroup.host` in the site: an effect whose compute is `readHost` writes it into a signal,
and nothing else writes that signal — derived state kept one flush late (`EFFECT_RELAY_TEAR`). The shape was deliberate:
the host's `value` is a JSX prop, and in Solid 2 reading a prop creates a computation, which is refused inside an effect
callback or a ref — and this state is read from both (the group's `attach`, and a probe during a flush). Snapshotting it in
a signal moved the read into an effect's compute and made every other read a plain signal read… at the cost of the tear.

The fix is what the diagnostic asks for: `createMemo` **is** that computation. The prop is read once per change in the
memo's own compute (the one place a computation may start) and every other read is a derived read that lands in the same
flush. `createMenu` had the same shape for `open` and gets the same change; both are one line and the memo replaces the
signal, so nothing else moves.

**Checked red then green:** `apps/ui/test/site.mjs` now fails on a console `EFFECT_RELAY_TEAR` (it is a warning, so the page
still works and only a listener sees it) — with the signal put back it fails on `createRadioGroup.host`, with the memo it
reports none. `test:site` is a step of the `ui` workflow now, because the dev-build diagnosis only exists in a dev server in
a browser, and the sink page is where it surfaced. The case is not: a unit test that reads the checked radio after one
`flush()` passes either way (DOM updates run after effects), so the flush-internal tear has no honest unit oracle — the
diagnostic is the oracle.

**Left:** `createRadioGroup.flavor` is still read untracked in `attach` (a ref) — `STRICT_READ_UNTRACKED`, a warning, and
a decision made at mount in every skin today; if a host ever flips the flavor at runtime it will not follow. The four other
warnings the sink page prints (`createTreeview.hasFocus`, `createTreegrid.inGrid`, `createFeed.phase`/`.active`,
`createListbox.focused`, `placed`) are the same class and are not touched here.

**The flake pass, measured and ratcheted (landmines, 2026-11-20):** `@interfere/landmines` sees 12 things in this repo and
would see none of the 125 sleeps we actually have — they hide behind a `settle()` helper, and a rule that reports call sites
cannot follow the call. So `tools/flakes.oxlintrc.jsonc` runs landmines' three testing rules **and** our own
`flakes/no-test-sleep`, which names the call wherever it is and keeps an exact per-file allowlist; a file that improves
reports itself as stale. The first paydown took `packages/headless` from 94 `setTimeout`s in 86 files to 73 in 65: a
microtask where the wait was Solid's delegated event (20 files, green), a `requestAnimationFrame` where it was a scroll
(`scrollspy`) or the platform's own `close` (`dialog-native`, `drawer-native`) — those three failed with a microtask, which
is the finding: a frame is the signal there, not a turn. Kept on the allowlist, because the delay _is_ the subject: a real
200 ms carousel interval, a 300 ms tooltip grace, a velocity window, the page-side task boundaries in the vitals test, and
the five 300 s exploration timeouts.

**The second flake pass, and a timeout that should not move:** `apps/ui` and the remaining `headless` files went the same way
as the first batch — a microtask for Solid's delegated event (20 files), a frame for an animation or a scroll (`drawer`,
`timeline`, `canvas`), and the rule stopped reporting a zero delay at all, because a task boundary is the browser's own turn
and not a race with the clock. Repo total: **94 `setTimeout`s in 86 files → 17 in 14**, every survivor a delay that is the
subject (toast timeouts, the carousel's 200 ms interval, the tooltip's 300 ms grace, the drawer's velocity window, the
vitals test's page-side tasks). **The testTimeout did not come down.** It was tried at 20 s on `apps/ui` and `headless`, and
six differential walks failed under load — the walks are bounded by model work, not by a deadline, so the 60 s is a
safety net for a busy machine rather than a mask over a race. Reverted, with the reason in this line. `bun run lint:flakes`
is 0/0 on 1984 files in ~1 s and both suites are green (headless 81 files / 1499 tests, `apps/ui` 69 / 1020).

## A select should tell you something: the platform's select, not ours (2026-11-20)

Ahmad Alfy's piece (_A select should tell you something_, 27 Oct 2026) is about `appearance: base-select`: once the popup is
part of the page, an option can hold what a person decides with — a preview, a time, a price, a job title, a badge — and the
control is still the browser's, so the keys, type-to-jump, the form value, `required` and the role stay the platform's. The
"before/after" pairs make the argument better than any component demo: a font list where the option is set in its own face, a
time-zone list that shows the time instead of an offset, delivery rows whose arrival and price line up in columns, two
colleagues with one name told apart by title and department, and the rows that need approval saying so before the value moves.

Read against the kit, the article names two gaps, both of them the engine's rather than a component's:

- **The grammar refused the value.** `css.appearance("base-select")` was an error — `expected none | auto | <compat-auto> |
  <compat-special>` — because mdn-data 2.27.1 still lists `<compat-auto>` without it, while BCD 8.1.3 has
  `css.properties.appearance.base-select` (Chrome 135, Safari 27, Firefox 149). Fixed where the other shipped-but-stale
  keywords are fixed (`scripts/extract.mjs`): an `EXTRA` type patch that appends `base-select` to mdn-data's own
  `<compat-auto>`, in every mode, so both twins accept it and the support warning comes from BCD. `display: grid-lanes` is
  the precedent, and `bun run extract` regenerates `mdn.ts` and `keywords.ts` (one line each).
- **`::picker(select)` had no wrapper.** The generated pseudo-elements are the argument-less ones, and a functional element
  was not expressible at all. `css.picker(styles)` is now the wrapper, printing `.k::picker(select)` in the element layer; it
  takes no argument because `select` is the only one, and it joins the subject like every other element wrapper.

And one starter, `picker`: a native `<select>` with a `button > selectedcontent` mirror, options on a grid
(`--picker-columns`), a badge for the rows that need one, and an inline `style` per option for the typeface case. It is gated
twice — `@supports (appearance: base-select)` **and** `@media (hover: hover) and (pointer: fine)` — because on a touch device
the operating system's picker is the better control, which is the article's own advice; a browser that fails either gate gets
the ordinary select. The separator spans are the other half of that: hidden in the rich layout, they make the plain option
read as a sentence ("Express, Tomorrow, $8.50"), which is also what a screen reader hears.

It landed a release late, and that is the finding worth keeping: a starter's files are copied into a project that installs
the _published_ packages, so a starter may only use published API, and `css.picker()` / `appearance: base-select` were in the
engine commits before they were on npm. The starter smoke caught it exactly — the copied `picker.browser.test.tsx` failed to
import, `css.appearance("base-select")` an error against the published grammar — so the item was reverted the same day and
came back with 0.47.0, the release that published the pair.

**A bug the starter found:** a `value` bound on `<select>` while its options are still being appended leaves the control at
`selectedIndex -1` (Chrome resets the property), so a controlled value has to be written after the children exist — an
effect with the element from a ref, not a JSX prop. The `selectedcontent` mirror then follows within two frames, which is
also what the browser test waits for.

**Verified:** `apps/ui/src/registry/picker/picker.browser.test.tsx` (5 in Chromium 156: the labelled control with the
browser's button and mirror, every option readable as a sentence, `appearance` computing to `base-select` and the option's
three-column grid, the value a change reports plus the mirror in the closed control, and a controlled value), the engine's
sheet through `node test/run.mjs` (`.k::picker(select){…}`, and the support warning for Firefox 154 and old Chrome), the
site test (the picker is a catalog item and a sink block), typecheck, fmt, and the registry/catalog regenerated (68 items).

## A script's vocabulary over a primitive: `snapshot()` and `act()` (cssints-vjna, 2026-11-20)

From UI SDK's sink: one of its demos reads "a scripted agent reads the form with `snapshot()`, then fills it with `act()`" —
an API over the behaviour's own state, so a test or an agent drives what a person drives. Our primitives are close in shape
(plain state plus attribute objects), and had no such entry point: a script had to dispatch a keydown or a pointer event and
read attributes back.

Taken on `createRadioGroup`, as the first primitive (the pattern is small, it has a Quint model, and its state is exactly what
ARIA already says):

- `snapshot()` returns JSON — `{ checked, focused, count, disabled, flavor, orientation }`, indices because an index is the
  identity ARIA carries — so it cannot say anything a reader would not hear.
- `act(intent)` takes `next` / `previous` / `first` / `last` (focus moves and checks what it lands on, the pattern's
  selection-follows-focus), `focus` (focus alone) and `check` (a request against an index), and routes each through the same
  functions the keys and the pointer use: the request/commit split, `onValueChange` / `onFocus`, and the ARIA all follow.

Two things fell out of writing the test. First, `act` must be read after a flush — Solid 2 applies a write on the microtask —
so the API is `act()` then `snapshot()`, never a value returned from act. Second, an intent that lands nowhere has to be
refused by the range as well as by the disabled set: `stepIndex` returns its `from` when every radio is disabled, and
`previous` from "nothing focused" starts at `count()`, so the empty group moved focus to index 4 — a state no ARIA attribute
could describe. The empty-group test is what caught it.

`createListbox` followed with the same pair, and it drew the line the radio did not: a radio group moves by _state_ (the host
puts DOM focus where the state says), so its `act` never touches the DOM; a listbox's whole model is "the option's `focus` is
the move", so `act({ type: "next" })` focuses the next enabled option's element and the state follows the `focusin`, exactly
as the platform's arrow does — which means the host must have rendered the option, and a headless act with no elements is a
no-op rather than a state the platform would not have. Its intents are the moves (`next` / `previous` / `first` / `last`, no
wrap), the library's `activate` (Space) and `type` (type-ahead), and the pointer's `click`; `snapshot()` is the selection, the
active option, focus, the count, the disabled options and the selection mode (`aria-multiselectable`). Writing it also turned up the same relay the
radio fix removed: `hostActive` and `hostValue` were signals written by effects, and both are memos now.

The vocabulary is per pattern and deliberately not a generic `{ type: string }`: a listbox's intents are not a radio group's,
and the keymap is the source.

**A `Driver` over `act`/`snapshot` was weighed and dropped.** The idea was to replay a ported scenario against the primitive
with no DOM. The corpus says no: across the three radio scenario files (56 scenarios) the steps are Tab 20 times and an arrow
45 (`ArrowDown` 20, `ArrowRight` 11, `ArrowUp` 8, `ArrowLeft` 6), against Space 5 and Enter 1 — Tab and the arrows are the
_platform's_ half (focusgroup), which a headless driver would have to re-implement to have anything to replay, and a driver
that re-implements the thing under test is testing itself. What a driver could replay is the library's own keys and the
pointer, which `act` already is, in the browser, over the real DOM.

The same look says how far the pair should spread: most primitives already publish their vocabulary as methods (`createTabs`
has `select`, `setSelected`, `focusTab`; a checkbox group has `toggle`), so a JSON `act` adds little there. It earns its
place where the intents are a small set with a _shape_ the methods do not name — an index plus disabled plus a controlled
value (radio), a selection plus an active option plus type-ahead (listbox).

**Verified:** `packages/headless/test/radio.act.browser.test.tsx` (5 in Chromium: the snapshot and its JSON round-trip, the
four moves with their checks and callbacks, focus-without-check plus the two refusals, a controlled host that answers late,
and an all-disabled group that stays still) and `listbox.act.browser.test.tsx` (5: the snapshot, the four moves with DOM
focus, Space activating the active option, a click in both selection modes, and type-ahead plus the disabled refusals),
typecheck, lint, fmt.

**The comment audit (2026-11-20):** 6846 prose `//` lines in 933 files across `packages/*` and `apps/*`, classified by
`.agents/skills/delete-comment/classify.mjs` (a `//` block joined into one comment, generated files and tests excluded):
**2 tautologies, 0 stale, 0 excuses, everything else a decision record** — 3 % of the sources. The two went ("Info section"
above `infoSection`, "Monaco's own worker" above the import that says it), and the one excuse-shaped comment turned out to be
a `ponytail:` marker already naming its own ceiling (`windowsplitter`'s controlled `collapsed`), so it became a bean rather
than a deletion. **6846 - 2 lines is the whole yield**: the premise of the exercise — that comments mostly restate the code —
does not hold here, and deleting them all would take 6846 prose lines plus ~10 400 TSDoc lines (the published API's contract)
out of 226 512. The reusable part is the ratchet: `bun run lint:comments` holds a per-package budget that only goes down, so
the number cannot creep back, and `/delete-comment` is the pass that lowers it. The next tranche, measured but not taken:
586 blocks / 1761 lines whose six-word shingle already appears in this file — a second copy of an ADR, but usually the only
sentence a reader of that function sees.

**Forced colours, verified for the first time (ReliCSS Code Scrolls, 2026-11-20):** Stu Robson's bookmarklets are a set of
front-end archaeology tools; four of the five have a superset in `@cssints/devtools`, and the fifth — a _simulation_ of forced
colours — is exactly the tool not to copy, because the mode cannot be faked (`@media (forced-colors: active)` will not match,
`forced-color-adjust` is ignored). It pointed at a real hole instead: `forcedColorsTheme` was defined and applied since the
kit existed and **no test ever ran in the mode**. `apps/ui/test/forced-colors.mjs` (playwright-core, `emulateMedia({
forcedColors: "active" })`) now does, on a button, a tabs strip and a field, and it holds the properties that survive a
mode where every colour is one of four system colours: the button and the input keep a `solid` border (a `box-shadow` frame
would be gone), and the selected tab keeps a **thicker** underline than its siblings (3px vs 2px — the colour is forced, the
width is not). The kit passed without a fix, by construction rather than by luck: the components frame with `border`, never a
shadow, and the tab state is a width. The guard is the deliverable — one redesign that moves a boundary to a shadow fails
here and nowhere else.

## Declarative dragging, built twice: a dependency not taken, one idea borrowed (cssints-2cxd, 2026-11-22)

Horowitz, Blinn and Heer's _Declarative Dragging_ (UIST 2026 best paper; the library is `dragology@0.2.0`, MIT, and
`declarative-dragging.github.io`) inverts drag and drop: the author declares which future model states dragging an element
should reach, and the engine renders them speculatively, reads where the dragged element lands in each, and synthesises the
feedback, the snapping and the animation.

**The experiment was the reorderable list**, because both sides already ship one: Dragology's `examples/consumer` has a list
whose rows declare `d.closest(items.map((_, j) => ({ items: moveItem(items, i, j) }))).withFloating()`, and the kit's
`reorder` starter is the same interaction with the APG keyboard path. A probe app with that list (React 19 + dragology,
built by Vite) weighs **357 kB, 117 kB gzipped**, for 24 lines of authoring; the kit's side is 345 lines of component and
skin over `createRearrangeableListbox`, but it is DOM buttons with `aria-posinset`, `aria-setsize`,
`aria-activedescendant`, Alt+↑ / Alt+↓, a polite status line, four browser tests and the engine's checked CSS — and none of
React, SVG view trees, immer, five d3 packages and lodash.

**Not taken: the dependency.** Its `Draggable` returns a React SVG element and its `SetState` is React's: taking it would
put a second rendering model (SVG view trees) under components that are DOM attributes, add React to a Solid kit, and leave
the keyboard and ARIA paths — the part this repository owns — to be rebuilt by hand on elements that are not focusable
buttons.

**Borrowed: the animation, which was the one thing it gave that we lacked.** The kit's reorder _jumped_ to the new order;
Dragology interpolates. `apps/ui/src/registry/flip.ts` is that idea in 40 lines with no dependency: capture each row's box
before the move, and after the DOM update play the delta as a `translate()` animation through the Web Animations API — only
`transform`, so the move stays off the main thread, and `prefers-reduced-motion` skips it. Two details the experiment
taught: Solid's user effects run _before_ the DOM patch, so the measurement and the play have to happen in a microtask after
the flush (the first version measured the old positions and animated nothing), and a pointer drag that steps through rows
must measure once per gesture so the whole move is one animation. The row assertion reads `getAnimations()`, so the test
fails if the animation stops starting.

The rest of the paper's idea is already data here, which is why the engine would be the only thing bought: `createCanvas`
takes `snapCandidates` (the reachable positions of a drag, declared) and exposes a `landing` preview, `createDropzone` its
targets, and the board its columns. What a _pile_ — the demo gallery's card piles, free placement rather than a value — would
want beyond that is exactly this animation, which the kit now has.

**Verified:** `apps/ui/src/registry/reorder/reorder.browser.test.tsx` (4 in Chromium: the listbox contract, a pointer drag
onto another row, Alt+Arrow with the announcement and the focus kept — now also asserting a row animates — and Home / End),
and the probe app's Vite build for the Dragology side (357 kB / 117 kB gzip, `dragology@0.2.0`, React 19).

## Solid Bits: 217 animated components, and the one idea the kit takes (2026-11-22)

David Haz's [Solid Bits](https://solid-bits.dev) is the official Solid port of React Bits: 217 free animated components
and backgrounds in Solid 2.0, each one TSX file with a plain CSS file beside it when it needs one, delivered by `jsrepo`
through its shadcn output (`public/r/*.json`, the same `registry-item.json` schema `apps/ui` emits). The catalogue site is
a real product — live demos with controls, favourites, search, an AI-export menu and an MCP server — and the repository
was three days old when this was written, which is what a port looks like.

**The catalogue and the kit do not overlap, and that is the verdict on copying.** Their 217 items are motion and
background candy (33 text animations, 38 cursor/hover effects, WebGL and canvas backgrounds; the site's own dependencies
are three, gsap, ogl, matter-js and motion), while the kit's 69 are APG-shaped widgets with a contract, a headless
primitive and a browser test. Their licence is MIT **plus Commons Clause**: the components may be used in an application,
but not sold, sublicensed or redistributed "alone, in a bundle, template, or as a ported version" — so no starter here
can be a port of one, and none is.

**The one idea worth taking is the pointer-follow highlight**, the genre's reusable primitive. Their `GlareHover` is 11.4 kB
of TSX plus CSS: four modes (`hover`, `follow`, `loop`, `click`), a 33-stop `color-mix()` gradient computed in JavaScript,
`smootherstep` bump profiles, a sweep engine and a masked rim glint. The kit had nothing of the kind, and `spotlight` (item 69) is the idea in the engine's own terms: one `pointermove` writes `--spot-x` / `--spot-y` as percentages on the card, a
`radialGradient` over `colorMix(theme highlight)` reads them with fallbacks, the light is a `z-index: -1` child of an
isolated card (over the surface, under the content, no wrapper), it fades in on `hover` or on `:focus-within`, and the
transition exists only under `prefers-reduced-motion: no-preference`. No runtime style object, no per-pixel class, no
animation loop — the only script is the two properties.

**What the cssints form adds** is that the gradient is still made of the theme's token, so `data-mode="dark"` moves the
light with the card, and the vendor-prefix story is the engine's: their CSS hand-writes `-webkit-mask-composite: xor`, while
`maskComposite("exclude")` here becomes `-webkit-mask-composite: xor` under LightningCSS for a Safari target (checked with
`lightningcss.transform`). Their registry model is ours (`jsrepo` is a different generator for the same JSON); the one
product idea we do not have is theirs: an agent-facing install path for the catalogue, where `@cssints/mcp` can list the
plugin packages and check a declaration but cannot add a starter. That is bean'd separately, not built here.

**Verified:** `apps/ui/src/registry/spotlight/spotlight.browser.test.tsx` (3 in Chromium: the light is decoration under the
content and a link keeps its click, the pointer lands as percentages and the gradient follows, focus inside and hover each
fade it in), plus the site's own run on the new item (`apps/ui` 71 files / 1030 tests, `test:site`, the registry and
catalogue regenerated to 69 items).
=======

**Prohibited, and the physical/logical non-decision (css-reasoning-engine, 2026-11-22):** Sensiblemnd's "CSS Skills" is three
agent roles (engineer, reviewer, refactor) over one shared rules base plus a zero-dependency linter — the prose version of what
`css-grammar`, `check.support`, `groups`, the `@cssints/mcp` tools and the devtools cascade already do executably. The one
thing it has that we did not is a **shared "never generate" list addressed to the agent**, so `docs/prohibited.md` now says
what holds each line: the compiler (an unknown value, an unlayered rule, `!important` — cssints has no member for it), a gate
(prose comments on added lines, `setTimeout` in tests, the comment budget, the forced-colours test), or a reviewer (a literal
where a token exists, colour as the only channel for state, `z-index` as a magic number). The physical/logical question was
decided rather than ratcheted: **233 physical calls against 53 logical**, and ~160 of the 233 are `width`/`height` (graphical
sizing, not direction), the dominant `borderBottom` is the tabs' rule and must stay on the visual bottom, and
`left`/`top`/`right`/`bottom` are overlays anchored by their own `side` API; what is left is **5 flow-relative calls**
(three `marginLeft`, a `marginTop`, a `paddingTop`) to change when touched. RTL is claimed by the sliders, which carry
`dir: "rtl"` cases; a component that claims it gets the same test, so the rest is LTR by statement rather than by accident.

**The optical-spacing calc, measured (haz.dev's "CSS 🤝 Math", 2026-11-22):** the post derives horizontal padding from the
vertical one — `--px: calc(--py + (1lh - 1cap) / 2)` — and sizes an icon `1lh`, because a line box is taller than the caps in
it. Our engine already has every ingredient (`lh`, `cap` and `calc` compile; `textBox`/`textBoxTrim`/`textBoxEdge` are
members, Baseline since Chrome 133, Firefox 154, Safari 18.2), so the work was to measure before applying. In Chrome 156 on
the kit's stack (Arial 12px, a 16px line box), an icon centred on the line box is **0.01px** from the centre of the label's
ink, and the post's nudge moves it **1.5px the wrong way**; `text-box` applied to the button changes nothing (the anonymous
flex item's line box is not trimmed by it) and applied broadly only removes 2px of leading without moving the ink. So
`ButtonIcon` is `1lh` square and centred, nothing more, with a browser test holding both (icon height == line box, icon centre
within 0.75px of the ink centre), and `docs/API.md` "Optical spacing" carries both forms for the font that does need the
arithmetic. The lesson is the one the docs section now states: the constant is a property of the font, so it is re-measured,
not copied.

**landmines, finished (0.1.1 → 0.3.1, 2026-11-24):** the adoption had stopped at 3 of 10 rules, because `no-test-doubles` and
`strict-msw` do not fit (our doubles are protocol fixtures; there is no MSW) and the rest of the package was `style` and
`structure`. 0.3.1 is a different tool: one plugin, 25 rules in five groups, an `allow` map with exact per-file counts on 13
of them. Measured at `warn` over `packages apps tools` first — 57 570 findings, of which 38 933 are
`padding-between-statements` (oxfmt's job), 13 437 `no-comments` (ours, on added lines, with the per-package budget) and
4 420 `no-explicit-return-types` (ours too, and a repo-wide ban would delete the Effect signatures that document every
engine function). Those three, and `no-test-doubles`, are counted and switched off in `tools/flakes.oxlintrc.jsonc`

The flake rules did the work. 0.1.1 saw 17 sleeps, all ours to find; 0.3.1 follows a same-file helper, so it saw **61**, and
the truth was that `settle()` was a `setTimeout(resolve, 0)` in six headless suites — a frame, not a clock, once it is
`requestAnimationFrame`. The toast tests were worse: a `waitFor` loop with a deadline around a countdown, and in the kit a
`Date.now() - released < 1200` bound that only a wall clock can prove. So `createToast` takes a `clock`
(`systemClock` by default, `createFakeClock()` in tests, a `minor` for `@cssints/headless`): the pause-on-hover test advances
800 of 1200, holds past the deadline, leaves and advances the 400 that were left — deterministic, and the "resumed, not
restarted" question is answered by the clock instead of by a stopwatch. 61 sleeps became **9 in 6 files**, every one of them
a delay that is the subject (a 200 ms carousel interval, a 300 ms tooltip grace, a drawer's animation, a perf script's
`networkidle`). `no-elapsed-time-bound` now finds nothing, and `no-unsignaled-poll` is 20 bounded `waitFor` helpers, each
allowlisted by count: they throw on timeout rather than masking a race.

Two rules stay off although they are about real behaviour, and the config says why with the number: `no-conditional-expect`
(83, all data- or capability-driven — a scenario table's `if (step.expect?.x !== undefined)`, the polyfill's
`if (!native)`) and `package-exports` (1: `@cssints/css-grammar` exposes 15 modules as subpaths on purpose). `test-file-names`
(2) would rename `fixtures.ts` to name test data for what a reader already knows. What is left is 12 rules at error that find
nothing today — `strict-msw`, `no-silent-catch`, `no-shared-signal`, `no-clipboard-read-text`, `no-styling-class-assertion`,
`no-project-max-workers`, `colocated-tests`, `no-github-scripts`, `no-cold-import-in-test`, `no-parameter-branch`,
`no-self-container-query`, `no-stale-render-assertion` — the guard for what is written next.

**The dependencies, and Solid out of RC (2026-11-24):** the monorepo ran `solid-js 2.0.0-rc.21` in eight manifests and
`effect 4.0.6` in seven, with the same spec written out in each. The root `catalog` now holds the shared ones — `solid-js
2.0.3`, `@solidjs/web 2.0.3`, `@solidjs/vite-plugin 3.0.1`, `@solidjs/router 2.0.1`, `@solidjs/compiler` and
`@solidjs/babel-plugin 2.0.2`, `effect 4.1.5` with `@effect/platform-node`/`-bun`, `playwright 1.65.1` and
`playwright-core`, `@vitest/browser-playwright 5.1.1`, `culori`, `lightningcss`, `happy-dom`, `mdn-data` (held at 2.27.1),
`magic-string`, the two iconify sets — and `vite`/`vite-plus` moved to `8.3.8001`/`1.8.0` (vitest 5.1.1, oxlint 1.94).
`csssky-tui` keeps `solid-js 1.9.12` for OpenTUI, and `typescript` stays 5.9 because the repo pins tsc 5.9 by path and
`latest` is now 7.

Six things had to change with the bump, each a real difference rather than a rename:

- **A ref is not a scope in Solid 2.0.3.** `[CLEANUP_IN_FORBIDDEN_SCOPE]` — `createRadioGroup` registered its `onCleanup`
  and its flavour effect inside the tablist's ref (under `runWithOwner`, which 2.0.3 also refuses there). The element is a
  signal now (`hostElement`), the ref only names it, and the cleanup and the effect live in the primitive's body: the
  radio's 37 tests went from red to green with that one move.
- **The sheet a browser test paints.** `virtual:cssints.css` is cached per page, so the second file of a run painted the
  first file's CSS — nothing styled, `padding` 1px instead of 8px, 118 failing tests in the kit. The engine gained
  `virtual:cssints/sheet.css` (the same sheet, resolved without the `\0` prefix, so a query makes a fresh module), and the
  test setups import it with a per-file query: 118 → 0.
- **The pointer outlives its test.** With the page per file, `donut` read no animation and `spotlight`'s glow never went
  dark, both because a pointer parked over the widget by an earlier test kept `:hover`. `apps/ui` now parks it on a 1px
  corner element between tests, as `packages/headless` already did.
- **Chrome 159 is a different browser.** Playwright 1.65.1 ships it: `justify-content: flex-end` computes as `flow-end`,
  and the card's assertion says so; a transition onto a pseudo-element needs the start value computed first, which the
  donut's test now does.
- **`Layer.mergeAll` is checked now.** `effect/ai`'s McpServer case: the toolkit and the stdio layer were merged in
  parallel while one provided what the other needed — `layerStdio({ registrations })` is the 4.1.5 shape.
- **`Digest` is a service the codegen needs.** `generateModelArtifacts` requires `effect/crypto/Digest`; `NodeCrypto.layerDigest`
  provides it, and `NodeRuntime.runMain`/`NodeStdio.layer` are still unstable in 4.1.5, so `@effect/platform-node` joins
  `allowedUnstableApis`.

`bun run build:packages` 32/32, `bun run typecheck` 48/48, `bun run release:check` green (which needed `scripts/stage.mjs`
to resolve `catalog:` and to skip a private package: `@cssints/ds` is source-first and has no `dist`), `packages/cssints`,
`packages/css-grammar`, `packages/headless` (1509), `apps/ui` (1032), `packages/mcp`, `apps/lab`, `apps/csssky` green in
their turn. Held back, with the reason: `mdn-data 2.38.1` needs `bun run extract` and a Chrome pass (`webref`, `longhands`);
`oxc-parser`, `@webref/css` and `@mdn/browser-compat-data` move with it; `apps/docs`' playground test is red on master for
pages whose example project does not exist yet (123 pages, 36 examples, 26 skipped) — not this bump.

**The OpenCode tab, a chat in the panel (2026-11-25):** the box at the panel's edge sent one prompt and told you the outcome,
and a prompt with no attached session created one you never saw again. The panel now has two tabs — **Inspect** and
**OpenCode** — and the second one holds the conversation: the transcript (the user's and the assistant's messages, role over
each), **new session**, and the composer. The page still holds no address and no credentials: the dev server is the only
client of the service, over the same HMR channel (`cssints:devtools:chat` up, `:chat:state` down), so a page of another
origin cannot start a session. `open` is a read (it answers with the transcript and creates nothing), `new` creates a session
in the repository folder and leaves an attached one alone, and `send` is the raw text — a chat message, not an element
instruction — followed by `running…` and the turn's outcome. The transcript is `session.context`, filtered to
`user`/`assistant` with a `text`: the model and location switches, a skill and a compaction are session state, not something
to read. Two tests hold it: `test/opencode.mjs` (the fake service: `open` creates no session, `new` exactly one, the
transcript has the two messages and not the third) and `test/ask-browser.mjs` in Chrome (the tabs, `new session`, the roles
in the transcript, and the prompt reaching the service as typed).

**The stories on the reset (2026-11-25):** a story was drawn on the browser's defaults — a two-pixel UA border on every
button, the UA line height, no `text-wrap` — because nothing in `@cssints/ds` called `reset()`, while every app and every
example of the repository does. `src/stories.ts` now calls `reset()` from `@cssints/reset`: the one module the storybook, the
dev host and the tests load, so all three draw on the same baseline, and the rule sits in the `reset` layer below every class
(`_.k`), so a component keeps its look — the Button's padding is still `8px 12px`. Checked in the dev host in Chrome: `html`
line height `24px`, a raw button's border `0px`, an `h1`'s `text-wrap` `balance`, `body` margin `0`, 14 stories, no iframes;
`test/storybook.browser.test.tsx` asserts the border and the `text-wrap`, and the 13 tests before it still pass.

## react-zoom-pan-pinch: the library we already matched, and the bug it had found first (2026-11-26)

[BetterTyped/react-zoom-pan-pinch](https://github.com/BetterTyped/react-zoom-pan-pinch) is the React pan/zoom most projects
reach for (~2k stars, MIT): `TransformWrapper` + `TransformComponent` with a hook API, `KeepScale` / `MiniMap` /
`Virtualize` as child components, bounds with an out-of-bounds settle, velocity panning, wheel, pinch, keyboard and
double-click, and a storybook as its documentation.

**We already have the pattern, in two shapes.** `createPanZoom` (one image fitted to its viewport: scale, offset, clamp,
pinch, `ctrl`/`meta` + wheel, keys, double-click reset) and `createCanvas` (a camera over a world: nodes, marquee,
`screenToWorld`, nested canvases, plus the `canvas` starter's minimap, edge auto-pan and `content-visibility` culling),
and `board` on top of both. Their `MiniMap` is the canvas's minimap; their `Virtualize` is the canvas's
`content-visibility` culling with no script attached (`canvas.content-visibility.browser.test.tsx`); their `KeepScale` has
no consumer here — no plane in the kit renders text at a zoom where a constant screen size matters, and if one appears the
whole implementation is one CSS declaration reading the plane's own scale variable.

**Where we differ, we differ on purpose.** Their wheel zooms by default and offers `wheelDisabled` / `touchPadDisabled` /
`activationKeys` to claw it back; ours never claims a bare wheel, because a swallowed wheel traps the page and trackpad
gestures differ per platform (the primitive's TSDoc states the contract). Their bounds let the content leave the frame
and settle back; ours clamps, and `bounds: "free"` is the explicit opt-out.

**The transferable artifact is their issue history**, each cited in the source: #168 (`deltaY === 0` — a horizontal
swipe — was read as zoom-out), #500 (`deltaMode` lines/pages converted to pixels before panning), #543 (a zoom mid-drag
must re-anchor the pan and drop the velocity sample), #582 (a wheel-stop alignment animation overwrote the next zoom, and
a no-op alignment pinned the transform), #290 (`instanceof TouchEvent` fails across windows). Auditing ours against that
list found one: `createPanZoom` computed `deltaY < 0 ? ×1.1 : ÷1.1`, so `Ctrl` + a horizontal trackpad swipe — the exact
#168 gesture — zoomed **out** and called `preventDefault`. `createKnob` had already guarded it (`deltaY === 0` returns
before the default is touched), which is the shape the primitive and both canvas wheel wirings (the starter and
`canvas.nested.fixture.tsx`) now take. #543 and #582 do not apply: our drag is in screen space, so there is no
scale-mapped anchor to re-anchor, and a wheel write is synchronous — there is no animation a later frame can overwrite.

**Verified:** `packages/headless/test/panzoom.browser.test.tsx` (14 in Chromium: the `deltaX`-only `ctrl` wheel is not
claimed, is not `preventDefault`ed and leaves the scale alone, beside the vertical case), and
`apps/ui/src/registry/canvas/canvas.browser.test.tsx` (6: the same guard on the starter's own wheel handler, then a
vertical wheel zooms about the pointer).

**`bun run lint` red, and back to zero (2026-11-27):** the gate had 147 diagnostics, and it was red before the dep bump too
(vite-plus 1.7 reports the same 147, so 1.8 is not the cause — the earlier guess that its globs broke was wrong: the
patterns are handed to oxlint untouched, and `apps/**`/`**/test/**` were never in `lint.ignorePatterns` at all; they are
in `plainCode`, which turns the automation rules off, not the file). What was actually wrong, and what each fix does:

- 91 of the 147 were the `eslint-plugin-playwright` rules, 88 of them in `*.browser.test.ts(x)`: those are vitest with the
  Playwright provider, not Playwright Test specs, so the plugin sees an `expect` it cannot place and calls it standalone.
  The two rules that fire (`no-standalone-expect`, `prefer-web-first-assertions`) are off for `**/*.browser.test.ts` and
  `**/*.browser.test.tsx` — a glob, not a package list, so the next browser test inherits it. The plugin keeps its teeth
  where it earns them: the node scripts that drive `playwright-core`.
- 4 in `apps/ui/scripts/catalog.ts`: `ssrLoadModule` returns `any`, like every import in a `.mjs` script, so the
  no-unsafe family is off there too (`apps/*/scripts/**` joins `**/*.mjs`).
- 1 in `packages/ds/dev/main.tsx`: the linter's type-check resolves that entry's JSX under React's runtime (TS2875) while
  `vp dev` compiles it with Solid's plugin — `packages/ds/dev/**` is out of lint, as `apps/ui/src/registry/**/*.tsx` is.
- 22 jsdoc `require-param`/`require-returns`: the four DS components, the two docs pages of `apps/ui`, its forced-colours
  test and `structureOf` gained the tags the rule asks for (the components' JSDoc was prose only).
- 19 in `packages/tui/test/system.ts` and 2 in `render.ts`: `PALETTES` is `Record<string, [Report, …]>` under
  `noUncheckedIndexedAccess`, so every index read was `… | undefined` and the destructuring turned the value `any`. One
  `paletteOf(name)` that throws on a name it does not know gives `Report` back: the 19 are gone without a suppression, and
  a typo in a palette name now fails loudly instead of lint. `render.ts` needed one `!` on `lines[y]`.
- The last few were real: an unused `createSignal`, an unawaited `confirm()`, a `TimerHandle | undefined` that is `unknown`
  (`TimerHandle` is `unknown` in `@cssints/machine`, so the union added nothing), `.first()`/`.nth()` in two scripts (now
  the element is named), and `page.waitForSelector` in the forced-colours test (now `waitForFunction` on the same selector:
  a locator is strict, and that page has 42 buttons).

## CSS mixins: the seven things `@mixin` gives, six of which are a helper module (2026-11-26)

[The beauty of CSS mixins](https://patrickbrosset.com/articles/2026-11-25-the-beauty-of-css-mixins/) (Patrick Brosset,
2026-11-25) is the first write-up of the whole spec rather than of the two at-rules: `@mixin --name(--bg <color>: royalblue)`
with typed parameters and defaults, `@apply --name(args) { … }` where the block lands at `@contents`, `@private` variables, a
mixin body that may hold `@media`/`@supports`/`@container` and nested selectors, and — the part he is most interested in — a
mixin that nobody has defined doing nothing, so the _consumer_ of a page can define it and theme the site without touching
the markup (his "Mixin Zen Garden"). It ships in Chromium behind `Experimental Web Platform features`.

**Nothing is ported.** The scan in `docs/research/unshipped-specs.md` had already refused `@mixin`/`@apply` as class A ("plain
TypeScript functions already return style objects"), but it judged two at-rules; the article shows the rest of the surface,
so each feature is checked against a shape that exists today:

| the spec's feature                                            | the shape here                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `@mixin --visually-hidden { … }`                              | a function in a module imported `with { type: "cssints" }`, returning `sx()`, a `flex()` chain or a `cn()`               |
| parameters, `<color>` types, defaults                         | TypeScript's, checked by the property's grammar at the call site rather than by the parameter                            |
| `@apply --button(crimson)`                                    | `cn(button("crimson"))`                                                                                                  |
| `@contents` (the caller's block, at a point inside the mixin) | a callback: `tabletUp(() => sx().inlineSize("12rem"))` puts the caller's declaration inside the helper's `@media`        |
| a mixin whose body holds `@media` / `:hover`                  | `media(...)`/`hover(...)` wrappers returned in the same `cn()`                                                           |
| named breakpoints                                             | `const { md, lg } = css.media({ md: "(width >= 40rem)", lg: "(width >= 64rem)" })` — one declaration, already documented |
| `@private`                                                    | a local `const` in the helper module                                                                                     |
| an undefined mixin as a hook                                  | no counterpart: a theme is a module, or a `class` prop at the place the component chooses                                |

**Two properties make the module shape not a compromise but the better one, and both are now pinned.** A mixin's body is
_inlined_ into the rule at each `@apply`, so a helper applied at N sites ships N copies; ours hashes the declaration, so a
rule is emitted once however many sites call it. And `@apply` resolves an override by source order, inside one rule, where
ours resolves it by property: `cn(surface(), p(0))` drops the helper's `p(4)` and keeps its radius and its `:hover` because
the padding is the same property under the same condition and the radius is not. That is the difference between "the
declarations are spliced where the call is" and "the declarations are atoms the call refines".

`packages/cssints/test/mixin.mjs` is the check: it transforms `fixtures/helper-use.ts` and asserts that `padding:1rem` is one
rule though two exports use it, that a call site gets that class, that `cn(surface("white"), p(0))` carries `padding:0rem`
and `border-radius:0.5rem` and not `padding:1rem`, and that `tabletUp(() => sx().inlineSize("12rem"))` puts the caller's
declaration inside the helper's `@media (width >= 40rem)`. The declarations are in docs/API.md ("Reuse: a helper module's
function is a mixin") and `docs/prohibited.md` holds the at-rules: there is no member for them and a CSS string is a build
error, so they cannot arrive as text.

**What would change the verdict** is not the spec shipping: it is a consumer who needs a _cross-stylesheet_ seam — a mixin
defined by one party and applied by another's page or shadow root. Nothing here has that seat, and if something does, a
`class` prop passed down is a narrower version of it.

## The starter kit over MCP: two tools, and the install an agent has to run itself (2026-11-27)

The registry behind ui.cssints.dev is the same shape as shadcn's (one `registry.json`, one `<name>.json` per item with
its files and contents), and `scripts/starter-smoke.mjs` already proves the whole of it works: it serves `apps/ui/r` over
a local http server, points the template's `components.json` at it and runs `npx shadcn@latest add` on all 68 items. What
was missing was the path an agent takes when it cannot run a CLI and wait for a prompt: `@cssints/mcp` knew the engine's
checks and could not say which components exist.

`list_starters` reads the one committed file and answers per item the title, the description, the npm dependencies, the
starters its imports need, the files it writes and whether it ships a conformance test (a `.browser.test.tsx` among its
files). `add_starter` resolves `registryDependencies` transitively — `select` brings `button` and `theme` — plans the
targets (`src/components/ui/select.tsx`, …), and writes them: no npx, no prompt. The registry is read from a checkout
(`apps/ui/public/r`), from any directory, or over http (`https://ui.cssints.dev/r`), through `effect/http`'s `HttpClient`
and `FetchHttpClient.layer` at the handler layer, the shape `live.ts` already uses.

**Two decisions came from running it against the real template.** The first run failed at
`Cannot find module '@cssints/mise-en-mode'`: the item's code imports a package the template does not list, and only the
shadcn CLI installs an item's dependencies for you. So `add_starter` does not install — it answers
`npm install @cssints/headless @cssints/mise-en-mode cssints` (and the `-D` one) — because the version is the consumer's
choice and, in a checkout, its own tarballs. The second: an item file that exists with different content is a failure
naming the paths, so an edited `theme.ts` is never lost to a re-add; `force` writes them. In a checkout the answer also
carries a warning when the project's `cssints` differs from the one the items were generated from, which is the tarball
problem the smoke solves by rewriting dependency specs.

**Verified** on a fresh copy of `templates/solid-vite`: 24 files written for `["select"]`, the answered install commands
with the workspace's tarballs, `select.browser.test.tsx` green in Chromium (9 tests), a second call writing nothing, and
the warning gone once the versions matched. Offline, `packages/mcp/test/tools.mjs` holds the rest: the repo registry, a
temp project whose every written file's relative imports resolve inside the written set, the second call, the refusal
and `force`, a missing item, and the same registry over a local http server (the branch a project without a checkout
takes). `npx shadcn add` stays the CLI, with the smoke as its test; the tools are the agent's path to the same bytes.

## The untracked reads: one shape, a budget, and the one Solid keeps (2026-11-27)

`cssints-b876` asked for one experiment: the `#sink` page mounts the whole kit, Solid's dev build warns
`STRICT_READ_UNTRACKED` for every reactive read outside a tracking scope, and the hypothesis was that the kit's part idiom
(`merge(rest, () => ({ get "aria-expanded"() { … } }))` spread into an element) was the cause.

**The hypothesis was wrong, and the counts said so.** Measured on the sink with a page listener that splits the warnings
(343 in the bean was an older Solid rc): **88 reads across 17 values**, and the top one had nothing to do with `merge` —
42 of them were `createDatePicker.visible`, read by `cellProps(iso)` for every cell of the grid. The rest: `merge` (8, the
kit's merged props proxy enumerated by a spread), `createControllable.version` (13, snapshot in a component body), the
combobox's `query`/`active` (8, `SelectOption` taking `options()[index]` in its body), then a tail of one-time reads in
`ref` callbacks and effect bodies.

**So the one shape is the annotation, not a rewrite.** A read that must follow is already a getter read in JSX — that is
what the part idiom does right. The reads that warn are _snapshots by design_: a cell's row and column belong to the month
its row was built for (`monthDays()` rebuilds the rows when the month pages), and an option's identity comes from the fixed
`items` array while everything reactive in it is a getter. Both are now `untrack(...)` — `positionOf` in
`packages/headless/src/date-picker.ts` and the option lookup in the `select` starter — and the sink went **88 → 41**, with
no test changed in behaviour (`packages/headless` 1509, `apps/ui` 1032 of 1033 with the known menubar flake, green alone).

**The gate is a budget, not zero.** Across the whole site the run counts **156** reads. The remainder is a long tail of the
same mistake one line at a time (a ref callback or an effect body reading a signal it is allowed to read once: `menu`,
`modifiers`, `virtualizer`, `treeview`, `treegrid`, `feed`, `listbox`, `radio-group`, `accordion`, the date picker's
controlled state). And seven of them — `merge` read in `<Button>` when a part's `render` is a `Button` — are Solid's own
`merge` memo enumerated when one `merge` is handed to another, which user land cannot silence except by not using `merge`
there. Raising `STRICT_READ_UNTRACKED` to a failure would therefore mean silencing a library-internal read, so
`apps/ui/test/site.mjs` holds the count instead: `UNTRACKED_BUDGET = 156`, the run fails above it and says to lower it
below. The same ratchet as the comment budget, and the same reason.

**What is left for b876** is the tail, one `untrack` at a time, and a lower number each time; the budget is what makes it
visible instead of a console nobody reads.

### The tail, first pass: the sink's 39 down to 27, the site's 156 to 134 (2026-11-27)

The one-time reads that the diagnostics name are the same shape everywhere: a **handler, a ref callback or an effect
callback** reading a value it is allowed to read once. Six file-local fixes, each an `untrack` at the read and nothing
else:

| where                  | what it read                                                                                                           | why the read is one-time                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `menu.ts` `attach`     | `isOpen` twice (the focus group's definition and its shown state)                                                      | a ref runs once, and the effect that owns the group re-runs from `[isOpen, panel]`              |
| `menu.ts` `transition` | `hostOpen().controlled`                                                                                                | a key or a click asks for a state; the host's answer is read at that moment                     |
| `radio.ts` `attach`    | `flavor()`                                                                                                             | which provider to build depends on the flavor now                                               |
| `accordion.ts`         | `expanded()`, `multiple()`, `collapsible()` in `toggle`, both setters, and the initial `normalize`                     | there is no `hover(p(4))` state reached twice — a click, and the props the host set at creation |
| `feed.ts`              | `phase()`, `active()` in `pageDown`, `pageUp`, `loadFinish`, `loadFail`, and the effect that settles an arriving batch | the API's own calls, and a reaction to the host writing `value`                                 |

`STRICT_READ_UNTRACKED` on the sink: **39 → 27**; over every page the site test drives: **156 → 134**, so
`UNTRACKED_BUDGET` is 134 now. Suites: `packages/headless` 1509, `apps/ui` as before.

What is left is the same work in the rest of the primitives — `date-picker`'s creation reads (3 of the 27, and neither
`positionOf` nor the open effect is their source), an anonymous read inside the sink's `<For>` (`feed.tsx:235`), the
`Tabs`/`Accordion` anonymous pair — and the seven `merge` ones, which are the kit's nested views and stay. Each round
lowers the budget by the number it removes.

### Second pass: the callbacks that re-read what their compute already had (2026-11-27)

Four starters wrote `createEffect(() => \`${value()}|${other()}\`, () => { if (!value()) return; … })`— the compute names
the dependencies, then the callback reads them again, which is the untracked read the diagnostic names. The fix is not`untrack`: it is to let the compute carry the value and the callback use it (`({ focused, active }) => …`), which is both
silent and more correct — the callback acts on the same snapshot the compute saw. `listbox`, `treeview`and`treegrid`(whose compute must keep every one of`inGrid`, `kind`, `focusedRow`, `focusedCol`: dropping two of them from the object
made the roving focus stop following the arrows, and three of its browser tests said so), and `board`'s split effect.

`createVirtualizer`'s `sync` — the scrollport listener and the ref's first call — reads `port` untracked, since it is
passed the element by the caller and only needs the signal's current value.

Sink **27 → 22**, the site **134 → 121**; `UNTRACKED_BUDGET` is 121. `packages/headless` 1509 tests, `apps/ui` 1033 tests.

What is left is now small and specific: the date picker's three creation reads, the `<For>` on `feed.tsx:235`, the
`Tabs`/`Accordion` pair, and the seven nested-`merge` ones. The `version` reads of `Menu`, `Select`, `Combobox` and
`Modifiers` resisted a snapshot in `createSignal` and a `console.trace` probe inside `createControllable` — the read is
not on that path, and finding it needs the trace to survive the page's own navigation, which is the next thing to fix in
the probe rather than in the kit.

### The trace: one cause behind the `merge` and `version` reads, and why it is a refactor (2026-11-27)

A `console.trace` inside `createControllable`'s `current()` (reverted) settled the attribution the console's `at` line
could not: the stack is `current() ← get aria-checked ← sourceGet ← collectProps ← collectSources` — `@solidjs/web`
**collecting an element's props at creation**, reading a getter on a props object whose getter reads state. The `merge`
warnings and the `version`/`hostOpen`/`hostModifiers` ones are therefore the same cause: a spread of a props object whose
getters read reactive values, done where no computation is running. `merge` is the name of the view when the read passes
through the view itself; a controllable is the name when it passes through a getter.

That rules out the two cheap fixes. `untrack` at the `omit` (tried in `Button`) and at `renderPart`'s fallback call (tried)
change nothing, because the read happens inside Solid's own `collectProps`, not in our call. The fix is the one the bean
named first — read each value in JSX at the attribute, where the compiler wraps the read in an effect — and that is a
part-by-part rewrite of the seven components that `render` a `Button` (menu, tooltip, popover, date-picker, select,
command-palette, drawer) plus the date picker's own status/grid spreads, not one line in a shared helper.

Why it is worth doing at all, given the behaviour is correct: the same `collectProps` path is what makes a _static_
snapshot of those values, and the parts stay live only because the getters are re-read later (the `merge` view re-reads
through its sources). A part that read its values at the attribute would be correct by construction rather than by the
view's re-reading. Until then the budget counts them.

**ELK's layered pipeline, on Quint specs (2026-11-27):** elk-rs (`@openedges/elk-layout` 0.12.2, the Rust port of Java ELK
0.12.0 that keeps the phase semantics) is the reference implementation, and the spec states the pipeline's discrete
contract over a graph small enough that every state is checkable: four nodes in model order, six pairs each carrying 0, 1 or
2 (absent, earlier → later, backwards), and the phases cycle breaking → layering → ordering as separate actions
(`specs/patterns/graph-layout.qnt`, `module patterns_graph_layout`).

The first finding was the shape of a spec the generator accepts: no `const`, no `run`, no `instance`, one nondet pool per
action and the payloads come only from it — so the graph is a literal `pick` of six (chain, diamond, islands, long edge, two
cycles) rather than six parameters, and the `val`s are the invariants (acyclic-by-layering, longest-path tightness, ranks in
model order, phase gating).

The second was what a layout spec can honestly claim. The spec pins the portable strategies (cycle breaking by model order,
longest-path layering, no crossing minimization) and the scenarios compare **layers, with each layer's ids sorted**: ELK's
order inside a layer follows the order of the edges that reach it (`a → d, a → b` puts `d` above `b`), so ranking is the
spec's own model-order rank and is not compared. Placement coordinates, routing, ports, labels and compound graphs are
`NOT MODELLED` with reasons in the spec's header — each is the next slice.

The same eight scenarios replay against the reference model and against elk-rs (15 tests: 6 spec-only including an
`explore` of the whole state space, 8 agreement runs, 1 seeded differential walk), and the six graphs' layers came out
identical on both sides: `[a,d],[b],[c]` for a chain with an isolated node, `[a],[b,c],[d]` for the diamond, `[a,c],[b,d]`
for two islands, four layers for the long edge, and the two cycles broken by reversing the backwards edge. The package
ships the spec, the bridge and the scenarios under the existing `patterns` globs — no export-map change — and elk-rs stays a
dev dependency of `@cssints/apg-specs`, never imported by published code (`test/elk-layout.d.ts` declares the slice its own
`exports` map hides).

**The graph layout engine, first slice (2026-11-27):** `@cssints/graph-layout` is the engine behind
`specs/patterns/graph-layout.qnt`, and its API is deliberately the spec's vocabulary: `breakCycles`, `assignLayers`,
`orderNodes`, and `layout` composing them, each a pure function over `{ nodes, edges }` whose node array order is the model
order.

Two things fell out of writing it. The first is that the model-order breaker is not a heuristic here but a proof: an edge
whose target precedes its source is reversed, so every effective edge runs from a lower index to a higher one — the graph is
acyclic and layering is one pass over the nodes, no Kahn queue and no fixed point. The second is what the oracle can and
cannot check: the scenarios and the differential walk compare **layers**, because the rank inside a layer is the string
`orderNodes` writes and the bridge's projection sorts the ids; a rank is asserted once, on the diamond
(`b,c` at ranks 0 and 1), rather than pretended to be covered by the projection.

The walk runs in Chromium (vitest browser mode, 2 tests: the diamond's ranks, then a seeded 8 × 24 walk against the
generated reference model) and the eight scenarios run under Bun, not Node: `@cssints/apg-specs`' sources import each other
without file extensions, which Bun and Vite resolve and Node's loader does not (the same reason elk-rs' own oracle test runs
through vitest). The engine has no dependencies; `@cssints/apg-specs` is a dev dependency and no published code imports it.

Both checks have teeth: neutering `breakCycles` fails the two-cycle scenario (`[a,d],[c],[b]` instead of `[a,d],[b],[c]`)
and the walk on the next cycle graph, which is what a spec-first slice is supposed to give — the failure names the phase.

**Graph drawing libraries, the map (2026-11-28):** anvaka/graph-drawing-libraries catalogues 22 JavaScript drawing libraries
and, more usefully, measures them the same way — one graph, a screenshot ten seconds after each starts, and a Chrome slowed
four times that records the smallest graph which keeps the tab silent for ten seconds. Read for the layered-layout epic and
written up in `docs/research/graph-drawing.md`. Three things were taken. `@dagrejs/dagre` (1.4 MB unpacked, MIT) is the
comparator the starter's bench must answer on the same graph and the same measure: the largest graph a click handler still
answers, not an average. `elkjs` is EPL-2.0 OR GPL-3.0, so the reference implementation cannot be bundled into an MIT kit —
the licence reason to state the discrete algorithm in Quint and own it, with elk-rs kept as a dev-only oracle. And sixteen of
the 22 are force-directed or rendering frameworks, which is a different problem from laying out a flow: no direction, no
layers, positions from repulsion. Our slice ships 2.35 kB packed against dagre's 1.4 MB and elkjs' 8.2 MB unpacked; that is
the size of one slice, not parity, and the epic's remaining beans are exactly the gap.

**The engine on arbitrary graphs, and what it costs (2026-11-28):** the spec's graph is a literal `pick` of six, so the
general contract lives in `packages/graph-layout/test/properties.mjs`: 8 shapes (empty, single, isolates, two components, a
200-node chain, a 200-node cycle, a dense 40-node graph, parallel edges) and 400 seeded graphs, checked as properties — an
independent Kahn sort proves phase 1 left no cycle, every effective edge points forward in model order, every node at layer
`k` has a predecessor at `k - 1`, layers and ranks are dense and in model order, no node lost or duplicated, the same input
twice is the same output. The suite has teeth by construction: three mutations each fail a different assertion — relaxing
every edge instead of the longest one ("`n4` sits above `n6`"), a rank off by one ("the rank of `only` is its index"), and
leaving one backward edge unreversed ("edge 19 is reversed").

The cost (`node test/bench.mjs`, best of five rounds, this machine): over 1000 random graphs of up to 80 nodes — 17 605 nodes
and 14 846 edges — a layout is 3.9 µs, split 1.2 (`breakCycles`) + 2.2 (`assignLayers`) + 0.9 (`orderNodes`); a 200-node
chain, the longest layering the node limit allows, is 42 µs and a 200-node cycle 46 µs. That is a round-off inside a click
handler, and it stays a `bench` script rather than a gate: the number that matters is the comparison with dagre on the same
graph in `cssints-osne`, not a budget here.

**Long edges as dummies, on the spec (2026-11-28):** the second slice of the layered-layout epic.
`specs/patterns/graph-layout-slots.qnt` keeps the six graphs and the three phases and turns phase 3 into slots: two per layer,
holding the layer's nodes and the dummy of a long edge (codes 5–10 for the six pairs), with the value projected as `{ slots }`
— node ids and `ad@1` — because the crossing-minimization slice needs the structure, not the drawing.

Three decisions. `init` picks the chain graph, not the empty one: four nodes with no edges put all four in layer 0, which two
slots cannot hold, and the first exploration found exactly that (`NodesInTheirLayers` at step 3) — the model's domain is the
six graphs, so `init` is one of them. The dummies are compared against elk-rs **geometrically**: `slotsOfLayout` reads each
edge's polyline and requires it to cross each intermediate layer's x in the gap between the boxes, so an edge whose ends are
two layers apart must be drawn through the layer it spans. The first version of that check — "the route must cross the
layer's x" — was vacuous, because a connected polyline from left to right always crosses; the check that bites is the one
about _where_, and a handcrafted route through a node is the test that proves it. The two-slot bound is stated rather than
hidden: `NoCrowdedLayer` (a layer with two nodes has no dummy through it) and `AtMostOneLongEdgePerLayer`, so a graph outside
the model's domain fails an invariant instead of silently dropping a dummy.

17 tests for the slice (7 spec-only, 8 elk-rs agreements, a seeded walk, the projection's own test), 1090 in the package; a
`slotOne` that ignores dummies fails six of them, including the exploration. Next: `cssints-cj4i`, crossing minimization over
these slots.

**Edges, after the subway map (2026-11-28):** the routing half of the layered-layout epic, from MacWright's thread on his
diagram tool and the two papers the replies name; written up in `docs/research/edge-routing.md`. The useful sentence is the
thread's north star — "edge bundling _and_ overlap reduction, ala good subway maps" — because it turns the invariant we had in
parentheses ("no two routes share a segment, or they are grouped into one and drawn once") into the goal: a corridor two lines
share is drawn once. His implementation is A\* over a grid, shortest paths first, raising the weight of tiles earlier lines
touched, reported as "surprisingly great ROI"; that becomes `cssints-i6pb`'s first implementation, with the channel router
through the dummy slots as what its results are checked against.

Two constraints it put on the type before the type is fixed: metro maps are octilinear — eight directions, Kindermann's
lecture, NP-hard with bends, angular resolution and edge lengths as the quality — so a route that can only hold axis-aligned
segments forecloses it; orthogonal stays the first strategy (cheaper collision tests, and the skin's step shapes speak it) and
octilinear is a second one behind the same polyline. And Nöllenburg & Wolff's mixed-integer program is the quality oracle, not
a dependency: exact on small instances, and these are diagrams, not transit maps.

**Crossing minimization over the slots (2026-11-28):** the fourth slice. The engine grew the slots the second spec models — a
layer's nodes and one dummy per long edge (`a>d@1`), with parallel edges folded to one line — and then a sweep over them:
barycentre passes forward and backward, ties kept where they were, then a greedy switch on adjacent pairs. `minimizeCrossings`
returns the layout it was given unless the sweep's is strictly better, because a barycentre pass can make a graph worse: the
guard is what lets the property suite say "never adds a crossing" instead of "usually helps".

The numbers, over the same 1000 random graphs of up to 80 nodes (`bun run bench`): the model order crosses 85 388 times, the
sweep leaves 23 681 — 72% fewer, 585 of the 1000 graphs improved and 379 still cross. The barycentre alone leaves 26 276
crossings in 80 µs a graph; the greedy switch removes another 2 595 (10%) for 4× the time. The first greedy cost 2.57 ms a
graph, and measuring where it went was the whole fix: it counted every pair of edges at a layer's two boundaries for every
candidate swap, while only the pairs that touch the two swapped slots can change. Counting those alone is the same result at
0.33 ms — p50 53 µs, p90 0.7 ms, p99 6 ms, worst 13 ms for a dense 48-node graph. A layout is 7.6 µs (1.1 `breakCycles` + 1.9
`assignLayers` + 5.4 `orderSlots`).

The engine now also replays the slots spec's eight scenarios and walks its generated model in Chromium with `slotsDriver`,
which answers sorted occupants so the comparison is about _which_ nodes and dummies sit in a layer, not the order — the order
is what the sweep changes. Next: `cssints-xfma`, placement.

**Placement, and why the alignment pass was undoing itself (2026-11-28):** the fifth slice. `place(graph, layout, spacing)` gives
every slot a box: a layer is a column at its own x, its slots stack with the node spacing, sizes come from `graph.sizes` (a
node without one is a point), then boxes move toward the median of their neighbours' centres — a pass forward, a pass
backward, twice — each layer settles onto its neighbours as one piece, and a dummy is put on the straight line between the two
nodes its edge joins, clamped into the gap of the layer it crosses.

Two things only the measurement showed. The first layer-centring ("shift every layer against the tallest") broke the very
alignment the passes had just made: pick 1 of the spec's graphs stayed 20 px off, because the layer's median was moved instead
of its connected box. Settling a layer by the median of its _offsets_ to its neighbours fixed three of the six graphs at once.
The second: a dummy is not a box to align. Taking dummies out of the alignment and interpolating them between their edge's ends
made the long edge (pick 4) and the three-cycle (pick 6) perfectly straight — before that, the dummy's own slot position pulled
the median sideways.

The comparison, against elk-rs with `nodePlacement.strategy: SIMPLE` (the placement that is a function of the input; Brandes-Köpf
and network simplex return either of two equivalent drawings): columns agree on all six graphs, no box overlaps on either side,
and the total edge deviation is **80 px for the engine against 102 px for ELK** — five of the six graphs perfectly straight, the
diamond 80 for both. That is now the test's assertion, and `test/placement.mjs` holds the invariants (no overlaps, the gaps, one
column per layer, edges left to right, dummies as points in a gap, the same input twice) over 7 shapes and 120 seeded graphs.

Cost: `place` is 31 µs a graph over the 1000-graph corpus, against 8 µs for the layout and 336 µs for the sweep. Next:
`cssints-i6pb`, routing.

**Orthogonal routes, and what a channel can promise (2026-11-28):** the last phase. `route(graph, layout, boxes)` makes a channel
of every layer boundary, gives each crossing a track of its own inside it (ordered by the height the route leaves with), runs
the horizontals at the slots' heights — which is how a long edge passes through its dummy — and puts the ports at the border
midpoints. The result is monotone in x, touches each boundary between its ends once, never enters a box, and starts and ends
exactly at the ports.

The honest part is where two routes may share a line: at a port (two edges leaving or entering one node — the bundling a subway
map draws once) and inside a channel, where the router keeps one track per crossing but two lines can still meet at the same
height. The corpus counts them: 262 bundled corridor pairs over 120 graphs. Removing them means a lane per line _inside_ the
channel, which costs two extra bends per boundary; that belongs with the octilinear strategy
(`docs/research/edge-routing.md`), not with this geometry.

The win that survives the drawing: over the same 120 graphs the sweeps' layouts are drawn with **140 crossings against 481 at
the model order** — 71% fewer, so the crossing minimization is a property of the picture and not only of a table. The Chrome
check draws a route as an SVG path and lets the DOM measure it (`getTotalLength`), which is the bean's "measures the path, not a
screenshot". A route is 21 µs a graph; the whole pipeline on the corpus is ~400 µs, four fifths of it the sweep.

**The engine's first consumer (2026-11-28):** the diagram starter in `apps/ui` lays its graph out on demand — one labelled
`<button>`, outside the diagram's own tab stop, and the layout runs in the handler with no worker. The starter holds the graph
in a signal and feeds the engine the same nodes it draws (ids, sizes from the boxes, edges from `from`/`to`), so a second press
reads what the first wrote: the browser test presses twice and compares the boxes, and the arrows still walk the new drawing.

The claim "a graph this size is a few microseconds" is measured in the browser it runs in (`layout.browser.test.tsx`, median of
twenty runs) and outside it against the reference the survey named: on the same forward-only graph, ours lays out 4 nodes in
0.23 ms, 20 in 0.49, 60 in 1.15 and 200 in 3.96; `@dagrejs/dagre` (the maintained JS Sugiyama baseline, 1.4 MB unpacked) takes
0.77, 7.2, 22.3 and 88.4 ms for the same graphs. Fifteen times faster at 20 nodes and still inside a frame at 200 is what
"runs in a click handler" means; the test asserts the frame at 20 nodes and prints the rest.

Two things the starter made explicit. The demo flow has one edge that points back (`refunded -> shipped`); a layered layout
draws the others left to right and a back edge is still the router's next slice, so the starter's story holds the flow without
it and says so in one sentence. And the registry's catalog is generated: `bun run catalog` rewrote it unformatted (the trap
`AGENTS.md` names) — the diff went from 1 529 lines to the 6 the new story needs once `vp fmt` had run. Gates: apps/ui 73 files
and 1 041 browser tests, the site's stories/ids/controls/theme check, 121 untracked reads (unchanged), skin and theme checks,
lint 0/0.

**Self loops, and the bug they were hiding (2026-11-28):** the first slice of the deferred bean. A loop is not a way to another
layer, but `assignLayers` counted it as an edge into its own node: `a -> a, a -> b` put `a` on layer 1, `b` on layer 2 and left
layer 0 empty — every graph with a loop laid out wrong, silently. The layering now skips an edge whose ends are the same node,
so `layout` of a graph with loops is byte-identical to the layout of the same graph without them, and the slots and crossings
never see a loop. `route` draws each loop as a bracket on its node's right border (`x + width` out 16 px and back between
`centre - 6` and `centre + 6`), which is the polyline a skin's loop shape follows; the skin's own drawing of it is a separate
slice, because the skin draws every edge between two boxes and has no loop case yet.

The check that pays for itself: the property suite now asserts the equality (looped graph versus plain), the routing suite
routes a loopy shape (four edges, two of them loops) and holds every geometry invariant for the brackets, and the placement
suite places one. The rest of the deferred bean — ports beyond the midpoints, labels, compound graphs, layer constraints, the
strategy knobs and the octilinear drawing — is now seven children of `cssints-a65d` rather than one paragraph.

**Ports, and what they cost the corridor (2026-11-28):** the second slice of the deferred epic. `route` no longer starts every
edge at its source's midpoint: a node's outgoing edges get evenly spaced anchors along its right border, ordered by the height
each leaves with, and its incoming edges the same along the left, ordered by the height each arrives with — so two edges from one
node never share their stem. The diamond shows it in three numbers: `a>b` leaves at 26.67 and `a>c` at 33.33 of a 20 px border.

The shared corridors fell from **262 bundled segment pairs to 5** over the 120-graph corpus — only the ones inside a channel
remain, which is the corridor a subway map would draw once. The drawn crossings moved to 168 against 539 at the model order (69%
fewer), a little above the 140 of the midpoint ports because the ports now follow the routes' heights rather than the boxes'
centres.

Against elk-rs with `elk.portConstraints: FIXED_SIDE`: every route leaves and arrives on the modelled side (the east border out,
the west in), and the side check is part of `test/elk-placement.mjs`. The _order_ of the ports agrees for 13 of 24 outgoing lists
and 10 of 24 incoming — the deviation is real and stated: ELK orders a target's ports by the edge declaration, this engine orders
them by the height each edge arrives with, which is what keeps the stems apart.

The browser test that draws a route as an SVG path caught the coordinate precision the DOM keeps (a float32 path point is not the
float64 the engine computed): the length is compared at three decimals now, and the start point with `toBeCloseTo` instead of an
exact pair.
**Eight directions, and the bend they do not remove (2026-11-28):** the third slice of the deferred epic. `route` grew an
option instead of a strategy object: `route(graph, layout, boxes, { directions: 8 })`, where `directions: 4` is the default and
the drawing that was there before, byte for byte. The channels, the per-edge tracks, the dummies the bands pass through and the
ports are the orthogonal router's; what changes is one decision per boundary — if the height a jog has to change fits in the
channel to the right of the edge's own track, the jog is one 45° segment instead of a vertical. The diagonal starts at the track
and ends strictly inside the channel, so both stems stay horizontal and the band at the next slot height still crosses the dummy
horizontally. That strictness is not cosmetic: with `<=` the diagonal could land exactly on the target's border, and one route in
the corpus arrived at its port on a diagonal, losing a bend by accident and breaking the stem rule.

The measurement over the 120-graph corpus, swept layouts, four directions against eight: 1 203 segments either way, 96 of the
365 jogs diagonalised (8% of segments, one jog in four — the rest have more height to change than the 30 px channel offers to
the right of their track), **730 bends either way**, total route length 37 682 → 37 200 px (1.3% shorter, because the diagonal
cuts the corner instead of adding to it), drawn crossings 168 → 174, and bundled corridor pairs 5 → 4. At the model order it is
790 bends either way, 539 → 545 crossings and 18 → 16 bundles. On the specs' six graphs six of twelve jogs become diagonals,
length 907 → 879 px, bends 24 either way, no crossing either way. Time is unchanged within the noise of this machine: `bench`
reports `route` at 26.1 µs a graph with 14.8 edges (1.8 µs a route) and the eight-direction run at 25.3, both medians of five
rounds; the variant costs one comparison and one addition per jog.

So the honest answer to "does a diagonal remove a bend" is no: a jog is horizontal → vertical → horizontal and becomes horizontal
→ diagonal → horizontal, the same two turns at 45° instead of 90°. It moves the bend and cuts the corner. The crossing count is
the price: the diagonal spans more x than the vertical it replaced, so it meets more horizontal bands. The breakdown says it is
not a pure loss — right-angle crossings fall 168 → 156, and 18 new ones involve a diagonal (6 with a horizontal, 12 with a
vertical) — but the net is six more crossings over 379 routes, and the bundles fall by one exactly because a shared vertical
inside a channel, once diagonal, can never coincide with another route's diagonal (distinct tracks, parallel lines). A metro map
wants crossings at right angles and corridors drawn once, so this slice buys legibility of direction and pays a little in both
of the measures the research says matter most.

Kept anyway, because the bean's slice is the strategy behind the same `route` and because the option costs the default nothing;
`test/octilinear.mjs` is the new suite: the same eight shapes and 120 seeded graphs through `directions: 8`, asserting one of the
eight directions per segment (equal `|dx|` and `|dy|` within 1e-9, since a double's `50 + 16.67 − 50` is not `16.67`), monotone
x, one contiguous pass per boundary, no segment through a box's inset interior, one anchor per edge, both stems horizontal, every
diagonal replacing a vertical, and the bend count equal to the orthogonal route's. The orthogonal suite is untouched and green.
What is left for the A\* slice: the eight directions only fix the vocabulary. Removing bends and bundling corridors needs the
lattice with per-line weight inflation (`docs/research/edge-routing.md`), the shortest paths first and a raised weight on the
tiles a line already used, measured by the same harness — and the MIP (Nöllenburg–Wolff) stays the oracle for the six spec
graphs, not a dependency.
**The skin draws a self loop (2026-11-28):** the third slice of the deferred bean. `shapeBetween` takes the loop case before it
takes a shape: two ends that are one box (the same corner and the same size, `sameBox`) are `loopBetween`, which leaves the
node's right border at `centre - 8` and comes back at `centre + 8`, 20 px out — the engine's bracket (16 px, ±6) made larger so
the arrow head and the 6 px crossing stroke do not fill it. `straight` and `step` draw it with sharp corners, `smoothstep` with
the same 12 px corner rule every other edge uses (cut to half the neighbouring segment, which is what makes the 16 px mouth a
small ear), and `bezier` is one cubic whose controls sit 24 px out so the curve's own bulge is the bracket's 20 px. The arrow is
on the end that returns, at the border, and the line stops an `ARROW` short of it like every other edge; `points` is the same
polyline `d` is drawn from, so `crossingsOf` needed no change at all — the later edge cuts the earlier one, and the starter shows
both directions (its loop is drawn over `ship`'s stem, which leaves the same border).

The label is the part a loop makes hard. It sits beside the mouth, one bracket out and two label offsets below the lower arm
(`right + 28`, baseline `centre + 28`): outside the node's box, off the loop's line, and clear of the label of an edge that
leaves the same border, which `labelAt` puts 8 px _above_ its line. That also forced one line outside the skin: the starter's
layout now asks `place` for 64 px layers instead of the engine's 30. A word is 27 px and the engine reserves nothing for labels,
so at 30 px every label sat on the two box borders — `ship`'s did before this slice, with no loop in sight. It is the first
consumer saying the engine's default spacing is a drawing's spacing, not a labelled drawing's.

The drawing also had a latent fill: the visible path inherited `fill` from its group, and SVG fills an open subpath as if it
were closed. A straight line's fill is invisible, but a loop's bracket came out as a solid rectangle — the browser showed it and
no test could, since both are one `<path>`. The line now carries `fill: none` (the board's line class has had it all along) and
`data-part="diagram-line"`, so the tests name the line instead of `path:not([class])`. The pending link keeps its old behaviour
too: `c` on a node still draws nothing to itself rather than previewing a loop the primitive would refuse.

Numbers: the loop is a 20 x 16 bracket from 324 to 344 on `paid` (nothing was drawn before), the same 20 px in all four shapes,
and `retry`'s ink (32.3 x 18 at `sizeSm`) measured against every node box is clear of all four — both at the authored positions
and after `Lay out`, where `paid` moves to 192 and the bracket to 320..340. Four new Chrome tests (the four shapes, the label's
activation, `crossingsOf` with a loop on either side of the order, the starter's own loop and its label), 24 in the diagram file
and 1 045 in apps/ui's 73; the site's stories/ids/controls run at 121 untracked reads (unchanged), and typecheck, skin, theme,
catalog (byte-identical), lint and the added-lines check are green. Left for its own slice: a node's edges still share one border
midpoint, so a loop's ear crosses the stem of every edge that leaves the same border and shares the gap with their labels; the
engine's port spreading is the fix, and two loops on one node cannot exist yet because the router keeps one loop per node.

**The skin takes its ports (2026-11-28):** the item `cssints-mamm` left ticked but undone — the engine spreads a node's edges
over its border, and the skin still started every one at the midpoint. Now `shapeBetween` reads a `port` on a `RoutedBox` (the
y an edge uses on the left or right border, the centre when absent), `facing` clamps it into the border instead of the centre,
`routeBetween` shortens the straight line from the port rather than from the ray's border crossing, and the loop's bracket is
drawn on its own port. `diagram.tsx` computes one port per edge — outgoing on the right, incoming on the left, evenly spaced and
ordered by the height of the other end, ties by the edge id — and hands the two ends to `shapeBetween`.

Two things the demo had been hiding. `cart` has two edges (`pay` and `cancel`); they now leave at a third and two thirds of its
border instead of sharing the midpoint, so a two-edge node reads as two lines rather than one that forks. And the starter's
`retry` loop on `paid` no longer crosses `ship`'s stem: it moved to its own port, so the crossing the loop slice exercised (and
the cut-out it drew) is gone from that page — the unit test with a hand-made through-line still covers the break. The Chrome
tests name the ports instead of the centres (the two stems differ, the loop's mouth is a third of the border, its label rides the
mouth), 28 in the diagram file and 1 045 in apps/ui; the board's geometry is untouched because its connectors pass no port.
**An edge's label gets a slot (2026-11-28):** the fifth slice of the deferred bean. The engine routed edges through the channels
between layers and left the label to the skin's `labelAt`, the middle of the line offset by 8 px — so two edges out of one node
put their words in the same 64 px gap on top of each other, which the starter's `pay` and `cancel` did exactly after "Lay out".
`label(graph, layout, boxes, routes, requests, spacing)` now gives every requested route one box: the x band is the channel of
the boundary the label sits at, less a 2 px inset on each side, and a request wider than that band comes back clamped to it —
which is what makes "no label over a box" true by construction rather than by a check, since a channel is by definition the gap
between two layers. The boundary is the middle of the ones the edge crosses, `first + floor((last - first - 1) / 2)` — a long
edge's label lands in the middle of its span, not at either end where both of its neighbours' labels already are. A loop has no
boundary: its slot is a column beside the bracket and `boundary: -1`, and the skin keeps drawing that one itself.

The order is the routes' own: per boundary, sort by the middle of the route's segment inside the channel (the vertical's midpoint
for the orthogonal router, the diagonal's for the octilinear one), ties by route id, then stack top-down, each label keeping its
ideal y unless it would reach the one above. Only down, never up: a label's place depends on the labels before it and never on the
ones after, so one pass is enough, there is no search, and no two labels can overlap — a stack that could move a label upward
would have to revisit the ones already placed, which is a different problem (a first-fit over both directions, measured below).
That choice costs drift: 351 of 379 labels sit at their ideal band and the stack moves the rest 0.68 px on average, 19.50 px at
worst over 120 random graphs at the swept layouts (2.09 px mean, 33.75 px worst at the model order). A greedy first-fit that tries
the ideal band and then steps down and up by a label and its gap places all 379 too, but 342 at the ideal band, 1.94 px mean and
48.00 px worst — so the greedy is no better at placing and buys 0.3 labels per 100 at 1.3 px of extra mean movement. 79 of the 119
boundaries in the corpus carry two or more labels (deepest stack 12), which is the collision this slice exists for; `label` costs
10.36 µs a graph against `route`'s 30.58 and `place`'s 32.74 over 1 000 graphs.

`route`'s `columns`/`borders`/`channelOf` became `channels(graph, layout, boxes)` with two consumers, and the router's output is
byte-identical (the routing and octilinear suites print the same 168 and 174 crossings, 5 and 4 bundled pairs). The discrete half
is `specs/patterns/graph-layout-labels.qnt`: a boundary `l_<pair>` and a track `o_<pair>` per pair, one-based with 0 for absent so
the model has no negative number, the track being the count of labels at the same boundary with a smaller key — the edge's
right-side slot in the next layer, then the pair's model order. `LabelOnSpan`, `MiddleBoundary`, `DistinctTracks` and `TrackOrder`
are the four invariants; the slots spec is untouched and regenerates byte-identically. The engine's `labelsDriver` replays the eight
scenarios and agrees on all of them, including the long edge's middle boundary at `bc`/`ad`.

The skin takes the slot: `layOut` runs `route` and `label` and returns `{ nodes, labelSlots }`, keyed by `from>to` and `to>from`
so an edge finds its band whichever way it points, and `Diagram` grows one optional prop. After "Lay out" `pay`'s band is
130..190 x 45..63 and `cancel`'s is the same column at 75..93 — 30 px apart in the same 60 px channel, where before both words sat
on the middle of their lines. A loop's label is still the skin's own (the engine gives it `boundary: -1`), so `retry`'s numbers
hold. Left for later, each with the reason it is not here: the y stacking knows nothing of a route crossing the same band (a
crossing line can still run through a label's box, which is the A\* slice's bundling to fix); labels of loops never join a
channel's stack, because their column is the bracket's and the skin draws them; a label wider than the channel is clamped and the
text can still overhang it, since the engine has no font; multi-line and rotated labels, ports beyond the border and a
label-to-label search are each their own slice.
**The layering gets a second strategy (2026-11-28):** the first slice of the strategy-knob bean, and the one the epic had a
reason to ask for. The longest path is the earliest layer every node can take, which is feasible and not always the
shortest drawing: `a→b` beside `x1→x2→b`, in the model order `a, x1, x2, b`, comes out `0, 0, 1, 2` and spans 4, while
putting `a` at 1 spans 3. `assignLayers(graph, "minimize-length")` and `layout(graph, { layering: "minimize-length" })` are
the same pipeline over layers chosen for `Σ (layer(target) − layer(source))` over the dummy-expanded graph — that is
`Σᵥ (indegree(v) − outdegree(v)) · layer(v)`, every edge at least one layer long — and the default is byte-identical: the
scenarios and the 400-graph property suite replay unchanged.

The solver is a relaxation, not the exact min-cost flow the objective asks for. From the longest path it raises a node with
more out-edges than in-edges into the highest layer its successors leave free, in reverse model order, in rounds until no
single node can move; each move shortens the sum by at least one and keeps every edge forward, so the rounds terminate at
"no single node helps", which is a fixpoint and not necessarily the optimum. What the optimum costs is measured rather than
assumed. Brute force over every feasible layering of 411 graphs of up to 7 nodes finds the relaxation optimal on all 411;
elk-rs with `elk.layered.layering.strategy: NETWORK_SIMPLEX` — the exact option for this sum — agrees on the specs' six
graphs in layers and span, and over 60 seeded graphs of up to 40 nodes agrees in layers on all of them with a span of 153
against 149 (corpus 40 is 10 against 8, corpus 55 is 18 against 16: the two the single-node move cannot climb out of).

Over the 120-graph corpus the option leaves the layer count alone (239, the same as longest path) and shortens what is drawn:
dummies 80 → 59, span 459 → 438, crossings 310 → 274 at the model order and 65 → 55 after the sweep, 12 of the 120 graphs
shorter. It costs `assignLayers` 11.98 µs a graph against 2.11 and `layout` 19.57 against 8.75 over 1 000 graphs — and the
whole pipeline (layout, sweep, placement, routing) 375.34 µs against 432.25, because the sweep has 21 fewer dummies to
reorder on the corpus. Left for their own slices, each with the reason it is not here: Brandes–Köpf placement and spline
routing, the rest of the same bean; the exact min-cost flow, since the relaxation is optimal on every graph brute force can
enumerate and two units of span short of ELK's simplex on two of sixty; and per-edge weights, which the objective would need a
second option or a `weight` on `Edge` to express.

**A cluster is a box, not a layer (2026-11-28):** the sixth deferred bean's compound-graph slice, read as ELK's
`INCLUDE_CHILDREN`: `graph.clusters` names groups of nodes and nothing else about the pipeline changes — every node still takes
the longest-path layer it would take without the clusters, and a cluster is a box drawn around some of the columns. The other
reading, a cluster as a node of a layer of its own with its contents laid out inside it, is deferred, and this is the sentence
that says so: it is a second placement inside every box, and it is not what `INCLUDE_CHILDREN` does — elk-rs on the two-cluster
probe layers the clusters at the root and puts an unclustered node with a cross edge after every one of them, drawing that edge
right to left, so it offers no clean outer layer index to compare with either.
Four guarantees come with the box, and each has a gate. **Contiguity:** `orderSlots` groups a cluster's members into one block
per layer, ahead of the non-members, and the sweep orders blocks by the mean of their members' barycentres and only then the
inside of a block — the greedy switch may not swap across a block edge, though it may swap inside one — while `crossings` still
counts pairs, so the constraint shows up as cost: over 5 shapes and 120 random two-level graphs (902 nodes, 954 edges, 645 cross
edges) the constrained sweep leaves 507 crossings where the same graphs flattened leave 385, and the sweep's own guarantee
(never worse than the order it was given) holds on both sides. **Containment:** `clusterBoxes` is what the cluster holds — its
members and the dummies of the long edges between them — grown by 12 px, and `place` reads the boxes after its alignment passes
and pushes every node that is not a member out of one, up when it sits above the cluster's block in its layer and down when
below, the rest of the layer following through the same spacing, for at most 8 rounds, then throws rather than shipping a box a
stranger overlaps. The corpus needed 10 pushes, all in the first round, and 0 violations are left on the far side.
**One crossing, at a port:** an edge with one end inside a cluster and one outside crosses that border exactly once. The left and
right borders spread their ports the way a node spreads its own — evenly, ordered by the height of the other end, ties by edge
order — and the route jogs to the port's height inside the cluster's padding band and back in the gap beside it, which no box
reaches, so a port costs two bends and can never draw a segment through a box; a top or bottom border needs no point of its own
because the route already crosses it at its own track, one per edge and ordered by the same height. 1 310 ports sit on 251
borders in the corpus, at most 18 on one, using 5.3–94.7% of its height, and `route` reports them as `borders: [{ cluster,
point }]` for a skin to name. Two things had to move out of their way, both the router's and not the placement's: a track (the x
a boundary gives an edge) may not land on a cluster's border, where the port would sit on a vertex, nor inside a padding band,
where a row change would leave the box through the top or the bottom although the edge's other end is beyond the side; and a
long edge's dummy row is clamped into its cluster's box while the edge crosses the cluster's columns, so the line stays in the
box until its port. A box that followed a cross edge's dummy grew after every node the containment pushed away from it, and the
two chases fed each other — that is why the dummy is the router's to hold, not the box's to hold.
A graph with no clusters is untouched, and the existing suites print their old numbers (168 drawn crossings, 5 bundled pairs, 96
diagonals, 379 labels); the cost is where the clusters are: over 400 two-level graphs layout goes 4.00 → 5.60 µs, `place` 12.08
→ 19.09 and `route` 11.14 → 26.57. Against elk-rs with `hierarchyHandling: INCLUDE_CHILDREN` on three clusters, a long edge and
two unclustered nodes: both engines keep each cluster's members in their own columns in model order, both keep every box around
its members and its members only, and every cross edge crosses every border once on both; the columns differ where the readings
do (ours `[x,a] [b] [c] [d] [e] [f]` with `y` in the first column, ELK's `[a] [b] [c] [d] [e] [f] [x,y]`, its cross edges drawn
right to left), the boxes agree on the two-cluster fixture (ours 134×44, ELK 134×44 and 164×44), and the drawn crossings of the
three-cluster fixture are 2 against ELK's 6. Left for their own slices: clusters inside clusters, the recursive reading, labels
on a cluster's border, a crossing minimization that orders a block's inside against the clustering, and a long edge over a
foreign cluster's box, which crosses it twice and gets no port.
**Brandes–Köpf placement, and what the balance costs (2026-11-28):** the strategy bean's middle item, behind the same `place`:
`place(graph, layout, spacing, { placement: "brandes-kopf" })`, with `"median"` the default and byte-identical (the placement,
routing, label and cluster suites print their old numbers). The algorithm is the paper's, on the y coordinate: a vertical
alignment of the slot order with each slot's median neighbour in the layer before, four times — layers traversed down and up,
each resolved leftmost and rightmost — with the preprocessing that marks a non-inner segment crossing an inner one (a type-1
conflict) so a long edge's chain is preferred over a node's. Each alignment is compacted by the longest path over the block
graph its aligned chains induce, which is the smallest coordinate per block that keeps the slot order and the spacing; the
narrowest of the four anchors the others, and each slot's y becomes the mean of the middle two of its four candidates. Dummies
are not aligned: after the four, each is put on the straight line between its edge's two nodes and clamped into its slot's gap,
exactly as the median places it, which is the row the router routes through (16 of the corpus's 164 dummy rows are clamped
away from that line, against 25 for the median — the clause is the gap's, not the strategy's).

The deviation `Σ |centre(source) − centre(target)|` improves where the median's two rounds leave freedom and worsens where one
alignment was already perfect, because the balance averages that alignment away. Over the 120 seeded graphs it is **15 805 px
for the median against 13 772.5** (−12.9 %), better on 14 graphs, worse on 16 and the same on 90; over the 8 shapes 1 365
against 1 730, the whole difference a 200-node cycle at 35 px where the median is straight and the dense 40 at 1 695 against
1 365. Over the specs' six graphs the median's 80 px stands against **140**: pick 4's long edge and pick 6's three-cycle are
30 px off, the price of averaging four alignments rather than following one. It costs time: `place` is 120.46 µs a graph over
1 000 random graphs against 33.68, and 34.10 over 400 two-level graphs against 18.49, because the strategy does four
alignments and four compactions instead of two rounds of sweeps. The containment is untouched: 10 boxes pushed in one round on
the 120 two-level corpus, 0 violations, the same numbers as the median.

The oracle is honest about what it measures: elk-rs with `nodePlacement.strategy: BRANDES_KOEPF` takes **113.3 px on the six**
against 140 here and **2 726.5 over 60 seeded graphs** against 3 192.5 (−15 %). ELK does not lay those graphs out in this
engine's slot order — with crossing minimisation `NONE` it keeps its own dummy placement and model order, and the real nodes'
order within a column agrees on 12 of the 60 graphs — and its alignment tie-breaks and balancing differ, so the two numbers
compare two drawings, not two implementations of one algorithm. The six-graph comparison is the closer one, and there ELK's
balance is also worse than the median's 80; the difference is ELK's 13.3 px against our 30 on the two graphs with a chain the
median happens to keep straight.

Kept as an option and not the default: it buys 13 % of the deviation on the random corpus and loses on the six spec graphs
and on two hand-built shapes, so the default stays the strategy the spec oracle can pin. Left for their own slices: splines
(another agent's item in this bean), per-edge weights, which the deviation would need a `weight` on `Edge` to express, a
cluster-aware alignment (the containment is a post-pass on whatever either strategy drew, not an input to the alignment), and
the exact ELK tie-breaks and post-compaction, whose difference the oracle above isolates to 15 % on the corpus.

**A spline is a rounded polyline (2026-11-28):** the third knob of `cssints-6ysl`, read as a drawing rather than a router:
`route(graph, layout, boxes, { shape: "spline" })` keeps every route's `points`, ports and `borders` exactly as the
orthogonal router made them and adds `curve`, an SVG path a skin puts on a `<path>` with no serializer of its own — labels,
crossings and the ports keep reading the polyline, which is why the curve is a function of the polyline alone. A cubic
replaces each bend, its control points on the two segments at `(4/3) r tan(δ/4)` from the tangent points of a circular arc;
its tangent reach is at most half of each adjacent segment and its radius at most 8 px, so two bends sharing a segment cannot
overlap and the route's ends do not move. The curve never leaves the polyline's bounding box and no sampled chord enters a node's box.

The numbers, over the 8 shapes and 120 seeded graphs with 16 chords per cubic and one chord per straight segment: 1 232 of
1 232 bends soften (the other 498 interior vertices are collinear), the smallest radius is 0.833 px and the cap 8, the
drawing is 3.70% shorter (71 229 to 68 591 px) and at most 2.34 px from the polyline, and the drawn crossings fall from 249
to 237, exactly one of the 128 drawings gaining one. The polyline's sampled count is its analytic 168 on the corpus, so the
two numbers are the same measurement rather than two counters. Eight directions behaves the same (502 bends, 1.29% shorter,
81 to 77), and 60 clustered graphs soften 2 636 bends with every port and border unmoved. The curve costs `route` 36.25 →
56.88 µs a graph, about 1.4 µs a corner.

The oracle is elk-rs with `elk.edgeRouting: "SPLINES"` on the specs' six graphs: ELK emits 25 cubic segments for the 18 edges
— every edge is at least one cubic, the long `a>d` five — and its sampled drawing crosses 3 times; this engine emits 24
fillets, one per corner of the orthogonal corridor, and crosses 0. That is not the same algorithm: ELK's spline router chooses
its own control points in the channel, which is how it can remove a bend and how it can bend into a crossing, while this
smooths a corridor the channel router already fixed. What is left for a real spline router is that search — control points
chosen against the boxes, not the polyline — plus curves for label boxes and a skin that draws `curve`. The gain here is in
length and crossings, not in fewer bends, and the negative finding is recorded as such: a rounded corner can cross a line its
polyline did not, and one drawing of the 128 does.
**A lattice of the channel, and the weight that separates rather than bundles (2026-11-28):** the A\* slice deferred by the
octilinear entry, behind the same `route`: `route(graph, layout, boxes, { router: "lattice" })`, with `"channels"` the default
and byte-identical. The lattice is the channel of one layer boundary — the strip between the left layer's right borders and the
right layer's left edges, free of node boxes by construction. Its columns are a 6 px pitch with the strip's two edges kept; its
rows are the height of every slot on both sides of the boundary (node centres, dummy heights, box tops and bottoms) plus a
uniform 6 px grid shared by the drawing, so routes in different channels have rows in common. A move is right, up, down or —
with `directions: 8` — the two 45° diagonals, and none goes left, so a path is monotone in x and crosses each boundary between
its ends once. A path pays `length + bends·wBend + reused·wReuse + crossings·wCross`: `reused` is the number of earlier routes
on that lattice edge in the channel, `crossings` the earlier routes' segments the move cuts, and the edges are routed shortest
(port-to-port distance) first. The ends are still the ports and band heights the channel router uses; an edge that touches a
cluster keeps the channel path, so the staircase, the border ports and the loop bracket are untouched.

The weight sweep over the 120-graph corpus at `wBend` 20 — `wReuse` 0, 2, 5, 10 against `wCross` 0, 5, 20 — draws 2 crossings
and 170 bundled corridor pairs at 0, 97 and 15 at 2, 112 and 4 at 5, and 114 and 2 at 10, with bends 624, 610, 615, 616 and the
same 37 682 px each time, at 480–560 µs a graph. The per-line inflation therefore **separates** rather than bundles: a positive
reuse cost is an incentive to open a lane, and the bundles are what routing the shortest first with the shared tile free gives.
`wCross` 20 is kept because it matters at eight directions (13 crossings against 30 at 0), and the pair (0, 20) is the default;
`wBend` 20 over 10 because the eight-direction drawing goes from 762 to 654 bends for three more crossings while every
four-direction drawing is identical at both weights.

Against the channel router over the same 120 swept drawings: 2 drawn crossings against 168, 170 bundled pairs against 5, 624
bends against 730, the same 37 682 px, 506 µs a graph against 9.2 and 546 µs of the whole pipeline against 58. Eight directions
on the lattice draw 16 crossings, 77 bundles and 654 bends, shorten the drawing to 35 599 px (−5.5%) and cost 853 µs. At the
model order the crossings go 539 → 14 and the bundles 18 → 503, and over the specs' six graphs the lattice takes picks 2, 4
and 6 from 8 bends to 4, 5 and 5, with no crossing either way. The large shapes sit at the frame's edge — the 200-node chain
routes in 1.7–1.8 ms and the 200-node cycle in 5.4–6.9, both inside 16.7 ms, while the dense 40 measured 15.8 and 18.1 ms on
two runs and is not claimed as inside one. The honest reading: the win is real — fewer crossings, fewer bends, a crowded
corridor drawn once — but it is not the weight table's, it is the order and the shared rows; the lattice is also nine times the
pipeline, so it stays an option and `"channels"` stays the default. Left for another slice: the MIP as the quality oracle (a
solver is not a dependency), a lattice over the whole drawing rather than one channel, and crossing costs against routes in
_other_ channels — the six spec graphs are too small for the last two to show.

**The canvas and generator notes come home (2026-11-28):** four citations in this repository pointed at research notes that
were only ever in `effects-of-atmosphere`, and `docs/research/canvas-prior-art.md` was cited by both canvas specs and by the
canvas scenarios' README while never existing here. It is now copied with its pinned commits and evidence unchanged, under a
provenance line that names its bean ids as that repository's tracker; the two generator notes (`quint-generator-ui-extensions`,
`quint-generator-service-extension-backlog`) and the `quint-generator-gap/` reproducers came with it, since the first cites the
second and the second the directory, and the deeper chain (the authorization pattern and the two notes under it) is named as
external rather than copied, because it is atproto authorisation and nothing here reads it. Two citations were simply wrong and
are fixed: the popover spec's `docs/research/apg-platform-features.md` is `packages/headless/docs/`, and the compositions note's
`references-2026-10.md §6` now says whose it is. Re-running the audit over `docs packages apps` leaves only references that
name their repository in the text.

**The diagram's drag becomes the primitive's, and declares its reachable targets (2026-11-28):** the last drag in the kit that
was plumbing in a skin. `createDiagramFocus` now takes `frameProps` (moves, release, cancel, lost capture) and starts a press
from `nodeProps.onPointerDown`; it captures the pointer itself (in a `try`, because a synthetic pointer is not an active one),
treats a press under 4 px as a click and one past it as a link, commits on a release over a node and cancels on nothing, on a
refused target, `pointercancel` or a lost capture. Four px is not a new number: it is the pointer machine's `DRAG_PX`, so the
skin's 6 is gone and one gesture has one threshold.

The declarative half is what the Dragology note (`cssints-2cxd`) said was already data here and was not: `linking()` reports
`{ from, point, to?, allowed }` while a drag runs — the prediction a release would commit — and every other node carries
`data-link-target="allowed" | "blocked"` while a link is pending, so a skin styles the reachable set the primitive declares
instead of re-deriving it. The preview line and the committed edge stay one call to `shapeBetween`, so what the drag shows is
what the release draws.

One bug the tests found, worth the sentence: in Solid 2 a signal written and read in the same task can read stale, so a move
and a release dispatched in one task dropped the edge (`connectFrom()` was still empty at the release). The pointer's commit
now carries its own source — `join(press.id, target)` — rather than re-reading the pending signal, which is stricter than the
browser needs and exact in a test. Tests: `packages/headless` 1 513 (four new: the threshold, the release and the click after
it, a refused target and a lost pointer, the declared attributes), `apps/ui`'s diagram 31 unchanged, and the skin lost its
`DRAG_THRESHOLD` and its pointer handlers.

**A card board whose drops are declared states (2026-11-28):** the case the Dragology note (`cssints-2cxd`) named — a card
between columns, where "is this pair allowed" is not enough because the answer is a whole model. `createCardBoard` declares
the reachable **model states** instead: `statesOf(card)` is every column `canDrop` allows times every insertion index in it,
each state carrying the whole columns array after the move, and the state at the card's own column and index is the no-move
one (`commit()` then calls nothing). The primitive writes nothing back: `columns` is read from the host whenever it is needed,
`onMove(state)` is the whole write, and every other path — the landing, the attributes a skin styles, the keyboard — is derived
from that one list. Six cards in three columns declare 8 states a card and 48 in all (cards + columns − 1); a board of forty in
three columns declares 42 a card, 1 680 in all, and `statesOf` over all forty reads in 593 µs (14.8 µs a card). This is the
paper's declaration without its engine: the host's own DOM is the rendered state, and nothing is speculatively drawn.

**The geometry is the reader, and it is measured once.** A press under 4 px (the pointer machine's `DRAG_PX`) is a click; past
it the primitive reads the frame's box, each `[data-column]` box and each `[data-card]` box once, then answers every move from
that snapshot: the column whose x-range holds the pointer (else the nearest centre, so the channel between two columns still
lands), and the number of that column's other cards whose centre is above the pointer — the dragged card is excluded, which is
what makes an index mean the same thing in the source column and in a destination one. On the 40-card board a gesture reads 44
rects and costs 65 µs, a move after that is 4.6 µs, and a per-card distance hit test over the same forty is 22.2 µs a pick, so
the declaration repays its measurement inside the first gesture and is a wash on a one-move drag. A release outside the frame,
on a blocked column, on `pointercancel` or a lost capture moves nothing, and the click after a drag is swallowed once.

**The keyboard shares the list, not a second copy of it.** A board is a group of buttons rather than a composite, so every card
is a tab stop: Space lifts the focused card at its own slot, Left / Right step to the neighbouring reachable column at the same
index (clamped, and a blocked column is skipped because it is not in the declaration), Up / Down step one index in the column,
Enter commits and Escape cancels, and the polite region says the target ("Sprint board. Write the spec to Doing, position 1 of 3. Enter to drop, Escape to cancel."). While a state is held the declaration is on the DOM — `data-drop-column` per column
(`source` / `target` / `blocked`), `data-drop-target` on the dragged card, `data-drop-index` on the cards it would push — so the
skin draws the future without asking the primitive anything, and Enter focuses the card after the host applied the move because
a card that changed columns is a new element.

**What is left is the host's, on purpose.** Piles, free placement, multi-select and touch are not modelled, and the paper's
speculative rendering is not either: the declaration is data, and a host that wants a ghost of the future draws it from the
state. The animation did not come along — `reorder`'s FLIP keys on the element, and a card that changes column is recreated by
the starter's keyed lists, so half the moves would animate and half would jump; a shared card layer is the piece that would fix
it. The starter is `apps/ui`'s kanban, with five Chromium tests on the skin and twelve on the primitive (the declaration, the
landing from real rects, the commit, the pointer rules, the keyboard and the attributes), and the numbers above are the
benchmark in `packages/headless/test/cardboard.browser.test.tsx`.

## Pointer-driven animations reach FPWD, and the three things it settles (2026-11-30)

[Pointer-driven Animations Module Level 1](https://www.w3.org/TR/2026/WD-pointer-animations-1-20261124/) is the spec that
`docs/research/unshipped-specs.md` parked as candidate 7 and that `@cssints/reveal`'s `pointer()` runs as a script. It became
a First Public Working Draft on 2026-11-24, and the shape is the one the note sketched: `animation-timeline` takes
`pointer( <source> || <axis> )` with `source` one of `root | nearest | self` and `axis` one of `block | inline | x | y`, the
named form is `pointer-timeline: <name> <axis>`, and the Web Animations twin is `new PointerTimeline({ source, axis })`, whose
`currentTime` is a percentage `CSSUnitValue`. Progress is `offsetX`/`offsetY` divided by the principal box, and a zero-size
range makes the timeline inactive.

Measured in Chrome 156.0.8078.48 on 2026-11-30: `pointer(x)`, `pointer(block)`, `pointer(self y)`, `pointer-timeline-name`,
`pointer-timeline-axis`, `pointer-timeline` and `animation-range-center` are all rejected by `CSS.supports` and by
`CSSStyleSheet.replaceSync` (`#a { }`), and `PointerTimeline` is not a global; `view()`, `animation-range: entry 0% exit 100%`
and `timeline-scope: --a` parse. So no member changes and no declaration is emitted: the CSS is still something no browser
applies, and the script is still the feature, which `docs/prohibited.md`'s unknown value would otherwise make a lie.

Three things the draft settles, worth the sentences because the runtime was written against a guess:

- **Two different defaults for one notion.** `pointer()` starts at the `inline` axis, the `pointer-timeline-axis` property at
  `block`. A kernel emitting both forms must not copy one default to the other.
- **The axes are logical before they are physical.** `block`/`inline` resolve through the element's writing mode and `x`/`y`
  are the fallbacks. `pointer()` here is physical `x`/`y` only, so it agrees with the native form in horizontal LTR and would
  disagree in RTL or a vertical writing mode. That is the ceiling to record rather than to discover: the runtime is the
  feature, and the two extra values are four lines the day a host asks.
- **Transforms are ignored, the range is the principal box.** This is the trap the scrub already fell into and fixed: it
  shrinks the painted box, so the runtime measures `offsetWidth`/`offsetHeight` and holds the element it scrubbed last. The
  headless canvas reads the other way, `renderedScale` dividing by the ancestor transform, so a `pointer()` value reused
  inside a scaled canvas would be measured against a different box than the one the pointer is drawn in.

The probe written on 2026-11-15 holds: `runtime.ts` switches the script off on `!CSS.supports("pointer-timeline: --x block")`,
and `[ <'pointer-timeline-name'> <'pointer-timeline-axis'>? ]#` with a `<dashed-ident>` and `block` is exactly that string, so
the day an engine parses it the switch fires and the native form takes the marker class's place. `animation-range-center`
(Appendix A) is not pointer-specific: the draft says it belongs in CSS Animations 2, it would centre any scroll-driven
animation's range, and Chrome 156 rejects it too.

## The native switch, and what a polyfill costs a bundler (cssints-wzha, 2026-11-30)

`createSwitch` has always been the safe baseline of the platform choice recorded in `apg-platform-features.md`: `role=switch`
and `aria-checked` on whatever element the host styles. The other half — the `<input type=checkbox switch>` that Safari 17.4
draws as a switch — had no primitive, so a host that wanted the platform's label, form value and autofill had to wire the
input itself. `createNativeSwitch` is that half, with the state of `createSwitch` (`value` as a boolean or a getter,
`defaultValue`, `disabled`, `readOnly`, `onValueChange`, `feedback`) and nothing else: no key handlers, because Space and the
click are the platform's, and no `checked` attribute, because the DOM property is what the platform reads.

Two decisions the tests forced:

- **`readOnly` is not a checkbox.** HTML has no read-only checkbox, so the primitive undoes the platform's turn in `change` and
  keeps `aria-readonly`; a control that must not move is `disabled`. The alternative — accepting the turn and reverting it in a
  later render — is the flicker the controlled path already avoids.
- **`value` takes a getter.** `value: checked()` freezes a controlled switch at the value it was built with, because the
  options object is read once; `value: () => checked()` is what the state then follows, the same shape `createRadioGroup` takes.
  A controlled host that ignores the request gets its own value written back over the platform's turn.

**The polyfill does not survive a bundler, and the reason is worth the paragraph.** `input-switch-polyfill` 1.12.0 is 7 037 B
of JS (2 194 B gzipped) plus 2 558 B of CSS (911 B), and it finds its own stylesheet with
`fetch(import.meta.resolve("./input-switch-polyfill.css"))`. Imported as a package, Vite pre-bundles it into
`node_modules/.vite/deps`, so that resolve points at a directory with no CSS in it: the module still upgrades the markup
(`class="switch"`, `role=switch`) but the sheet never arrives, and the computed `appearance` stays `auto` — a checkbox that
announces itself as a switch and looks like one too, which is the one combination nobody wants to ship. `optimizeDeps.exclude`
does not fix it either: the module is then served raw, but Vite serves a `.css` request as a JavaScript module, so the fetch
returns `import { }`, `replaceSync` takes it as one junk rule, and the sheet is worse than absent. The route that works is the
polyfill's own "static copy": its two files in `public/`, loaded as a `<script type="module">` by a browser whose
`HTMLInputElement.prototype` has no `switch`. That is what `apps/ui`'s `native-switch` starter does, and Vite refuses to import
a `.js` from `public/` as a module, so the tag is the only shape that compiles.

Numbers: Chrome 156.0.8078.48 has no `switch` in `HTMLInputElement.prototype`, so every test in the suite takes the polyfill
path — the upgraded rail computes to `appearance: none` and `2em` of the label's font, and the input keeps the platform's
behaviour throughout. `packages/headless` 1 525 to 1 534 tests (nine: the markup and the label, the click, Space exactly once,
`disabled`, `readOnly`, controlled refused and accepted, the programmatic write), `apps/ui` 1 053 to 1 059 (six on the starter:
the markup, the upgrade through `vi.waitFor`, the click, Space, the controlled re-render, `disabled`), the site's 121 untracked
reads unchanged, and the two vendored files are `public/` assets rather than 9 595 B of the bundle.

What is left is the rest of the platform: the native input gives `:user-invalid`, `:placeholder-shown`-style form state and
`<form>` participation that the div cannot, and nothing in the kit reads either yet. The `switch.react-aria.*` scenario
divergences in `test/switch.browser.test.tsx` are exactly the native-input expectations (`NATIVE_ATTR`); the native primitive is
the path those four scenarios would close, which is a slice of its own.

### Third pass: the part reads its values at the attribute (2026-12-01)

The recipe the trace pointed at, applied to the seven triggers that render a `Button`: the primitive's props object is
hoisted once (`const trigger = menu.triggerProps`), the fallback writes each value as an attribute — `id={trigger.id}`,
`aria-expanded={trigger["aria-expanded"]}`, `onClick={trigger.onClick}` — and `merge` stays only as the props a caller's
`render` receives (`renderPart(props, merged, …)`). The values are read in JSX, where the compiler wraps each read in an
effect, instead of being collected by Solid at creation from a view whose getters read state.

Converted: `select`, `date-picker`, `menu`, `tooltip`, `popover`, `command-palette`, `drawer`. Their browser tests pass
one file at a time (125 tests; the seven in one run take the browser worker down on a loaded machine, the smoke's own
note), and `bun run test:site` is green.

Sink **22 → 15**, the site **121 → 94**; `UNTRACKED_BUDGET` is 94. The `merge` warnings are gone except the menubar's ref.
What is left is the `version` cluster (`DatePicker` 3, `Menu` 2, `Select` 1, `Combobox` 1, `Modifiers` 2) — a controllable
read at creation, not through a part's spread, and the trace for it needs the probe to survive the page's own navigation —
and the anonymous `<For>`/`<Tabs>`/`<Accordion>` five.

## The native controls, and the switch that is only a fallback (cssints-lcj8, 2026-12-01)

The Chrome guide _Brand-Consistent Forms_ (Modern Web Guidance, 2026-11-03) is right about what it covers: `accent-color`
on a container recolours every native control the UA draws, and `color-scheme` makes the UA draw the parts for the right
scheme. It is also a ceiling, and a design system meets it at four places. The tick of a checkbox, the dash of
`:indeterminate` and the dot of a radio are the UA's drawings: an accent moves their colour, not their shape. `:disabled`
is the UA's fade. And under `forced-colors` the accent is ignored outright, so a control drawn out of an accent colour and a
custom image has nothing left. `@cssints/forms` is the four places: `forms({ accent, surface, line, ink, radius?, size? })`
gives `checkbox()`, `radio()`, `switch()`, `range()` and `progress()`, each a class per control.

**Per control, not per container, and the engine is why.** `within()` takes a state wrapper or `attr()`, not a selector
string, so a plugin cannot style descendants by type: there is no container class that reaches `input[type=checkbox]`
inside it. Every class therefore goes on the control itself, which is the shape `@cssints/headless` already has (its
primitives return attribute objects per element), so the two compose without a prop that says "put this on the input".

**The switch is a fallback, and this is a reversal.** The first draft made the rail the one look in every engine, on
purpose. That would have been wrong twice: `accent-color` already tints Safari's own `<input type=checkbox switch>`, so
the native control plus the accent _is_ the brand-consistent form; and no CSS can ask whether an engine draws the attribute
— there is no `@supports` for an implementation — while `appearance: none`, the first line of the rail, is exactly what
erases it. A class that always applies would silently replace the better control in the one engine that has it. So the host
asks `hasNativeSwitch()` (`Object.hasOwn(HTMLInputElement.prototype, "switch")`, false without a DOM) from
`@cssints/forms/runtime` and spreads `switch()` only when it is false; where it is true the accent colours the platform's
switch. The predicate needs its own subpath because an import with the attribute is build-time and the engine removes it
from the client — and a factory returning members must be a definition site (fonts' shape: a module of its own, imported
with the attribute), since the engine records a plugin value's site as a definition and a client module cannot reach it.

**What the platform keeps, and what the package owes it.** The element stays native: the form value, the label, autofill,
Space, the focus ring and the range's track are the platform's. The package owns the tick (an SVG in `--forms-tick`, so a
host can replace the one white it cannot take from the options), the dash, the dot (an inset shadow of `surface` inside an
accent ring), the rail, and `:disabled`. Under `forced-colors: active` every class returns `appearance: auto`,
`background-image: none` and `accent-color: auto`: the platform's own control, which is the only drawing that mode can
still carry. The numbers: 1 335 B of CSS for the checkbox (the tick's data URL is a quarter of it), 795 B for the radio,
937 B for the rail, 89 B and 86 B for `range()` and `progress()`, each figure the class's rule plus the custom properties
it reads. `apps/ui`'s starter drops the vendored `input-switch-polyfill` for it — 7 037 B of JS (2 194 B gzipped) and
2 558 B of CSS (911 B) — and the theme's two pairs are checked: the accent on the surface is 4.85:1 in the light mode and
3.57:1 in the dark, the ink on the accent 4.85:1, all over the 3 that WCAG 1.4.11 asks of a graphic.

What is left: the rail's thumb follows a click, not a pointer — the polyfill could be dragged, and a drag is a runtime's,
not a stylesheet's (the state half of it is `@cssints/reactive`'s). And a custom range track is a different control: the
track and the thumb are engine-specific pseudo-elements, `accent-color` is the guide's own answer for the native one, and
a design that needs its own is `@cssints/headless`'s slider over styled elements.

## The fallback rail's drag, and the click that would undo it (cssints-vw8q, 2026-12-02)

The previous entry ended on the one thing the rail could not do: "the rail's thumb follows a click, not a pointer — the
polyfill could be dragged, and a drag is a runtime's, not a stylesheet's". This closes that line and does not edit it.
The runtime is `attachSwitchDrag`, spread only where `hasNativeSwitch()` is `false`: Safari's own switch already
drags, and a gesture that reimplemented it there would fight the control the platform draws.

**The gesture is a machine, and its hardest state is the click it must ignore.** `specs/patterns/switch-drag.qnt` is a
pattern, not an APG page — there is no switch drag in the APG — and it models the phase (`idle`, `pressed`,
`dragging`), the value at the press (`from`), the 4 px threshold (`moved`), the midpoint (`crossed`), and `suppressed`:
the click a browser sends after every pointer release, which on a checkbox toggles. Without that state a drag that
turned the switch on is turned back off by its own gesture. `@cssints/forms`' `switch-drag.ts` is the machine on
`@cssints/machine` (`createSwitchDrag()`, `switchDragDefinition`, both from `@cssints/forms/runtime`), and the click
handler reads `suppressed` instead of carrying a second boolean: the one-shot flag is the state. A release from a drag
writes `input.checked` and dispatches `input` and `change` (one turn for the primitive), then cancels the platform's
click with `preventDefault()`, which is also what puts the platform's own flip back; a press that never travelled
cancels nothing, because that click is the turn. And the click really is always there in a browser: driven through CDP,
a captured release _outside_ the rail fires `click` on the input all the same, so "no click is coming" decided by
geometry would have double-toggled the switch — the first attempt did, `checked: true` after the commit and `false` when
that click went through. What a release that fires no click leaves behind is settled by the next press anywhere or key
on the input instead, which cannot race the platform's click because that one is dispatched in the release's own input
sequence.

**The model has three actions where a parameter would do, and one rule that moved.** The generator takes one nondet per
action and no parameters, so `move(distance, past_midpoint)` is two actions: `move_near` (under the threshold, no
op) and `move` with `across` as its nondet choice. That left `move_near` without a midpoint to read, so the crossing is
written only by a move past the threshold — a jiggle under 4 px is the same state, and the machine does the same
(`crossed: beyond ? pastMidpoint : crossed`). The first draft wrote it on every move; the differential walk caught the
divergence inside the first alphabet pass, which is the argument for the walk rather than the scenarios alone. Four
invariants have teeth on hand-built states: a drag is past the threshold, a gesture holds the value it started with,
suppression exists only after a release that read the midpoint and says what that release did, and `crossed` is only a
state that dragged. 44 states are reachable in the bounded exploration; 168 lines of spec, ten scenarios.

**The scenarios run against the machine, not a DOM.** `specs/patterns/switch-drag.qnt`'s bridge exports the vocabulary
once (`press`, `move` with `distance` and `pastMidpoint`, `release`, `cancel`, `click`, `prop disabled`) and two
targets: `switchDragBridge` turns a step into a spec event, `switchDragDriver` sends the matching event to a machine
passed in structurally (`send`, `getState`), so `@cssints/apg-specs` imports no implementation. All ten scenarios replay
green against both the generated model and `createSwitchDrag`, and a 12-run, 30-step seeded differential walk keeps them
honest. The DOM half is `apps/ui`'s `native-switch` browser test, which drives synthetic `PointerEvent`s: a drag across
the midpoint turns on once (`checked` flips, `onValueChange` hears one `true`, and `input.click()` after the release
changes nothing), a drag that comes back commits nothing and still swallows the click, a press that does not travel is
the platform's click, `pointercancel` restores the rail and the value, and `:dir(rtl)` drags from its leading edge.

**The rail is one custom property and one attribute.** `--forms-at` is the thumb's leading edge in px,
`(clientX - left) / width * height`; `data-forms-side` says which side of the midpoint the pointer is on, and the
class paints the fill leading up to the split point — `line` for `off`, `accent` for `on` — with `:dir(rtl)` mirroring
the offset, because a box-shadow offset is physical while the fraction is measured in the element's own direction. The
rail has no transition while it drags, or the computed shadow would lag the pointer by 120 ms. The switch class grew from
937 B to 1 413 B of CSS (+476 B for four rules, the attribute and the RTL pair). The adapter's `try` around
`setPointerCapture` exists because a synthetic pointer is not an active one; it is why the file is plain code in both
gates (`plainCode` and the diff check's exclusions), like `cssints/src/runtime.ts`.

Numbers: `dist/runtime.mjs` is 9 621 B (3 037 B gzipped) and imports `@cssints/machine` (12 952 B, 3 611 B gzipped); the
whole package is 32 042 B in four files (`index.mjs` unchanged at 4 824 B). One press-move-release-click through the
machine is about 2.4 µs (10 000 gestures in 21–25 ms). `packages/forms` 38 assertions in the engine script (five new, the rail's
rules) and 38 in the gesture script with ten replayed scenarios; `packages/apg-specs` 1 097 to 1 116;
`packages/headless` unchanged at 1 534; `apps/ui` 1 063 to 1 069 (six); the site's 94 untracked reads unchanged.

What is left is the gesture's physical range: one inset shadow paints one region, so the split follows the pointer
rather than a thumb of its own width travelling ahead of it; touch, a long press, momentum and `prefers-reduced-motion`
are not modelled; and the native switch's own drag is the platform's, which is the point of the gate.

## The component's anatomy, drawn from the component (2026-12-02)

React Aria's component pages show a picture of the anatomy: a label in a gutter, a leader, a dot on the part it names.
Theirs is an SVG drawn once. Ours is DOM, measured from the component it is explaining, because the parts already say
what they are: every starter emits `data-part` (`field`, `label`, `input`, `hint`, `date-picker-grid`), and
`render.tsx` guarantees a `render` replacement keeps it. So `<Blueprint parts={[...]}>` names parts, not pixels, and an
anatomy cannot drift from the code it sits beside: `Field`'s `Anatomy` story is the site's page and a story tab from one
source (`#field--anatomy`).

The geometry is three rules and four constants (4 px inset, 8 px between stacked labels, 6 px leader gap, 2 px edge
clamp). A side's labels sort by their targets' anchors and are pushed along past the label above, so a side never
overlaps. The leader leaves the label's inner edge and stops on the part's border, clamped into the part when the label
had to move. The dot sits on that border. The gutter is the stage's **padding**, so a label never moves the component —
no measure-pad-remeasure pass, no thrash: the component's box is stable and every offset is one `getBoundingClientRect`.
A part that holds nothing but text is aimed at its text (a `Range` over its contents, so `Label` points at the word and
not at the middle of a full-width row); a part that holds parts is aimed at its middle; an `input` has no text node to
measure and answers with its box. A part with no layout (the field's hidden `error`, a closed panel) gets no label and no
dot rather than a dot in the corner. The stage is re-measured on its own and its children's resize.

`@cssints/graph-layout` was the first thought and is the wrong tool: it is the layered pipeline, its `label()` wants a
`Graph`, a `Layout` and a `Placement`, and it returns orthogonal channels between layers. A blueprint's leaders are one
axis-aligned segment each, and its only crossing problem is 1D — sort the labels by their targets. The rung to climb for
it is an anatomy whose leaders must route around boxes (nested sub-parts), which no component page has yet.

Numbers: `apps/ui/src/docs/blueprint.tsx` 278 lines / 9 806 B, its sheet 33 lines / 754 B (no new dependency, no new
package; it is docs chrome, not a registry item), the oracle 218 lines. `apps/ui` 1 069 to 1 073 tests; the site's 94
untracked reads unchanged, its story walk and the forced-colours pass green. The suite's two reds on this machine
(`menubar` focusgroup, `tabs` tab order) are the stand-in Chromium build 1200, not the change: no browser is installed
here and installing one is forbidden, so the browser tests ran against the copy under
`development/light-work/pw-browsers` with symlinked revision names.

## The blueprint's sides are logical (2026-12-02)

A blueprint names `inline-start`, `inline-end`, `block-start` or `block-end`, and `relayout` reads the stage's computed
`direction` once per pass into one of two four-entry maps. The inline axis follows the page, so an anatomy whose page
turns RTL mirrors with it, labels and dots together, without the caller choosing a side twice. The block axis does not
move: a vertical `writing-mode` would move it too, and an anatomy of a sideways component is another picture, not a third
map. One test covers it — an RTL stage puts the `inline-start` label to the right of the part and its dot on the part's
right border (`apps/ui` 1 073 to 1 074).

## The inspector: a machine as a graph, and the live state on it (cssints-mpi1, 2026-12-02)

`@cssints/machine-inspector` is the 35th package: what XState calls `@statelyai/inspect`, for our machine — the states and
transitions as a graph laid out by `@cssints/graph-layout`, the live state, the step log and the events the current state
accepts. No DOM and no styling: `vp pack` does not run Solid's compiler, so a published package cannot ship JSX, and a kit
draws the frame (that is also why `packages/ds` stays private). `transitionsOf(definition)` is the one reading of the
definition — `on` entries and `after` timers, the guard flag, in declaration order — and both halves are built from it.

`diagram()` is boxes from `place`, routes from `route`, and one line per pair of states because a drawing shows one. The
pair is keyed in **model order**, not in the transition's direction, because `route`'s ids are the effective ends after
`breakCycles` has reversed the backwards edges: bundling by `from>to` would have produced two lines for one pair in two
directions and lost the bundle. So a line's `source`/`target` are the ends it is _drawn_ between, and the transitions
behind it are listed on the edge — `edges[].transitions` — each with the state it really leaves and enters. A kit reads
the arrow from there, which is the only honest answer for a bundle that carries both directions (the fetch machine's
`loading > loaded` carries `RESOLVE` forward and `FETCH` back).

One trap cost a round: `layout().ranks` is the rank _within_ a layer, not the layer index, so `nodes[].layer` comes from
`laid.layers` and its position — the first draft read `ranks` and the test's `[0, 0, 0, 1]` was right about the API and
wrong about the drawing. `inspect()` runs `createMachine` with an `onTransition` hook, keeps the log at 50 steps by
default, and `frame()` answers `current`, `last`, `log` and `canSend`; `send` notifies once per delivered event, and a
rejected one (a false guard) is a step with `taken: false` rather than silence.

Numbers: `dist/index.mjs` 5 211 B (1 858 B gzip), the types 4 361 B, 294 lines of source and a 102-line test; the fetch
machine draws 4 states and 4 lines; `bun run build:packages` 35/35; `bun run release:check` stages all 35 and its one
problem is the expected one — the package is not on npm yet, and a trusted publisher attaches only to a package that
already exists, so the first `npm publish --access public` from `.publish` is by hand, before the release pull request.

What is left is the skin (a page that draws `frame()`: the diagram item's SVG pattern, the current node, the last edge,
`canSend` as buttons, the log beside it) — its own bean.

## The inspector's skin: the state ringed, the events as buttons (cssints-ziv1, 2026-12-02)

The kit's half of `@cssints/machine-inspector` is a starter, `apps/ui/src/registry/machine-inspector/`: the frames the
package returns drawn by the **diagram starter**, so the keyboard, the live region, the arrowheads and the crossing cutouts
are its own and the skin adds two things. A ring over the box of `frame().current` (a layer, because a node is the
starter's own button and a skin cannot repaint one from outside without editing it), and a panel with the current state, the
events `canSend` accepts as buttons that `send` them, the last step and the log. The edge labels are the bundle's events,
with `?` on a guarded one — the place where `edges[].transitions` earns its keep, since a bundle that carries both
directions cannot be read off `source`/`target`.

Two things came out of the picture, not the code. A label without a band is drawn _along_ the diagonal line, and this
machine's short edges put "RESOLVE · FETCH?" across the nodes; the skin now gives every edge a band at the middle of its two
boxes, above the line. And the boxes are 168×48 with 28/120 gaps, not the package's 144×44 default: the default graph is
readable as a graph and cramped as a page.

The last edge is marked in the panel, not on the line: the line belongs to the diagram starter, whose route is its own, and
a kit that wants a recoloured edge reads `edges[].transitions` and draws its own SVG. The starter ships 201 lines of
component, a 28-line story and a 117-line test; the item is in the catalog (`r/machine-inspector.json`, 76 608 B, with
`@cssints/button` and `@cssints/diagram` as registry dependencies). `apps/ui` 1 072 to 1 074, the site's 94 untracked reads
unchanged, and `#machine-inspector--default` renders with the ring on `idle` and moves it to `loading` on the first `FETCH`.

## The tablist's polyfill was one stop late (2026-12-02)

The two reds in `apps/ui`'s suite were not the stand-in browser after all. **`menubar`** asserted a native-only fact — "the
engine writes no `tabindex`" — and failed where the `focusgroup` polyfill decorates the items instead; the test now branches
on `supportsFocusGroup()` and checks each provider's own contract (none on the native path; exactly one `0` and the rest
`-1` on the polyfill's). **`tabs`** was two things at once: its Tab walk started by _forcing_ focus on the first `<button>`,
which under the polyfill is a `tabindex="-1"` item, so a programmatic focus was counted as a Tab stop — the walk now starts
before the component and follows Tab in, and a Tab stop is what the engine says is tabbable.

Behind that second one was a real defect. The polyfill decorates the item collection it was constructed with, and the
owner's ref can run **before its items' refs**: a tablist that a mode switch mounted (the wide panel after the narrow
accordion) stayed undecorated, so four plain buttons were four Tab stops until the first focus arrived and the polyfill
caught up. One microtask reconcile in `focusGroupPolyfill` — `group.update({})` when the render that filled the collection
is done — fixes it for every widget on a browser without the feature, not just the tablist. Measured on the mounted page:
before the fix the walk from `body` was `tab-0` (undecorated, `tabindex` absent), then `tab-1` (`0`), then the panel; after
it, `tab-1`, then the panel.

Numbers: `apps/ui` 77 files and 1 076 tests, **0 failed** (1 074 before these two); `packages/headless` 1 508 passed and
1 260 skipped on the same browser; the comment budget unchanged at 6 876 after the two explanations moved into block
comments; `@cssints/headless` takes a patch changeset for the reconcile.

### `@cssints/reveal`: the held frame, on paper and under the keyboard (2026-12-03)

The article (<https://morello.dev/blog/rewriting-awesome-reveal>) is a rewrite of react-awesome-reveal into a
zero-dependency core over IntersectionObserver and the Web Animations API, and most of it has no consumer here. Our
hiding is opt-in by the script (`data-reveal` on `<html>`), so unattached server markup is never held and the pure-CSS
hold the article needed for it has nothing to do; a framework package per framework is not a shape this repository has,
because the CSS is the feature. Two details were real gaps, and both now sit in the same `@supports not` block:

- `@media print` drops the animation (`animation: none`). A reader of paper cannot scroll, so an entrance held below the
  fold printed as an empty block.
- `:focus-within` runs it. A keyboard user tabbing into a held element landed in a box at opacity 0.

`test/reveal.mjs` asserts both rules in the emitted sheet, per target set, so a target that has the feature carries
neither. The behaviour — opacity 1 under `emulateMedia({ media: "print" })`, and 1 after `focus()` from inside — is in
`test/browsers.mjs`, which needs an installed browser.

What the article argues for that we do not have, recorded rather than ported: `cascade` (a stagger) needs
`sibling-index()` in the value grammar, and the twin answers today with `sibling-index() is not a math function`
(Baseline 2026-08-18: Chrome 138, Firefox 154, Safari 26.2); and a gzip budget for a runtime beside `test/perf.mjs`,
which measures per-module cost and not bytes.

### `cascade()`, and css-values-5's sibling functions in the value grammar (2026-12-03)

The stagger the article calls `cascade` is the one shape of it we could not draw: a list's children enter one after
another, and CSS has no index without a script. `sibling-index()` and `sibling-count()` (css-values-5, Baseline
2026-08-18: Chrome 138, Firefox 154, Safari 26.2) are that index, and the engine answered
`sibling-index() is not a math function` — the math functions are a closed set in `twin-core.ts` (`MATH`), not a table
from mdn-data, so a value the grammar did not know was unrepresentable.

Both functions are in the set now, typed as numbers (they are integers, and a calc type has no integer), and the call
site answers `takes no arguments` for anything but `)`. `css.ts`'s `MathFn` union carries the names for the type-level
twin; the shared case table (`test/cases.ts`) holds four accepted values and one runtime-only rejection, because the
type-level path reads a call's arguments as balanced tokens and cannot count them.

`reveal()` and `appear()` gained `cascade(<time>)`. The delay could not be a method's own declaration: the kernel prints
the `animation` shorthand, which sets `animation-delay` too, and a member may not set a property its kernel sets. So the
kernel reads `--_c` into `animation-delay` (after the shorthand, as every longhand there) and the method writes
`calc((sibling-index() - 1) * <time>)` into it — the same var idiom as `--_d`, `--_e` and `--_g`. An engine without the
sibling functions drops the declaration as invalid at computed-value time, and the entrance plays unstagged.

## Dependency update: Effect 4.2, Vite+ 1.9, and the four things that broke (2026-12-05)

Effect **4.1.5 → 4.2.0** (with `@effect/platform-node` and `-bun`), `@effect/tsgo` **0.57.0 → 0.76.0** (the
patched compiler answers `tsc --version` = `7.0.2+effect-tsgo.0.76.0`), `vite-plus` **1.8.0 → 1.9.0** with its core
`8.3.8001 → 8.4.0` and vitest **5.1.1 → 5.1.2**, `solid-js`/`@solidjs/web` **2.0.3 → 2.0.4** (with
`@solidjs/compiler`/`babel-plugin` 2.0.3), `playwright` 1.65.2, `oxlint` **1.94 → 1.96**, `@interfere/landmines`
**0.3.1 → 0.4.0**, `@changesets/cli` 3.1.0, `@types/node` 25.9.12. The Effect bump needed no code change: `typecheck`
(51/51, every Effect diagnostic as an error) and the mcp/apg-specs/cssints suites passed on the first try.

Four things came out of it, and each is a lesson rather than a version number:

**`defineConfig` from `vite-plus` sees another copy of Vite.** The core is installed twice, peer-resolved — the app's
`vite` alias and the one `vite-plus` depends on — same 8.4.0, different module identity, so the plugins (typed by one
copy) are not `PluginOption` of the other. tsc 5.9 reports it as `TS2321 Excessive stack depth comparing types` (the
comparison explodes before the real message). Six app configs now import `defineConfig` **from `vite`** (the alias,
which is the core), and the one config that needs a `test` block — `apps/ui/vitest.browser.config.ts` — keeps
`vite-plus` and asserts its plugin array to `PluginOption[]`. The docs' own guidance: "an unrewritten `vite` import still
resolves through the alias".

**`browser.isolate` left vitest 5.1.2's types** (the top-level `isolate: true` already did the job), so its two comment
lines went with it and the `apps/ui` comment-budget ratchet is 2 852.

**oxfmt now aligns markdown tables.** Ten files — the release `CHANGELOG`s and three `packages/headless/docs` pages —
reflowed, 117 lines added and 87 removed, and `fmt:check` is the gate that says so.

**landmines 0.4's `no-unsignaled-poll` caught the blueprint's test.** That file's bounded `waitFor` (an rAF loop with a
deadline) had never been looked at: the slice that wrote it ran `lint`, not `lint:flakes`. It is now a
`ResizeObserver` promise — the test waits on the signal that announces the change, exactly what the rule asks for.

Green: `build` 42/42, `build:packages` 35/35, `typecheck` 51/51, `lint` 0/0, `lint:flakes` 0/0, `lint:comments` 6 874,
`fmt:check`, `apps/ui` 1 076, `@cssints/apg-specs` 1 116, `@cssints/headless` 1 508, `@cssints/mcp`, `cssints`.

Two reds are not this change: `apps/docs`' playground test wants a project per page and the tree has 126 pages against
36 examples plus ~35 skips (a docs-content gap that predates the update; `docs.yml` deploys without running it), and a
`bun run test` over all 88 tasks killed `apps/ui` with SIGKILL (137) under the load — alone it is 1 076 green.

### floating-ellipsis: the CSS half is already ours (2026-12-05)

<https://github.com/gkurt/floating-ellipsis> is a measuring truncation runtime — an ellipsis at any position, balanced
gaps, kept words, short forms, snapping, lists, glyphs, a DOM-free `elideText` and framework bindings — and its own
`fallback.css` (what shows before the script runs) is the four declarations we already document as the way to clamp text:
`display: -webkit-box`, `-webkit-box-orient: vertical`, `-webkit-line-clamp: N`, `overflow: hidden`, with
`text-overflow: ellipsis` and `white-space: nowrap` for one line. Built through the plugin,
`cn(css.display("-webkit-box"), css.WebkitBoxOrient("vertical"), css.WebkitLineClamp(2), css.overflow("hidden"))` emits
exactly those and warns for nobody (docs/API.md's clamp section, cssints-l54z).

So there is nothing to port, and `cssints-1l13`'s scrap stands with a second data point instead of a guess: everything the
library adds past that CSS is measurement of laid-out text, which a value compiler must not do. The one-line sugar the old
bean left open (`clamp(n)` for the four declarations) stays unbuilt — a user writes that `cn()` once, and a package would
need its own first publish for it.

Two things worth keeping. The library's fallback is keyed on an attribute the instance sets (`:not([data-elide])`), the
same opt-in shape as `@cssints/reveal`'s `[data-reveal]`: hide nothing until the script that will unhide it is there. And
its `lines: 'fit'` is `line-clamp: auto` with height-based clamping, `preview` in Chrome, Firefox and Safari (BCD
8.1.3): a watch item, three declarations the day an engine ships it, already a row in `docs/research/unshipped-specs.md`.

## Three "verified UI" projects, measured (2026-12-05)

Read for the question TanStack's Oracles post puts plainly: once agents write faster than we
review, what makes a check trustworthy? `docs/research/verified-ui.md` has the detail; the
numbers, from a clone that was built and run:

- **LeanUI** (`wieslawsoltes/LeanUI`, main `f276569`): 238 TS files / 177 918 lines, 48 presets,
  `npm ci` + `npm run build` **2 m 30 s**, tests **204 pass / 4 fail** across 12 workspaces,
  `lake build` **12 s** (Lean 4.14.0), `verify:lean` green on the 9 committed examples. The
  browser kernel is vendored `@live-codes/lean-wasm` (124 KB, **not on npm**) over `cauli/lean4`:
  `lean.wasm` 96.2 MiB raw / 16.5 gzip. The proof path is real; the bridge is not — Lean and JS
  each translate the same expression, and nothing compares them. Their own `Canvas2DStudio`
  preset fails to prove (`omega could not prove`), which is what a fixed tactic battery does.
- **Falkara** (`falkara/workspace`): 221 `.lean` / ~44 000 lines on Mathlib `v4.36.0`, 9 CI
  workflows; layer direction enforced by `linter.directoryDependency`, axioms audited to
  propext/choice/Quot.sound, and a `Certificate/` proving the lowering keeps meaning. That
  certificate is the piece LeanUI lacks.
- **Oracles**: law/model/history/driver/check plus two things we never do — calibration and gap
  investigation. Their case: one stronger check turned **26 of 378** already-passing histories
  red without a new history.

Our side, for comparison: 54 Quint specs, 87 scenario files, 531 lines of replay in
`packages/apg-specs/src/scenario.ts`, seeded walks over 400 + 120 + 120 graphs. What we lack is
the second loop: nothing asks whether a mutated widget would still pass. One script, no
dependency, and a survivor is a spec bug.

## The second loop: a mutant that survives is a blind check (2026-12-05)

TanStack's Oracles post names the loop we never closed: a passing suite says the checks were
satisfied, not that they could ever fail. `scripts/oracle-gaps.mjs` (5 mutants, two suites)
closes it for the two places we trust most. Calibration runs first — a suite that is red on
the clean tree cannot judge a mutant — then one textual mutant at a time, restored in a
`finally`, and a mutant either dies or carries `expected: "survived"` and the reason it is
lawful.

The first run: **3 killed, 1 hole, 1 equivalence**.

- `tabs/roving` — `roving()` returning `selected()` instead of falling back to the first
  enabled tab **survived** `test/tabs.browser.test.tsx` (45 tests). The rule ("a disabled tab
  never takes the tab stop", base-ui's) was written in the source and checked only for arrow
  navigation, never for a _controlled_ value pointing at a disabled tab. One test now covers
  it (`value: 1, disabled: [1]` → `focusgroupstart` on tab 0), and the mutant dies.
- `tabs/tabindex` (drop the `-1` opt-out) — killed.
- `graph-layout/no-guard` (return the swept layout even when it is worse) — killed.
- `graph-layout/single-sweep` — lawful: the published contract is "no more crossings", and
  one round still honours it. The depth is a quality choice nothing pins: `bench` measures
  **23 681** crossings in four rounds and **26 367** in one on 1000 graphs, and no test
  asserts either number, on purpose (the file's header says a check is a property, not a
  recorded output).
- `graph-layout/no-tie-break` — lawful: `Array.prototype.sort` is stable and the blocks
  arrive in model order, so the position tie-break restates the order the array already has.

The cost is the suites themselves: `tabs.browser.test.tsx` is 37 s per run, so the two tabs
mutants plus calibration are 1 m 51 s; the graph-layout mutants are 0.7 s in total.
`--self-check` (byte-exact apply/restore, every `find` occurring once) needs no browser.

### effect/ui on Solid: the seam is the view language, not the renderer (2026-12-05)

`packages/effect/src/ui` of 4.2.0 (the sources sit in `packages/cssints/node_modules/effect/src/ui`) is not a React-shaped
library: a component is a value of Schemas plus pure `init`/`update`/`view` (`Component.ts`, 6958 lines), a view is a
value tree (`View.Node`), and the virtual DOM is one runtime behind that contract (`internal/kernel.ts` 2162 lines,
`Renderer.ts` 1076). Its header is explicit: a message re-runs only the receiving instance's view, and a child re-renders
only when its props change, compared shallowly — the diff is already bounded by components. `Renderer.Host` is public
("switching target is a Layer swap"), but the diff and placement are not.

The public seam works: a spike defines a real component outside the package, calls `Component.Members.view(model, props)`
and gets a `View.Node` tree — `{ tag: "div", children: [{ tag: "span", children: ["count: 3"] }] }` — with `init` and
`update` returning the public `Next` (model, commands). Commands are `Issued` values carrying an Effect, so a runner can
start one whose requirements are `never`. Queries, shared reads, layers, features, slots, lazy loading, hydration and the
server renderer stay internal.

The wall is the view, not the renderer. `view(h, model)` is handed a concrete model, and `h`'s children accept strings and
nodes only (`View.ts` runs a function child through `toNode`, which returns the function as a node). A runner that does not
re-run `view` therefore cannot be fine-grained: Solid's granularity needs every dynamic read to be a computation. Two
ways to write that: an accessor convention (`h.text(() => model.count)`, Solid's own props shape) or a compiler that
rewrites `h.el("span", model.count)` into one, as Solid's JSX compiler does. Without one of them a Solid runner has to
call `view` again on every model change and patch the result — the same virtual DOM under a different name.

With the accessor convention the mechanism is small and it works. A headless prototype (solid-js 2.0.4, `solid.dev.js`
with its diagnostics on, a fake host of nodes) keeps the model as one immutable signal for the message log and time
travel and projects it through `createStore` + `reconcile` for the DOM; `view` runs once in a `createRoot` per instance,
function children become `createEffect(accessor, setText)`, child props are getters over the parent's store, and message
handlers carry message data. One click on a counter: two text writes (the two nodes reading the count), no node rebuilt,
the child never re-rendered, both views built exactly once, no `STRICT_READ_UNTRACKED`. The prototype is a throwaway in
the opencode temp directory, not in this repository.

What would have to be written or kept twice: SSR and hydration (`HtmlServer` 330 lines + `HtmlHydrate` 972 + the state
restore and marker protocol are written against the kernel's tree, and Solid has its own), the commit phase with
controlled properties, transitions, `viewTransition` and the head fold, and the ordering rule that a parent renders
before its child so `update` reads current props — the last one simply disappears when props are getters. Canvas (972)
and a terminal host can survive if the runner builds nodes through `Host` rather than `@solidjs/web`, since Solid's core
is DOM-free; JSX is not.

Verdict: this is not "rewrite effect/ui on Solid". It is a second runner behind the same component contract — the vdom
stays for SSR, canvas and terminals — and its first step is a reactive view language, not a renderer. Recorded in
`cssints-kmex`; the runner is `cssints-zk3k`, a draft, because the view language is a change to effect/ui's public API and
belongs in its repository.

### effect/ui on Solid: the two routes, measured (2026-12-05)

Built both against one runner — a throwaway in the opencode temp directory (happy-dom for the DOM, solid-js 2.0.4 dev
build with its diagnostics, no framework browser). The example is a counter with a dynamic count, a parity text, a child
component fed a derived prop and a `show` at two; the two views differ only in their `() =>`s.

The compiler route is `oxc-parser` over `view.toString()`, wrapping `h.el`'s children (after the tag), `h.show`'s
condition, `h.child`'s property values and a builder's `.attr`/`.children` arguments, and skipping literals, functions
and nested builders. 337 characters in, 369 out, 0.3 ms steady per view.

Both mount to the same DOM and stay equal through three clicks: three text writes per click each (count, parity, the
child's double), the same text node kept, the `h1` untouched, views built once per component (two per app, zero re-runs
across the clicks), the `show` appearing at the threshold. Without the compiler the plain view is a silent bug: the click
dispatches, the model changes, and the count stays `count: 0` with no writes at all.

So the runtime is identical and the question is only where the `() =>` lives. Hand-written: zero build, and a missed
thunk is a silent static value (four of the example's five arrows were hand-written ones). Generated: the compiler must
know the API's call shapes — `.on`'s message is not lazy, `.children`'s children are, `.attr`'s value is, a nested `h.el`
is not — which JSX would not have to. The compiler route is the only one that keeps effect/ui's view code looking like
it does today, at the price of a build step in every consumer.

### effect/ui's runtime against tea: four modules, three confirmations and one gap (2026-12-06)

Now that csssky runs on `@cssints/tea`, the four runtime modules of `effect/src/ui` (4.2.0, 13 984 lines together:
`MessageLog` 2525, `Query` 7333, `Router` 2836, `Virtualizer` 1290) read as the same problems solved at another
scale, against a runtime of 1015 lines with no Schema and no Effect underneath. The question was narrow: is there
anything tea should take?

**`MessageLog` is the same log with a different owner.** effect/ui's is a development and test hook, off by default
(`noop`, `enabled: false`, and the runtime checks the flag before it builds an entry, so an app pays nothing). Its
sinks are a `memory({ size })` ring buffer, `socket(url)` to a devtools process, and `fanout`. Entries are typed
lifecycle events — `Mounted`, `Update`, `PropsChanged`, `QueryChanged`, `CommandStarted`/`Ended`,
`SubscriptionStarted`/`Stopped`, the layer and mount steps, fetches — and each carries `seq`, `at` from the `Clock`,
`session`, `path` plus `instance` (a path can mount again before the instance that was there logged `Unmounted`),
`causedBy` (the `seq` of the fact a consequence follows from, however many steps lie between), and the component's
Schemas, which encode it for the versioned `Wire` when it leaves the process. `Story.fromLog` re-runs a logged session
purely and reports the first divergence.

tea arrived at the same two mechanics for a narrower purpose. Its `seq` is outside the array index for exactly the
ring-buffer reason ("a bounded window drops entries and keeps their numbers apart"), and `base` — the model before the
oldest kept entry — is what lets a window still rewind. The app turns the log off where it does not pay (`log: false`
on every feed), which is effect/ui's default. The difference is ownership: tea's log is a feature (Settings' Undo
rewinds it, and the model sits in each entry), effect/ui's is a hook (the message does; the model is there for the
inspector). Merging them would make every screen pay for a devtools it does not have. If tea ever grows an inspector,
`causedBy` and the lifecycle entries are what to copy; `machine-inspector` inspects machines, not instances, and no
screen has a panel today.

**`Query` is a cache where tea has a recipe.** A query is a class service with a name, argument and result Schemas and
a `staleTime`; `toLayer` attaches the fetcher; the cache keeps one entry per query and arguments, shares in-flight
fetches, refetches stale entries on demand and collects unused ones; `get`, `prefetch`, `invalidate`, `changes` (a
`Stream` of `AsyncResult`), `peek`, `patch`/`patchAll` (an optimistic write applied over the server value while the
run that declares it is queued or running, which implies invalidation), `set`, and `InfiniteQuery` for pages. Time runs
on the `Clock`, so `TestClock` drives it, and server dehydration omits entries whose Schema holds a `Redacted`.

tea's `Remote` (idle/loading/ready/failed), `query(request, run, { ok, fail })` (an `AbortSignal` and latest-wins by a
token the model holds) and `Paged` are the recipe, not the cache. The gap costs nothing here: every list has one
owner, the screens are read-only, and a host remounts on a key change, so a shared cache would only dedupe a fetch
that never repeats. Two things worth knowing rather than building: `AsyncResult` keeps the value and sets a `waiting`
flag while it reloads, and `Paged` is that split written by hand (`status` plus `more`) — if a screen ever has to show
data while reloading, that is the shape, not a new type. Optimistic `patch` is the only mechanism with no tea
counterpart, and the app has no writes for it to improve.

**`Router` confirms the boundary from the other side.** Routes are Schema values (`Route.union`, exhaustive `match`,
`printPath` as the page key); the Router is a host service (memory, static, `BrowserRouter`); the root's Model holds
the route and later changes arrive through a `Subscription`, so every route change is in the log; navigation is
Commands in the requirements, so a missing Router is a compile error at mount; `block(key, onAttempt)` holds a
navigation until its Scope closes; `settled` comes after the host handles scroll, announcements and focus; `intent`
prefetches on hover, focus and touch with a 30-second dedupe; search params are view state (`patchSearch`, and a
query's `debounce` reads typing).

tea has no router on purpose: Solid's router owns it, the route is the host's `key`, and a param change remounts with a
fresh model and an empty log. effect/ui reaches the same rule — a new path mounts a fresh page — and adds one the app
does not have: a change to the search alone updates the page in place, because the key is the path and not the whole
URL. The app keys by params only, so a search-only change would remount; it has no search, so that is a rule to
remember, not to build. `block` and the app's `useBeforeLeave` are the same feature, and the app's dispatch through
`onFlush` is what keeps the Solid one out of an owned scope.

**`Virtualizer` is the module tea could take whole, and the reason it does not need to.** It is pure arithmetic: a
Model (position, height, `atStart`/`atEnd`, lanes, gap, width, sizes by key, dataset, `epoch`, the focused item, a
scroll request, offset, length, scrolling) and the Messages a host reports (`MovedViewport`, `RequestedScroll`,
`ScrolledByUser`, `MeasuredItems` for an `epoch` and a width, `FocusedItem`/`BlurredItems`, `ScrolledViewport`), and
`plan(model, props)` returns the ranges to render and the space before, between and after them. Nothing reads a host.
Sizes are keyed and dropped when the width changes, the focused item stays rendered, and a `ScrollTo` carries an `id`
so the same target can be asked for twice.

That is tea's shape exactly (`view(h, model, props)` over one Model), and it validates the no-refs rule the dogfood
paid for: the host measures and sends, the model holds the sizes. The app does not need it yet — the feed appends 30
posts a page, the budget is measured at 200, and the sentinel is an `IntersectionObserver` with an 800 px root margin
that lives in the route. If the feed ever grows without bound, this is the component to write, and the `epoch` plus
width invalidation is the part that is easy to get wrong by hand.

Verdict: nothing to build. Three confirmations (the log's `seq`/`base` split and its off-by-default cost, the no-refs
rule with sizes by key, the router as a host service with the route in the root's model), one mechanism tea has no use
for (a shared keyed cache), and one reference for a future tea inspector.

## Dependency catalog, December 2026: two bumps held for a reason (2026-12-05)

Seven months of drift, and most of the catalog was already current. What moved: `@types/node` 25.9.12 →
**26.6.11**, `@atcute/bluesky` 4.0.27, `@iconify/utils` 3.0.0 → **3.1.8**, `@opencode/client` 2.0.26 →
**2.4.5**, `@oxlint/plugins` 1.79.0 → `1.96.0`, `@wasm-fmt/oxc_fmt` 0.2.10, `@bomb.sh/tty` 0.9.0 →
**0.12.0**, `@informalsystems/quint` 0.32.0 → **0.35.0**, `@typeonce/effect-machine` 0.40.0 → 0.48.0,
`baseline-browser-mapping` 2.11.42, `browserslist` 4.29.6, `color-name-list` 14.61.0 → **14.86.0**,
`fast-check` 4.11.0, `monaco-editor` 0.58.0, `perfect-arrows` 0.3.7, `vite-plugin-solid` 2.11.17.

Four things the bumps asked for, and each is a lesson rather than a version number:

**`@oxlint/plugins` 1.96 widened `ObjectProperty` into a union with `ObjectMethodProperty`** (`kind` is
`"init" | "get" | "set"` for both, so only `value: Expression` against `value: Function` tells them apart).
The vendored anti-slop helper `propertyName` took the narrow type and every call site inherited the
problem; it takes the union now, which is what it always read (`key`, `computed`). The vendored rules are
for local editing (`vendor/anti-slop/UPSTREAM.md` says so), and this is the second local patch after the
repair of `no-manual-tagged-construction`.

**`@bomb.sh/tty` 0.12 stops guessing the terminal.** Without `terminfo` the renderer uses the 256-colour
baseline, so the suite's exact theme colours became palette indices (`#3b`); its `update` also takes an
array of events, so a resize is `term.update([{ type: "resize", … }])`. The test now passes the profile
`detectTerminal` reports for `xterm-256color` with `COLORTERM=truecolor`, written out literally so no
terminfo file can change it.

**`@iconify/utils` 3.1.8 percent-encodes the whole `xmlns` URL** in a data URI
(`http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg`); the icons test reads the decoded SVG instead of the bytes.
**`color-name-list` 14.86.0 adds 65 names** — 32 004 against 31 939, `bloodstained` among them — and the
ten buckets are regenerated; the test's recorded counts and sizes move with the data.

Held, with the number that decided it:

- **`@openedges/elk-layout` 0.12.2 → 0.12.5**: elk now refuses `cycleBreaking.strategy = MODEL_ORDER`
  inside a nested graph with `hierarchy handling INCLUDE_CHILDREN`
  (`UnsupportedConfigurationException`), and that is exactly what `graph-layout/test/elk-compound.mjs`
  sends. The comparison is an oracle for our engine, so the oracle's old answer stays until the compound
  pipeline decides which side changes.
- **`@opentui/core` 0.5.17 → 0.9.13**: palette detection left the JavaScript stdout stream (a `stdout`
  sink receives zero bytes; the native session writes it), and `apps/csssky-tui`'s system-theme test is
  built on reading those OSC queries. Porting it is a rewrite of the test against `getPalette`, not a
  version bump — and the package is deprecated in favour of `cssints-native`.
- **Majors not asked for**: `react` 19, `typescript` 7 (the repo calls tsc 5.9 by path on purpose),
  `shiki` 4 / `marked` 18 (the docs site builds and tests green on 3 / 16).
- **`mdn-data` / `web-features` / `@webref/css` / `@mdn/browser-compat-data`**: `bun run longhands`
  reads Chrome's own expansion and this machine has no Chrome by design, so the sheet order would go
  stale. They wait for the machine that has it.

Green after: `build` 42/42, `build:packages` 35/35, `typecheck` 51/51, `lint` 0/0, `lint:flakes` 0/0,
`lint:comments` 6 874, `fmt:check`; `apps/ui` 1 076, `@cssints/apg-specs` 1 116 (and `generate:all`
byte-identical on 54 specs with Quint 0.35, `typecheck:quint` clean), `apps/csssky`, `apps/csssky-tui`,
`@cssints/tui` (bomb 0.12 + OpenTUI 0.5.17), `apps/docs` build with its five unit suites, `icons`,
`color-names` (32 004), `graph-layout`, `css-grammar`, `tools/ai-automation` 257, `cssints`.

### A third route: the model proxy, and the one line the compiler still owns (2026-12-05)

The runner can remove most hand-written thunks with no build step. A Proxy over the model returns the raw value when
Solid's `getObserver()` says a computation is reading — an effect, a memo, a list row — and an accessor otherwise. The
view body runs under `untrack`, so a bare read (`h.el("span", model.count)`, `h.each(model.items, …)`,
`h.child(Double, { count: model.count })`) becomes a computation, while an explicit thunk still reads a value inside
`() => model.count % 2`. The accessor throws on `Symbol.toPrimitive`, so a template string or arithmetic use fails at
the read instead of rendering `() => target[key]`.

Measured on the same app as the other two routes (counter, parity, child, `show`, and now a keyed list): identical DOM
at mount and through five steps; 3 text writes per increment each; `add` writes 1 — only the new row — and the old row's
`li` keeps its node at index 1; `rename` writes 1; views built once per component, 0 re-runs. Arrows in the view: 7
hand-written, 1 compiled, 4 with the proxy.

The line it cannot cross is a boolean context: a function is truthy, so `model.open ? a : b`, `!model.open`, `&&`, `||`
are silently wrong — the coercion trap never runs. Everything else (strings, arithmetic, comparisons) throws. Types can
close even that: the proxy's value is an `Accessor<T>`, so a bare accessor in a boolean position is a type error, and
`model.count()` in an expression is the honest spelling. What types cannot do is let `model.count % 2` work inside a
thunk while staying a value outside — the context switch is invisible to the checker, so the accessor stays callable
and expressions say `()`. The route also leans on `getObserver()`, which is exported but not a documented contract.

The compiler caveats from the same run: it is syntactic, so a helper that returns a builder (`buttons(h)`) looks like a
value expression and was wrapped into a text node — it needs a convention or types; and `h.each` takes a lazy list but
a row function that must not be wrapped, which the rule already distinguishes.

## Three things called "tsgo", and the one that is now aligned (2026-12-05)

The typecheck gate has been `effect-tsrs` since vite-plus 1.7 (`node_modules/.bin/effect-tsrs` **0.2.3**,
tsrs `8f135f10`), and `effect-tsgo diagnostics` is gone from it. What stayed is easy to confuse, because
there are three different things:

- **`@effect/tsgo` 0.76.0** ships no compiler: only the `effect-tsgo` CLI, which `prepare` runs as
  `effect-tsgo patch --typescript`. It patches `@typescript/native` (**`typescript@7.0.2`**), which is why
  `node_modules/.bin/tsc` answers `7.0.2+effect-tsgo.0.76.0` — and why the places that want 5.9 call it by
  path (`node node_modules/typescript/bin/tsc`). Its job is the editor's Effect diagnostics.
- **`@typescript/native-preview`** is the only source of a `tsgo` binary, and its last published build is
  **`7.0.0-dev.20260707.2`** — five months behind the stable 7.0.2, with no 7.0.2 build to align to.
- **`typescript@7.0.2`** (the alias above) supports `--ignoreConfig` but no `--lsp`, so the LSP benches
  (`packages/cssints/bench/lsp.mjs`, `bench/complete.mjs`, `apps/csssky/scripts/perf.mjs`) are the only
  callers the preview still has.

So the alignment is: the compile-time numbers now come from the stable compiler. `bench/budget.mjs` runs
`tsgo` as `node_modules/@typescript/native/bin/tsc --ignoreConfig`, and `perf.mjs`'s `types` row does the
same; the preview stays for `--lsp` alone. The `tsgo` key in `budget.json` keeps its name.

Measured: the css-grammar budget still passes against the recorded numbers (e.g. `wide.ts` **974 112** vs
960 036, +1.5%; `typed.ts` 155 283 vs 154 331), and the cssints numbers are byte-identical to the preview's
(`frame.ts` 236 230 instantiations, the same 2 errors).

Which exposed something older: **the cssints half of `bun run bench` is red, and not because of this**. The
harness passes neither `--types node` nor a target, so tsc 5.9 answers **15** `TS2802` errors (ES5 default,
`for…of` over Sets) and the native compiler **2** (`process` is not declared) on `frame.ts`, `surface.ts`,
`plugins.ts`, `plugins-defs.ts`. The `process` one dates from `6a381e2fc` (support checks read the
browserslist of the Vite root); there is no CI job running `bench`, which is why it stayed unseen. Filed
for its own pass — the flags change what the budget measures, so the two `budget.json` files need a
deliberate rebaseline rather than a quiet one.

## TypeScript 7.1.1-rc, before the entry above goes stale (2026-12-05)

The paragraph above says `typescript@7.0.2`; a day later 7.1 is at **`7.1.1-rc`** (published
2026-12-05T08:13Z, `latest` still 7.0.2), so the alias moved: `@typescript/native` is
`npm:typescript@7.1.1-rc`. `@effect/tsgo` 0.76.0 patched it — "Patched typescript at
…/@typescript/typescript-darwin-arm64@7.1.1-rc/…/lib/tsc" — so `node_modules/.bin/tsc` answers
**`7.1.1-rc+effect-tsgo.0.76.0`**, and 51/51 typecheck, lint 0/0.

The preview stays where it was: 7.1.1-rc still has no `--lsp` (`--help --all` knows
`--ignoreConfig`, nothing else), so the LSP benches remain on `@typescript/native-preview`
7.0.0-dev.20260707.2.

Measured on the budgets, which now read the compiler we ship: `typed.ts` 155 222 (155 283 on
7.0.2) and `wide.ts` 974 106 (974 112) — a hundredth of a percent, the css-grammar budget passes
untouched. That is the point of the move: the gate is tsrs on `7.1.0-beta.tsrs2`, and a reference
compiler one minor behind it can only report what the gate already knows.

### More from the runner: six routes to the same DOM (2026-12-05)

Same app, same runner, six ways to author the view; all mounted together and compared. Identical DOM at mount and
through five steps, 3 text writes per increment, 1 for `add`, 1 for `rename`, views built once, the keyed row kept at
index 1 — the runtime is not what differs.

- **Callable model.** Every read is an accessor, with no context switch: bare reads work as children, props, conditions
  and list accessors, and expressions call it (`model.count() % 2`). No `getObserver` dependency. 4 arrows.
- **Tokenized strings.** Context proxy, but a read coerced to a string returns a marker the runner binds, so template
  literals lose their thunk: 3 arrows. The cost is semantic — a read in any string context is a marker, not a string, so
  a template built outside the runner leaks `\0id\0` into whatever consumes it.
- **Tagged template** (``h.t`count: ${model.count}` ``). 3 arrows, no markers, no context dependency, explicit at the
  call site: the callable model plus a tag that keeps the accessors as values.
- **Runtime compiler** (`view.toString()` inside the runner). The compiler route without a build step, but it ships a
  parser, needs `new Function` (CSP), and must find the `h` parameter through minification. The transform is 0.3 ms; the
  parser is the cost.
- **Re-run and diff** — the vdom effect/ui already has. Zero arrows, zero compiler, and the view re-runs per change; the
  option the others are trying to avoid.

The three proxy routes share one failure: a bare accessor in a boolean context (`?:`, `!`, `&&`, `||`) is silently
truthy; arithmetic, comparison and string coercion throw at the read. Types close the boolean hole — an `Accessor<T>` is
not a `boolean` — at the cost of `()` in expressions, which the callable model makes uniform.

Best without a build: the callable model plus the tagged template — 3 arrows, no markers, no `getObserver` — with the
model typed as accessors. The compiler still buys the last three arrows and the guarantee that no read is left static.

### SSR and hydration on the runner: the view becomes data again (2026-12-05)

Tried the server path on the same runner, with Solid's seroval for the state. The view language had to change shape:
`h.el` returns a descriptor (tag, attrs, handlers, kids) instead of a DOM node, and three materializers consume it — the
DOM one with Solid's effects, a string one for the server, a cursor one for hydration. That is effect/ui's `Host` seam
coming back, and it is the real cost of SSR: a runner that builds DOM directly cannot hydrate.

The server is a synchronous walk: the same view with a plain model (bare reads are values) evaluates once, so no Solid
server build is needed; the client builds the same view with the context proxy. Props are accessors on both sides —
`propsOf` wraps constants on the server — so a child view has one spelling, `h.props.count()`.

Hydration is a cursor over the server's nodes: elements and text are adopted, the `show`'s comment brackets
(`<!--show-->`/`<!--/show-->`) are the anchors, the text effects' first run writes the same value (no write), and the
show effect skips its first apply. Measured: 0 elements and 0 text nodes created, the same text nodes before and after,
the same HTML, and a branch that was present on the server (`count` 2) keeps its `<p>`. After two clicks the hydrated
tree equals a client-only mount, 3 text writes per click.

Seroval (`toJSON`/`fromJSON`, not `serialize`, which is code) carries a `Date` and a `Map` in 225 bytes; plain JSON
turns them into a string and `{}`.

Not covered: the keyed list (`each` needs a per-row hydration protocol, the hard part), an empty dynamic text (no node
to adopt), and Solid's server build (the server evaluates once, so there is no reactivity to run).

## Argot's token pairs, and the dark theme nobody was measuring (2026-12-05)

Argot (`argot-css` 0.1.0: 63 files, 5 083 lines, 350 tests in 11 s) pairs its semantic tokens as data
(`pairsWith`) and lints WCAG 2.1 contrast on each pair it finds in a stylesheet. The layout-blind part is
weaker than it sounds — it compares two declarations, not what a component painted — but the data model
pointed at a real hole of ours.

`packages/ds/src/theme.ts` called `check.contrast` six times on `t`, the **light** theme's handles.
`createGlobalTheme(t, media("(prefers-color-scheme: dark)"), darkTokens)` defines the dark theme, but
handles carry the default values, so **the dark pairs were never measured** — a token could drift to an
unreadable colour and every gate stayed green.

The pairs are `contrastPairs` in `packages/ds/src/tokens.ts` now (seven, each with its floor, `satisfies`
the light theme's colour names so a typo is a type error), the build loops over them for the light theme,
and `packages/ds/test/contrast.mjs` measures **light and dark** with the engine's own maths
(`src/color.ts`). Proof it can fail: `dark: muted on page is 1.35:1, under 4.5:1` — the number a `muted`
of `oklch(0.30 0 0)` produces. The one pair the list adds, `muted` on `surface` at 4.5, holds in both
modes; had it not, the token would have been the problem.

The research note is `docs/research/argot-comparison.md`. Not taken: the postcss processor and stylelint
(our sheet is emitted, not written), and the fixed 85-slot vocabulary (a product's list lives in the
product — `apps/docs/src/tokens.json` — not in the engine).

## Two reds on master, and both were ours to name (2026-12-05)

`gh run list` after `fa476a14`: every `docs` and `release` run since `a278a881` failed, for two unrelated
reasons. Neither was a test.

**`release`** stopped in `changesets/action` before versioning: `Found changeset deps-december-2026 for
package @cssints/cssints which is not in the workspace`. The engine's manifest name is **`cssints`**; the
others are `@cssints/*`, and a wrong key is accepted by git, by `bun run build` and by every gate that does
not assemble a release plan. It fails only where the plan is assembled. `bunx changeset status` is that
check and it now runs before a push (one wrong key, `cssints` fixed; AGENTS.md says it). The other
changesets were right — `effect-4-2` and `ds-contrast-pairs` name `@cssints/mcp`, `@cssints/apg-specs`
and `@cssints/ds`, all real.

**`docs`** built and failed at `Deploy`: the Cloudflare state store is at **v9**, the pinned
`alchemy@2.0.0-beta.87` reads **v8** and refuses to touch it — `Cloudflare State Store
'alchemy-state-store' runs v9, newer than this Alchemy's v8`. The run's own log named the remedy
("2.0.0-beta.88 is available … upgrade to use it"), so `alchemy` and `@alchemy.run/cloudflare` are
beta.88; `apps/docs/alchemy.run.ts` typechecks against it and the site builds (42 tasks, no error).

Not reproducible here: the deploy itself needs the account's token, so the next push is the check. The
lesson that is reproducible: a red workflow that runs on push is the only place two of these mistakes can
surface, so the run list is part of finishing, not an afterthought.

### The compiler route, end to end: h → JSX → Solid's SSR and hydration (2026-12-05)

The transform is the whole trick. `h.el(...)` chains become JSX (`h.show` → `<Show>`, `h.each` → `<For>`, `h.child` →
`<Double count={model.count} />`, `.on("click", msg)` → `onClick={() => dispatch(msg)}`), and `@solidjs/compiler` 2.0.2 —
Solid's native Oxc JSX compiler — does the rest with `generate: "ssr"` and `"dom"`, both `hydratable: true`. The runner
disappears: no custom DOM materializer, no string renderer, no hydration cursor.

The transform is 139 lines and API-aware: element chains, children after the tag, `.on` messages not lazy, `.attr` and
`.children` lazy, nested builders not wrapped. It is still syntactic — a helper that returns a builder, or an `h` call
inside a `.map`, is not transformed. 0.20 ms per module; the Solid compiler is 0.59 ms for the SSR output and 0.18 ms for
the DOM one.

Measured on the app plus a keyed list: `renderToString` emits the app with `_hk` keys and `<!--$-->` markers; the state
rides in 367 bytes of seroval, `Date` and `Map` intact (JSON would lose them). Hydration adopts every element and text
node — no elements created, one empty text node — the same HTML, and after two clicks the same DOM as a client-only
render. The list is Solid's `For`: `add` prepends a row and the old `li` keeps its node, `rename` touches one row. Clicks
go through Solid's delegated events, so the page needs `generateHydrationScript` and the event must bubble; in a Node
test the store's writes need `flush()` after the click, which a browser does on its own microtask.

The view source is the plain variant — no context proxy, no thunks — because JSX reads a store directly. What the
compiler buys over the hand runner is `<Show>`/`<For>` semantics, event delegation, SSR keys, hydration markers and the
hydration script: all of Solid, maintained. What it costs is a pinned native compiler in the build, and the `h` language
is now a JSX dialect whose rules live in the transform.

### The constructor shape: components own signals, the view returns accessors (2026-12-05)

A fourth shape, and the most Solid-native: no `init`/`update`/messages. A component is a function that runs once in a
`createRoot`, creates its own signals (`createSignal`, `createMemo`), and returns a builder tree. The builder treats any
function as a computation, so the view passes signals directly — ``h.el("span", h.t`count: ${count}`)``,
`h.child(Double, { count })`, `h.for(items, …)` — and events are closures (`setCount((c) => c + 1)`), not message data.
`h.for` and `h.show` are the JSX control primitives in builder form; there is no JSX and no compiler.

Same app, same results: identical DOM, 3 text writes per increment, `show` at the threshold, `h.for` keeps the row on a
prepend, views built once. The view has no proxy, no `getObserver`, no build step; derived state is `createMemo`.

What it gives up is what effect/ui's contract exists for. The Model is no longer one value, so the message log, time
travel, story tests and a serializable SSR state go with it — a snapshot means lifting the signals into a store or
exposing them. The pure `update` is gone too: logic is tested through the DOM. In exchange the component is a plain
Solid component with a builder instead of JSX, and the only thunks left are expressions and control-flow branches.

### define itself on Solid: the view goes back to plain values (2026-12-05)

The `Component.define(...).make({ init, update, view })` contract can keep its API and sit on Solid. The Model is a
`createStore`; the view runs inside `createEffect`'s tracked compute, so every store read becomes a dependency; the
returned descriptor tree is patched into the DOM by key. The view writes values — `h.el("span", "count: " + model.count)`
— with no accessors, no thunks and no compiler, and it updates because the runtime re-runs it and diffs. `$.set`,
`$.run` and `$.emit` stay the authoring surface, and `$.model`/`$.props` are values, so `update` is still a pure
function.

Measured on the same app: identical DOM, 2 text writes per increment (count and parity), the `h1`, the `span` node and
the keyed `li` keep their identity, one view run per change (5 runs for mount plus four clicks), the log keeps every
dispatch. No `STRICT_READ_UNTRACKED`: the reads happen in the tracked compute, the patch runs untracked.

What it costs is the diff: Solid replaces the state and the change detection, not the re-render-and-patch. Keeping the
view value-based means re-running it on every read change; accessors or a compiler are what buy the no-re-run version.
The read set does one thing a coarse "model changed" signal would not: a change to a field the view never read does not
re-run it.

### define on Solid, SSR: one tree, a string host and an adopting host (2026-12-05)

The value-based `define` survives SSR because the view is a pure builder over the model. `renderServer` runs `init`,
builds the descriptor tree, and a string host writes it — comment brackets for `show` and `for`, no handlers — while
seroval carries the model (367 bytes, `Date` and `Map` intact). On the client the same tree is built, but the host
**adopts** the server's nodes instead of creating them; after that the tracked run patches as usual.

Measured: no elements and no text nodes created during hydration, the count's text node and the keyed `li` are the same
objects before and after, the HTML is unchanged, `init` is skipped in favour of the seroval model, and the clicks then
update — two text writes per increment, `add` keeps the old row.

The seam is the materializer, not the component API: create for a fresh client, string for the server, adopt for
hydration; the view does not know which one it is. Adoption is structural and throws on a mismatch. What is still
missing is a marker for an empty dynamic text (there is no node to adopt) and a per-row protocol beyond the comment
brackets — the same two gaps the hand runner had.

### Effect's Atom at the state edge, not in the view (2026-12-05)

`effect/reactivity` in 4.2 is Effect's own atom graph, not a Solid adapter: `Atom`, `AtomRegistry`, `Atom.serializable`
(key + Schema), `Hydration.dehydrate`/`hydrate`, `AsyncResult`, and the `Reactivity` invalidation keys. It helps the
define-on-Solid design at the state edges, not at the renderer.

A serializable atom carries its key and Schema; `dehydrate` writes a payload — two atoms, 220 bytes, with timestamps and
AsyncResult support — and `hydrate` preloads it before the first read. Projected into Solid with
`createSignal(registry.get(atom), { ownedWrite: true })` and `registry.subscribe(atom, setState)`, the view renders
3 → 4 → 5 as the atom changes. The bridge needs `ownedWrite` (or a scheduled write): the Atom notifier runs
synchronously, and Solid 2's dev build rejects a write inside an owned scope (`REACTIVE_WRITE_IN_OWNED_SCOPE`).

Where it pays: a state graph of serializable or async atoms — per-entity state, query caches, `Atom.http`/`AtomRpc` —
with schema-checked hydration and `Reactivity` invalidation after a mutation. Where it does not: the view language
(accessors or a compiler) and the re-render-and-patch are untouched, and it is a second graph — a Solid write does not
reach the atom, every shared atom needs its own subscription, and `UiAtom`'s `reads` layer is tied to effect/ui's
runtime, not to this one.

Verdict: Solid keeps the component's model and the view; Atom is for shared, async and serialized state at the edges,
behind one bridge with `ownedWrite` and a dispose.

### Correction: `@effect/atom-solid` is the adapter (2026-12-05)

The previous entry said 4.2 had no Solid adapter. It does: `@effect/atom-solid` 4.2.0 (peers `effect` ^4.2.0 and
`solid-js` ^2.0.0) ships `RegistryContext`/`RegistryProvider`, `useAtom`, `useAtomValue`, `useAtomSet`, `useAtomMount`,
`useAtomRefresh`, `useAtomSubscribe`, `useAtomInitialValues` and the `useAtomRef*` family. Its subscription accessor is
the bridge the previous entry wrote by hand — including `{ equals: false, ownedWrite: true }` and the boxing that
Solid's `createSignal` needs when the value is a function.

It fits the constructor shape, not the TEA view. The hooks call `useContext`/`createMemo`/`onCleanup`, so they need
component setup; a `define` view re-run inside `createEffect` cannot call them, while a constructor component can, and
the builder takes the returned accessor directly. Measured with the real package: two atoms (`count`, `label`) through
`useAtom`, `useAtomValue` and `useAtomSet`, one click writes both, two text writes, the same text nodes.

So the state edge is covered by the package and the hand-written bridge is not needed. The renderer and the view
language are unchanged: values still mean re-run-and-patch, accessors or a compiler mean no re-run. SSR goes through
`RegistryProvider`'s `initialValues` or `Hydration.hydrate` into the registry the provider uses.

### The TEA runtime stays inside `@cssints/ds` (2026-12-05)

`define`/`make`, the log with replay and rewind, the DOM patch and adopt host, `renderServer`, and the devtools panel
live in `packages/ds/src/runtime` and `src/devtools.tsx`, not in a package of their own. The boundary is a consumer
count: `@cssints/ds` is private and the only user, so extraction buys nothing yet and costs a name, a release and a
second API to keep. The trigger to extract is a second consumer — an app or another design system — and the map in the
bean `cssints-s7uf` is what the package would carry out.

The Dialog slice is the proof the runtime carries a real APG component: model `{ open }`, messages for open, close,
escape and the backdrop, focus commands after the render, `replay` over the log and `rewind` back through it, SSR to
HTML, seroval over the model, and adoption with zero created nodes. Not covered: the Tab focus trap and nested dialog
stacks of `dialog-modal.qnt` (the headless primitive leaves the trap to its fixture too).

The Tab trap followed: `DialogMessage` gained `{ type: "tab", shift }`; the view cancels Tab and dispatches it, and
`update` returns a command that wraps focus over the dialog's focusables (confirm, then dismiss) after the flush. The
node test presses Tab and Shift+Tab through both and back, checks the event is canceled (`dispatchEvent` returns
`false`), and that focus never leaves the dialog. Nested dialog stacks remain out of scope.

### Commands take the dispatcher and return a cleanup (2026-12-06)

`Command<Message>` is `(dispatch) => void | Cleanup`. A command can await and send its result back as a message, and the
instance keeps the cleanups and runs them in reverse on `dispose`, so a pending fetch is cancelled when its owner goes.
`Step.run` is unchanged at the call site (a `() => void` still fits), and `replay` never runs commands: the model is the
whole log. `rewind` does not cancel an in-flight command — the log does not record which entry a command belongs to;
a cancelled command that sends after a rewind would branch the log from the rewound state.

### AlertDialog is the second consumer of the runtime (2026-12-06)

Dialog and AlertDialog share `src/dialog-core.ts`: the parts, the id-based focus, the Tab trap and one descriptor
renderer, parameterised by role and actions. The alert owns only its update: focus lands on the least destructive action
(cancel), a backdrop click is ignored, Escape cancels, and confirm/cancel run the host callbacks in a command after the
flush. The story host moved to `src/story-host.tsx` and the skins to `src/dialog-skin.ts`, so both story files are thin.
Two components on `define`/`make` make the extraction decision a fact (the runtime is not Dialog-shaped), but the
consumer count is still two components in one private package, so the boundary from the earlier entry stands.

## The typecheck gate was already real; the bean was not (2026-12-06)

A bean claimed `scripts/typecheck.mjs` ran the Effect rules without `--type-check`, so "0 diagnostics"
meant "0 Effect diagnostics" rather than "no TS errors". The tree says otherwise: the flag came in
**08b3264c** (2026-11-15, with the two headless diagnostics that bean listed as future work), and
`grep --type-check` finds it in the one script every workspace calls.

Verified rather than read: a `const probe: number = "not a number"` in `packages/ds/src` fails through the
script (`error TS2322`, exit 1) and passes without the flag (0 diagnostics, exit 0); `bun run typecheck` on
**50818d22** is 51/51 with 0 TypeScript diagnostics; all 43 workspaces (35 packages, 5 apps, 3 tools) route
through the script. The summary's "0 files checked" counts Effect-relevant files, not the project's — the
files it did check included the probe, since the error was reported.

Correction: the skins cannot live in a cssints module that a story imports for its `args` — the attribute import is removed
from the client, so `dialogSkin` is undefined at run time. Each story defines its own `css.cn` classes (the same reason
`theme.ts` tokens only flow into build-time calls); `dialog-skin.ts` is gone, and both story files import cssints directly
so the runner makes their JSX inert in the SSR evaluation.

## The ui workflow's two steps disagreed about one tree (2026-12-06)

`ui` has been red on master since 2026-12-02 (run 46881019493; still red on 47513458690, 2026-12-05), always
at `The site in Chrome`, never at a test of the components:

```
locator.waitFor: Timeout 300000ms exceeded.
waiting for locator('.docs__section h2').filter({ hasText: 'Conformance' }) to be visible
at apps/ui/test/site.mjs:237
```

The page hides the Conformance section when the item's files no longer match the record's fingerprint —
deliberately, so a stale record cannot lie. The workflow regenerates `apps/ui/public/r` before the site
test (69 of 72 items differ by one line each: the embedded `theme.ts` lost a comment its source no longer
has), which invalidates every committed `*.result.json`, and then ran the site test **before** the smoke —
the only writer of those records. So the step that invalidates the records ran before the one that
rewrites them: a deadlock, not a flake, and one that no local run reproduces without a browser.

Fix: the smoke runs before the page (`The starter kit, end to end` moved above `The site in Chrome`).
Regenerate → smoke writes the records → the page asserts them → master commits the items and records, and
the deploy job receives them as an artifact, so the deployed section agrees with the deployed files. One
commit, no generated files in it; the next `ui` run writes them.

## The bench harness measured a project that does not compile (2026-12-06)

`bun run bench` failed before any budget comparison. The harness passed neither `--target` nor `--types`, so
tsc 5.9 defaulted to ES5 — 15 `TS2802` over `frame.ts`, `surface.ts`, `plugins.ts`, `plugins-defs.ts`, the
sources iterating `Effect` values in css-grammar's `browsers.ts`/`support.ts` — and the native compiler had
no `process` (2 errors). The numbers in `packages/cssints/bench/budget.json` were never a clean run of the
current sources.

Measured on those four files, both compilers, four flag sets (`frame.ts` shown; the other three behave the
same way):

| flags             | tsc 5.9                 | native 7               |
| ----------------- | ----------------------- | ---------------------- |
| none              | 15 errors, 210 173 inst | 2 errors, 226 434 inst |
| `--target es2022` | **0**, 211 229          | 2, 219 044             |
| `--types node`    | 15, 210 149             | **0**, 224 640         |
| both              | **0**, 211 221          | **0**, 217 903         |

`es2022` is what both packages' tsconfigs already say (`target: ES2022`, `types: ["node"]`), so the harness
now measures the project the editor and the package gates check. Instantiations move with the libs — the
rebaseline in one `--update` per directory: `frame.ts` 199 827 → 211 221 (tsc, +5.7 %) and 216 252 → 217 903
(native); `chain.ts` 273 741 → 274 557; `errors.ts` 322 932 → 330 326; css-grammar's `wide.ts` 955 747 →
969 834, `b200.ts` 223 983 → 228 816. `expectedErrors` still describes the fixtures (`err.ts` 3,
`errors.ts` 12, the rest 0), the check is green afterwards, and neither directory reports an "errors!" row.

Nothing ran the bench in CI, which is how this survived two months: `.github/workflows/bench.yml` runs
`bun run bench` on the two bench directories, the engines' sources and `bun.lock`.

### The runtime moved out of the design system into `@cssints/tea` (2026-12-06)

Two components on `define`/`make` made the runtime's own package worth it: `packages/tea` holds `define`, the `h`
builder and the keyed patch, `mount` with the log, `replay` and `rewind`, commands with the dispatcher and cleanups,
`renderServer` and the adopt host, and `src/devtools.tsx` behind the `@cssints/tea/devtools` subpath. `@cssints/ds`
depends on it; the Dialog and AlertDialog are its consumers. The runtime's five gates moved with it
(`packages/tea/test`), the ds workflow runs both packages, and `plainCode` and the diff-check exclusions now name
`packages/tea`.

The package is private on purpose: it is outside the release group of the published 35, so publishing it is a separate
decision with a changeset, a README and a manifest pass, not a rename.

### csssky's settings screen is the runtime's first app consumer (2026-12-06)

`apps/csssky/src/settings` is a `define` component: the model is the `Settings` object, hue/mode/flags are messages, and
`update` writes the model then saves it to localStorage and applies `<html>` in a command. The view writes the same
markup, labels and test ids through `h`, with the class strings passed in as a skin, so the app's Chrome suite keeps its
DOM contract. Undo is the host's: `instance.rewind(log.length - 2)` and a commit of that model; the log is the feature,
not a debug leftover.

Form controls needed one runtime addition: `value` and `checked` are properties, not attributes (after a user edit they
are dirty, and `setAttribute` only moves the default), so the descriptor carries props, patch assigns them, and the SSR
string prints them as attributes for adoption.

`apps/csssky/test/settings-tea.mjs` (happy-dom) covers the seeded model into inputs, save/apply, undo and replay. The app's
Chrome suite was not run here (no Chrome on the machine; it is not in CI either), but the screen's node suite, the build
check and the HMR check pass.

## The copied menubar test assumed one frame was enough (2026-12-06)

Reordering the ui workflow (smoke before the page) let the starter smoke run for the first time in a
while, and it failed on the copied conformance test of one item:

```
× opens the submenu with Right, paints its chevron from aria-expanded and closes only it
AssertionError: expected 0 to be greater than 0
 ❯ src/components/ui/menubar.browser.test.tsx:298:25
```

The assertion is `expect(motion(chevron).length).toBeGreaterThan(0)` after a single `requestAnimationFrame`,
i.e. it waits one frame for a 120 ms `transform` transition to be created and then demands it be there. In
the workspace suite that frame is enough; the smoke runs each copied test in its own fresh browser, 70 of
them in a row, and there it was not. The step had been hidden behind the failing site test, so no run had
ever reached it.

Fixed at the source the item is generated from (`apps/ui/src/registry/menubar/menubar.browser.test.tsx`):
the animation list is now asked through a bounded `vi.waitFor` — the signal is the animation, not a count
of frames — which fails after its timeout if the transition really never starts. `tsc` 5.9 on apps/ui
passes; `lint:flakes` stays clean (a bounded wait is not an unsignaled poll, so no allowlist entry).

Correction: the Chrome suite did run. The machine has no Google Chrome, but it has Playwright's Chromium (143) in a
browsers cache, and the settings suite passes on it — the throwaway copy that ran it only dropped `channel: "chrome"` and
used the `playwright-core` whose revision matches the cached build. It covered the four hue modes, the square flags, the
radii, the reload and the first-frame classes, so the TEA screen holds the app's DOM contract in a real browser.

## The same state-store pin, one app further (2026-12-06)

With the ui check green for the first time in days (47619677232: headless suite, conformance, smoke, site in
Chrome — and the bot committed the 72 items and their records as `4080203b`), the ui deploy failed with the
message docs had a day earlier: `Cloudflare State Store 'alchemy-state-store' runs v9, newer than this
Alchemy's v8`. The bump to beta.88 was applied to `apps/docs` only; `apps/ui` still pinned beta.87.

Both `alchemy` and `@alchemy.run/cloudflare` are beta.88 in `apps/ui` now, `alchemy.run.ts` typechecks
against it, and `bun run build` in the app is green (its `catalog.json` regenerates unformatted and `vp fmt`
takes it back to no diff — the trap AGENTS.md warns about).

### `mount` draws before it returns (2026-12-06)

The post card is a tea view mounted inside a Solid component (the card is a
`define` component; `src/post/card.tsx` mounts it into an article Solid creates), and two suites
found the same seam from opposite sides: a scroll measured rows whose cards had not been drawn
yet, and a focus restored on Escape landed on the body because the link it focused was replaced on
the next frame. Both came from `mount` rendering on the effect's apply phase, which lands after the
component that mounted it returns.

`mount` now draws the first tree eagerly and materialises it there; the effect's first run returns
that tree instead of building a second one, so a mount still costs one view run and the container
is filled when `mount` resolves. Hydration is untouched (the adopted tree is the only one). The
view effect tracks `version` rather than the store, which is one render per message — the contract
it was always meant to have.

The detour is worth recording: `onSettled` inside an effect callback looks like the fix and is not.
It registers its cleanup in the calling scope, and an effect callback has no owner, so the dev
build throws `SETTLED_CLEANUP_UNOWNED` and the screen never draws — the production suites pass and
only the dev-server walk sees it. Keep that walk in CI.

### What a Home message costs on 200 posts (2026-12-06)

`apps/csssky/test/home-budget.mjs` mounts the Home view over the recorded posts cloned to 200
distinct uris, wraps the `h` builder to count descriptors and rows per list, and counts the DOM nodes
the patch writes:

```
mount                 view 1   elements  -    feed rows 200   rows at all 200   nodes made 5848
a tab selected again  view 1   elements 102  feed rows   0   rows at all   9   nodes made    0   1.6ms
one post revealed     view 1   elements 121  feed rows   1   rows at all  10   nodes made   27   0.7ms
20 posts appended     view 1   elements 550  feed rows  20   rows at all  29   nodes made  621   8.5ms
100 messages          no log entries, no node added
```

One view run per message, and the view builds about a hundred descriptors however long the feed is:
the keyed list hands back the trees of the rows that did not change, so a message pays for its own
row and nothing else. The budget the script asserts is those counts — a tab selected again rebuilds
no feed row, a reveal exactly one, an append its own twenty, and a hundred messages leave neither a
log entry nor a node. The times are printed for the record and not asserted: they move with the
machine.

The nine rows a message rebuilds at all are the tab bar's: it is an unkeyed `h.for`, so its tabs are
rebuilt on every run. At that size it is cheaper than a key, but it is the one row count in the
screen that is not zero.

### The whole app on the runtime: what csssky taught (2026-12-06)

csssky is a `define` component per screen now — home, profile, thread, settings, the recorded posts
screen — and the frame is one too. Solid kept exactly two things: the router (`src/router.tsx`) and
the screen chrome (`src/screens/Header.tsx`). Every route file is a host: `createTeaHost`
(`src/host.ts`) mounts the component into an element it owns, disposes it on cleanup, and remounts
it — a fresh model, an empty log — when the key (the route's params) changes. The frame owns the DOM
skeleton and its two panes, and the router's children are drawn into them through a `Portal`, which
is what keeps `useNavigate` and the screens' owner inside the frame.

The boundary, in one line: **tea owns a screen's state and DOM; Solid owns the app.** A screen's
`update` is the only place that knows its messages, and the frame's model is the only place that
knows the split, the rail and the scroll offsets.

#### What the dogfood found, in the order it bit

- `h.for` had to memoise **by item reference**, and an item is therefore immutable: a reveal clones
  the one post it changed, because the list hands back the tree of every row it did not.
- A `for` compares rows by key and a parent compares children **by position**: swapping a three-div
  loading body for a `for` plus a sentinel patched a skeleton into the sentinel and the feed loaded
  two pages by itself. Branch shapes are part of the contract, not an implementation detail.
- A tea view hands out **no refs**. Everything that measures the DOM — the paged sentinel of two
  screens, the scroll restore — lives in the route and is driven back into the model as a message.
- `mount` used to draw on the effect's apply phase, which lands after the component that mounted it
  returns. Two suites caught it from opposite sides (a scroll measured short rows; a focus restore
  targeted a link that was replaced a frame later). `mount` now draws before it returns.
- A module-level `define(...).make()` is a call the bundler cannot prove pure, so the dev-only
  screen survived tree-shaking into the client build until it was built by a function.
- Solid 2's dev build **throws** on `onSettled` inside an effect callback
  (`SETTLED_CLEANUP_UNOWNED`), on a signal write inside an owned scope
  (`REACTIVE_WRITE_IN_OWNED_SCOPE`), and on a primitive created in an effect callback. The
  production suites cannot see any of it; `dev-browser`, which walks every route on the dev server,
  can, and it is why that job is in CI.

#### What it cost, and the one budget that keeps it honest

One view run per message is the contract, and the keyed list is what makes it affordable: on a
200-post feed a message builds about a hundred descriptors — the frame, the tab bar and its own row —
and writes no node at all when nothing changed (`test/home-budget.mjs`, the numbers above). A feed
keeps **no** message log (`log: false`); settings keeps one, because Undo is a rewind.

The tab bar is the only unkeyed list left in the app: it rebuilds three or four rows per message and
that is cheaper than the key.

## Anchored container queries, and typed `attr()` as a pending call (2026-12-07)

Two gaps found by reading a library built on them, [anchored-auto-layout](https://nerdy.dev/anchored-auto-layout):
its authoring API is `data-⚓️-*` attributes that the browser reads through typed `attr()`, and its arrow asks
`@container anchored(fallback: …)` which fallback won. The compiler accepted neither.

**The query.** `css.container("anchored(fallback: flip-block)")` failed at the grammar (`@container: unexpected
"anchored(fallback" … expected <container-name> | <container-query>`), and `container-type: anchored` was not a
keyword. The grammar is not hand-written: `@webref/css` 8.7.5 already has `<anchored-query>`,
`<anchored-in-parens>`, `<position-area-query>` and the `fallback` descriptor of css-anchor-position-2, but
`extract.mjs` took types from mdn-data only, whose `<query-in-parens>` stops at `scroll-state()`. `COND` now
takes webref's `<query-in-parens>` and appends `anchored( <anchored-query> )`, and supplies the two types webref
leaves out (`<anchored-feature>` is the descriptor, `fallback : <anchored-fallback>`). `container-type: anchored`
is in neither source (webref carries conditional-5 L1) and is added by hand, as masonry's `grid-lanes` is.
BCD 8.1.3 has `css.properties.container-type.anchored` (Chrome/Edge 143, no Firefox or Safari), so
`containerType("anchored")` warns on an older target; the anchored _query_ has no BCD line and goes unwarned —
`support("container-type", "anchored", [["chrome", "140"]])` returns that key, `[["chrome", "145"]]` returns `[]`.

**The value.** `attr( <attr-name> <attr-type>?, <declaration-value>? )` and `type( <syntax> )` were already in
`mdn.ts`, reached from `content-list` only; every other property checked its value 1:1 (`width: unexpected
"attr(data-w" …`). Typed `attr()` is now one more arbitrary-substitution function, beside `var()`, `env()` and
`if()`: the call's shape is checked (the twin runs `<attr()>`, so `attr(1x)` stays an error and an unbalanced
call fails), the place it stands in is not, which is what the browser does too — a type the property cannot take
is invalid at computed-value time, not a parse error. `<attr-type>` takes its `type()` body as balanced tokens in
both twins: `<length>` spells a type with `<` and `>`, which are literals of the grammar but not tokens of a
value, the same reading `shape()` and `if()` get.

**What it cost.** `bun run test` in css-grammar: 360 shared cases (355 before), 48 query cases (40), 86
runtime-only (85), `tsc` green. The type budget (`bun run bench`) first read `empty.ts` **34 508** against its
26 515 baseline (+30 %: the program that instantiates nothing pays for the declaration), because a second
conditional level in `Pend` expands when `S` is generic. Folded into the existing union — `Pend`, `PendDone`,
`Close` and `PendHead` each add `attr(` to the alternatives they already test — it is **26 635** (+120, 0.45 %),
`pending.ts` 332 685 against 330 089 (+0.8 %), and all fifteen files stay inside the 10 % band with no
rebaseline. `color: attr(...)`, `anchor-name: attr(...)` and `width: attr(...)` reach the sheet as written
(`._mux299{width:attr(data-w type(<length>), 10px)}`), with the `css.types.type` support warning on a target
that lacks typed `attr()`.

## Custom functions: a call is a placeholder, the definition is a kernel (2026-12-07)

`css-mixins-1` gives `@function` a body of `result:` and `--name(...)` a call, and the compiler took neither
(`padding: unexpected "--negative(1em" … expected <'padding-top'>`).

**The call is the small half, and the spec says why.** A custom function call is an arbitrary substitution
function: "its presence in a property's value causes it to be assumed valid at parse time, and only evaluated and
parsed at computed-value time". That is the pending machinery of `var()`, `env()`, `if()` and typed `attr()`, so a
`--ident(` at the head of a value is one more prefix — in `twin-core.ts` (`PENDING`, `pendingEnd`, balanced
arguments) and in `css.ts` (`HasPending`, `Pend`, `PendDone`, `Close`, `PendHead`). A branch instead of an
alternative cost 30 % of the empty program once before, so it is the same union: `empty.ts` 26 635 -> **26 747**
(+0.4 %, the five prefixes), `pending.ts` 330 089 -> **335 281** (+1.6 %), every one of the fifteen bench files
inside its 10 % band with no rebaseline.

**The definition.** `customFn({ params, returns, result })` writes the rule as a kernel: the name is a hash of the
prelude and the body (`--fn-4afebbe1`), two identical specs are one rule, the rule is in `_.k` with
`requires: css.at-rules.function` (BCD: Chrome 139, no Firefox), and a module that defines a function without
calling it has no `@function` in its sheet. The call is a value of its own and a value of any property: the
returned object is a `CSSAtRuleValue` (so a site ships its name, as a `keyframes()` name ships) that is also
callable, and each call returns a `CSSAtRuleValue` carrying the same kernel.

A `<syntax>` needs no translator: the type names a `type()` can name are fifteen, and they are mdn-data's own
(`<length>`, `<color>`, …), a keyword stands as it is, and `#`, `+` and `|` are the same grammar, so the check is
`type()` and a quoted syntax string unwrapped, the parts validated, and the result read by the recognizer. The
`result` is checked against `returns` and each argument against its parameter, in order, with the count. What is
not there: defaults (`--x <length> : 1rem`) and conditional group rules in the body.

Measured: `packages/cssints/test/custom-function.mjs` (in `bun run test`) — three rules from five definitions,
`background:--fn-f10ed9e8(#faa6ff, 0.5)`, the kernel warning on `chrome 100`, and five build errors at the line of
the call; `packages/css-grammar` 366 shared cases (360), `tsc` green; `typecheck` 52/52.

## progress() and random() are math calls (2026-12-07)

Two Values 5 functions a CSS-only shader harness computes with, and the compiler knew neither (`opacity: unexpected
"random(0.2" … expected <opacity-value>`). Neither is in mdn-data, and `extract.mjs` adds functions from mdn-data's
`functions.json` only, so nothing reached them; @webref/css 8.7.5 has both grammars
(`progress(no-clamp? <calc-sum>, <calc-sum>, <calc-sum>)`, `random( <random-key>? , <calc-sum>, <calc-sum>,
<calc-sum>? )`) and BCD has both keys: `progress` Chrome 138 / Firefox 155 / Safari 26, `random` preview in Chrome and
Firefox and Safari 26.2, so a released target warns for `random()` and not for `progress()`.

They are math, not a type of their own: `progress()` is a `<number>` (the three sums must add up to one type, and
`no-clamp` is the optional leading keyword), `random()` is the kind of its arguments (`random(10px, 20px)` is a length,
`random(1, 10px)` is an error), and a `--seed` may precede the first sum. The twin's `MATH` set and its `call()` say
that; the types' `MathFn` list makes the call stand where a numeric does, so the count and the kind are the twin's
check only, like `min(0, 10px)` (a unitless zero does not mix with lengths there, which is the rule this repo already
had).

Measured: 372 shared cases (366) and 4 more runtime-only; `empty.ts` 26 747 -> **26 755** (the two names in the
twins), `math.ts` 20 381 -> **20 499** (+0.6 %), `pending.ts` unchanged, all fifteen files inside the band. End to end:
`opacity:random(0.2, 0.8)` and `width:calc(progress(0px, 10px, 100px) * 100px)` reach the sheet, and
`support("opacity", "random(0.2, 0.8)")` names `css.types.random` on chrome 154 and safari 26.

## The reorder starter wrote a signal in its cleanup (2026-12-07)

With the registry order fixed, the ui check finally reached the copied tests again, and the first file failed in the
starter smoke: `REACTIVE_WRITE_IN_OWNED_SCOPE` at `endDrag` (`reorder.tsx:242`), from `runCleanup` during disposal. The
item registered `onCleanup(endDrag)`, and `endDrag` clears the drag signal beside removing its window listeners: a write
to reactive state inside the disposal of the component that owns it. Solid 2's dev diagnostics throw on it — the
template's rc.21 in the copy does, the workspace's rc.13 does not, which is why the workspace conformance stayed green.

The signal has no reader after disposal, so the cleanup now removes the two listeners and writes nothing. `tsc` on
apps/ui passes; the item JSON carries the new source (`public/r/reorder.json`, regenerated and formatted; the other
seventy-one items are unchanged), and the copied test in CI is the gate — the workspace suite cannot see it, the
workspace's Solid does not throw.

## The starter template ran an older Solid than the repo (2026-12-07)

With the reorder item's cleanup fixed, the smoke moved to the next item and failed the same way:
`REACTIVE_WRITE_IN_OWNED_SCOPE` at `virtual-list.tsx:125`, from the primitive's own `detach` (`setPort(undefined)`)
called in the host's `onCleanup`. That is legitimate teardown — and the workspace's own `apps/ui` suite runs the same
items, on the same code, and stays green.

The difference is the runtime: `apps/ui` takes `solid-js` 2.0.4 from the catalog, the starter template pinned
`2.0.0-rc.21` with `@solidjs/vite-plugin` 3.0.0-next.57, from before the 2.0.4 bump. In rc.21 the dev build still
raises `REACTIVE_WRITE_IN_OWNED_SCOPE` on a write made during disposal; 2.0.4 does not (its diagnostics skill still
describes the code, for writes inside a component body or a computation). So the copy was failing on a rule the
runtime the repo ships no longer has — the template was what the repo builds against, one release behind.

The template now pins the catalog's versions: `solid-js` and `@solidjs/web` 2.0.4, `@solidjs/babel-plugin` and
`@solidjs/compiler` 2.0.3, `@solidjs/vite-plugin` 3.0.1 — the same five `apps/ui` takes. The reorder cleanup fix stays:
it removes a write that no one reads, and it is right under either runtime.

## The mixed signals version, not the Solid release (2026-12-07)

The entry above said the starter template was a Solid release behind and that 2.0.4 would fix the disposal
diagnostic. Half right: the template _was_ behind (rc.21), but the diagnostic was not about that release. With the
family at 2.0.4 the copied tests still failed — and one local run of the smoke showed the whole class at once: eight
items (dialog, drawer, shortcuts, menu, popover, date-picker, table, virtual-list), every one of them calling a
primitive's teardown from `onCleanup`.

The cause was the line the log printed all along: "Running mixed versions is not supported". The template pinned
`solid-js` and `@solidjs/web` at 2.0.4 but said nothing about `@solidjs/signals`; `solid-js@2.0.4` depends on
`@solidjs/signals ^2.0.4`, so a fresh `npm install` took **2.0.5** while the repo's lockfile holds 2.0.4. In 2.0.5's
dev build a write made during disposal raises `REACTIVE_WRITE_IN_OWNED_SCOPE`; in 2.0.4 it does not, which is why
`apps/ui` — kept at 2.0.4 by the lockfile, and turning error diagnostics into failures since
`src/registry/diagnostics.ts` — was green all along.

The template now lists `@solidjs/signals` 2.0.4 beside `solid-js` and `@solidjs/web`. Verified locally, the whole
smoke: `bun scripts/starter-smoke.mjs` -> "starter smoke: ok — 72 items, 70 conformance tests, type-checked", no file
failed, and the reorder record was rewritten to `sha256:91003907`. The reorder cleanup fix stays (it removes a write
nobody reads), and the write-during-disposal class is a bean for the day the catalog moves to signals 2.0.5.

## The teardowns write after the disposing scope (2026-12-07)

`cssints-fl1m`, done ahead of the catalog bump. Under `@solidjs/signals` 2.0.5 (which a fresh install takes beside
`solid-js` 2.0.4) the eight items that attach a primitive and detach it from `onCleanup` failed with
`REACTIVE_WRITE_IN_OWNED_SCOPE`, all from the same four detaches: `popover.attach` (`setAttached(undefined)`),
`virtual.attach` (`setPort(undefined)`), `dialog-modal.attachDialog` (`setAttachedDialog(undefined)`) and
`drawer.attachDialog` (`setDialogElement(undefined)`). 2.0.4 does not raise it, which is why `apps/ui` — kept at 2.0.4
by the lockfile — stayed green.

The repair is the one Solid's own diagnostic names ("move the write to an effect handler or effect phase"):
`packages/headless/src/teardown.ts` gives each attach pair a claim and a clear, and the clear writes one microtask
after the listeners are gone, outside the disposing scope. The claim is what a re-attach in the same tick needs — the
older detach's deferred clear sees a newer claim and writes nothing.

Evidence: the local starter smoke with the template's `@solidjs/signals` pin removed (so the copy installs 2.0.5 and
the nine packages that failed before are the gate): 72 items, 70 conformance tests, no file failed. The pin stays in
the template, so the copy runs the versions the repo's lockfile holds; the fix is what makes the next bump safe.

The four attach pairs were not the whole class: with them fixed the same run left `menu` and `date-picker` failing, on
two more writes — `date-picker`'s `setPopup(undefined)` in its own attach teardown, and `menu`'s `setPanel(undefined)`
in the provider's cleanup. `confirm`'s `setNativeElement(undefined)` was the same shape and never reached (its item
does not detach it). With all seven, the unpinned smoke is green: 72 items, 70 conformance tests, no file failed, on
`@solidjs/signals` 2.0.5 beside `solid-js` 2.0.4 — the diagnostic that started this is gone from every copied test.

## Plain custom properties: `var("--name")`, and a set with no `@property` (2026-12-10)

A custom property that is no token had no API: a raw `"var(--x)"` string passed through (and stayed unchecked) and
`css.var()` demanded a token, whose `@property` rule the engine always writes. Two additions, in the direction the
compiler already leans — a token is a checked declaration, a string is a value the browser checks:

- `css.var("--name", fallback?)` is the same call for a name: `var(--brand, 4px)` with no declaration, a value of any
  type (`CSSStyleValue`, the recognizer's wild `⟨*⟩`), and the fallback not checked — the type is what a `@property`
  rule would give, and there is none. The token form is unchanged; `var()`'s first argument must be a token or a
  `--name` (a bare `"brand"` is a build error at the call), and a string that writes a _declared_ token's `var()` still
  warns to pass the token.
- `createTokens(tokens, { atProperty: false })` declares a set the engine does not register: no `@property`, the value
  on `:root` (or `:where(*)` for a token that does not inherit) in `_.k` as written — `:root{--color-accent:rebeccapurple}`
  and a class `color:var(--color-accent)`. The types the token carries still hold (`css.color(t.color.accent)`), and
  `token.set()`, an alias and `createGlobalTheme()` still work, since all of them read `defs`, not `properties`. What is
  lost is what `@property` gives: `syntax`, `inherits`, the initial value (so no `@supports` fallback for an older
  target), and animating the variable. The second argument is now the mapper _or_ `{ name?, atProperty? }`; a name is
  registered or not, once — the other direction is a build error that names the file of the first declaration.

Measured: `packages/cssints/test/tokens.mjs` — `tokens-at-property.ts` has no `@property` and three `:root` rules;
`plain-var.ts` emits `padding:var(--brand, 4px)`, `color:var(--brand, red)`, `padding:var(--brand)` and
`margin:var(--gap-page)`; `var("brand")` and the two-directional clash fail at their call. The type cost is in the
bench table (`bun run bench`).

## DTCG composites in `createTokens`: gradient, fontFamily, border, transition (2026-12-10)

Reading @sugarcube-sh/dtcg's announcement (sugarcube.sh/blog/introducing-dtcg) against `createTokens` left one gap of
substance: the DTCG types that are not a single primitive. Four of them have a CSS value that is one text, so they are
tokens now; two do not, and stay errors that say why.

- `gradient` is an `image`: `[{ color, position }]` (position 0–1) is `linear-gradient(<color> <position>%, …)`, the
  `@property` syntax `<image>`, so `css.backgroundImage(t.gradient.fade)` is typed and BCD-checked like an image token.
- `fontFamily` is a family list, joined with `, `; a name that is not an identifier or is a CSS-wide keyword is quoted
  (`Helvetica Neue` -> `"Helvetica Neue"`, `Inter` stays an identifier).
- `border` is `{ width, style, color }` -> `1px solid #111`; `transition` is `{ duration, delay, timingFunction }` ->
  `200ms cubic-bezier(0, 0, 0.3, 1) 0ms`, checked as `[ <time> || <easing-function> ]+` (the CSS `transition` grammar
  with the property left out).
- A composite has no typed position of its own, so its `sentinels` are all of them — `CSSStyleValue<Sentinels>`, which
  `Sentinel` reads as `⟨*⟩` and the recognizer accepts anywhere, as a JSON import's token does. The type has no
  precision to lose; the build check keeps it honest by substituting the type's probe (`1px solid red`), so
  `css.color(t.border.card)` is a build error that names the literal.
- `strokeStyle` (a dash array plus a line cap is not one value) and `typography` (a token is its parts) keep the error,
  now with the list of what is supported.

Measured: `packages/cssints/test/themes.mjs` — `themes-composite.ts` writes `@property --co-font-body{syntax:"*";…
initial-value:Inter, "Helvetica Neue", sans-serif}`, `--co-gradient-fade` with `syntax:"<image>"` and
`linear-gradient(#ffffff 0%, oklch(0.5 0.2 260) 100%)`, `--co-border-card{…1px solid #111111}` and
`--co-transition-fade{…200ms cubic-bezier(0, 0, 0.3, 1) 0ms}`, and the four classes use them; `themes-unsupported.ts`
is `typography` and errors. `test/types/themes.ts` types the four (`css.fontFamily`, `css.border`, `css.transition`,
`css.backgroundImage`, three `@ts-expect-error` shapes), and `test/types/tokens.ts` checks `token.fontFamily/border/
transition` against the type-level grammar. `bun run bench`: css-grammar `empty.ts` 26755 -> 26800 (`math.ts` 20499 ->
20507, `pending.ts` 335311 -> 335328), cssints `users.ts` 971729 -> 972395 (+0.07%), inside the 10% band.

## Container style queries: `style(--flag)` and `style(--name: value)` (2026-12-11)

Reading css-hooks (github.com/css-hooks/css-hooks) against the query grammar: its "inherited state" is a boolean
container style query, `@container style(--active)`, and `css.container("style(--active)")` was a build error —
`<style-feature>` was patched to `<declaration>`, which needs a `property: value` and knows no custom property
alone. The mdn-data grammar has nothing better: `<style-feature>` is `<declaration>` there too, and the boolean
form (`style(--flag)`) is a style feature the spec has and the grammar does not.

`<style-feature>` is now `<dashed-ident> [ : <declaration-value> ]?`, the spec's shape (css-contain-3 §3.1):
`style(--theme: dark)` as before, `style(--active)` for the flag, `not`, `and` and `or` at the container level
(`style(--big) and style(--round)`), and a named container in front (`sidebar style(--active)`). One behaviour is
lost on purpose: `style(display: grid)` parsed before and is not a style feature in any browser — a plain
declaration in a style query is a build error now, which is what the spec says until style queries can read
properties.

Not taken: the range form (`style(--n = 3)`, `0 < --n < 10`), which MDN documents and no grammar package has. It
is a second syntax (`<`, `<=`, `=`, `>=`, `>`, three-value intervals) and nothing in css-hooks uses it.

Measured: `packages/css-grammar/test/cases-queries.ts` 48 -> 54 cases, the same table in both twins
(`node test/check-queries.ts`: ok 54), `probe-queries.ts` green, `css-grammar` suite 132 ok. In the engine,
`packages/cssints/test/conditions.mjs` reads `fixtures/cond-style-query.ts` off the sheet:
`@container style(--active) {`, `@container not style(--active) {`, `@container style(--theme: dark) {` and
`@container style(--big) and style(--round) {`, and `cond-style-query-bad.ts` (`style(display: grid)`) is an
error located at the call. `bun run bench`: css-grammar `empty.ts` 26755 unchanged (a query's grammar is only
instantiated by a query), `queries.ts` 114128 -> 116500 (+2%), cssints `users.ts` 972395 unchanged; budget.json
updated to the new `queries.ts` numbers.

## Astro: sites in the ssr environment, a build that keeps its own server, and the frontmatter (2026-12-11)

Reading Astro 7.5 (Vite 8.4) against the plugin: `vite.css.transformer: "lightningcss"` is already the pipeline
cssints tests, so the mismatch was elsewhere. A real app showed three: `astro build` creates a dev server first to
render the pages, and `configureServer` made the plugin take it as its evaluation server (own false), so the runner
waited on that server's hot channel (`getBuiltins`, 60 s) and the evaluation timed out at 30 s; the CSS pair was
captured once in `configResolved` from a config whose `vite:css` never ran `buildStart`, and `renderChunk` failed on
an empty `cssModulesCache` for the prerender environment; and in dev Astro renders the page in the `ssr` environment,
which was instrumented and never got the class names, so the HTML had `[object Object]`, and the sheet (loaded in the
ssr graph) kept the `@layer` order alone because `reloadSheet` invalidated the client copy only. The page itself then
showed the last gap: its frontmatter is not a module — the transform sees the template, `---` fences and all — so a
site written there could never be a class.

Chosen: one option, `astro: true`, which implies `evaluation.own` (an app that renders its HTML in the ssr environment
in dev evaluates in the plugin's own server). `buildStart` starts that server in a build even when one was adopted
(`!build || own`); `renderChunk` takes `vite:css` and `vite:css-post` from `ctx.environment.plugins`, the pair whose
`buildStart` filled the cache; `reloadSheet` invalidates the sheet in every environment that loaded it. The frontmatter
is split out of the template and goes through the same `instrument`/`clientTransform` as a module, parsed as TypeScript
(`instrument` grew a `lang` argument), and spliced back between its fences: a call inside the template stays a call, and
the text outside the fences is untouched. The evaluation imports `page.astro?cssints`, which the private server's
transform answers with the instrumented frontmatter, so `evaluate` grew the key of the page beside the id to import
(the registry and the sheet are keyed by the page, the import by the query). An `.astro` component the frontmatter
imports is `export default {}` there: only the page's top level runs. A private server has no watcher, so `hotUpdate`
invalidates the modules it evaluated for the changed file, and an edit of a style module re-runs the page.

Limits: a call in the template itself (outside the fences) is not a site — a name imported with the attribute and used in
an expression there is a located build error, not a `ReferenceError` at render; a frontmatter that imports a framework
virtual module (`astro:*`) cannot be evaluated in the private server; `.astro` files are only compiled when `astro: true`.

Measured: `packages/cssints/test/astro/astro.mjs` (`bun run test:astro`) builds and serves a real Astro app on the
tarballs: the prerendered HTML and the dev HTML carry `_1s47490 _1ob5z5m` / `_lwv8fg` for a module's sites and two
classes for a page's frontmatter, the page's CSS has `padding: 2rem`, `padding: 3rem`, `background-color: red`,
`display: flex`, `align-items: center` and `@layer _.a`, an edit of `alignItems("center")` to `"flex-start"` reaches the
page (`align-items: flex-start`, the old class and rule gone), and nothing has `[object Object]`. `bun run test` in
packages/cssints passes (its `test/devtools.mjs` expects a checkout without a built `@cssints/devtools`, which this one
has from 2026-12-10), and `bun run typecheck` is clean over 190 files.

## scv(anatomy): the parts come from an anatomy (2026-12-12)

The slot list was written twice, once in the layout (`createAnatomy("dialog").parts("trigger", "content")` in Zag) and
once in `scv({ slots })`, so the two could drift. The curried form reads the parts from the anatomy: an anatomy is any
object with `keys()` (Zag's `AnatomyInstance` matches structurally), `slots` becomes `Partial<Record<part, Style>>`, and
the result has every part — a part with no style is `""`, not a missing key.

Chosen: `scv(anatomy)(config)` is one site. `scv`'s runtime checks `typeof first.keys === "function"`, and the evaluation
stores `{ parts: anatomy.keys(), ...config }` in `__scv`, so `scvOf` validates `slots` against the parts (`cssints:
scv(anatomy) slots names title, which is not a part: trigger, content`) and makes one cv config per part. Nothing of the
anatomy ships: the client gets the same `__scv({ <part>: ... })` as before. Rejected: a bare style variant defaulting to
the first part (magic; the `base` convention stays, and an anatomy without `base` writes records), and a second export
(`scvAnatomy`) since it is the same recipe.

The types are two overloads, anatomy first: `(anatomy) => <V>(config) => props fn`, so `V` is inferred from the config at
the second call (a single-call signature would have had to fix `V` at `scv(anatomy)`). The config overload is last
because TypeScript reports the last overload's diagnostics: with it first, every bad `compoundVariants` entry in the
existing type test moved its error to the call's first line and left the `@ts-expect-error` on the entry unused.

Measured: `node test/scv.mjs` passes (a new fixture, `scv-anatomy.ts`, and an error fixture, `scv-anatomy-slot.ts`, at
line 6); `bun run typecheck` in packages/cssints is clean over 190 files. `bun run bench` (cssints budgets): `users.ts`
969828 -> 972418 tsc (+2 590, +0.27%), `unused.ts` 53845 -> 54882 (+1 037, +1.9%), every other file within its budget;
budget.json not re-baselined (the cost is the overload, not a deliberate change to `users.ts`).

## A flip: the switch tinyshad draws, on a plain checkbox (2026-12-12)

tinyshad's `ui/switch.tsx` is `<input type="checkbox" role="switch">` with `appearance: none`, a `::before` thumb
(`aspect-ratio: 1; height: 100%`, the track's padding as the inset) and `justify-content: flex-end` when checked. It
needs no `switch` attribute, no `hasNativeSwitch()`, no polyfill and no hydration decision: the class is the same on the
server and in the browser. That is the answer to the limit `@cssints/forms`' README states for `switch()` — "render the
switch on the client, or accept the mismatch".

Chosen: `flip()` joins `switch()` rather than replacing it. `switch()` keeps the platform's own switch where it exists
(Safari) and the rail with its drag where it does not; `flip()` always draws, so a design system that wants one look
picks it. The `::before` technique was probed first in Chromium (the in-app browser, `appearance: none` on an input is a
box that lays out its pseudo-elements): a 26 x 15 px control with a 9.75 px thumb, `::before` painted, and
`justify-content` reading `flex-start` -> `flex-end` on a click with no `:dir` block (the main axis is logical; the
rail's two `:dir(rtl)` rules are the price of a physical box-shadow offset). The flip has no drag: the platform's switch
drags itself and the rail drags through `attachSwitchDrag`; a plain checkbox has neither.

Limit: the kernel is `#lever`, not `#flip` — a kernel and a member share the scope's names (`forms: #flip and flip
share a name: rename one`).

Measured: `node test/forms.mjs` passes; the flip's class is 1 121 B of CSS (checkbox 1 335, rail 1 413, radio 795,
range 89, progress 86 — the kernels are printed once for every theme instance). `apps/ui`'s `native-switch` browser test
gained one case in Chromium: the pseudo thumb paints, the control is 1.8 : 1, `justify-content` flips to `flex-end`
with the accent track and the ink thumb, `:disabled` fades — checked against the running site in the in-app browser as
well (26.39 x 14.66 px, thumb 9.75 px, the same readings).

## `@cssints/middle-truncate`: middle truncation in CSS only, as a `scope()` plugin (2026-12-16)

The technique (uzoway/css-middle-truncate, MIT): the name stays one text, a hidden `::before` and a hidden `::after`
turned on its side (`writing-mode: vertical-lr`) measure it in a size container on the middle element, and when the
name is wider than the row a `@container mt (orientation: portrait)` rule turns the visible text into a right-to-left
paragraph whose `::before` is the name, `…` and the text, indented with `text-indent` so the line shows start, `…`,
end. Nothing is split and nothing runs in JavaScript.

Chosen: one package on `scope()` (`@cssints/middle-truncate`, 36th package of the fixed group): a raw kernel `#core`
carrying the whole mechanism (pseudos, child combinators, a container query and `attr()` in `content` cannot be
`css.*` styles) and a chain member `middleTruncate()` with `.end(<length>)` (`--middle-truncate-end`, default 12ch) and
`.roomy()` (`box-sizing: content-box; padding-block: .25em; margin-block: -.25em` for tight line-heights). The right-to-left
mirror and the narrow-row end-only case are in the core kernel; the markup contract (`data-name` on the outer and the
inner element, `dir="auto"` on the text) is the README's, the same as the original demo. `requires` names six BCD keys
(`container-type.size`, `content.alt_text`, `line-break.anywhere`, `text-orientation.sideways`,
`writing-mode.vertical-lr`, `length.lh`), so older targets warn. A raw kernel derives no conflicts: the README says not to
set `display`, `height`, `overflow`, `white-space` or `line-break` beside it in a `cn()`.

Measured: `node test/middle-truncate.mjs` passes (the kernel's rules, the method classes, the media wrapper, three build
errors, a Vite build whose LightningCSS keeps `content: attr(data-name) / ""` and `@container mt`); `bun run typecheck`
clean over 2 files; `vp pack` 2.15 kB (1.02 kB gzip) and a 0.88 kB `.d.mts`. The kernel is 859 bytes of CSS (the core
639 + rtl 67 + narrow 163 = 869 minified with `.mt`; `&` is two bytes shorter). Probed in Chromium through the in-app
browser with the compiled sheet and the demo markup: a 369 px name in a 600 px row stays `direction: ltr` with no
`::before`; in a 300 px row it becomes `rtl`, `::before` computes to `⁨<name>⁩…⁨`, `text-indent: 2.74px`; a 40 px name
has no `::before`; in a 60 px row `::before` is the end only (`…\a`); `.end("12ic")` sets `--middle-truncate-end: 12ic`
and the 200 px row shows the end only; `.roomy()` adds 3.5 px of padding-block (content-box) and -3.5 px of margin-block
(20 -> 25 px tall).

## Catching the pure-JS elkjs fork: seeded sweeps, sifting and track order (2026-12-19)

`steveruizok/elkjs` — a from-scratch JS rewrite of elkjs, 214 KB, EPL-2.0 OR GPL-3.0 — read against `@cssints/graph-layout`.
It is not an oracle: on the six spec graphs it differs from ELK (y 15.333 against 17.5, the two-cycle's within-layer order
swapped), and on a 60-node random graph default, `NONE`, `LAYER_SWEEP` and `MODEL_ORDER` all gave the same coordinates. It is
not a runtime either (licence, 214 KB against our 127 KB unpacked). But its drawings had fewer crossings: on a 150-node
random graph it drew 1 706 against our 4 319 (elk-rs, with the same pinned options, draws 1 786; the fork also ignores
`MODEL_ORDER`, so its own layering differs). Our ordering was near ELK's (1 899 against 1 714) and the channel router added
705 crossings on top of it.

Two changes inside the existing contracts (never worse, zero drawn crossings on the six graphs, every property suite
unchanged, clusters still blocks):

- **Minimize.** Two structured forward/back sweeps from the model order, then eight seeded restarts (one end layer's blocks
  shuffled, barycentres nudged by 0.07), each alternating direction until a sweep stops improving; exact crossings count via
  a Fenwick tree per boundary (O(E log E), also replacing the quadratic `inversions` in `crossings`); then two-sided adjacent
  swaps and single-slot sifting, both taking only moves that strictly lower crossings, in a deterministic order. Over the
  1 000-graph bench corpus: 23 681 → 18 003 crossings (590 improved, 299 still cross), 268 µs a graph; 150n/225e 2 543 →
  1 786 at 19.9 → 9.0 ms; 300n/450e 9 151 → 7 309 at 83.7 → 22.8 ms. Reducing the eight restarts to one still never adds a
  crossing (19 124 crossings): depth is quality, not the contract.
- **Track order.** Tracks in a channel were ordered by the height each edge leaves with, which makes two edges that do not
  cross in the slots cross in the drawing whenever a vertical passes a neighbouring entry or exit. Each boundary now builds
  the pairwise constraint from the vertical spans (a non-crossing pair with overlapping spans fixes which track is left),
  topologically sorts it (midpoint tie-break, min-entering fallback on a cycle) and assigns tracks in that order. Drawn
  crossings over the 120-graph routing corpus fell 168 → 20, equal to the layout's own 20, with bundled corridor pairs 5 → 1;
  150n/225e 2 604 → 1 777 (schematic 1 786); 300n/450e 13 687 → 7 330. `test/routing.mjs` now asserts `drawn <= layout`.

Measured against the same oracles (drawn crossings): 150n/225e ours 1 777, elk-rs 1 786, fork 1 706 (its own layering);
300n/450e ours 7 330, elk-rs 9 004, fork 9 311. Timings at 300n: 22.8 ms against elk-rs 14.4 and fork 3.4. The graph-layout
mutants of `scripts/oracle-gaps.mjs` follow the new fragments: `trials 8 → 1` survives (19 124 crossings), replacing the
final guard with a reversed-slot layout is killed, and dropping the `blocks.sort` tie-break survives as an equivalent
(stable sort).

## `@cssints/evenlab`: Evenlab 0.1 in CSS only, a `scope()` plugin (2026-12-25)

Link: <https://meetevenlab.vercel.app/> (Evenlab / Evenlch, 25 Dec 2026). Evenlab keeps CIELAB's L* (so one lightness is
one luminance, and one WCAG contrast, across hues), fits two four-number tables to published experiments, adds a chroma
squeeze (1.3 / (1 + 1.5 c)) and a hue correction. The project ships a JS library (18 kB gzipped), a CSS-only sheet, a
PostCSS plugin and Python/GLSL/Color.js add-ons.

Chosen: the CSS half as `@cssints/evenlab`, a `scope()` plugin (the 37th package of the fixed group): a raw kernel
`#core` (23 `@property` number rules, the `calc()` conversion, the fit toward gray at the same luminance, Display P3's
limits under `@media (color-gamut: p3)`, and `--evenlab-text` white below .4937 and black above) and a chain member
`evenlch()` with `.l()`, `.c()`, `.h()`, `.alpha()` setting the four inherited numbers. The original
`*, ::before, ::after, ::backdrop` selector is scoped to `&, &::before, &::after, &::backdrop, & *, & *::before, & *::after`
so a number set in plain CSS inside the member's element recomputes there; the outputs are `--evenlab-color` and
`--evenlab-text`, read with `css.var(...)`. `requires`: `@property`, `color()`, `sin`, `cos`, `pow`, `exp` (Chrome 120,
Firefox 128, Safari 16.4); the default Chrome 109 targets get five warnings (`@property` alone is older). The JS library
(`shades`, `gradient`, `chartColors`, `deltaE`, `gamutMap`) is not ported. The kernel was transformed mechanically from
the fetched `evenlab.css`, and the two strings in `src/index.ts` hashed identical to the transform (1770 chars of
`@property`, 2609 of rules) — no hand copying.

Measured: `node test/evenlab.mjs` passes (the kernel rules, the method classes, two methods inside `hover`, the
`css.var` reads, 5 support warnings, 4 build errors, a Vite build that keeps `@property`, `color(srgb-linear calc(...))`
and the P3 media query); `bun run typecheck` clean over 2 files; `vp pack` 5.89 kB `index.mjs` (1.60 kB gzipped) and
1.41 kB `.d.mts`. A sheet with the kernel is 5938 bytes (the 23 `@property` rules 1931 B, the `_.k` block 3542 B).
Probed in Chromium through the in-app browser with the compiled sheet: twelve hues at `l` .49, `c` .2 all have
luminance .1759 and white text at 4.65 : 1; `l` .44, `c` .2 at hues 258 and 25 have luminance .1384 and 5.57 : 1; `l`
.5 turns the text black (4.68 : 1); `l` .5, `c` .5 at hue 258 starts at linear [-.038, .099, 1.686], is fitted
(`--evenlab-ev-fit` .543371) to [.063, .138, 1] and keeps luminance .1842; `alpha` .5 gives
`color(srgb-linear ... / 0.5)`.

## `@cssints/evenlab/color`: the JavaScript half of Evenlab, ported to TS (2026-12-25)

Asked after the CSS half shipped: `shades`, `gradient`, `chartColors`, `deltaE`, `gamutMap`. The site was down when
fetched (direct fetch and proxies timed out); `evenlab.js` (1407 lines, 96 kB, MIT, Copyright (c) 2026 The Evenlab
authors) came from the Wayback Machine snapshot `20261225000825`, `evenlab.css` had been saved earlier.

Chosen: a second entry of the same package, `./color`, as plain build-time maths without `scope()` (the plugin entry
throws outside the engine, so the JS half cannot live in `src/index.ts`): `src/color.ts`, 1578 lines, 61 269 bytes, no
dependencies. Ported: the constants, the CIELAB curve `f` with its toe, the matrix `M_LYS`, `A`, the squeeze, all
conversions, the CSS colour-text parser (hex, names, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`,
`color()`, `evenlab()`, `evenlch()`), `toHex`/`toCss`/`textOn`/`contrast`, the hue correction (Newton), `gamutSlice`/
`firstExit`/`mostOpen`/`maxChroma`/`gamutMap`, `rankedDifference`/`deltaE`, `labToUniform`/`uniformToLab`,
`simulateColorBlindness`, `bandChroma`/`colorPicker`/`randomColor`, `seenPoints`/`distancesFrom`/`mostDistinct`/
`pullApart`/`chartColors`, `levelsWith`/`shades`/`shadeIndex`, `pathBetween`/`evenly`/`scale`/`mix`/`gradient`. The
speed tables for `cbrt`, `f`, `power24` and `power07` became `Math.cbrt`/`Math.pow`; `linearToSrgb8`'s table became a
search over the 255 `(code + 0.5) / 255` midpoints with the same `1e-8` bias, so halfway values round up as in browsers
(`color(srgb 0.5 0.2 0.9)` -> `#8033e6`, not `#8033e5`). Not ported: the two WebAssembly SIMD kernels and the buffer
functions, `randomPalette`, `spreadColors`, `cssGradient`, `hexForContrast`, `lightnessForContrast`,
`labToLsh`/`lshToLab`, `perceivedBrightness`. `scale()` returns triples (no `as` option).

Measured: 1303 differential checks against `evenlab.js` all passed (coordinates within 1e-9, hex codes equal): 36 CSS
inputs for parse/toHex/toCss (srgb, p3, rec2020)/textOn/alpha; shades default, with `SHADE_LEVELS` and with
`[0.9, 0.5, 0.2]`; every pair of 11 colours for deltaE, deltaEEuclid and contrast; gradient with `vivid` 0, 0.5 and 1;
mix, scale, scale with `pin`; `chartColors` for n 2..8 over 8 option sets (on white/dark, `colorBlind: false`,
`avoid`, L/C limits, h limits); `simulateColorBlindness` protan/deutan/tritan; `labToUniform`/`uniformToLab`;
`randomColor` with `seededRandom(5)` for four option sets; `gamutMap` over three gamuts. The committed tests are
`test/color.mjs` (golden values from the original: `#d92b4b` shades, `deltaE` 0.852644, `chartColors(6, { on: "white" })`
`#0e44a4 … #c472e0`, `chartColors` closest pair 13.58, shades contrast promises 4.5 : 1) and a `tokens.ts` fixture in
`test/evenlab.mjs` (`toHex(shades(...))` into `createTokens` -> `@property --color-brand-50{…initial-value:#fef4f4}`,
`--color-brand-600` `#d92b4b`, text `#000000`). `vp pack`: `dist/color.mjs` 48.83 kB (17.29 kB gzip), `color.d.mts`
9.61 kB (3.46 kB gzip), beside `index.mjs` 5.89 kB. `bun run typecheck` clean over 4 files; `bun run lint` clean;
`diff:check` only the `vite.config.ts` key-file warning (plainCode for the package, jsdoc override for color.ts, and
`packages/evenlab/src/` in the diff-check exclusions — a plain numerical port, like the other plain-code packages).
The docs example of the package stays the CSS one: examples run their modules in Node with package imports stripped, so
a plain JS call there is undefined; tokens computed from `/color` are exercised by the tokens fixture instead.
