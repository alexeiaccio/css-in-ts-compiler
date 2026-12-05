---
# cssints-kmex
title: 'effect/ui on Solid: the seam is the view language, not the renderer'
status: completed
type: task
priority: normal
created_at: 2026-12-05T10:58:34Z
updated_at: 2026-12-05T10:59:10Z
---

From https://github.com/Effect-TS/effect/tree/main/packages/effect/src/ui (effect 4.2.0, the sources are in packages/cssints/node_modules/effect/src/ui). The question: how would effect/ui look on Solid reactivity instead of its virtual DOM.

- [x] read the package: Component = schemas + pure init/update/view (6958 lines); the vdom is internal/kernel.ts (2162) + Renderer.ts (1076), and it is already bounded by components (Renderer's header: a message re-runs only the receiving instance's view, a child re-renders only when props change shallowly)
- [x] the public seam: Component.Members.view(model, props, running, queries, path, shared, lazy) is callable outside the package and returns a View.Node tree; init/update return the public Next (model, commands); a spike defines a real component and renders it to { tag: 'div', children: [{ tag: 'span', children: ['count: 3'] }] } with no runtime
- [x] the wall: view(h, model) receives a concrete model and h's children accept only strings and View.Node (View.ts normalises functions into a bogus node), so a runner that does not re-run view cannot be fine-grained. Solid granularity needs every dynamic read to be a computation: an accessor convention or a compiler. Without it a Solid runner must call view again and patch — the vdom again, with different branding
- [x] a headless prototype (solid-js 2.0.4, solid.dev.js diagnostics on) with the init/update/view shape and function children: one click = 2 text writes (the two nodes reading count), 0 nodes rebuilt, the child never re-rendered, views built once each; no STRICT_READ_UNTRACKED
- [x] costs listed: SSR/hydration (HtmlServer 330 + HtmlHydrate 972 + stateRestore) is the largest; commit/controlled props/transitions/viewTransition bind to the flush; canvas (972) may survive if nodes are built through Host, not @solidjs/web; queries, shared reads, layers, features, slots, lazy and the server stay in the package (internal)
- [x] verdict: not a rewrite of effect/ui on Solid, but a second runner behind the same component contract, and the first step is the view language (reactive h), not the renderer

## Summary of Changes

Investigation only; nothing in the repository changed. The wayfinder entry (2026-12-05, "effect/ui on Solid: the seam is the
view language, not the renderer") carries the detail and the numbers.

Confirmed against effect 4.2.0: the public `Component.Members.view(model, props)` renders a real component to a
`View.Node` tree with no runtime; `init`/`update` return the public `Next`; commands carry an Effect, so a runner can
start those whose requirements are `never`. Queries, shared reads, layers, features, slots, lazy loading, hydration and
the server stay internal.

The finding that changes the framing: `view(h, model)` is a snapshot call — a concrete model in, strings and nodes out —
so a Solid runner that does not re-run it cannot be fine-grained. The granularity needs a reactive view language
(accessors or a compiler), which is a public change to effect/ui. A headless prototype with function children
(solid-js 2.0.4, diagnostics on) proved the mechanism: one click = two text writes, no node rebuilt, the child not
re-rendered, views built once. Recorded as `docs/wayfinder.md`, and the runner itself as the draft `cssints-zk3k`.
