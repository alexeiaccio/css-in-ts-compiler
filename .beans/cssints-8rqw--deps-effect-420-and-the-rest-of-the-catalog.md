---
# cssints-8rqw
title: 'deps: effect 4.2.0, and the rest of the catalog'
status: completed
type: task
priority: normal
created_at: 2026-12-05T07:22:52Z
updated_at: 2026-12-05T07:53:54Z
---

Bump the Effect stack and the tooling to their current versions, in waves, with the repo's gates after each.

- [ ] wave 1: `effect` and `@effect/platform-{node,bun}` 4.1.5 → 4.2.0 (catalog), `bun install`, `build:packages`, `typecheck`, `lint`, the Effect-heavy tests
- [ ] wave 2: `@effect/tsgo` 0.57.0 → 0.76.0 (the repo patches its own tsc with it: `prepare` runs `effect-tsgo patch --typescript`), then `typecheck` again
- [ ] wave 3: the tooling — `vite-plus` 1.8.0 → 1.9.0 and its `vite` core 8.3.8001 → 8.4.0 **together** (AGENTS: the pairing matters), `@changesets/cli` 3.1.0, `@interfere/landmines` 0.4.0, `@types/node`/bun patches, `solid-js`/`@solidjs/web` 2.0.4, `@solidjs/compiler`/`babel-plugin` 2.0.3, `playwright` 1.65.2, `oxlint` 1.96.0
- [ ] no mass reformat: if a formatter change rewrites the tree, that is its own commit or not at all
- [x] numbers: build 42/42, build:packages 35/35, typecheck 51/51, apps/ui 1 076, apg-specs 1 116, headless 1 508; the lockfile 160+/188-; a changeset for mcp and apg-specs; the wayfinder entry is written

## Summary of Changes

- **Effect 4.1.5 → 4.2.0** (`effect`, `@effect/platform-node`, `@effect/platform-bun` in the catalog; `@cssints/mcp`'s
  `@effect/platform-node-shared` 4.0.0 → 4.2.0; `@cssints/apg-specs`' peer `^4.2.0`). No code change: `typecheck` 51/51
  with every Effect diagnostic an error, and the mcp (tools/stdio/live), apg-specs (1 116) and cssints suites green.
- **`@effect/tsgo` 0.57.0 → 0.76.0**: `prepare` patched TypeScript 7.0.2 and `node_modules/.bin/tsc --version` answers
  `7.0.2+effect-tsgo.0.76.0`.
- **`vite-plus` 1.8.0 → 1.9.0**, its core `8.3.8001 → 8.4.0` and vitest `5.1.1 → 5.1.2` (`@vitest/browser-playwright`
  moved with it), **solid 2.0.3 → 2.0.4** (+ compiler/babel 2.0.3), `playwright` 1.65.2, `oxlint` 1.96.0,
  `@interfere/landmines` 0.4.0, `@changesets/cli` 3.1.0, `@types/node` 25.9.12, `@types/bun` 1.4.5.
- Six app `vite.config.ts` files now import `defineConfig` from `vite` (the alias) instead of `vite-plus`: the two
  peer-resolved copies of the core made the plugins fail `TS2321`/`TS2322` under tsc 5.9. The vitest browser config keeps
  `vite-plus` (it needs the `test` block) and asserts its plugin array to `PluginOption[]`; its deprecated
  `browser.isolate` is gone (top-level `isolate: true` remains), which lowered the `apps/ui` comment budget to 2 852.
- The new oxfmt reflowed markdown tables in 10 files (CHANGELOGs and three headless docs), and landmines 0.4's
  `no-unsignaled-poll` turned the blueprint test's bounded `waitFor` into a `ResizeObserver` promise.
- Gates: `build` 42/42, `build:packages` 35/35, `typecheck` 51/51, `lint` 0/0, `lint:flakes` 0/0, `lint:comments` 6 874,
  `fmt:check`, `apps/ui` 1 076, and no `UNRESOLVED_IMPORT` in the build logs.
- Not this change: the `apps/docs` playground test (126 pages vs 36 examples + ~35 skips; `docs.yml` does not run it) and
  the SIGKILL that hit `apps/ui` when all 88 tasks ran at once (alone: 1 076).
