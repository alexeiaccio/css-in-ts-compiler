---
# cssints-vw8q
title: 'forms: the rail drag, as a machine with a spec'
status: completed
type: task
priority: normal
tags:
    - forms
    - drag
created_at: 2026-12-01T20:17:14Z
updated_at: 2026-12-02T00:10:00Z
---

The one JS the vendored `input-switch-polyfill` had and `@cssints/forms` does not: a press on the rail, a thumb that follows the pointer, and a release past the midpoint that commits. Safari's own switch already drags, so this is the fallback rail's gesture only, gated by `hasNativeSwitch()`.

- [x] `specs/patterns/switch-drag.qnt` in @cssints/apg-specs: `phase` idle/pressed/dragging, `from` (the state at press), `moved` (the 4 px threshold), `crossed` (the midpoint), and `suppressed` for the platform's click that follows a drag release — the double-toggle bug class as state
- [x] the machine on `@cssints/machine` in `@cssints/forms` (`./runtime`), and `attachSwitchDrag(input)` binding pointer events, writing the rail's split point and committing `checked` + `input`/`change`
- [x] the rail's CSS reads the drag's split point (one custom property and one attribute for the colour side)
- [x] the bridge and the scenarios, replayed against the machine; the browser test in `apps/ui`'s `native-switch` (drag on, drag back, a drag past the midpoint commits once, cancel restores, no double toggle)
- [x] numbers: the runtime's bytes, the cost of a gesture, test counts; wayfinder, changesets for both published packages

## Summary of Changes

`specs/patterns/switch-drag.qnt` in `@cssints/apg-specs` (168 lines, four invariants, 44 reachable states) with
`src/patterns/switch-drag.bridge.ts`, the generated model and scaffolding, `scenarios/patterns/switch-drag.spec.json`
(ten scenarios) and `test/patterns/switch-drag.test.ts`; the bridge's `switchDragDriver` replays the same steps against a
machine passed in structurally, so no DOM is faked and the same file could drive one.

`@cssints/forms`: `src/switch-drag.ts` (`switchDragDefinition`, `createSwitchDrag()` on `@cssints/machine` — a new
dependency — with the phase, `from`, `moved`, `crossed` and `suppressed`), `src/attach-switch-drag.ts`
(`attachSwitchDrag(input, { threshold?, onChange? })`: pointer capture in a `try`, the rail's box read once per gesture,
`--forms-at` and `data-forms-side` while it drags, `input.checked` plus one bubbling `input`/`change` and the
platform's click cancelled), both exported from `./runtime`; the rail's four drag rules in `src/index.ts` (937 → 1 413 B);
the README's "The rail drag" section; `test/switch-drag.mjs` (the harness, the ten scenarios against the machine, a
12 × 30 differential walk, 2.2 µs per gesture) and a type test.

`apps/ui`'s `native-switch` starter attaches the gesture only where `hasNativeSwitch()` is false, and its browser test
gains five tests (synthetic pointers: the commit and the swallowed click, the drag back, a press that does not travel,
`pointercancel`, `:dir(rtl)`). Numbers in `docs/wayfinder.md`'s 2026-12-02 entry; changesets minor for both packages.
Not done, deliberately: touch, a long press, momentum, reduced motion, a thumb that travels ahead of the split, and
Safari's own switch, whose drag is the platform's.
