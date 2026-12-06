---
# cssints-s7uf
title: 'TEA runtime for @cssints/ds: log and time travel on Solid'
status: completed
type: feature
priority: high
created_at: 2026-12-05T16:05:47Z
updated_at: 2026-12-06T06:40:20Z
---

define/make on Solid with Model as one value, a message log, replay and rewind; first slice is Dialog on headless dialog-modal.

## Goal

Product runtime for `@cssints/ds`: `define({ init, update, view }).make()` on Solid, Model as one value, every message
logged, `replay` and `rewind` as product features. First vertical slice: Dialog.

## Decisions

- The view takes values (`view(h, model)`); one view run per model change, keyed patch keeps nodes. Measured on the
  spike: 1 run, 2 text writes, same text nodes.
- No compiler and no `h` -> JSX transform: authoring is the builder (`h.el`, `h.show`, `h.for`, `h.t`).
- `update` is pure and deterministic: no `Date.now`, `Math.random`, external reads. The gate is a recorded log replayed
  from `init`.
- Only the Model is in the log. Commands and Atom are side effects: `replay` does not re-run commands, `rewind` restores
  a snapshot.
- `@effect/atom-solid` at the edges (shared, async, serialized state), outside the log.

## Shape

```ts
define({ init, update, view }).make()            // -> Component

init($)                  // -> Model | Step
update($, message)       // -> Model | Step
view(h, model, props)    // -> Tree

Step = { model, commands, events }
$.set(model) / $.run(command) / $.emit(event)
```

```ts
Entry = { seq, message, model }   // model is the state after the message
Log   = Entry[]
rewind(i)                        // restores entry[i].model, truncates the future
replay(log)                      // fold(init, messages) -> Model
```

## Files

```text
packages/ds/src/
├── define.ts          define/make, Step, $
├── runtime/
│   ├── h.ts           descriptors: el/show/for/t with on/attr/children
│   ├── dom.ts         materialize, patch, adopt, stringOf
│   ├── instance.ts    mount: store + tracked view + dispatch
│   ├── log.ts         append, rewind, replay
│   └── ssr.ts         renderServer, hydrate
├── dialog/
│   ├── dialog.ts      model + update + view on @cssints/headless dialog-modal
│   └── dialog.stories.tsx
└── index.ts

packages/ds/test/
├── runtime.mjs        values, keyed list, commands, SSR + adopt
├── log.mjs            replay === original, rewind, determinism
└── dialog.browser.test.tsx
```

## Phases

- [x] Ф1 lift the spike into `src/runtime`: define, h, dom, instance, ssr; tests moved to `test/runtime.mjs`
- [x] Ф2 log: an entry per message with its snapshot; `replay` and `rewind`; the determinism gate
- [ ] Ф3 Dialog: model/update/view on `dialog-modal`, story, APG scenarios (open/close, focus return, escape)
- [ ] Ф4 SSR: `renderServer` -> seroval(model) -> `hydrate`; zero created nodes, zero mismatch
- [x] Ф5 devtools: log panel, rewind slider, replay; Atom only at the edges
- [x] Ф6 boundary decided: stay inside `@cssints/ds` until a second consumer; no package extract now

## Gates

1. `replay(log)` deep-equals the final model; `rewind(i)` restores `entry[i].model` and the view.
2. SSR: same HTML, zero created nodes on hydration, no mismatch.
3. APG: the dialog-modal scenarios pass; forced-colors keeps the outline and the backdrop.
4. Determinism: two runs over the same message list give identical JSON.
5. Perf: one view run per message; the patch writes only changed text and attributes.

## Non-goals

- A vdom, a compiler, an `h` -> JSX transform.
- Atom as the render grid.
- Time travel across commands: they are not replayed.

## Progress

Ф1 done: `packages/ds/src/runtime/` (define, h, dom, instance, ssr, index) and `packages/ds/test/runtime.mjs` — values in the view, keyed rows, show, init/update commands, SSR html + adopt with zero created nodes. Plain code by design: `packages/ds/src/runtime/**` added to `plainCode` and to the diff-check exclusions. `happy-dom` added to the package for the node test; the test runs as `node --conditions=browser --conditions=development test/runtime.mjs`.

## Progress

Ф2 done: `log.ts` holds `Entry = { seq, message, model }` and `replay(component, props, messages)` (folds update from init, runs no commands); the instance logs an entry per dispatch before commands, keeps emitted events in their own list, and `rewind(index)` restores a snapshot and truncates the future (`-1` is the initial model). Gate in `test/log.mjs`: replay deep-equals the instance model, twice; a rewind restores the DOM and the model, a new message branches and the replayed branch matches; commands never re-run on replay.

## Progress

Ф3 done: `src/dialog.ts` is a TEA Dialog (model `{ open }`; open / close / escape / backdrop; focus into the dialog on open and back to the trigger on close; `dismissable` and `keyboardDismissDisabled` read from props; ids from `props.id`). `src/dialog.stories.tsx` mounts it through a Solid bridge (`onSettled` + `onCleanup`) with the skin as cssints classes; `stories.ts` registers the module. `test/dialog.mjs` (node + happy-dom) covers aria-expanded/hidden/aria-modal/aria-labelledby, Escape, backdrop, dismiss, focus return, `dismissable: false`, `keyboardDismissDisabled`, `defaultOpen`, replay, rewind and SSR + adopt with zero created nodes.

