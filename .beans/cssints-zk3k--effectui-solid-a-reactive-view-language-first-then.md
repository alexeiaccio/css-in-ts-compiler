---
# cssints-zk3k
title: 'effect/ui-solid: a reactive view language first, then the runner'
status: draft
type: feature
priority: low
created_at: 2026-12-05T10:58:34Z
updated_at: 2026-12-05T10:58:34Z
---

Follow-up to the effect/ui-on-Solid investigation. Not scheduled: it changes effect/ui's public view language, so it belongs in the effect repository (a ui/solid subpath) rather than in cssints.

- [ ] design the reactive view language: h.text(accessor) or a compiler that rewrites h.el('span', model.count) into a computation (oxc transform, the Solid JSX-compiler route), with the static case unchanged
- [ ] a runner on the public Component contract: createRoot per instance, createStore/reconcile from the Next model, commands as Effects in the instance Scope, owners as the Scope
- [ ] decide the non-DOM story: build nodes through Renderer.Host (canvas, terminal, tests) or only DOM through @solidjs/web
- [ ] SSR and hydration: keep the kernel's server path, or adopt Solid's renderToString/hydrate
- [ ] measure against the vdom: allocations per message (the current view rebuilds the whole component's tree), first paint, and how many of the kit's 50 components run unchanged
