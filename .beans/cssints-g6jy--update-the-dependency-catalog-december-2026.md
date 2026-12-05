---
# cssints-g6jy
title: Update the dependency catalog (December 2026)
status: completed
type: task
priority: high
created_at: 2026-12-05T10:43:43Z
updated_at: 2026-12-05T11:14:28Z
---

Same pass as cssints-8rqw, run again against the current catalog: measure before/after versions, bump in waves (Effect and its platform packages + tsgo, then vite-plus with its vite core and vitest together, then the rest of the catalog), and every gate.

- [ ] wave 1: effect / @effect/platform-* / @effect/tsgo; bun install, build:packages, typecheck, the Effect-heavy tests
- [ ] wave 2: vite-plus + its vite core + vitest together, solid-js/@solidjs/web, playwright, oxlint, landmines, changesets, types
- [ ] wave 3: the rest of the catalog and the workspace manifests
- [ ] no mass reformat: a formatter rewrite is its own commit or not at all
- [x] numbers: build 42/42, build:packages 35/35, typecheck 51/51, apps/ui 1 076, apg-specs 1 116, ai-automation 257; a changeset for five packages; the wayfinder entry names the two held bumps

## Summary of Changes

Commit `a147a22c`. The catalog seven months on: most of it was already current (Effect 4.2.0, tsgo
0.76.0, vite-plus 1.9.0, solid 2.0.4, playwright 1.65.2), and the drift was in the long tail.

Moved: `@types/node` 26.6.11, `@oxlint/plugins` 1.96.0, `@iconify/utils` 3.1.8, `@opencode/client`
2.4.5, `@bomb.sh/tty` 0.12.0, `@informalsystems/quint` 0.35.0, `@typeonce/effect-machine` 0.48.0,
`color-name-list` 14.86.0 (32 004 names, +65), `monaco-editor` 0.58.0, `@atcute/bluesky` 4.0.27,
`baseline-browser-mapping`, `browserslist`, `fast-check`, `perfect-arrows`, `vite-plugin-solid`,
`@wasm-fmt/oxc_fmt`.

What each one asked for: the widened `ObjectProperty` union in the oxlint plugin types (the vendored
`propertyName` now takes it), a literal terminfo profile for bomb 0.12 (256-colour baseline without
one) plus `update([{ type: "resize" }])`, a decoded data URI in the icons test, and regenerated
colour buckets with their recorded counts.

Held on purpose, with the number: `@openedges/elk-layout` 0.12.5 (elk refuses `MODEL_ORDER` inside
`INCLUDE_CHILDREN`, which the compound comparison sends), `@opentui/core` 0.9.13 (palette detection
left the JS stdout stream; the system-theme test reads it), react 19 / typescript 7 / shiki 4, and
`mdn-data` + `@webref/css` (their regeneration needs Chrome, which this machine does not have).

Gates: build 42/42, build:packages 35/35, typecheck 51/51, lint 0/0, lint:flakes 0/0,
lint:comments 6 874, fmt:check, and every affected suite green. Changeset: icons, color-names (minor,
the new names), css-grammar, cssints, tui.
