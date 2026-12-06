---
# cssints-3wtr
title: 'csssky: drop the Solid helpers the screens replaced'
status: completed
type: task
priority: normal
created_at: 2026-12-06T09:27:45Z
updated_at: 2026-12-06T09:57:48Z
parent: cssints-nhss
---

## What

`src/paged.ts` (`createPaged`) and `src/home/tabs.ts` (`createTabs`) are the Solid helpers the converted screens replaced with the `query`/`Paged` recipe and the Home model. No screen imports them any more; `test/api.mjs` and `test/home.mjs` still do, so the suites keep a helper alive that the app no longer runs.

## Why it is a ticket

Deleting them means rewriting what those two tests check: the paging assertions move to `test/home-tea.mjs` / `test/paged-tea.mjs` (which cover the recipe), and `api.mjs` keeps its moderation and loader cases. That is a real edit to two suites, not a `git rm`.

## Gate

`bun run test` green with the two helpers gone, and `grep -r createPaged apps/csssky` empty.

## Summary of Changes

`src/paged.ts` (`createPaged`) and `src/home/tabs.ts` (`createTabs`) were the Solid helpers the screens replaced with the `query`/`Paged` recipe and the Home model. Nothing but two tests imported them; both files and `test/home.mjs` are gone.

What the tests guarded moved rather than disappeared:

- `test/api.mjs` now paginates by hand through the cursor the server hands out, and asserts what a page is: the first page and its cursor, a page moderation empties still arriving with its cursor, the end, no post twice, and the 414 that is the end of the feed rather than an error. Its stub can now answer with a `Response`, which is how a 414 is served at all.
- The tab and paging assertions of `home.mjs` are covered by `home-tea.mjs` (tabs keep their own pages and scroll, append, a stale token, retry), and the feeds list's invariants moved into `api.mjs` beside the loaders.

`bun run test` green, `grep -r createPaged apps/csssky` empty.
