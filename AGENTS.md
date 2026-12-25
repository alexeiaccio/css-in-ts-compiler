# AGENTS.md

This repository is a CSS-in-TypeScript compiler with hash-based class names, following StyleX and vanilla-extract patterns.

## Layout

```
packages/cssints       Vite plugin on the Module Runner (src/plugin.ts) + the cssints library (src/), all .ts
                       test/: fixtures, run.mjs, map-check.mjs, docs.mjs, spec/ (Quint model, race, mbt), hmr/ app
packages/css-grammar   type-level recognizer (src/css.ts) + runtime twin (src/twin.ts over twin-core.ts) over mdn-data grammars,
                       Typed OM values, BCD support warnings, prose rules; test/, bench/ (instantiation budgets)
tools/ai-automation    the oxlint plugin `automation/*` (Effect, core and anti-slop rules), the added-lines diff-check, vendor/anti-slop (MIT, UPSTREAM.md); its tests run through `vp test run`
packages/icons         @cssints/icons: icons() on cssints/plugin scope() (iconify-json and fs providers); test/: fixtures, icons.mjs, types/
packages/machine        @cssints/machine: a dependency-free state machine for UI protocols (defineMachine, createMachine,
                       effects as data with handles, debounce with flush/cancel, an injectable clock, a selector store, a
                       harness with a fake clock) and ./solid, the store bridge (createMachineStore: createStore,
                       createProjection, createOptimisticStore); test/: machine.mjs, store.mjs, types/
packages/machine-inspector  @cssints/machine-inspector: a machine as an inspector sees it (transitionsOf, diagram, inspect) —
                       states and transitions as a graph laid out by @cssints/graph-layout (boxes from place, routes from
                       route, one line per pair with every event on it and the transitions behind it), the live state, the
                       step log and the events a state accepts; no DOM and no styling, a kit draws it; test/inspector.mjs
packages/mise-en-mode  @cssints/mise-en-mode: look(tokens, expression, source, overrides, { scope? }), a scope() call member (no types file), looks as themes in the layers app < author < viewer on data-mode scopes; test/: fixtures, mise-en-mode.mjs, types/
packages/fluid, layout, fonts, reset, data, gradient, gradient-2d, motion, squircle, reveal, stuck, balance, color-names, masonry, middle-truncate, evenlab, placeholder, ramp, gamut, rybitten, skeleton, reactive
                       plugin packages on scope() (docs/API.md "Plugin packages"), each laid out as mise-en-mode: src/index.ts, README.md, test/<name>.mjs, fixtures/, types/
packages/evenlab       @cssints/evenlab: Evenlab 0.1 — the CSS-only sheet as evenlch().l().c().h().alpha() (a scope() kernel of @property numbers and calc()s, --evenlab-color and --evenlab-text), and ./color, the JS half ported from evenlab.js as build-time maths: shades, gradient, scale, chartColors, deltaE, gamutMap, toHex/toCss/parse/textOn; test/: evenlab.mjs, color.mjs, types/
packages/forms         @cssints/forms: the native controls drawn from the theme (checkbox, radio, the rail of a switch where the engine has none, the accent of a range and a progress); the factory lives in a module of its own (a definition site, as fonts'), and ./runtime's hasNativeSwitch is the one import without the attribute, because the engine removes a build-time one from the client; test/: fixtures, forms.mjs, types/
packages/mcp           @cssints/mcp: the MCP server (bin cssints-mcp, stdio) on effect/ai McpServer: check_declaration, check_support, check_contrast, compile, search_docs, list_plugins;
                       on a running dev server with devtools: true (live.ts, Vite's HMR websocket): explain_class, module_styles, dev_errors; in Chromium (browser.ts, playwright-core, the devtools core injected): inspect_element, why_property;
                       test/: tools.mjs (in-process client), stdio.mjs, live.mjs (apps/demo's dev server, fixtures/app), browser.mjs (test:browser, the demo in Chromium)
packages/devtools      @cssints/devtools: the dev overlay of cssints({ devtools: true }): src/core (Effect: table, sheet parser, cascade, DOM page), src/ui (Solid + cssints, built ahead into dist/overlay.js),
                       src/vitals (the console report: web vitals, long animation frames, frames, the CSSOM's own numbers and coverage; plain browser code, dist/vitals.js);
                       test/: core.mjs (the cascade on happy-dom), vitals.mjs (the charts and the sheet reader on happy-dom), build.mjs (nothing in a build, and `devtools: "build"` on fixtures/app), browsers.mjs (the demo in Chrome, Firefox, WebKit), vitals-browser.mjs (the console report in Chrome: layers, @property, long tasks, the printed group), names-browser.mjs (the readable class `cs-Landing-logo` that the dev server adds to a cn() or cv(), instrument.ts, first in the panel's bar),
                       and for `opencode` (`@opencode/client`, an optional peer of cssints): the panel's OpenCode tab holds the chat — the transcript of the session, a `new session` of its own, and the composer — beside the pinned prompt box, and the dev server is the only one that talks to the service (cssints:devtools:chat / :chat:state): fake-opencode.mjs, opencode.mjs, opencode-plugin.mjs, ask-browser.mjs;
                       `src/opencode.ts` is the OpenCode plugin (`@cssints/devtools/opencode`, dist/opencode.js; the command `/cssints-devtools` attaches the session it runs in to a dev server, through the files of `cssints/devtools-link`, src/devtools-link.ts in packages/cssints)
packages/apg-specs     @cssints/apg-specs (the test oracle, published for consumers that replay it; in the `fixed` group): the 45 APG, canvas and pattern (specs/patterns/resizable-panels.qnt, a group of window splitters; specs/patterns/dropzone.qnt, a file drop target's drag depth and last delivery; specs/patterns/graph-layout.qnt, the layered layout pipeline of Eclipse Layout Kernel, replayed against elk-rs — `@openedges/elk-layout`, a dev dependency, in test/patterns/graph-layout.test.ts; specs/patterns/graph-layout-slots.qnt, the same pipeline with a long edge spliced into one dummy per layer it crosses, the dummies read back from elk's own routes in test/patterns/graph-layout-slots.test.ts, both oracles sharing test/patterns/elk.ts) Quint specs (specs/, shared/), their generated models and scaffolding (src/<service>/*.generated.*, from `bun run generate:all`: never edit them, and a changed spec needs a regenerate), the scenario bridges (src/apg/*.bridge.ts, src/patterns/*.bridge.ts), the replay and differential walk (src/scenario.ts), the ported scenarios (scenarios/apg/*.json) and our own (scenarios/patterns/*.json), scripts/ (generate-all, typecheck-quint, emit-scxml); test/: spec-only vitest tests (`vp test run`); consumers import `@cssints/apg-specs/scenario`, `/apg/<pattern>.bridge`, `/apg/<pattern>.model.json`, `/patterns/<machine>.bridge`, `/patterns/<machine>.model.json`, `/scenarios/apg/*.json`, `/scenarios/patterns/*.json` (exports map: `development` and `bun` point at src, dist/ has the bridges, .d.mts and the models as .json); `bun run build` is vp pack
packages/graph-layout  @cssints/graph-layout: layered (Sugiyama) layout as pure functions (breakCycles, assignLayers, orderSlots and
                       layout composing them, then minimizeCrossings, crossings, place and route) over `{ nodes, edges, sizes? }` in model order;
                       the slots are a layer's nodes and the dummies of its long edges (`a>d@1`), `place` gives each a box (dummies a point in
                       the layer's gap) and `route` an orthogonal polyline through the channels, no DOM and no dependencies; the contract is the two specs
                       specs/patterns/graph-layout.qnt and graph-layout-slots.qnt of @cssints/apg-specs — a dev dependency: the scenarios
                       replay against the engine under Bun (`bun test/scenarios.mjs`: the oracle's sources import without extensions, which Node
                       does not resolve), two seeded differential walks run in Chromium (`vp test run`), `test/properties.mjs` and `test/placement.mjs`
                       check the whole contract over 8 shapes and 400 + 120 + 120 seeded graphs (up to 200 nodes, cycles, isolates, parallel edges),
                       `test/routing.mjs` the geometry of the routes,
                       `test/elk-placement.mjs` compares the six graphs' boxes with elk-rs' SIMPLE placement, and `test/bench.mjs`
                       (`bun run bench`) records the cost of the phases, the crossings the sweep removes and the placement
packages/headless      @cssints/headless: Solid 2 APG widgets (and `resizablePanels`, a group of window splitters) that return DOM attribute objects (src/<pattern>.ts, no styling, `solid-js` is a peer); test/: *.browser.test.tsx and fixtures that replay the Quint traces and scenarios of @cssints/apg-specs in Chromium (vitest browser mode, Playwright provider through `vite-plus/test`); in the changesets `fixed` group
packages/ds            @cssints/ds: a design system on cssints — Button, Field, Switch and Tabs on @cssints/headless, the
                       Dialog and AlertDialog on @cssints/tea, the
                       theme (tokens.ts + theme.ts, with check.contrast), and the CSF 3 stories beside each component;
                       src/stories.ts calls reset() of @cssints/reset and lists the story modules through @cssints/stories' entries(), so a package carries its
                       own storybook; src/storybook.tsx is that storybook's chrome (rail, canvas, controls) whose panels detach
                       into a window of their own over a BroadcastChannel (src/view.ts), the story drawn natively with no
                       iframe; dev/ is its host (`bun run dev`); source-first (no dist: the pack pipeline does not run Solid's
                       compiler), test/*.browser.test.tsx in Chromium drives the four components, every story's view and the
                       detached panels
packages/tea           @cssints/tea: the TEA runtime behind the ds dialogs — define/make with the Model as one value, the
                       `h` builder and the keyed patch, a message log with replay and rewind, commands that take the
                       dispatcher and return a cleanup, `renderServer` and an adopt host that creates no nodes, and the
                       devtools panel (src/devtools.tsx: the log, the rewind slider, the replay check); private,
                       source-first, plain Solid with no Effect (solid-js is its peer)
packages/stories       @cssints/stories: the CSF 3 loader of a storybook (src/index.ts: `entries()` — the modules an app globs in, the
                       entries with Storybook's ids out — `storyOfId()`, `parseHash()`, and the `Meta`/`Story`/`ArgTypes` types with the
                       controls a story declares); no DOM and no styles, `solid-js` is a peer, and `Node` is a type parameter so the same
                       loader serves the web site, the lab and a native window; test/stories.mjs on the loader alone
packages/cssints/src/clay.ts  cssints/clay: styles as Clay's C structs (Clay_ElementDeclaration), header() prints them as C; test/clay.mjs
packages/tui           @cssints/tui: the runtime of cssints/tui styles (resolve, setTheme, defineTheme; src/index.ts), the system theme (createSystemTheme, the reply parser; src/system.ts), the OpenTUI adapter (attach, use; src/opentui.ts) and the @bomb.sh/tty adapter
                       (createTracker, openProps, textProps; src/bomb.ts); the members are cssints's src/tui.ts and tui-types.ts; test/: tui.mjs (the plugin on fixtures: dev, SSR build, errors),
                       system.ts (the solver on known palettes, replies as bytes), render.ts (Bun, OpenTUI's test renderer, a fake terminal palette), bomb.ts (Node, bomb.sh's renderer, cells read back from its output), types/; examples/bomb.ts (bun run example)
packages/tokens        @cssints/tokens: DTCG data for createTokens, one subpath per set (open-props, radix, flexoki, reasonable-colors, madoromi),
                       generated by scripts/generate.ts from upstream; test/: fixtures, tokens.mjs, types/
apps/demo              React demo on the plugin: every 0.1 feature (App.tsx, components/Showcase.tsx, theme.ts)
apps/lab               the lab: the @cssints/reactive stories, in dev only (no Storybook, no addon). The CSF reader is `@cssints/stories`
                       (the modules an app globs in, the entries with Storybook's ids out); src/stories.ts
                       globs src/stories/*.stories.tsx into a rail and keeps the id in the hash (disclosure--closed); the shell is on
                       headless (the rail a createListbox, the dark switch a createSwitch, styled through aria-selected/aria-checked
                       with attr() and within()); the reason it exists is the @cssints/devtools overlay (devtools: true), which names
                       the class that won each property and the file it was written in; test/lab.mjs drives the dev server in Chrome
                       (not in `test`)
apps/ui                the starters' site (Solid 2 + cssints): one page per registry item — src/registry/<name>/<name>.tsx is the
                       component and <name>.stories.tsx its CSF stories; src/docs/catalog.ts reads the registry build (r/*.json), the
                       preview is the item's story (every page has one, 54 of them), read by @cssints/stories, with the controls the story declares (src/stories/:
                       site.ts the glob, controls.tsx the panel on the kit's own Field/Select/Switch/Slider); the diagram's starter (`src/registry/diagram/starter.tsx`
                       + `layout.ts`) is @cssints/graph-layout's first consumer — one labelled button lays the demo graph out in the handler (0.5 ms for
                       20 nodes against dagre's 7.2); the chrome is the kit
                       itself (Tabs for the stories, Switch for the theme, RadioGroup for the tint, Button for the copies, the add
                       command and the conformance record the starter smoke wrote for the item's files); scripts/registry-json.ts regenerates r/*.json;
                       deploy is Cloudflare static assets (alchemy.run.ts); test/site.mjs drives the dev server in Chrome (not in `test`)
apps/csssky            the dogfood app for @cssints/tea: every screen is a `define` component (init/update/view over the `h`
                       builder) and every file in src/screens/ is a host — `createTeaHost` (src/host.ts) mounts it, disposes it, and
                       remounts it when the route's key changes — while Solid keeps the router (src/router.tsx) and the screen
                       chrome (src/screens/Header.tsx). The frame is tea too (src/shell/: nav, rail, bottom bar, the two panes, the
                       split, the feed's scroll restored by messages), and it draws the router's children into its panes with a
                       `Portal`. The screens: the home feed with tabs (src/home/, the query/paging recipe, keyed rows), the profile
                       (src/profile/), the thread (src/thread/), the appearance settings (src/settings/, the only screen with a
                       message log — Undo is a rewind), the recorded posts (src/dev/, dev only). The card is one view module
                       (src/post/view.ts, no JSX); the data layer is src/api.ts (public AppView); the styles stay cssints.
                       Themes and the Mu column and rail live in src/theme.ts and the frame's classes.
                       test/api.mjs (recorded fixtures, the loaders and what a page is), post.mjs (post model), profile.mjs, thread.mjs,
                       settings.mjs, contrast.mjs (the hue slider's range), build.mjs, dev.mjs (build, HMR), the tea gates
                       (host.mjs, home-tea.mjs, home-budget.mjs — the feed's message budget, profile-tea.mjs, thread-tea.mjs,
                       shell-tea.mjs, settings-tea.mjs, paged-tea.mjs, posts-tea.mjs), and Chrome: browser.mjs, posts-browser.mjs,
                       home-browser.mjs, profile-browser.mjs, thread-browser.mjs and dev-browser.mjs (every route on the dev
                       server, where Solid's diagnostics throw)
apps/csssky-tui        csssky in a terminal: OpenTUI + Solid 1.9 (@opentui/solid 0.5.17), Vite SSR build (universal Solid) to dist/main.js run by Bun; reuses csssky's api.ts, post and thread models by relative import;
                       src/model.ts (the thread rows and the embed text, no renderer: the docs' /tui page draws them on bomb.sh), src/App.tsx (home feed with tabs, thread, keys and mouse), Post.tsx (the card), styles.ts (every style on cssints/tui: tokens, the light theme, hover/focus, cursor; put on renderables by `use()` of @cssints/tui/opentui);
                       test/build.mjs (the build check, then under Bun test/screens.mjs: csssky's fixtures on OpenTUI's test renderer)
apps/docs              the documentation site (Solid 2, cssints, Shiki + twoslash): pages from README.md and docs/API.md at build time (plugin/markdown.ts, plugin/docs.ts, a virtual module of chunks), a client router, search over the headings, a display settings popover (palette: three RYBitten cubes with a twelve-step hue wheel and four @cssints/tokens sets, built ahead by src/palettes.ts; light/dim/dark/system, text size, density, font, corners; tokens and themes, applied before the first paint), styled with cssints (tokens, themes, check.contrast, frame, surface, global); SPA with a document per URL, each prerendered (the page's title, description and article written into the shell at build time, the app swaps it for its own root), under `DOCS_BASE` (default `/`); `/` is a landing page (plugin/landing.ts makes its html at build time, the showcase being what the cssints plugin makes of src/landing/button.ts; src/landing/page.ts is that html as `css.cn` classes, one source for the prerender and the app; src/Landing.tsx), the README is `/overview`; `/playground` (lazy, src/playground/): the engine itself in a worker over wasm builds of oxc and LightningCSS, Monaco with the TypeScript worker and the types of cssints, several files, a Format button (and Shift+Alt+F: oxfmt's formatter as wasm, @wasm-fmt/oxc_fmt, its own chunk fetched at the first use; JS and TS files), the plugin packages that run without Node (plugin/playground.ts answers what the engine imports from Node and collects the types and the sources, docs/research/playground.md); it opens a slice of csssky (examples/csssky) and has one example project per docs page (examples/<slug>/, the entry index.ts(x); plugin/markdown.ts writes the "Open in playground" link, `#example=<slug>`, and under it the page's Result: plugin/examples.ts, in a worker, runs each project through the Node plugin on one private server and plugin/h.ts (a string `h`, sharing src/playground/hyper.ts with the preview's) renders its default export into a sandboxed `srcdoc` iframe with the sheet, plugin/docs.ts puts it on the page, and the page's chunk tells it the display mode and the canvas: the site's current background, text colour and font, read off the page, in every palette; the panel has the tabs Result and Code, the files of the project highlighted at build time, radio inputs, no script), every example's entry calls `reset()` (the code is the one source: neither the preview nor the Result adds a reset); `/tui` (lazy, src/tui/): a live terminal, ghostty-web (Ghostty's emulator in WASM) running csssky's feed and thread on @bomb.sh/tty with apps/csssky-tui's styles and system theme, posts from csssky's fixtures, the page answering the terminal's colour queries from the display settings (host.ts); plugin/tui.ts unpacks bomb.sh's WASM at build time, points ghostty-web at its .wasm file and answers csssky's fetches from the fixtures; `alchemy.run.ts` deploys it to Cloudflare as Worker static assets at cssints.dev (`bun run deploy`; CI: `.github/workflows/docs.yml`, secrets in apps/docs/README.md);
                       test/search.mjs, settings.mjs (the store and the pre-paint script), contrast.mjs (every palette, hue and mode), build.mjs (sheet, chunks, a hover on every block docs.mjs checks, a result frame and a Code tab on every example page), browser.mjs (every page in Chrome, screenshots in test/out/), frames.mjs (every example frame in light and dark, two palettes: no text below 3:1 against its background, the canvas follows the site, the Code tab), playground.mjs (the browser engine against the Node plugin on the README example, the fixtures of cssints and of the plugin packages, projects of several files and every example project, a page for each docs page or its reason not to, then the page in Chrome: csssky by default, the reset, the picker, the link of a docs page, Monaco, a hover, a type error, files), tui.mjs (/tui in Chrome: the feed from the fixtures read back from ghostty-web's buffer, j/k and the focused border, tab, enter/esc, hover and pointer, a palette and a mode of the settings recolouring the cells)
cssints-native         the native targets, extracted to their own package and repository: https://github.com/alexeiaccio/cssints-native (`cssints/clay` styles on Clay in C, Solid 2 over bun:ffi, the terminal in cells, the browser build, headless widgets). Published as `cssints-native`; the C targets and the figure suite run there, not here.
README.md              what cssints is, setup, a short example
CHANGELOG.md           one entry per release of the 35 packages (a page of the docs site, /changelog): written by scripts/changelog.mjs from the changesets at `bun run version-packages`; breaking changes get a migration by hand
RELEASING.md           how the 35 packages reach npm: the decisions, the first release by hand, trusted publishing, the CI flow; scripts/ (stage.mjs, release.mjs, pack.mjs), .changeset/, .github/workflows/release.yml
docs/wayfinder.md      decisions and findings log (start here); docs/API.md the API reference
docs/research/         comparisons with other libraries; docs/archive/ outdated plans
```

No package's `dist/` is in git: `bun run build:packages` builds the 35 packages, and everything that bundles one
(the docs deploy, `bun run release:check`, an app's production build) runs it first; development resolves the sources
through the `development` export condition.

**A fresh worktree needs `bun install` before `bun run build:packages`.** Without it the build fails on
`Could not resolve 'vite-plus'`, and — the trap — `apps/ui`'s generators still write their files: `registry-json.ts`
succeeds while `vp fmt` fails on the same missing `dist`, so `apps/ui/public/r` ends up **unformatted** and a commit
carries a thousand lines of noise instead of the four that changed. `bun run skin:check` and `theme:check` fail the
same way. If a generator's output looks suspiciously large, run `bun install` and regenerate before committing.

**Never push from the middle of a rebase.** A conflict leaves `HEAD` detached at the upstream commit, so
`git push --force HEAD:<branch>` replaces the branch with upstream: the PR loses its diff and GitHub closes it. Resolve
(`git add`), `git rebase --continue`, and check `git log --oneline -1` before any push.

**Never commit generated files from a checkout that carries a merge.** `git reset --soft origin/master` in such a
checkout turns the merged commits into _staged reversals_, and the next commit deletes them — one run of the generated
registry files did exactly that (two merged PRs undone: a deleted scratch file came back, bean files and an `AGENTS.md`
section vanished). Stage the generated paths onto master's tree in an index of its own
(`git read-tree origin/master` + `git add -- <paths>` + `git commit-tree -p origin/master`) so nothing else can travel.

## Prohibited

`docs/prohibited.md` is the list of legal CSS this repository does not generate, and the thing that holds each line: the
compiler (an unknown value, an unlayered rule, `!important`), a gate (`no-prose-comments`, `no-test-sleep`, the comment
budget, the forced-colours test), or a reviewer (a literal where a token exists, colour as the only channel for state,
`z-index` as a magic number, a physical property in a component that claims RTL). Add to it only with the gate, or with the
sentence that says why no gate can decide it.

## Commands

```bash
bun install                                   # or: vp install (runs bun)
bun run test                                  # vp run -r --cache test: all packages, cached where the task allows
bun run bench                                 # vp run -r bench: instantiation budgets (tsc + tsgo), never cached: css-grammar, and
                                              # cssints (bench/users.ts imports members from "cssints" as user code does)

cd packages/cssints && bun run test           # fixtures, source maps, HMR races, hmr app, the code blocks of the docs
cd packages/cssints/test && node docs.mjs     # type-check the ts blocks of docs/API.md and README.md (a line ending in `// error` must fail; fence `ts skip` to skip)
cd packages/cssints/test && node run.mjs fixtures/risk1.ts   # one fixture: prints code and css
cd packages/css-grammar && bun run test       # twin + type checks, support/prose rules, tsc
cd packages/css-grammar && bun run extract    # regenerate src/mdn.ts from mdn-data + @webref/css (+ scripts/webref-properties.json), then src/keywords.ts
cd packages/css-grammar && bun run longhands  # rewrite src/longhands.ts (the longhands of each shorthand, as Chrome expands it; the sheet order and cn()
                                              # read it) after a Chrome or mdn-data bump (needs an installed Chrome)
cd packages/css-grammar && bun run webref     # rewrite scripts/webref-properties.json with Chrome as the judge; run it, then extract, after a
                                              # Chrome, @webref/css, mdn-data or twin bump (needs an installed Chrome; ~1 minute)
cd packages/cssints && node test/trace.mjs   # CSSINTS_TRACE=otlp against an in-process collector (in `test`); node test/trace-live.mjs: a traced csssky build + HMR read back from a local Jaeger
                                              # (docker run -d --rm -p 16686:16686 -p 4318:4318 jaegertracing/all-in-one; skips without it). Debug any build: CSSINTS_TRACE=otlp bun run build
cd packages/cssints && node bench/lsp.mjs     # editor latency on the demo's Button.tsx over tsgo's language server
cd packages/cssints && bun run members        # regenerate src/members.ts (the names of "cssints" in user code)
cd packages/cssints && bun run groups         # regenerate src/groups/<id>.ts and src/groups-data.ts (cssints/widely-available, cssints/css-grid-2, ...: web-features, @webref/css 6, BCD); then bun run build
bun run typecheck                             # per package: node ../../scripts/typecheck.mjs (effect-tsrs: tsc 7 and the Effect diagnostics in one pass, tsconfig.effect.json); the apps also run tsc 5.9
bun run diff:check                            # the lines added since master, linted by the anti-slop rules and `no-prose-comments`, plus key-file changes (bun.lock, vite.config.ts, ...); exit 1 on a warning
bun run lint:flakes                           # landmines 0.3.1 + our own rule over `**/test/**` and `apps/**` (the main lint leaves both out): 12 rules at error that find nothing, 5 allowlisted (a countdown, a CLI, a RuleTester, a bounded waitFor), 16 off with a measured reason in tools/flakes.oxlintrc.jsonc
bun run oracle:gaps                           # mutate one implementation at a time (scripts/oracle-gaps.mjs) and report the suites that stay green: an unexpected survivor is a blind check, a mutant that says `expected: "survived"` and why is lawful. `--self-check` without a browser, `--only <id>` for one
cd packages/tui && bun run test               # the system theme (node test/system.ts), cssints/tui through the plugin (node --conditions=development test/tui.mjs), the OpenTUI adapter under Bun (test/render.ts), the bomb.sh adapter (node test/bomb.ts)
cd tools/ai-automation && bun run test        # the rule tests and the diff-check tests (vp test run)
cd packages/cssints && bun run test:browsers   # cssints/frame and cssints/surface in Chrome, Firefox and WebKit through playwright-core (not in `test`: needs the browsers installed; a browser without style queries is detected, so an older playwright-core's WebKit runs with `PW=` and `PLAYWRIGHT_BROWSERS_PATH=`)
cd packages/cssints && bun run build          # vp pack (tsdown) into dist/; same in packages/css-grammar
cd packages/css-grammar && node bench/budget.mjs --update    # after a deliberate type-cost change
bun run changeset                             # add a changeset (the packages, patch or minor, one line); commit it with the change. The 35 packages are a fixed group: one version. RELEASING.md. A changeset names a package by its manifest `name`: the engine is `cssints`, the others are `@cssints/*`; a wrong key fails only in the release workflow (`Found changeset … for package … which is not in the workspace`), so `bunx changeset status` is the check before a push
bun run release:check                         # build the 35 packages, stage them into .publish and check the manifests and files; publishes nothing. `node scripts/release.mjs --install` also installs all tarballs into a fresh project
cd apps/demo && bun run build                # vp build
cd apps/lab && bun run dev                   # the lab: a rail of src/stories/*.stories.tsx and the picked one, with the devtools overlay
cd apps/lab && bun run test:browser          # the lab's shell, the story ids and the overlay in Chrome on its dev server (not in `test`)
cd apps/ui && bun run dev                    # the starters' site: a page per registry item, its stories as tabs, the controls they declare
cd apps/ui && bun run test                   # the conformance of every starter and of any copy in src/components/ui/ (vitest browser, ~2 min)
cd apps/ui && bun run test:site              # the site in Chrome: the story tabs and ids, a control remounting the story, the theme switch and the tint group (not in `test`)
cd apps/ui && bun run test:forced            # the kit under forcedColors (Windows high contrast) in Chrome: a button and a field keep a solid border, the selected tab keeps the thicker underline (not in `test`)
cd apps/docs && bun run dev                  # the site on the dev server (DOCS_HOVERS=0 skips the type-check of the ts blocks, ~15 s); bun run build, bun run preview; DOCS_BASE=/css-in-ts-compiler/ builds (and tests) it under a base path; bun run deploy: Alchemy (alchemy.run.ts, stage prod, state in the Cloudflare account, credentials from `bun alchemy profile edit --add Cloudflare`)
cd apps/docs && bun run test                 # search (lookup.ts), the build check (sheet, a chunk per page, a hover on each block of docs.mjs, the prerendered text and the base path), then every page in Chrome, then the built site (readable without JS, no frame that shows both copies; needs an installed Chrome; slow on a busy machine)
cd apps/csssky && bun run test               # the Solid app: api.ts against recorded fixtures, build check, then HMR on a style and on a component edit; bun run test:browser, test:posts, test:home, test:profile and test:thread: the settings, the post card and each screen in Chrome; test:dev: every route on the dev server in Chrome, failing on a page error, a console error or SETTLED_CLEANUP_UNOWNED (the dev build checks what the production one drops);
                                              # test:safari: the built app in Chrome, the WebKit builds of Safari 17/18 and real Safari (header of test/safari.mjs)
cd apps/csssky-tui && bun run build && bun run start   # the terminal app on the public AppView (the terminal's colours by default; `bun dist/main.js --light` or `--dark` for a static theme)
cd packages/apg-specs && bun run generate:all  # regenerate the models and scaffolding of every spec (byte-identical when nothing changed); bun run typecheck:quint (Quint's typechecker, ~90 s); bun run test (the explorations can time out on a loaded machine: rerun the file alone)
cd packages/headless && bun run test          # the widgets in Chromium against the specs (~2 min, needs `bunx playwright install chromium`; the menu, treeview and listbox walks can time out under load: rerun the file alone); bun run build: dist/ by vp pack
cd apps/csssky-tui && bun run test           # vp build check, then (under Bun; skipped without it) feed, j/k (the focus and the drawn border), enter/esc, tab, hover, pointer and click, the theme on the test renderer
```

Plain `.ts` files run with `node` (type stripping), no build step: erasable syntax only (no enums, namespaces or parameter
properties) and `.ts` import specifiers. `cssints` exports `types` (src/types.ts: what user code sees, class strings),
`browser` (src/runtime.ts: `_cx`, the runtime of `cn` with runtime arguments, and `_cv`, no imports, no Effect) and `default` (src/index.ts: the eval-time library).

`vp <name>` is a Vite+ built-in, `vp run <name>` is a package.json script: `vp test` is vitest (unused here), `vp run test` is ours. Docs ship in `node_modules/vite-plus/docs`.

### Comments and test timing

Two policies, both enforced rather than remembered:

- **A new line of code does not explain itself.** `diff:check` runs `no-prose-comments` on the lines added since master: a
  `//` line or a `/* */` block is a violation unless it is a functional directive (`oxlint-`, `eslint-`, `@ts-`, an
  `@effect-diagnostics-next-line`), a single-line `// WARNING:`/`// SAFETY:`/`// ponytail:` marker, TSDoc on public API, or a
  licence banner. The reason goes in the commit message or `docs/wayfinder.md`; the name of the thing goes in the code. The
  comments already written are untouched — the rule is a ratchet on new lines, not a sweep that deletes the reasoning.
