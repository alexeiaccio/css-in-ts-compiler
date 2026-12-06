---
# cssints-wl1u
title: 'csssky: DevPosts and NotFound on tea -'
status: completed
type: task
priority: low
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T09:20:46Z
parent: cssints-nhss
---

## Summary of Changes

`src/dev/view.ts` — the recorded posts screen as a tea component: the fixture list behind `query` with a request token (latest-wins), the reveal set, and rows that wrap `post(h, ...)` in the shared `article.postCell`. `src/screens/DevPosts.tsx` is the chrome (`<Header>`) and the host, with `?w=` as the key.

One thing learned the hard way: the component is built by `devView()` and not at module scope. A module-level `define(...).make()` is a call the bundler cannot prove pure, so the dev-only screen and its recorded posts survived tree-shaking into the client build — the build check that has always asserted they are absent caught it.

`NotFound` is deliberately left as is: it renders no state and no markup of its own, only the app's `<Header>` chrome, which every route draws from Solid. A tea mount there would own nothing.

Verified: the node suite (build check included), `posts-browser` (every embed kind measured on `/dev/posts`) and `dev-browser` (every route on the dev server, where Solid's diagnostics throw) all exit 0.
