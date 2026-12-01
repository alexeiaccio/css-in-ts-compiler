---
# dev
title: 'dev build: the kit''s prop idiom warns STRICT_READ_UNTRACKED 343 times, from 17 sources'
status: todo
type: task
priority: low
tags:
    - wayfinder:task
created_at: 2026-11-20T21:10:00Z
updated_at: 2026-12-01T21:50:00Z
---

The `#sink` page mounts the whole kit, so Solid's dev build speaks: 343 `STRICT_READ_UNTRACKED` (a read outside any tracking
scope — "the read got the current value once and will never update") across 17 values, plus the 4 `UNSTABLE_LIST_IDENTITY`
that are already fixed. Top sources, from one site run:

| count | value |
| --- | --- |
| 78 | `createControllable.version` |
| 51 | `createCombobox.query` |
| 51 | `createCombobox.active` |
| 42 | `createDatePicker.visible` |
| 25 | `merge` |
| 14 | `createAccordion.multipleOverride` / `collapsibleOverride` |
| 5 | `placed` |
| 3 | `createTreeview.hasFocus`, `createMenu.hostOpen` |
| 2 | `createRadioGroup.flavor` |
| 1 each | `createTreegrid.inGrid`, `createModifiers.hostModifiers`, `createListbox.focused`, `createFeed.phase`/`.active`, `name` |

All of them stack through the kit's part idiom — `merge(rest, () => ({ get "aria-expanded"() { … } }))` spread into a
component — and most name the merge object's closing brace, not a line that reads anything.

**The behaviour is live**: `apps/ui/src/registry/select/select.browser.test.tsx` asserts `aria-expanded` false then true on a
click, and passes. So this is a structural warning about where a read happens during prop materialisation, not (yet) a
user-visible bug — which is exactly why it needs one experiment, not seventeen patches.

## One experiment, then decide

1. Take `SelectTrigger` (the 78 + 102): replace `merge(rest, thunkOfGetters)` with a `createMemo` of the merged part props
   (read inside a memo's compute) or read each value in JSX at the attribute. Re-run the site and count; a drop of ~180 says
   the idiom is the cause.
2. If it is, the fix is one shape in `renderPart`/the kit's merge usage, applied where the count is large; the small ones
   (`name`, `placed`) are probably a one-time snapshot and want `untrack()` to say so.
3. Then the sink page logs no `STRICT_READ_UNTRACKED` and `apps/ui/src/registry/diagnostics.ts` can raise it to a failure
   (it already raises errors and `EFFECT_RELAY_TEAR`).

Not a bug hunt: nothing here is reported broken, and the dev build is not shipped.

## Re-measured 2026-11-27: the idiom is not the cause, and the gate is a budget

The sink counted **88 reads across 17 values** on the current Solid, not 343 (that count was an older rc). The top source
was not `merge`: **42** were `createDatePicker.visible`, read by `cellProps(iso)` for each cell of the grid. Then `merge`
(8), `createControllable.version` (13), the combobox's `query`/`active` (8, `SelectOption` reading `options()[index]` in its
body), and a tail of one-time reads in `ref` callbacks and effect bodies.

The one shape is the annotation: a deliberate snapshot is `untrack(...)`, a value that must follow is a getter read in JSX.
Applied to `positionOf` (date picker) and the `select` starter's option lookup: **88 → 41** on the sink. Across the whole
site the run counts **156**, which `apps/ui/test/site.mjs` now holds as `UNTRACKED_BUDGET` — fail above, lower below.

Zero is not reachable without silencing Solid's own `merge` memo (it is enumerated when a part's merged props are handed to
a `Button` that merges again), so the budget is the end state, not a failure. What is left: the tail of one-line `untrack`s
listed in the wayfinder entry of 2026-11-27 (`menu`, `modifiers`, `virtualizer`, `treeview`, `treegrid`, `feed`, `listbox`,
`radio-group`, `accordion`, the date picker's controlled state), each one lowering the budget.

## The tail, first pass (2026-11-27)

Six `untrack`s at the reads themselves: `menu.ts` (`attach`'s definition and shown state, `transition`'s controlled check),
`radio.ts` (`attach`'s flavor), `accordion.ts` (`toggle`, `setMultiple`, `setCollapsible`, the initial `normalize`), and
`feed.ts` (`pageDown`, `pageUp`, `loadFinish`, `loadFail`, the value effect). Sink **39 → 27**; the site **156 → 134**, and
`UNTRACKED_BUDGET` is 134. `packages/headless` 1509 tests green.

Left: `date-picker`'s creation reads (3), an anonymous read in the sink's `<For>` at `feed.tsx:235`, the `Tabs`/`Accordion`
anonymous pair, and the seven `merge` ones that are the kit's nested views and stay. Same shape each time: an `untrack` at
a handler, ref or effect callback, and the budget drops by what it removes.

## Second pass (2026-11-27)

Four effects that re-read in their callback what their compute already had now pass the value through instead
(`listbox`, `treeview`, `treegrid` — whose compute must keep all four of `inGrid`, `kind`, `focusedRow`, `focusedCol`, or
the roving focus stops following the arrows — and `board`), and `createVirtualizer`'s `sync` reads the port untracked.
Sink **27 → 22**, the site **134 → 121**, `UNTRACKED_BUDGET = 121`. `apps/ui` 1033 tests green.

Left: the date picker's three creation reads, the `<For>` at `feed.tsx:235`, the `Tabs`/`Accordion` pair, the
`version` reads of `Menu`/`Select`/`Combobox`/`Modifiers` (not on `createControllable`'s `current()` path — a trace probe
did not catch them), and the seven nested-`merge` ones.

## The cause, traced (2026-11-27)

A `console.trace` in `createControllable`'s `current()` (reverted) shows `current() <- get aria-checked <- sourceGet <-
collectProps <- collectSources`: `@solidjs/web` collecting an element's props at creation reads a getter on a props object,
and the getter reads state. The `merge` and `version`/`hostOpen`/`hostModifiers` warnings are one cause, and `untrack` at
`omit` (tried in `Button`) or at `renderPart`'s fallback (tried) cannot reach inside Solid's own `collectProps`.

The remaining work is therefore a refactor, not an annotation: each of the seven components that renders a `Button` (menu,
tooltip, popover, date-picker, select, command-palette, drawer) and the date picker's own status/grid spreads would read
their values in JSX at the attribute, where the compiler wraps the read in an effect. Then the 7 `merge` and the 5
`version` reads go together, and the budget drops by 12.

## Third pass: the recipe, applied (2026-12-01)

The seven triggers that render a `Button` now hoist the primitive's props once and write each value at the attribute in the
fallback, leaving `merge` only for a caller's `render`: select, date-picker, menu, tooltip, popover, command-palette, drawer.
The values are read in JSX (the compiler wraps each read in an effect) instead of being collected by Solid at creation from a
view whose getters read state.

Sink **22 → 15**, the site **121 → 94**, `UNTRACKED_BUDGET = 94`; the seven browser tests pass alone (125 tests; seven files in
one run take the worker down on a loaded machine) and `test:site` is green.

Left: the `version` cluster (DatePicker 3, Menu 2, Select 1, Combobox 1, Modifiers 2) — a controllable read at creation that
does not pass through a part's spread, so the next step is the trace probe surviving the page's own navigation — the
anonymous `<For>`/`<Tabs>`/`<Accordion>` five, and the menubar's ref.
