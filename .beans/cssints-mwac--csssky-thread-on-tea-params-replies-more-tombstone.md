---
# cssints-mwac
title: 'csssky: Thread on tea (params, replies, more, tombstone) -'
status: completed
type: task
priority: normal
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T09:21:49Z
parent: cssints-nhss
blocked_by:
    - cssints-v1xs
    - cssints-909e
    - cssints-sz1s
    - cssints-ebm9
    - cssints-401n
---

## Summary of Changes

`src/thread/view.ts` is the screen: `Remote<{parents, root}>` with a latest-wins token, the `open` set behind "Show N more replies", the revealed set, rows that wrap `post(h, ...)` in the shared `article.postCell`, the connector spans, the tombstones and the loading/failed fallbacks. `branches()` in `thread/model.ts` takes an optional `open`, so an opened branch is the deeper cut of the same tree and the button leaves with it.

`src/screens/Thread.tsx` keeps the chrome and the navigation: `<Header title="Post" heading={...}>`, the heading-focus effect, Escape as the back button, the focus-restore `find()`, and it mounts the panel through `createTeaHost` with `key: () => \`${handle}/${rkey}\``.

The document title and `scrollIntoView` on the focused row are one `Command` run on the `loaded` step: `dispatch` flushes and patches before commands run, and `mount` draws before it returns, so the rows are real by then. No `onSettled`, no extra effect — which is also why the dev build reports nothing.

Gate `test/thread-tea.mjs`: the thread lands with parents and replies, "show more" appends and the button goes, a stale reply is dropped, not-found and tombstone states, a reveal, and a retry after a failure. It builds `view.ts` through Vite first, as `posts-tea.mjs` does, because the view imports cssints with import attributes.

Verified after rebasing on master: the node suite, and the thread, posts and dev Chromium suites all exit 0; typecheck 62 files clean.
