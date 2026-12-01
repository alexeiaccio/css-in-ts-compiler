---
# cssints-lcj8
title: 'forms: native controls from tokens, accent-color and the three states a checkbox has'
status: completed
type: task
priority: normal
tags:
    - forms
    - a11y
created_at: 2026-12-01T17:19:43Z
updated_at: 2026-12-01T21:30:00Z
---

The Chrome guide (Modern Web Guidance, 'Brand-Consistent Forms', 2026-11-03) says two things: `accent-color` on a container colours every native control the UA draws, and `color-scheme` makes the UA draw its own parts for the right scheme. What it does not cover is what a design system needs: the tick of a checkbox, the dot of a radio, the rail of a switch, the indeterminate and disabled states, and forced-colors, where an accent colour is ignored.

- [x] `@cssints/forms`: `forms({ accent, surface, line, radius?, size?, ink? })` with per-control classes — `checkbox()`, `radio()`, `switch()`, `range()`, `progress()` (no descendant selectors: `within()` takes states, not types, so each control gets its class)
- [x] checkbox: `appearance: none`, the tick as a `--forms-tick` image, `:checked`/`:indeterminate`/`:disabled`; radio: an inset dot; switch: the rail as two inset shadows; range and progress: `accent-color` only, the UA draws the rest
- [x] `@media (forced-colors: active)` in every class: `appearance: auto`, no background image, `accent-color: auto`
- [x] the consumer: `apps/ui`'s `native-switch` uses `forms().switch()` and the vendored `input-switch-polyfill` (7 037 B JS + 2 558 B CSS), its loader, the `vite.config.ts` ignore line and the `vi.waitFor` upgrade test all go
- [x] numbers: the sheet the package adds per control, the vendored bytes it removes, test counts, and the contrast ratios the accent needs against its surface
- [x] package bookkeeping: the fixed group, the release count, docs/API.md's plugin table, AGENTS.md's layout, a changeset

## Summary of Changes

- `@cssints/forms` (a new package in the fixed group): `forms({ accent, surface, line, ink, radius?, size? })`
  with `checkbox()`, `radio()`, `switch()`, `range()` and `progress()`, one class per control (no container: `within()`
  takes a state wrapper or `attr()`, not a selector, so a plugin cannot style descendants by type). The kernels are five
  static rules; the options are custom properties the member sets, so a factory call is a definition site (fonts' shape: a
  module of its own, imported with the attribute) and two themes share the rules.
- The checkbox: `appearance: none`, the box, the SVG tick in `--forms-tick` (a custom property a host can replace),
  `:checked`, `:indeterminate` as a 2px gradient dash of the ink, `:disabled` at `.55`. The radio: a ring of the accent
  with a `box-shadow` of the surface leaving a dot. The switch: a rail as two inset shadows, mirrored under `:dir(rtl)`.
  `range()` and `progress()` set `accent-color` alone (the track and the thumb are engine-specific pseudo-elements).
- `@media (forced-colors: active)` in every shape: `appearance: auto`, `background-image: none`, `accent-color: auto`.
- The switch is a fallback, not a restyle: `hasNativeSwitch()` (`Object.hasOwn(HTMLInputElement.prototype, "switch")`,
  `false` without a DOM) is exported from `@cssints/forms/runtime` — a subpath because an import with the attribute is
  build-time and the engine removes it from the client — and the starter spreads `switch()` only when it is false.
- `apps/ui`'s `native-switch` starter: `native-switch/forms.ts` is the definition site, `native-switch/native-controls.tsx`
  draws a checkbox, a radio pair, the switch and a range, and the vendored `input-switch-polyfill` goes (7 037 B of JS,
  2 558 B of CSS), with its loader, the `vite.config.ts` ignore entry and the `vi.waitFor` upgrade test.
- Numbers: the CSS per class with the engine's layer statements out — checkbox 1 335 B (the tick's data URL is ~250 B),
  radio 795 B, switch 937 B, range 89 B, progress 86 B; the two theme pairs the starter needs are `accent` on `surface`
  4.85:1 (light) and 3.57:1 (dark), `ink` on `accent` 4.85:1, both over WCAG 1.4.11's 3; `packages/forms` is one node
  script, `packages/headless` stays at 1 534, `apps/ui` 1 059 to 1 063 (the starter keeps six and gains four).
- The tests: `packages/forms/test/forms.mjs` asserts every emission (the tick, the dash, the dot, the states, forced
  colours, `accent-color`, a token as a value, two instances) and the byte budget; `test/types/forms.ts` the required
  colour and the wrong types; the starter's browser test the computed styles in Chromium and both branches of
  `hasNativeSwitch()`; `apps/ui/test/forced-colors.mjs` the `appearance: auto` and the image gone.
