---
# cssints-3wtr
title: 'csssky: drop the Solid helpers the screens replaced'
status: todo
type: task
created_at: 2026-12-06T09:27:45Z
updated_at: 2026-12-06T09:27:45Z
parent: cssints-nhss
---

## What

`src/paged.ts` (`createPaged`) and `src/home/tabs.ts` (`createTabs`) are the Solid helpers the converted screens replaced with the `query`/`Paged` recipe and the Home model. No screen imports them any more; `test/api.mjs` and `test/home.mjs` still do, so the suites keep a helper alive that the app no longer runs.

## Why it is a ticket

Deleting them means rewriting what those two tests check: the paging assertions move to `test/home-tea.mjs` / `test/paged-tea.mjs` (which cover the recipe), and `api.mjs` keeps its moderation and loader cases. That is a real edit to two suites, not a `git rm`.

## Gate

`bun run test` green with the two helpers gone, and `grep -r createPaged apps/csssky` empty.
