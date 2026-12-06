---
# cssints-cj8g
title: 'ci: run csssky (node suite and Chromium) on its paths -'
status: completed
type: task
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T07:30:58Z
parent: cssints-nhss
---

## Summary of Changes

`.github/workflows/csssky.yml`: on `apps/csssky/**`, `packages/tea/**`, `packages/{cssints/src,css-grammar/src,reset/src,devtools,icons}/**` and the workflow itself. Runs `bun install --frozen-lockfile`, `bun run build:packages` (the app's config reads `cssints/vite` and the plugin packages from dist), `bunx playwright install --with-deps chromium`, then `bun run test`, `test:browser` and one suite per screen: `test:posts`, `test:home`, `test:profile`, `test:thread`, `test:dev`.

The suites used to launch `channel: "chrome"`, an installed Google Chrome, which no runner has; they now launch Playwright's Chromium and pass `PLAYWRIGHT_CHANNEL` through when a real Chrome is wanted. `playwright` is the root's 1.65.2, the same version as the `playwright-core` the scripts load from the store, so the installed browser revision matches. Verified locally on Playwright's Chromium 143 through a revision shim (no download): all seven suites exit 0, no assertion weakened.

Not wired: `test:coverage` (a measurement), `test:old-browser` (needs playwright-core 1.29.2 + Chromium 109 installed outside the repo), `test:safari` (WebKit builds + real Safari).
