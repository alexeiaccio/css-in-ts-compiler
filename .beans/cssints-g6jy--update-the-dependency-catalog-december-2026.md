---
# cssints-g6jy
title: Update the dependency catalog (December 2026)
status: in-progress
type: task
priority: high
created_at: 2026-12-05T10:43:43Z
updated_at: 2026-12-05T10:43:43Z
---

Same pass as cssints-8rqw, run again against the current catalog: measure before/after versions, bump in waves (Effect and its platform packages + tsgo, then vite-plus with its vite core and vitest together, then the rest of the catalog), and every gate.

- [ ] wave 1: effect / @effect/platform-* / @effect/tsgo; bun install, build:packages, typecheck, the Effect-heavy tests
- [ ] wave 2: vite-plus + its vite core + vitest together, solid-js/@solidjs/web, playwright, oxlint, landmines, changesets, types
- [ ] wave 3: the rest of the catalog and the workspace manifests
- [ ] no mass reformat: a formatter rewrite is its own commit or not at all
- [ ] numbers: versions before/after, build/typecheck/test counts, lockfile diff, a changeset for published ranges, a wayfinder line
