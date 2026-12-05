---
# cssints-zk3k
title: 'effect/ui-solid: a reactive view language first, then the runner'
status: draft
type: feature
priority: low
created_at: 2026-12-05T10:58:34Z
updated_at: 2026-12-05T14:41:49Z
---

Follow-up to the effect/ui-on-Solid investigation. Not scheduled: it changes effect/ui's public view language, so it belongs in the effect repository (a ui/solid subpath) rather than in cssints.

- [ ] design the reactive view language: h.text(accessor) or a compiler that rewrites h.el('span', model.count) into a computation (oxc transform, the Solid JSX-compiler route), with the static case unchanged
- [ ] a runner on the public Component contract: createRoot per instance, createStore/reconcile from the Next model, commands as Effects in the instance Scope, owners as the Scope
- [ ] decide the non-DOM story: build nodes through Renderer.Host (canvas, terminal, tests) or only DOM through @solidjs/web
- [ ] SSR and hydration: keep the kernel's server path, or adopt Solid's renderToString/hydrate
- [ ] measure against the vdom: allocations per message (the current view rebuilds the whole component's tree), first paint, and how many of the kit's 50 components run unchanged

## Prototype (throwaway, 2026-12-05)

Both routes ran against one runner (happy-dom DOM, solid-js 2.0.4 dev build): explicit accessors and plain reads compiled by an oxc transform. Same DOM at mount and through three clicks; 3 text writes per click each (count, parity, the child's doubled prop); same text nodes; views built once per component, 0 re-runs; `show` appears at the threshold. Uncompiled plain view: the click dispatches, the model changes, the text stays `count: 0`, 0 writes — the silent bug class the compiler removes.

Compiler facts for the design: it must be API-aware, not syntactic — `h.el` children (after the tag), `h.show` condition, `h.child` property values, builder `.attr` value and `.children` are lazy; `.on`'s message and a nested `h.el` are not. 337 chars to 369, 0.3 ms steady per view. The accessor route needs no build step but 4 of the example's 5 arrows were hand-written; a missed one is silent. The wayfinder entry carries the numbers.

## Third route: the model proxy (2026-12-05)

No build step: a Proxy over the model returns the value when Solid's `getObserver()` reports an active computation and an accessor otherwise; the view body runs under `untrack`, so bare reads become computations and explicit thunks still read values. The accessor throws on `Symbol.toPrimitive`, so string/arithmetic use fails at the read. Same app and same numbers as the other two routes, plus a keyed list: `add` writes 1 (the new row only) and the old `li` keeps its node; `rename` writes 1. Arrows: 7 hand-written, 1 compiled, 4 with the proxy.

The gap: a function is truthy, so a bare read in a boolean context (`?:`, `!`, `&&`, `||`) is silently wrong; everything else throws. Types close it (an `Accessor<T>` is not a `boolean`), at the cost of `model.count()` in expressions. The route depends on `getObserver()` being exported.

Compiler caveat found: a helper returning a builder (`buttons(h)`) is wrapped as a value and becomes a text node — the rule is syntactic, so it needs a convention or types.

## Six routes, measured (2026-12-05)

All six mounted together on the same app: identical DOM through five steps, 3 text writes per increment, 1 for add (the new row only, the old `li` keeps its node), 1 for rename, views built once.

- thunks: 7 arrows, no build, no silent class
- build compiler: 1 arrow, build step
- context proxy: 4 arrows, no build, boolean silent, `getObserver`
- callable model: 4 arrows, no build, boolean silent, no `getObserver`
- tokenized strings: 3 arrows, no build, boolean silent, markers leak into any string that leaves the runner
- tagged template `h.t`: 3 arrows, no build, boolean silent, no markers, no `getObserver`
- runtime compiler: 0 arrows, ships a parser, `new Function` (CSP), minification
- re-run + diff: 0 arrows, the vdom the others avoid

Best without a build: callable model + tagged template, model typed as accessors. The compiler buys the last three arrows and the no-static-read guarantee.

## SSR and hydration (2026-12-05)

Tried the server path with Solid's seroval. The view language becomes a descriptor tree (`h.el` returns data, not a DOM node) with three materializers: DOM, string, hydration cursor — effect/ui's `Host` seam returns, and that is the real cost of SSR.

Server: a synchronous walk with a plain model (bare reads are values), no Solid server build needed. Client: the same view with the context proxy. Props are accessors on both sides (`propsOf` wraps constants on the server), so a child view has one spelling.

Hydration: a cursor adopts elements and text; `show`'s existing comment brackets are the anchors; text effects write the same value (no write), the show effect skips its first apply. Measured: 0 nodes created, same text nodes, same HTML, a server-present branch keeps its `<p>`; after two clicks the hydrated tree equals a client-only mount (3 writes per click). Seroval `toJSON`/`fromJSON` carries a Date and a Map in 225 bytes; JSON loses both.

Not covered: keyed list hydration (`each` needs a per-row protocol), empty dynamic text, Solid's server build.

## Compiler route end to end (2026-12-05)

`h` → JSX (139 lines, 0.20 ms) → `@solidjs/compiler` 2.0.2 (`generate: "ssr"|"dom"`, `hydratable: true`; 0.59/0.18 ms) → `renderToString`/`hydrate` from `@solidjs/web`. The runner disappears: no DOM materializer, no string renderer, no cursor.

Measured on the app plus a keyed list: SSR with `_hk` keys and `<!--$-->` markers, 367 bytes of seroval (Date/Map intact), hydration adopts every node (no elements created, one empty text node), same HTML, two clicks equal a client-only render, `For` keeps the old `li` on prepend, `rename` touches one row. Clicks need Solid's delegated events: `generateHydrationScript` on the page, bubbling events, and `flush()` in a Node test.

Costs: a pinned native compiler in the build; the transform is syntactic (helpers returning builders, `h` calls inside `.map` are not transformed); the view language is a JSX dialect whose rules live in the transform.

## Constructor shape (2026-12-05)

A component is a function run once in a `createRoot`, owning its signals (`createSignal`/`createMemo`), returning a builder tree. The builder treats functions as computations, so signals are passed directly (`h.t`count: ${count}``, `h.child(Double, { count })`, `h.for(items, …)`); events are closures. `h.for`/`h.show` are the control primitives in builder form; no JSX, no compiler, no proxy, no `getObserver`.

Same app: identical DOM, 3 writes per increment, `show` at the threshold, `h.for` keeps the row on prepend, views built once.

The trade: the Model is no longer one value, so the message log, time travel, story tests and serializable SSR state are gone; the pure `update` too (logic is tested through the DOM). In exchange it is the plainest Solid shape with a builder instead of JSX.

## define itself on Solid (2026-12-05)

The `Component.define(...).make({ init, update, view })` API sits on Solid: Model = `createStore`; the view runs inside `createEffect`'s tracked compute (every store read is a dependency); the returned descriptor tree is patched by key. The view writes plain values, no accessors/thunks/compiler, and updates because the runtime re-runs and diffs. `$.set`/`$.run`/`$.emit` keep the authoring surface; `$.model`/`$.props` are values, so `update` stays pure.

Measured: identical DOM, 2 text writes per increment, h1/span/li identity kept, 5 view runs for mount + four clicks, the log keeps every dispatch, no `STRICT_READ_UNTRACKED`.

The cost is the diff: Solid replaces state and change detection, not the re-render + patch. Value-based views mean a re-run per read change; accessors or a compiler buy the no-re-run version. The read set does skip fields the view never read.

## define on Solid + SSR/seroval (2026-12-05)

The value-based define survives SSR because the view is a pure builder over the model: `renderServer` runs `init`, builds the descriptor tree, a string host writes it (comment brackets for show/for, no handlers), seroval carries the model (367 bytes, Date/Map intact). On the client the same tree is built, but the host adopts the server nodes; then the tracked run patches as usual.

Measured: 0 nodes created during hydration, same count text node and keyed `li`, same HTML, `init` skipped in favour of the seroval model, clicks update (2 writes per increment, `add` keeps the row).

The seam is the materializer (create/string/adopt), not the component API. Missing: a marker for empty dynamic text, and a per-row protocol beyond comment brackets.

## Effect Atom at the state edge (2026-12-05)

`effect/reactivity` 4.2 is Effect's own atom graph, not a Solid adapter. It helps here at the edges: `Atom.serializable` + `Hydration.dehydrate/hydrate` give a schema-checked, keyed state payload (two atoms, 220 bytes, timestamps, AsyncResult support), preloaded before the first read.

Projected into Solid with `createSignal(registry.get(atom), { ownedWrite: true })` + `registry.subscribe(atom, setState)`, a view renders 3 → 4 → 5 as the atom changes. The bridge needs `ownedWrite` or a scheduled write: the Atom notifier is synchronous and Solid 2 dev rejects a write in an owned scope (`REACTIVE_WRITE_IN_OWNED_SCOPE`).

It does not touch the view language or the re-render+patch, and it is a second graph: a Solid write does not reach the atom, every shared atom needs a subscription, and `UiAtom` reads are tied to effect/ui's runtime. Verdict: Solid owns the model and the view; Atom is for shared/async/serialized state behind one bridge.

## Correction: @effect/atom-solid exists (2026-12-05)

The earlier note said there is no Solid adapter; wrong. `@effect/atom-solid` 4.2.0 (peers effect ^4.2.0, solid-js ^2.0.0) ships `RegistryContext`/`RegistryProvider`, `useAtom`, `useAtomValue`, `useAtomSet`, `useAtomMount`, `useAtomRefresh`, `useAtomSubscribe`, `useAtomInitialValues`, `useAtomRef*`. Its subscription accessor is the hand-written bridge, with `{ equals: false, ownedWrite: true }` and the function-value boxing.

It fits the constructor shape, not the TEA view (hooks need component setup, not an effect compute). Measured with the real package: two atoms through useAtom/useAtomValue/useAtomSet, one click writes both, two text writes, same nodes. The state edge is covered; the renderer and view language question is unchanged. SSR via RegistryProvider initialValues or Hydration.hydrate.
