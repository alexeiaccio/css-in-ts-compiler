---
# cssints-sz1s
title: 'tea: the async query and paging recipe (latest wins, cancel, cursor) -'
status: completed
type: task
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T07:35:37Z
parent: cssints-nhss
---

## Summary of Changes

`packages/tea/src/query.ts`, re-exported from `@cssints/tea`:

- `Remote<Data>` = `idle | loading | ready{data} | failed{error}` with `idle()/loading()/ready()/failed()`.
- `query(request, run, { ok, fail })` — a `Command` that runs the async work with an `AbortSignal`, dispatches `ok`/`fail` with the model's token, drops a reply after the abort, and returns a cleanup that aborts.
- Latest wins without runtime changes: the model keeps a `request: number`, `update` bumps it when a load starts and drops a message carrying another. The TSDoc carries the example.
- `Paged<Data>` = `{request, status: Remote<readonly Data[]>, more, cursor}` + `paged()`, with the cursor recipe written down (bump on a first page, reuse for next pages, drop a reply whose `from` is no longer `cursor`, reload an empty page that still has a cursor, retry a failed `more` from the same cursor) instead of a reducer helper — the app's `update` stays the one place that knows its messages.

`apps/csssky/src/api.ts`: `loadFeed`, `loadAuthorFeed`, `getThread` and `threadScreen` take an optional `AbortSignal` and pass it through; existing call sites unchanged.

Gates: `packages/tea/test/query.mjs` (latest wins, dispose aborts, retry, paging, stale cursor, empty page) and `apps/csssky/test/paged-tea.mjs` (a DOM-free paged screen model over the recorded fixtures: tabs, append, retry, stale cursor). Verified after rebasing on master: tea gates, the app's node suite and all six Chromium suites (`browser`, `posts`, `home`, `profile`, `thread`, `dev`) exit 0.

Note: a fresh worktree needs `bun run build:packages` before the app's `test` (its `vite.config.ts` imports `cssints/vite` from dist); the model tests before it had already passed.
