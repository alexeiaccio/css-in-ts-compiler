---
# cssints-401n
title: 'tea: a router host that remounts a screen on params -'
status: completed
type: task
priority: normal
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T08:18:55Z
parent: cssints-nhss
---

## Summary of Changes

`apps/csssky/src/host.ts` — `createTeaHost(component, (key) => props, { key, model? })` returns `{ instance: Accessor<Instance>, attach: (element) => void }`. The first instance mounts in the component body; a key change mounts a fresh one in the compute of a `createEffect` (Solid 2 forbids `createRoot` in the effect callback and in `onSettled`) and the callback disposes the previous instance, clears the pane and moves the new one in. `instance` is an accessor because a screen that holds a disposed one would rewind a dead log; `props` and `model` are built from the key, because a remount is exactly the moment a route's params change.

`src/screens/Settings.tsx` uses it (`key: () => "settings"`, `model: () => load()`); its DOM chain is unchanged (the pane is appended directly to the ref element, no extra wrapper) and Undo still reads `instance().version()` / `log` / `rewind`.

Gate `apps/csssky/test/host.mjs`: the seeded model holds its key, a key change gives a new instance with an empty log, a dispatch into the old instance changes neither the new model nor the page, the old pane left the page, and the host element holds exactly one screen's nodes through two remounts and teardown.

Verified: the app's node suite and the Chrome settings suite (`test:browser`) both exit 0 on merged master.

Not covered here: the browser check that `/profile/:handle` -> `/profile/:other` does not keep the previous screen's state — Profile is still Solid JSX, and that check belongs to the Profile ticket, which will use this remount.
