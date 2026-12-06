---
# cssints-5p7u
title: 'docs: record the dogfood decision and the tea/Solid boundary -'
status: completed
type: task
priority: low
created_at: 2026-12-06T07:05:38Z
updated_at: 2026-12-06T09:55:10Z
parent: cssints-nhss
blocked_by:
    - cssints-yk86
---

## Summary of Changes

`docs/wayfinder.md` gained "The whole app on the runtime: what csssky taught" — the boundary in one line (tea owns a screen's state and DOM; Solid owns the app: the router and the screen chrome), what the dogfood found in the order it bit (keyed rows and item immutability, position-based child patching and the branch shapes it makes contractual, no refs so sentinels and scroll restores live in the route, `mount` drawing before it returns, the module-level `define().make()` that defeated tree-shaking, and the three Solid 2 dev diagnostics that only the dev-server walk can see), and the cost with the one budget that keeps it honest.

`AGENTS.md`'s `apps/csssky` line now says what the app is: the dogfood app for `@cssints/tea`, every screen a `define` component, every file in `src/screens/` a host, the frame tea too with the router's children drawn into its panes by a `Portal`, and the full list of gates including the tea ones, the feed budget and the dev-server walk.