Runtime changes the slice needed: `view` now receives `props`; `h.on` accepts `(event) => Message | undefined` (Escape and other key handlers); commands run after `flush()` so focus lands on a visible element.

Not covered: the Tab focus trap and nested dialog stacks of `dialog-modal.qnt` (the headless primitive omits the trap too; its fixture has it). Both are a follow-up if the Dialog ships as a DS component.

## Progress

Ф5 done: the instance exposes `version` (a signal bumped by dispatch and rewind) and `replay()` (the free `replay` over its own log). `src/devtools.ts` turns an instance into rows, a slider state and a replay check (`seroval` compares the replayed model with the current one, so Date and Map survive); `src/devtools.tsx` is the panel (rows, range input, replay report) with a skin prop. `dialog.stories.tsx` adds `dialog--with-the-log`, which mounts the Dialog and the panel; `test/devtools.mjs` covers rows, slider bounds, rewind, and catches an impure update (`replayMatches` false, model untouched). Plain code by design: the devtools files are in `plainCode`, like `@cssints/devtools`.

## Summary of Changes

The TEA runtime for `@cssints/ds` is in `packages/ds/src/runtime` (define/make, h descriptors, keyed DOM patch, adopt host, mount with log and rewind, `replay`, `renderServer`), with the Dialog slice (`src/dialog.ts`, `src/dialog.stories.tsx`, `dialog--with-the-log`) and the devtools panel (`src/devtools.ts`, `src/devtools.tsx`). Gates: `test/runtime.mjs`, `test/log.mjs`, `test/dialog.mjs`, `test/ssr.mjs`, `test/devtools.mjs`, all node + happy-dom and in the package `test` script. SSR travels through seroval and hydrates with zero created nodes. The boundary decision and the uncovered Tab trap are in `docs/wayfinder.md`.

## Progress

Follow-up on Ф3: the Tab trap. `DialogMessage` is now a union with `{ type: "tab", shift }`; the view calls `preventDefault` on Tab and dispatches it, and `update` returns a focus command that wraps over the dialog focusables (confirm, then dismiss) after the flush. `props.confirm` adds a Save button that closes. `test/dialog.mjs` presses Tab three times and Shift+Tab twice through confirm and dismiss and back, asserts the event is canceled and that focus stays inside; `dialog--with-the-log` and the default story carry the Save button. Nested stacks remain out of scope.

## Progress

Commands now take the dispatcher: `Command<Message> = (dispatch) => void | Cleanup`. An async command awaits and sends its result back; the instance keeps cleanups and runs them in reverse on dispose, so a pending request is cancelled with its owner. `test/commands.mjs` covers async send, the replay of the same log, cleanup on dispose, cancellation after dispose and a dispatch from an init command. `rewind` still does not cancel in-flight commands (the log does not say which entry a command belongs to); recorded in `docs/wayfinder.md`.

## Progress

The second consumer is AlertDialog (`src/alert-dialog.ts`): role=alertdialog with a required description, focus on the least destructive action (cancel) on open, a backdrop click that does nothing, Escape/cancel and confirm running the host callbacks after the flush, and the same Tab trap. Shared with Dialog in `src/dialog-core.ts` (parts, focus, trap, one renderer parameterised by role and actions). `src/story-host.tsx` mounts either component for a story and `src/dialog-skin.ts` carries the skins; `alert-dialog.stories.tsx` adds `alert-dialog--closed/opened`. `test/alert-dialog.mjs` covers role/aria-describedby, least-destructive focus, the trap, no backdrop close, Escape and confirm callbacks, replay and rewind; the browser suite asserts the new story ids.

## Extraction (2026-12-06)

The boundary decision is superseded: after Dialog and AlertDialog, the runtime moved to `packages/tea` as `@cssints/tea` (private, source-first). It holds define/make, h, dom, instance with the log, log/replay/rewind, ssr; ds keeps Dialog, AlertDialog and the devtools panel (seroval stays there), and depends on the package. The five runtime gates moved to `packages/tea/test`; the ds workflow runs both. The cssints plugin also learned to inert JSX for a marked module with no cssints import (a `.tsx` importing `@cssints/tea` was marked by the name), with a patch changeset.

## csssky (2026-12-06)

The settings screen of csssky (`apps/csssky/src/settings`) is the runtime first app consumer: model = Settings, messages for hue/mode/flags, `update` saves and applies in a command, the view writes the same markup through `h` with the screen class strings as a skin, and Undo is `instance.rewind(log.length - 2)` plus a commit of that model. The runtime gained `prop` (`value`, `checked`) because form controls cannot be driven by attributes; the SSR string prints props as attributes. `apps/csssky/test/settings-tea.mjs` covers seeded model, inputs, save/apply, undo and replay; the app node suite, build and HMR pass. Its Chrome suite was not run (no Chrome; not in CI).
