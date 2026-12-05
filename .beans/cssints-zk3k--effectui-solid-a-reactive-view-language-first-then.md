---
# cssints-zk3k
title: 'effect/ui-solid: a reactive view language first, then the runner'
status: draft
type: feature
priority: low
created_at: 2026-12-05T10:58:34Z
updated_at: 2026-12-05T11:07:42Z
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
