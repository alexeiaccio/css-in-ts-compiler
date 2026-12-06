---
# cssints-9xcc
title: 'csssky: Profile on tea (header, tabs, paged feed, retry) -'
status: completed
type: task
priority: normal
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T09:26:48Z
parent: cssints-nhss
blocked_by:
    - cssints-v1xs
    - cssints-909e
    - cssints-sz1s
    - cssints-ebm9
    - cssints-401n
---

## Summary of Changes

`src/profile/view.ts` is the screen: the header `Remote`, the feed `Paged` with its request token, `more` and cursor, the tab id, the revealed set. The header and a first or next page go through `query`; latest-wins by token, a next page is validated by the `from` cursor, an empty page with a cursor keeps loading, a failed `more` retries with the same cursor. A header retry restarts the feed too (the old `<Loading on={handle}>` erased both).

`src/screens/Profile.tsx` keeps the app's `<Header>` and mounts through `createTeaHost(ProfileScreen, (handle) => ({ handle }), { key: () => props.handle })`, so `/profile/A` -> `/profile/B` disposes the old instance and mounts a fresh one. Rows are keyed `h.for` rows of `post(h, ...)` inside `<article class={postCell}>`; the bio is `richText(h, ...)`. `profile/Header.tsx` and `profile/Sentinel.tsx` were folded into the view and deleted.

Two seams were worked around rather than papered over:

- `h.for` memoises a row by item reference, and a reveal is model state. The list's key carries the revealed set's size, so a reveal rebuilds the rows once and an append or a tab switch rebuilds none.
- A tea view hands out no refs, so the route finds the sentinel box in the pane's DOM: one `IntersectionObserver`, re-armed by a `MutationObserver` while a page loads. The box exists only while `more === "idle"`, so a failed page waits for its retry button instead of auto-retrying.

Gate `test/profile-tea.mjs` covers the header state, the tab request, an append, a stale reply, both retries and a reveal; `test/profile-browser.mjs` gained the deferred check from the host ticket: `/profile/a` -> in-app link -> `/profile/b` shows B's header and B's feed, Alice is gone, no pinned label, the tab is back on Posts, and the last `getAuthorFeed` was `actor=b.test, filter=posts_no_replies`.

Verified after rebasing on master: the node suite, and the profile, home, thread, settings and dev Chromium suites all exit 0; typecheck clean.
