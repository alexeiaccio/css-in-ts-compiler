---
# cssints-dc6m
title: 'csssky: Home on tea (tabs, paged feed, skeletons, retry) -'
status: completed
type: task
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T09:13:29Z
parent: cssints-nhss
blocked_by:
    - cssints-v1xs
    - cssints-909e
    - cssints-sz1s
    - cssints-ebm9
---

## Summary of Changes

`src/home/model.ts` and `src/home/view.ts`; `src/screens/Home.tsx` is `Header` + `createTeaHost(HomeView, () => ({ sentinel }), { key: () => "home" })`.

The model holds the two feeds as `Paged<FeedItem>` from `query.ts` (per-tab request tokens, latest-wins in `update`), which tabs have been opened, each tab's scroll offset, and the revealed-media set. Messages: `select`, `first`, `firstFailed`, `more`, `moreDone`, `moreFailed`, `reveal`, `retry`. The view builds the tab bar, the skeletons, the keyed `h.for("feed:<tab>", items, row)` rows around `post(h, ...)`, the sentinel and the states. `TabBar.tsx` and `Skeleton.tsx` were folded in and deleted; `tabs.ts` and `paged.ts` stay for the Profile screen and the model tests.

Two runtime gaps surfaced and were worked around in the view, not the runtime:

- The patch compares children by position, so swapping the loading body (three skeleton divs) for the ready body (`for` + sentinel) patched the second skeleton into the sentinel and left the rows after it: the sentinel sat at the top and auto-loaded two pages. The panel body is now a fixed set of slots (two `h.show`, one keyed `h.for`, four tail `h.show`s), so only the branches change.
- There are no refs or DOM lifecycle, so the sentinel is a small `IntersectionObserver` per mount (`createSentinel`) passed in props; commands call `look(selector, dispatch)` after the flush, `unobserve` + `observe` performs the "look again" a short page needs, and the host disposes it.

A reveal replaces the revealed item's object so the memoised keyed list rebuilds exactly that row.

Gate `test/home-tea.mjs`: tabs switch and keep their own pages and scroll, a first page lands, `loadMore` appends and moves the cursor, a stale token is dropped, a failed page and its retry, a reveal.

Verified on merged master: the app's node suite, and the home, thread, settings and dev Chromium suites all exit 0.
