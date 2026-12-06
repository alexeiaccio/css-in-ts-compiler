---
# cssints-b935
title: Release 0.50.0
status: completed
type: task
priority: normal
created_at: 2026-12-06T11:58:24Z
updated_at: 2026-12-06T11:58:25Z
---

Publishing 0.50.0 (the December 2026 dependency catalog, Effect 4.2, the runtime extraction). See the summary.

## Summary of Changes

0.50.0 is on npm: all 35 released packages answer `latest: 0.50.0`, the `*@0.50.0` tags are on master (`aa83fe20`), and the release run on that commit is green.

What it hit, in order:

- The release run from 07:54 sat in `changesets/action` for three hours and held the `release` concurrency group, so every later run was queued and then cancelled by the next push. Cancelled it; the queued run finished in 1m20s.
- The "Version Packages" PR (#236) could never be fresh: `.changeset/ds-contrast-pairs.md` named `@cssints/ds`, which is private, and Changesets skips a private package **without deleting a changeset that names it**, so the file stayed on master and `scripts/version-pr-fresh.sh` refused the PR. Deleted the changeset (its note is in `fa476a14`) and wrote the rule into RELEASING.md.
- Publishing stopped at `@cssints/graph-layout` with `E404` on `PUT`: no trusted publisher (0.49.0 for it went out by hand). `@cssints/machine-inspector` was next. The local npm credential is a publish token (`npm_…`, created 2026-12-04), which cannot manage trust (403 on `npm org` and `npm trust`), so the remaining 26 packages were published one by one with `npm publish` from `.publish`, skipping the two Changesets aborted on (`E409 previously staged`) — they landed when the CI run was retried.
- `scripts/publish.mjs` counted the private `@cssints/ds` and `@cssints/tea` as missing forever; a green run said "publishing 2 of 37". Fixed: the verifier asks the registry about released packages only.

Follow-up: cssints-0hs5 — `@cssints/graph-layout` and `@cssints/machine-inspector` have no trusted publisher, so the next CI release fails on them again until `sh scripts/trust.sh --recreate` runs from a logged-in session.