- **A test waits on a signal, not on the clock.** `bun run lint:flakes` covers the test files the main lint skips
  (`**/test/**`, `apps/**`) with landmines 0.3.1's 25 rules plus our own `flakes/no-test-sleep`
  (`tools/ai-automation/scripts/flakes/`). `tools/flakes.oxlintrc.jsonc` says, per rule, why it is on, allowlisted or off:
  the 16 off carry the count they found (13 437 `no-comments`, 4 420 `no-explicit-return-types`, 38 933
  `padding-between-statements`, ...), so the next adapter reads the measurement instead of re-deriving it. Allowlists hold
  exact per-file counts and a file that improves reports itself as stale until its entry is lowered; what is left is a
  delay that _is_ the subject (a carousel's 200 ms interval, a tooltip's 300 ms grace, a drawer's animation, a perf script's
  `networkidle`) and a bounded `waitFor` per file, which throws on timeout instead of masking. Three passes took the repo
  from **94 `setTimeout`s in 86 files to 9 in 6**: a microtask where the wait was Solid 2's delegated event, a frame where
  it was a scroll or an animation, `onDismiss`/`Promise.withResolvers()` where it was a widget's own event, and an injected
  `clock` where it was a countdown (`createToast({ clock: createFakeClock() })`). The suites' `testTimeout` stays at 60 s on
  purpose: with the sleeps gone, the slow tests are the CPU-bound differential walks, and lowering the deadline to 20 s made
  six of them fail under load — the deadline was never what made them flaky.

