---
# cssints-nhss
title: 'csssky on @cssints/tea: dogfood the runtime across the whole app -'
status: in-progress
type: epic
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T07:57:18Z
---

## Progress (2026-12-06)

The four unblocked runtime tickets landed on master, each in its own worktree, merged one at a time:

- `cssints-v1xs` memoised keyed rows (`b85d8daf`) — `h.for(key, items, row)`, a `Map<item, tree>` per key in the `createH` closure, unchanged rows skipped in the patch, and the view now gets `model()` rather than the store proxy (proxy identity served stale rows through `reconcile`).
- `cssints-909e` bounded log (`e47943c6`) — `mount(..., { log: number | false })`, `Log extends Array` with `base`, replay folds from `base`.
- `cssints-sz1s` query and paging recipe (`3cc4ca8b`, `13987f46`) — `Remote`, `query(request, run, {ok, fail})` with an `AbortSignal`, `Paged` plus the cursor rules as TSDoc, and abortable `api.ts` loaders.
- `cssints-cj8g` csssky in CI (`cd3eeeb8`, plus `f46f1e93` on the thread scroll tolerance) — the assets job runs the node suite, the settings suite and one Chromium suite per screen; green on master in 1m38s.

Verified on the merged tree: `tea` (6 gates), `ds` (node gates + 14 browser tests), csssky node suite and all six Chromium suites, then the csssky workflow on GitHub.

Next: `cssints-ebm9` (post card views) and `cssints-dc6m` (Home), both now unblocked.
