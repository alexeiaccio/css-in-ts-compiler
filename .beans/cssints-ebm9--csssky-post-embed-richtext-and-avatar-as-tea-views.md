---
# cssints-ebm9
title: 'csssky: Post, Embed, RichText and Avatar as tea views -'
status: completed
type: task
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T08:37:05Z
parent: cssints-nhss
---

## Summary of Changes

`apps/csssky/src/post/view.ts` (646 lines) is the card over the `h` builder: `avatar`, `richText`, `embed`, `tomb`, `feed` and `post<Message>(h, view, { focus, revealed, onReveal })` build trees of values. The warned media's "Show anyway" is the only handler; `post` is generic over the parent's message and dispatches `onReveal(uri)`. `src/post/model.ts` is untouched.

`src/post/card.tsx` is the Solid adapter the unconverted screens keep: a tea component whose model is `{ revealed }`, mounted into an `article` (and, for the profile bio, a `p`) that Solid creates, disposed on cleanup. The element has to be Solid's: `mount` draws on a flush that lands after the component returns, so a node the instance produced is not available synchronously, and the article has to stay a direct child of the thread row and the profile's post cell. The adapter dies with the screen tickets.

`Feed` and `Tomb` stay Solid (one takes Solid children, the other is a wrapper). `Thread`'s scroll to the focused post moved to `onSettled`: the card's height now arrives on the mount's flush.

`test/build.mjs` reads `view.ts`; the assertions mean the same thing (only the card and the tombstone put a radius on a frame; two avatar discs, the reveal button and the play mark are the only `borderRadius` calls).

Gates, verified after rebasing on master: the app's node suite (including the new `posts-tea.mjs`: author, text with a link facet, counts and their labels, images, quote, blur + `inert`, and the reveal message), and all six Chromium suites — posts, home, profile, thread, browser (settings), dev — exit 0. Typecheck 58 files clean, fmt, lint and `diff:check` clean.
