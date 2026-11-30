---
# cssints-wzha
title: 'headless: a native switch, and the polyfill that upgrades it'
status: completed
type: task
priority: normal
tags:
    - a11y
    - forms
created_at: 2026-11-30T13:24:12Z
updated_at: 2026-11-30T13:24:12Z
---

The other half of the platform choice already recorded in `packages/headless/docs/apg-platform-features.md`: `createSwitch` exposes the safe baseline (`role=switch` + `aria-checked` on any element), and a host that wants the platform's own control has no primitive to spread on an `<input type=checkbox switch>`.

- [x] `createNativeSwitch` in `packages/headless/src/native-switch.ts`: `inputProps` for a real `<input type=checkbox switch role=switch>` — `checked` as a property, `disabled`, `aria-readonly`, `onChange` — with the state API of `createSwitch` (`checked`/`setChecked`/`toggle`/`onValueChange`/`feedback`), and no keyboard handlers: the platform has them
- [x] `readOnly` is not a checkbox concept: revert the platform's change and say so in the TSDoc
- [x] Chromium tests: Space toggles exactly once, a click toggles, `disabled` blocks, `readOnly` reverts, controlled and uncontrolled, the attribute and the role are there
- [x] `input-switch-polyfill@1.12.0` (Apache-2.0, 7 037 B) as a host concern: a `native-switch` starter in `apps/ui` that imports it, renders the native markup and takes `accent-color` from the theme, with a Chrome test proving the upgrade (`class="switch"`, `role=switch`, computed `appearance: none`) and a toggle
- [x] numbers: the polyfill's bytes, what it costs the site and the test count
- [x] wayfinder, `@cssints/headless` changeset, `apps/ui` catalog

## Summary of Changes

`createNativeSwitch` (`packages/headless/src/native-switch.ts`, exported from `src/index.ts`) is the platform's own switch:
the state of `createSwitch` (`value` as a boolean or a getter, `defaultValue`, `disabled`, `readOnly`, `onValueChange`,
`feedback`, `setChecked`, `toggle`) spread on `<input type=checkbox switch role=switch>`. No key handlers and no `checked`
attribute: Space, the click, the label association, the form value and the autofill are the platform's. `readOnly` undoes the
platform's turn (a checkbox has no read-only attribute) and keeps `aria-readonly`; `role="switch"` is always set, so a browser
without the attribute still announces a switch. Nine Chromium tests, including Space toggling exactly once.

The polyfill is the host's: `apps/ui/src/registry/native-switch/` renders the native markup, takes `accent-color` from the
theme and loads `input-switch-polyfill` 1.12.0 (Apache-2.0) from two vendored files in `public/`. They are vendored because the
polyfill finds its own stylesheet with `import.meta.resolve`, which pre-bundling moves to a directory with no CSS in it, and
because Vite serves a `.css` request as a JS module (`import { }`) when the module is left unbundled — the "static copy" route
is the only one that produces a styled switch. Six Chromium tests, `vi.waitFor` on the upgrade.

Numbers: 7 037 B of JS (2 194 B gzipped) and 2 558 B of CSS (911 B) as public assets, not in the bundle; headless 1 525 to
1 534 tests, apps/ui 1 053 to 1 059, the site's 121 untracked reads unchanged, the catalog at 70 starters. `vite.config.ts`
gained one ignore line for the vendored files, which is the one `diff:check` warning (`diff/key-file-change`).

