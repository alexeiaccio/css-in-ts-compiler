---
# cssints-v1xs
title: 'tea: memoise keyed rows so a feed does not rebuild every post -'
status: completed
type: task
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T07:45:16Z
parent: cssints-nhss
---

## Summary of Changes

`h.for(key, items, row)` memoises keyed rows: the cache is a `Map<item, tree>` per key in the `createH` closure, so a run reuses the tree of an item that is `===` identical and never calls `row` for it; the fresh map written each run is the eviction, so an item the next list omits builds again when it returns. Unkeyed `h.for(items, row)` is unchanged. Items are immutable by contract — mutating one in place will not update its row.

`dom.ts` skips a row whose tree is the previous row's tree, and the remaining rows are moved only when out of order instead of every row being re-inserted on every patch (an O(n) DOM write per message before). `instance.ts` passes `model()` to the view instead of the store proxy: `reconcile(next, "id")` keeps an item's proxy across a field change, so proxy identity served a stale row through `mount`.

Gate `packages/tea/test/memo.mjs`: hand-built trees plus a real `mount` + dispatch — row-call counts around edit/append/remove/re-add, node identity of unchanged rows, 500 rows (0 calls and 0 DOM moves for an unchanged message, 1 call for one change), the unkeyed form, a server render and a second mount each with an empty cache.

Verified on merged master: `tea` gates (6 files), `ds` (node gates + 14 browser tests), the app's node suite and all six Chromium suites exit 0.
