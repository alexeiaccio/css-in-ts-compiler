---
# cssints-nhss
title: 'csssky on @cssints/tea: dogfood the runtime across the whole app -'
status: completed
type: epic
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T10:00:33Z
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

## Progress 3 (2026-12-06)

Every screen is a tea component now, and the card adapter is gone:

- Home (`b5291be7`), Thread (`9bc5f6a1`), Profile (`2057ba71`), the recorded posts screen (`88bab387`); `src/post/card.tsx` deleted (`cdd8c1bb`). `src/screens/*.tsx` are 5-64 lines each (Settings 158 with its Undo chrome): mount, dispose, the app's `<Header>`.
- The log is bounded in the app, not just the runtime (`daa8bb4d`): Home, Profile, Thread and DevPosts mount with `log: false`; Settings keeps its history because Undo is made of it. `test/host.mjs` covers both ends.
- The feed has a budget (`13f30eeb`, numbers in `docs/wayfinder.md`): 200 posts, one view run per message, 0 feed rows rebuilt for a message that changes none, 1 for a reveal, 20 for an append, and 100 messages that leave no log entry and no node. A tab bar is the only unkeyed list left.

Findings written down along the way: the patch compares children by position (Home's skeletons swapped into the sentinel), `h.for` memory collides with reveal state (the list key carries it), a tea view hands out no refs (sentinel observers live in the route), a module-level `define().make()` defeats tree-shaking (DevPosts builds its component in a function), and `onSettled` inside an effect callback throws in dev only — which is why the dev-server walk stays in CI.

Remaining: the Shell (`cssints-yk86`, in progress), the docs pass (`cssints-5p7u`), and a cleanup of the two Solid helpers nothing imports any more (`cssints-3wtr`).

## Summary of Changes

The epic is done: every csssky screen and the frame are `define` components on `@cssints/tea`, Solid kept the router and the screen chrome, and the app's own suites plus a CI job are the gates.

- **Runtime, from the app's needs**: memoised keyed rows (`h.for(key, items, row)`), a bounded log with a `base` snapshot, the `Remote`/`query`/`Paged` recipe with latest-wins tokens and `AbortSignal`, and `mount` drawing before it returns.
- **Screens**: Home (`src/home/`), Profile (`src/profile/`), Thread (`src/thread/`), Settings (`src/settings/`), the recorded posts (`src/dev/`), and the frame (`src/shell/`) with the router's children drawn into its panes by a `Portal`. `src/post/view.ts` is the card, with no JSX; `src/post/card.tsx`, `src/paged.ts` and `src/home/tabs.ts` are gone.
- **The log is bounded where it does not pay**: the feed screens mount with `log: false`; Settings keeps its history because Undo is a rewind.
- **The budget**: `test/home-budget.mjs` on 200 posts — one view run per message, no feed row rebuilt for a message that changes none, one for a reveal, its own for an append, and a hundred messages that leave neither a log entry nor a node. Numbers in `docs/wayfinder.md`.
- **CI**: `.github/workflows/csssky.yml` runs the node suite, the settings suite and one Chromium suite per screen on `apps/csssky/**` and `packages/tea/**`.

What the dogfood bought, in the runtime and its rules: item immutability and the keyed list's contract, branch shapes as a patching contract, no refs so sentinels and scroll restores live in routes, `mount`'s synchronous first draw, a module-level `define().make()` defeating tree-shaking, and the three Solid 2 dev-only diagnostics that the dev-server walk catches and the production suites cannot. All of it is in `docs/wayfinder.md` under "The whole app on the runtime".
