---
# cssints-fl1m
title: 'Solid signals 2.0.5 forbids a write during disposal: eight items tear down a primitive that writes'
status: completed
type: bug
priority: normal
created_at: 2026-12-07T14:24:09Z
updated_at: 2026-12-07T15:24:19Z
---

When the starter template was aligned with the catalog, the copied tests failed in eight items at once with
`REACTIVE_WRITE_IN_OWNED_SCOPE`, from `runCleanup` during disposal:

  dialog, drawer, shortcuts, menu, popover, date-picker, table, virtual-list

and the log said why: "Running mixed versions is not supported". The template pinned solid-js 2.0.4 but not
`@solidjs/signals`; `solid-js@2.0.4` depends on `@solidjs/signals ^2.0.4`, so a fresh install took **2.0.5** where the
repo's lockfile holds 2.0.4. Pinning the template to 2.0.4 made all eight pass (local smoke: 72 items, 70 conformance
tests). So the code is fine under 2.0.4 and *not* fine under 2.0.5: in 2.0.5's dev build a signal write made during
disposal raises the diagnostic, and each of those items tears down a primitive from `onCleanup`
(`virtual-list`/`table`: `detach?.()`, `native-switch`: `detach?.()`, `carousel`: `machine.destroy()`, the attach pairs
of popover/dialog/drawer/date-picker), whose teardown writes (`setPort(undefined)`, the machine's state).

The workspace cannot see it: `apps/ui` takes solid-js and signals 2.0.4 from the lockfile, and its
`src/registry/diagnostics.ts` turns error diagnostics into failures — so the day the catalog moves to signals 2.0.5
(or a consumer installs it), those eight fail in the dev build, in the workspace and in a user's app.

What to do when that bump happens (or earlier, if the class is worth fixing now):

1. Teach each primitive's teardown to write outside the disposing scope. `detach` in `packages/headless/src/virtual.ts`
   removes listeners and then `setPort(undefined)`; the write can be deferred one microtask, guarded by a generation
   counter so a re-attach in the same tick is not undone. The same shape for the machine-backed ones (`settle.destroy()`,
   `machine.destroy()`), whose destroy writes state.
2. Or the `ownedWrite` option on the setter ("if the write is genuinely intentional initialization"): 2.0.4's dist uses
   it internally but the public types do not expose it, so this is only an option once the runtime types do.
3. Or the host side: `onCleanup(() => queueMicrotask(() => detach?.()))` per item — the smallest diff, the worst place
   (every future item repeats it).

Evidence to start from: the local smoke log of the failing run (eight files, all `runCleanup` → primitive teardown →
`setSignal`), and the passing run after the pin. The decision is in 1 against 3; 2 is a question for upstream types.

## Summary of Changes

Fixed in the library, one place per writer. `packages/headless/src/teardown.ts` gives an attach pair a claim and a
clear; the clear writes one microtask after the listeners are gone, outside the disposing scope — the repair Solid's
own diagnostic names ("move the write to an effect handler or effect phase"). The claim is what a re-attach in the same
tick needs: an older detach's deferred clear sees a newer claim and writes nothing.

The seven writers, none of them in a host item:

- `popover.attach` — `setAttached(undefined)`
- `virtual.attach` — `setPort(undefined)`
- `dialog-modal.attachDialog` — `setAttachedDialog(undefined)`
- `drawer.attachDialog` — `setDialogElement(undefined)`
- `date-picker`'s attach — `setPopup(undefined)`
- `confirm.attachDialog` — `setNativeElement(undefined)`
- `menu`'s provider cleanup — `setPanel(undefined)`

What is *not* deferred: the listener and observer removal, and the focus group's `destroy` (a DOM-only polyfill, it
writes no Solid signal), so nothing a test reads from the DOM waits for the microtask.

Evidence, the whole gate rather than one item: the local starter smoke with the template's `@solidjs/signals` pin
removed, so the copy installs 2.0.5 beside 2.0.4 and the eight failing items are the test — 72 items, 70 conformance
tests, "starter smoke: ok", no file failed. Before the fix the same command failed on eight files; after the four
attach pairs, on two (menu, date-picker); with all seven, none. `node ../../scripts/typecheck.mjs` in headless is
clean, and the pin stays in the template, so CI keeps running the versions the lockfile holds while the next catalog
bump is already safe.
