---
# cssints-yk86
title: 'csssky: Shell on tea (nav, panes, bottom bar, router messages) -'
status: completed
type: task
priority: normal
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T10:00:56Z
parent: cssints-nhss
blocked_by:
    - cssints-dc6m
    - cssints-9xcc
    - cssints-mwac
    - cssints-wl1u
---

## Summary of Changes

`src/shell/{model,view}.ts` is the frame: the side navigation and the bottom bar with their own active marking, the two panes, the split, the rail yielding, the feed's scroll per route, and the route messages (`leave`, `route`). `src/Shell.tsx` is what is left of the Solid component — the router's `useLocation`/`useBeforeLeave`, the effect that hands the path to the model through `onFlush`, and two `Portal`s that draw the Home screen and the router's children into the panes the tea view owns. `src/screens/Header.tsx` moved out of the Shell: it is screen chrome, it sets the document title and hands the `h1` to a screen that moves focus into itself.

Four seams the frame hit, each closed by moving the primitive rather than the symptom:

- A tea view cannot render a Solid component, and a `Portal` needs its target before `attach` runs. `createTeaHost` now exposes `pane` (the element the view is drawn into), so the frame's panes exist detached at mount and the Portal mounts into them; `attach` later moves the pane onto the page with its content.
- A signal write inside an owned scope is an error in dev (`REACTIVE_WRITE_IN_OWNED_SCOPE`): the route dispatch goes through `onFlush`, and `leave` and the media listener already run outside a computation.
- The router only marks `aria-current` on the anchors it claims at creation, and tea anchors are not claimed. The frame marks its own items; the class that styles them still keys off the attribute.
- The split must be open before the route renders, or a thread mounts into a hidden pane and its heading cannot take focus: `leave` sets it while the URL is still `/`, and `route` settles the layout.

`test/build.mjs` asserted Solid's `<main class="…">` template; it now asserts the tea view writes `h.el("main")` and that no Solid template carries it. `test/dev.mjs` retargets its HMR edits to `shell/view.ts` and `screens/Header.tsx`.

Gate `test/shell-tea.mjs`: the split, the panes, the scroll offsets per route and the marked item.

Verified: the node suite, and the settings, home, thread, profile, dev and posts Chromium suites all exit 0; typecheck clean.