The comment budget is the third leg (`bun run lint:comments`, `scripts/comment-budget.mjs`): `comment-budget.json` holds a
prose-line count per package, a package over it fails, and a package under it fails until its entry is lowered. It exists
because an audit (`.agents/skills/delete-comment/`) found the repository at the far end of the comment scale — **6846 prose
`//` lines across 933 files, of which 2 are tautologies, 0 stale and 0 excuses**: the rest are decision records, ~3 % of the
sources. The pass is for finding the handful that lie, not for shedding lines; `/delete-comment` runs it.

### Linting & Formatting

Config lives in the root `vite.config.ts` (`lint` and `fmt` blocks); `vp` is the local `vite-plus` binary.

```bash
bun run check        # vp check (format, lint, type-check) then bun run typecheck
bun run lint         # vp lint (type-aware, with type check)
bun run lint:fix
bun run fmt          # vp fmt (writes)
bun run fmt:check
```

## Tech stack

Start here:

- [Effect TS 4](https://github.com/Effect-TS/effect-smol/blob/main/LLMS.md)

Other deps:

- [Effect Schema](https://github.com/Effect-TS/effect-smol/blob/main/packages/effect/SCHEMA.md)
- [OXC parser](https://oxc.rs/docs/guide/usage/parser)
- [OXC transformer](https://oxc.rs/docs/guide/usage/transformer)
- [Lighting CSS](https://lightningcss.dev)
- [tsdown](https://tsdown.dev/)
- [Vite 8](https://main.vite.dev/)
- [Vitest](https://main.vitest.dev/) (part of Vite+, imported from `vite-plus/test`; tools/ai-automation, packages/apg-specs and packages/headless (browser mode) use it: ours are otherwise plain node scripts)
- [TypeScript Go](https://github.com/microsoft/typescript-go)
- [OXC lint](https://oxc.rs/blog/2025-12-08-type-aware-alpha)
- [OXC fmt](https://oxc.rs/docs/guide/usage/formatter)
- [Vite+](https://viteplus.dev/) (`vp`: task runner, lint, fmt, check, build)
- [Bun](https://bun.sh)

## Code Style Guidelines

### Formatting (oxfmt)

- **What counts is `vp fmt --check`**: 2 spaces, 100 columns, double quotes, semicolons, trailing commas, parens on arrow functions (oxfmt defaults)
- The `fmt` block of the root `vite.config.ts` states exactly these values. vite-plus 1.0.0 does not read that block; if a later version does, nothing changes. Import sorting is not applied.
- **Skipped by the formatter** (`.prettierignore`): the generated `members.ts`, `mdn.ts`, `keywords.ts` and `longhands.ts`, `css.ts`, the test fixtures, docs/archive, `.beans`, tools/ai-automation/vendor
- The code blocks of the markdown files (`ts`, `tsx`, `css`, `json` fences; README.md, docs/API.md, the package READMEs) are formatted by `vp fmt` as well (oxfmt formats embedded code in markdown), and so are the example projects of apps/docs; a fragment that does not parse (a block with `{ ... }` for a gap) is left as written. A line ending in `// error` stays on its line; docs.mjs fails otherwise

### TypeScript Configuration

- **Strict mode**: Enabled
- **Target**: ESNext
- **Module**: Preserve (for bundlers)
- **No unchecked indexed access**: Enabled
- **No implicit override**: Enabled
- **Verbatim module syntax**: Enabled, so a type-only import is written `import type`

### Import Style

- Use ES module imports (no CommonJS)
- Keep imports at the top of files
- Type-only imports are `import type { … }`
- Avoid namespace imports when named imports are available (user code in tests and the demo uses `import * as css from "cssints" with { type: "cssints" }` on purpose)

### Type Definitions

- Use `interface` for object shapes that can be extended
- Use `type` for unions, primitives, and utility types
- Prefer explicit type annotations over inference where intent matters
- Use branded types for runtime type guards: `type Brand = { __brand: "brand" }`

### Naming Conventions

- **Functions/Variables**: camelCase (`generateHash`, `classRegistry`)
- **Types/Interfaces**: PascalCase (`CSSProperties`, `MediaFunction`)
- **Constants**: UPPER_SNAKE_CASE for true constants, PascalCase for enums
- **Private members**: Prefix with underscore (`_internalMethod`)
- **Classes**: PascalCase with descriptive names

### Typechecking Effect code

Every workspace has a `typecheck` script that runs one compiler, `effect-tsrs`
([yielded-dev/effect-tsrs](https://github.com/yielded-dev/effect-tsrs)): the Effect language service diagnostics on
[tsrs](https://github.com/oxc-project/tsrs), a Rust port of tsc 7:

```bash
bun run typecheck    # all packages; per package: node ../../scripts/typecheck.mjs
                     #   runs `effect-tsrs diagnostics --project tsconfig.json`
```

The TypeScript and Effect checks are one pass, not two: `tsgo` plus `effect-tsgo diagnostics` took 46 s across the then 30
workspaces, the current 32 take 15 s summed (cssints's 188 files: 1.3 s), 24 s for the full `bun run typecheck`, the rest
being the tsc 5.9 pass of the four apps and the two token checks. `effect-tsrs` exits 1 on errors only, so
`scripts/typecheck.mjs` is a pass-through: the docs app type-checks the engine's sources under its own defaults, where
three `@effect-diagnostics` directives have no effect, and those three warnings are printed and not fatal, as under `tsc`.

**Lint's type-aware pass is tsrs too, since vite-plus 1.7.0** (oxlint 1.94, `tsrs 7.1.0-beta.tsrs2` in place of
`oxlint-tsgolint`): `bun run lint` went **116 s -> 17 s** on the same 1184 files and the same 200 rules, with identical
diagnostics, and `bun run typecheck` 292 s -> 108 s of wall time on this machine (user+sys 231 s -> 170 s, so it is work,
not just waiting; wall times here move with the load of the parallel sessions either way). The versions are in the root
`catalog`: `vite-plus 1.7.0` and the `vite` alias `@voidzero-dev/vite-plus-core@8.3.8000` — the core package now follows
Vite's majors, so a manifest that names `vite` by hand needs `^8.3.0` (or `catalog:` in devDependencies).

It reads the same plugin entry as `@effect/language-service`, so `tsconfig.effect.json` keeps its shape: every diagnostic
of the 0.56 rule set an error (the off-by-default ones and the suggestions too), the reasons for the off ones beside them.
The port is why three of them are on now: `anyUnknownInErrorContext` (tsc-rs answered TS2590, no file, no position),
`experimentalApiUsage` (0 reports) and `unstableApiUsage` (53 uses of effect/ai and effect/http in `@cssints/mcp`, permitted
by module through `allowedUnstableApis`). tsc-rs 0.7.0 and 0.8.0 also report a TS2790 false positive on
`packages/cssints/src/clay.ts` (a `delete` on `Shape`, an index signature) that neither tsrs nor TypeScript 5.9 reports.

`@effect/tsgo` stays in devDependencies for the editor: `effect-tsgo patch --typescript` (root `prepare`, runs on `bun
install`) patches the native TypeScript 7 package, and that alias takes over `node_modules/.bin/tsc`, so the places that
want TypeScript 5.9 call it by path (`node ../../node_modules/typescript/bin/tsc`): css-grammar's `test` and
`bench/budget.mjs`. `tsc` 5.9 stays green for css-grammar (its `test` uses tsconfig.tsc.json, without the Effect plugin).

Verify Effect APIs against `packages/cssints/node_modules/effect` (source, `AGENTS.md`, `ai-docs/`), not memory: this is a beta, and names moved.
In 4.0.0-beta.107: `Data.TaggedError("Tag")<{ ...fields }>` (there is no `Data.TaggedErrorClass`), `Context.Service` and
`Context.Reference` (no `ServiceMap`), `Effect.timeoutOrElse`.

### The one exception, and the hot paths

Everything in the engine returns an Effect (`Effect.fn("name")`, tagged errors that carry the file and the offset of the call
site) except what user code calls in expressions: the `css.*` node builders (`toDecls`, `chainDecl`, `isNode` in lib.ts),
the Typed OM values (`CSS.rem()`, `new CSSColorValue()`), and the two calls the plugin puts around every site, `__at` and
`__site`, which run an Effect at that synchronous edge. `_cx` and `_cv` (runtime.ts) ship to browsers and stay plain.

The hot paths stay plain code inside an Effect boundary: the twin's lexer and recognizer (`twin-core.ts`), the class hash,
the AST walk. A traced `Effect.fn` costs ~4 µs a call, so functions called per declaration or per site are
`Effect.fnUntraced`, and per declaration there is one Effect (`check.ts`), not one per check. The budget is
`packages/cssints/test/perf.mjs` (per-module cost within 10%); rerun it after touching those paths.

### Error Handling

- **ALWAYS use Effect TypeScript** for operations with side effects
- Use `Data.TaggedError("Tag")<{ ...fields }>` for custom error types (see "Typechecking Effect code"; there is no `Data.TaggedErrorClass`)
- Use `Effect.gen()` for sequencing async operations
- Use `Effect.try()` for wrapping potentially failing operations
- Use `Effect.fn()` for named functions that return Effects
- Use `Console.log/info/warn/error` for structured logging
- Use `Effect.catchTag()` for typed error recovery
- Exit with non-zero code on CLI errors: `process.exit(1)`

Example:

```typescript
export class FileError extends Data.TaggedError("FileError")<{
  readonly path: string;
  readonly operation: "read" | "write" | "delete";
  readonly message: string;
}> {}

const program = Effect.gen(function* () {
  return yield* Effect.try({
    try: () => riskyOperation(),
    catch: (error) =>
      new FileError({
        path: "file.txt",
        operation: "write",
        message: error instanceof Error ? error.message : String(error),
      }),
  });
});
```

See `packages/cssints/src/errors.ts` for the real ones: they carry the file and the offset of the call site.

### Effect TypeScript Usage

**PRINCIPLE: All code with side effects MUST use Effect TypeScript.**

Effect TS provides:

- Type-safe error handling via tagged errors
- Composable async operations via Effect.gen()
- Predictable data flow
- Better testing (effects can be easily mocked)
- Consistent patterns across codebase

#### When to Use Effect TypeScript

Use Effect for ANY operation that:

- Performs I/O (file system, network)
- Has possibility of failure (parsing, validation)
- Needs sequencing of async operations
- Requires error handling with context
- Is used in tests or production code

**File operations**, **parsing**, **validation**, and **data transformation** should all use Effect.

#### Core Pattern: Effect.gen() for Sequencing

Use `Effect.gen()` for imperative-style effect composition with `yield*`:

```typescript
import { Effect, Console, Data } from "effect";

Effect.gen(function* () {
  yield* Console.log("Starting conversion...");
  yield* Console.log("Reading file...");

  const data = yield* readFile("input.json");
  const schema = yield* convertToSchema(data);
  const code = yield* generateCode(schema);

  yield* writeFile("output.ts", code);
  yield* Console.log("✓ Complete");
});
```

**IMPORTANT: Always `return` when raising errors in Effect.gen:**

```typescript
Effect.gen(function* () {
  // Always return to ensure TypeScript knows code won't continue
  return yield* new FileError({
    path: "file.txt",
    reason: "Read failed",
  });
});
```

#### Pattern: Effect.fn() for Named Functions

**Use Effect.fn() for reusable functions**, NOT Effect.gen:

```typescript
import { Effect, Console, Data } from "effect";

// ✅ DO - Named function returning Effect
export const readFile = Effect.fn("readFile")(function* (
  path: string,
): Effect.Effect<string, ReadError> {
  yield* Console.log(`Reading: ${path}`);
  return yield* Effect.try({
    try: () => readFileSync(path, "utf-8"),
    catch: (error) => new ReadError({ path, reason: error.message }),
  });
});

// ❌ DON'T - Function that returns Effect.gen
export const readFile = function* (path: string): Effect.Effect<string, ReadError> {
  return Effect.gen(function* () {
    // Less readable, worse stack traces
    // Do NOT do this
  });
};
```

**Benefits of Effect.fn():**

- Improved stack traces (named spans)
- Better debugging experience
- Automatic span annotations
- Don't use `.pipe` with Effect.fn

#### Pattern: Data.TaggedError for Typed Errors

```typescript
import { Data } from "effect";

// ✅ DO - Data.TaggedError("Tag")<{ fields }>; `message` is what the user sees
export class ReadError extends Data.TaggedError("ReadError")<{
  readonly path: string;
  readonly message: string;
}> {}

export class ParseError extends Data.TaggedError("ParseError")<{
  readonly input: string;
  readonly message: string;
}> {}

// ❌ DON'T - Data.TaggedErrorClass (it does not exist in this beta) or Schema fields
```

#### Pattern: Console Logging

```typescript
import { Console } from "effect";

Effect.gen(function* () {
  yield* Console.log("🔄 Starting process");
  yield* Console.info("ℹ️  Additional context");
  yield* Console.warn("⚠️  Warning: deprecated feature");
  yield* Console.error("❌ Error:", error);
});
```

#### Pattern: Effect.try() for Safe Operations

```typescript
import { Effect } from "effect";

const parseJson = (content: string) =>
  Effect.try({
    try: () => JSON.parse(content) as unknown,
    catch: (error) =>
      new ParseError({
        input: content.slice(0, 100),
        message: error instanceof Error ? error.message : "Parse failed",
      }),
  });
```

#### Pattern: Effect.catchTag() for Error Recovery

```typescript
import { Effect } from "effect";

const program = riskyOperation().pipe(
  Effect.catchTag("ParseError", () => Effect.succeed(defaultValue)),
  Effect.catch((error) => Effect.logError(`Unexpected error: ${error}`)),
);
```

#### Pattern: Services (for complex modules)

For complex modules requiring dependency injection, use `Context.Service` (a value with a default: `Context.Reference`, as `Registry` in `packages/cssints/src/registry.ts`):

```typescript
import { Context, Effect, Layer } from "effect";

export class FileService extends Context.Service<
  FileService,
  {
    read: (path: string) => Effect.Effect<string, ReadError>;
  }
>()("cssints/file-service") {
  static readonly layer = Layer.effect(
    FileService,
    Effect.gen(function* () {
      const read = Effect.fn("FileService.read")(function* (path: string) {
        return yield* Effect.try({
          try: () => readFileSync(path, "utf-8"),
          catch: (error) =>
            new ReadError({
              path,
              message: error instanceof Error ? error.message : String(error),
            }),
        });
      });

      return FileService.of({ read });
    }),
  );
}
```

#### Running Effect Programs

```typescript
// CLI scripts
Effect.runPromiseExit(program).then((exit) => {
  if (exit._tag === "Failure") {
    Console.error("❌ Failed:", exit.cause);
    process.exit(1);
  }
});

// Library functions (let caller handle errors)
export function run(): Effect.Effect<void, Error> {
  return Effect.runPromise(program);
}
```

#### What About Simple Operations?

An exported engine function returns an Effect, even a small one. What user code calls in expressions and the hot paths stay plain (see "The one exception, and the hot paths"):

```typescript
// ✅ DO - an Effect at the boundary
function toUpperCase(str: string): Effect.Effect<string> {
  return Effect.sync(() => str.toUpperCase());
}

// ✅ DO - plain code inside a hot path or a sync builder (hashClass, camel, the twin's lexer)
const camel = (p: string) => p.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
```

### Testing

Tests are plain `node` scripts with `node:assert`, run through `bun run test` (`vp run -r test`); there is no test runner, except in tools/ai-automation, packages/apg-specs and packages/headless (vitest, `vp test run`). A fixture in `packages/cssints/test/fixtures` is a module the plugin transforms (`node run.mjs fixtures/x.ts` prints its code and css). A type test is a file that `effect-tsrs` checks, with `@ts-expect-error` for what must fail (`packages/cssints/test/types/`, `packages/css-grammar/test/`). The doc test is `packages/cssints/test/docs.mjs`.

### File Structure

See "Layout" above. Each package has `src/` and `test/`; generated files are written by a script in the package (`scripts/`).

### OXC Linting Rules

All TypeScript and correctness rules enforced as errors:

- No `any` types
- No unsafe operations
- No duplicate keys/values
- Proper JSDoc on exported functions
- Import organization and no duplicates

The `automation/*` rules of tools/ai-automation (a JS plugin, `lint.jsPlugins` of the root `vite.config.ts`) enforce this file's
Effect rules as errors on Effect code: the whole effect profile (no `try/catch`, no global `JSON`, no `in`, no `typeof x === "object"`,
`Match` over literal ternaries, no nested `Layer.provide`, ...), the tagged-value rules (no `_tag` comparison or literal `_tag` object:
`Predicate.isTagged`, `Match`, the tagged constructors) and `no-array-filter-map`. The replacements used: `Formatter.formatJson` and
`Schema.fromJsonString` for `JSON`, `Result.try` for `try/catch`, `Predicate.hasProperty` / `Predicate.isObject` / `Object.hasOwn` for
`in` and `typeof`. Which rules are on and which are off, with counts, is in tools/ai-automation/README.md.

Plain code by design is exempt through the `plainCode` override of `vite.config.ts` (a reason each): browser runtimes, the Typed OM
values, the sync css.\* builders and class hash of lib.ts, the twin's recognizer, @cssints/icons, @cssints/mise-en-mode, the apps, tests, benches and scripts, and @cssints/headless and @cssints/apg-specs (plain Solid signals; the spec bridges and tests of the oracle).
Add a file there when it joins that list, not a disable comment.

The Effect language service runs with every diagnostic as an error (tsconfig.effect.json, extended by cssints, css-grammar, icons and mise-en-mode);
`strictBooleanExpressions`, `missingPipeableSignature` and `nodeBuiltinImport` are off there, with the reason beside each. A diagnostic
that must stay is silenced on its line, `// @effect-diagnostics-next-line <name>:off -- reason`.

## Notes

- This is a monorepo run by Vite+ (`vp run -r`)
- Bun is the package manager; tests are plain `node` scripts run through `bun run test`
- Effect TS 4 Beta is used for functional patterns
- OXC parser/transformer for AST manipulation
- One Vite plugin, `cssints/vite`: oxc finds `css.*` sites, the Vite Module Runner evaluates them
- API documentation: `docs/API.md` (primary reference)
