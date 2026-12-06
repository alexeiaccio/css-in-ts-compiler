---
# cssints-nhss
title: 'csssky on @cssints/tea: dogfood the runtime across the whole app -'
status: in-progress
type: epic
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T08:57:22Z
---

## Progress (2026-12-06)

The four unblocked runtime tickets landed on master, each in its own worktree, merged one at a time:

- `cssints-v1xs` memoised keyed rows (`b85d8daf`) — `h.for(key, items, row)`, a `Map<item, tree>` per key in the `createH` closure, unchanged rows skipped in the patch, and the view now gets `model()` rather than the store proxy (proxy identity served stale rows through `reconcile`).
- `cssints-909e` bounded log (`e47943c6`) — `mount(..., { log: number | false })`, `Log extends Array` with `base`, replay folds from `base`.
- `cssints-sz1s` query and paging recipe (`3cc4ca8b`, `13987f46`) — `Remote`, `query(request, run, {ok, fail})` with an `AbortSignal`, `Paged` plus the cursor rules as TSDoc, and abortable `api.ts` loaders.
- `cssints-cj8g` csssky in CI (`cd3eeeb8`, plus `f46f1e93` on the thread scroll tolerance) — the assets job runs the node suite, the settings suite and one Chromium suite per screen; green on master in 1m38s.

Verified on the merged tree: `tea` (6 gates), `ds` (node gates + 14 browser tests), csssky node suite and all six Chromium suites, then the csssky workflow on GitHub.

Next: `cssints-ebm9` (post card views) and `cssints-dc6m` (Home), both now unblocked.

## Progress 2 (2026-12-06)

- `cssints-ebm9` landed (`ad9b194c`, `5d82d56e`): the card is `src/post/view.ts` over `h`; `src/post/card.tsx` is the temporary Solid adapter mounted into an article Solid creates.
- `cssints-401n` landed (`54a7af60`, `87d25104`, `d49193d7`): `createTeaHost(component, (key) => props, { key, model? })`, and Settings runs through it.
- The dogfooding already paid for itself in the runtime: `mount` draws before it returns (`803d0fe3`). A card mounted inside a Solid component found an empty container, which broke a scroll (rows measured before their cards were drawn) and a focus restore (the link it focused was replaced a frame later). The first tree is drawn eagerly and the effect's first run returns it, so a mount is still one view run.
- The dev-server walk caught what the production suites cannot: `onSettled` inside an effect callback throws `SETTLED_CLEANUP_UNOWNED` in dev and the thread never drew. The thread's scroll is back on plain code and `find()` retries while the focus is on the body.
- CI: csssky green at `7db176dc` (node suite, settings, one suite per screen), ds green.
