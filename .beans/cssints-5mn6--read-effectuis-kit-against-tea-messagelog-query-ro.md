---
# cssints-5mn6
title: 'Read effect/ui''s kit against tea: MessageLog, Query, Router, Virtualizer -'
status: completed
type: task
priority: low
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T10:55:50Z
parent: cssints-nhss
---

## Summary of Changes

Read the four runtime modules of `effect/src/ui` (4.2.0) against `@cssints/tea`, and recorded the result in `docs/wayfinder.md` as "effect/ui's runtime against tea: four modules, three confirmations and one gap".

- **MessageLog** (2525 lines): the same log with a different owner. effect/ui's is a dev/test hook, off by default (`enabled` checked before an entry is built), with a memory ring buffer, a socket sink and a fanout; typed lifecycle entries carrying `seq`, `at` from the Clock, `session`, `path`+`instance`, `causedBy` and the component's Schemas for the versioned `Wire`; `Story.fromLog` replays a session and reports the first divergence. tea independently reached the same two mechanics for Undo: `seq` outside the array index (a dropped window keeps its numbers apart) and `base`. Not merged: tea's log is a feature, effect/ui's is a hook.
- **Query** (7333): a keyed cache as a class service (`staleTime`, `toLayer`, in-flight sharing, `changes` as a `Stream` of `AsyncResult`, optimistic `patch`/`patchAll`, `InfiniteQuery`, Clock-driven). tea has the recipe (`Remote`, `query`, `Paged`) and one owner per list, so the cache would dedupe a fetch that never repeats. `AsyncResult`'s `waiting` flag is the shape `Paged` already writes by hand (`status` + `more`).
- **Router** (2836): routes as Schemas, the route in the root's model, changes through a Subscription (so the log sees them), navigation as Commands in the requirements, `block`, `settled`, `intent`, search params as view state. Confirms the app's boundary (Solid owns the router, the route is the host's key) and names one rule the app does not have: a search-only change updates the page in place because the key is the path.
- **Virtualizer** (1290): pure `plan(model, props)` over a Model plus host Messages, sizes keyed and dropped on a width change, `epoch`, the focused item kept rendered. The same shape as tea's `view`, and it validates the no-refs rule (the host measures and sends). Not needed yet: 30 posts a page, the budget measured at 200, and the sentinel is an IntersectionObserver with an 800 px root margin in the route.

Verdict: nothing to build — three confirmations, one mechanism tea has no use for, one reference for a future tea inspector.
