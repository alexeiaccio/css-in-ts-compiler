---
# cssints-siz3
title: 'csssky: a message budget for the Home feed -'
status: completed
type: task
priority: normal
created_at: 2026-12-06T07:05:38Z
updated_at: 2026-12-06T09:45:57Z
parent: cssints-nhss
blocked_by:
    - cssints-dc6m
---

## Summary of Changes

`apps/csssky/test/home-budget.mjs` mounts the Home view over the recorded posts cloned to 200 distinct uris, wraps the `h` builder to count element descriptors and the rows each list rebuilds, and counts the DOM nodes the patch writes. It runs in the node suite.

The budget is the counts, not the timings:

- one view run per message;
- a tab selected again rebuilds **no** feed row and writes no node;
- a reveal rebuilds exactly one feed row;
- an append builds its own twenty and no others;
- a hundred messages leave no log entry and no node in the page.

Measured on 200 posts: mount 5848 nodes; a repeated `select` 102 descriptors and 0 nodes (1.6 ms); a reveal 121 descriptors and 27 nodes (0.7 ms); an append of 20, 550 descriptors and 621 nodes (8.5 ms). The times are printed and deliberately not asserted — they move with the machine.

One row count is not zero: the tab bar is an unkeyed `h.for`, so its tabs are rebuilt on every run. At that size it is cheaper than a key, and it is recorded in `docs/wayfinder.md` beside the numbers.

Bundling note for the next gate of this shape: the view imports cssints with import attributes, so the script builds it through Vite first, as `posts-tea.mjs` does.
