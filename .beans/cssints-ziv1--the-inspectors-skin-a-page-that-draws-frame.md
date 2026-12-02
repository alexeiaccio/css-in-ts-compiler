---
# cssints-ziv1
title: 'the inspector''s skin: a page that draws frame()'
status: in-progress
type: feature
priority: normal
created_at: 2026-12-02T10:57:39Z
updated_at: 2026-12-02T11:17:29Z
---

The kit's half of `@cssints/machine-inspector` (the package is cssints-mpi1). A page in `apps/ui`'s registry that draws the frames the package returns: `diagram()`'s boxes and routes as the diagram item already draws an SVG pattern, `frame().current` highlighted, the last step's edge marked, `canSend` as buttons that call `send`, and `frame().log` beside the drawing. The anchors: `apps/ui/src/registry/diagram/` (its SVG and its card), `packages/machine-inspector` (the frame), the machine of `packages/forms/src/switch-drag.ts` (a real machine with a timer-free graph) or a fetch machine with an `after`.

- [ ] the starter `apps/ui/src/registry/machine-inspector/` (`machine-inspector.tsx`, `.stories.tsx`, `.browser.test.tsx`), drawn from `inspect(...)` in a story
- [ ] the back edge: `edges[].transitions` gives the direction, so the arrow or the dash of an `after` timer is the skin's choice
- [ ] the browser test: a `send` moves the highlight and adds a log row; `canSend` lists exactly the current state's events
- [x] numbers: 201 + 28 + 117 lines, the item 76 608 B, `apps/ui` 1 072 → 1 074, site 94 unchanged; the wayfinder entry is its own section after the inspector's

## Summary of Changes

`apps/ui/src/registry/machine-inspector/` — the kit's half of `@cssints/machine-inspector`, on the diagram starter.

- `machine-inspector.tsx` (201 lines): `inspect(definition)` once, the frame in a signal fed by `subscribe`, nodes and
  edges mapped to the diagram's inputs, a ring over the current node's box (a layer: a node is the starter's own button),
  the edge label listing the bundle's events with `?` on a guarded one, and the panel — current, the last step, the events
  `canSend` accepts as buttons, the log (a refused step struck through).
- The geometry is the skin's: 168×48 boxes with 28/120 gaps (the package's 144×44 default is cramped as a page), and every
  edge gets a label band at the middle of its two boxes — without one the starter draws the label along the diagonal line
  and the words land on the nodes.
- `machine-inspector.stories.tsx` (28 lines): the fetch machine without its `after` timer, so two readers see one graph.
- `machine-inspector.browser.test.tsx` (117 lines): the shape, the ring before and after a step, the log, and a guarded
  `FETCH` that is a refused step which moves nothing.
- The item: a `STARTERS` entry, `r/machine-inspector.json` (76 608 B, `@cssints/button` + `@cssints/diagram` as registry
  dependencies), `r/registry.json`, `catalog.json` and `llms.txt` — generated, then the 70 unrelated item files reverted,
  because the generator rewrites all of them from the current tree and the committed ones came from a tree whose
  `theme.ts` carried a comment this one does not.
- Numbers: `apps/ui` 1 072 → 1 074 tests; the site's 94 untracked reads unchanged, `test:site` green; the same two reds on
  this machine (`menubar` focusgroup, `tabs` tab order) from the stand-in Chromium. `lint` 0/0, `typecheck` 51/51, the
  comment budget back at 6 876 after the prose moved into TSDoc, `diff:check` with the expected `bun.lock` warning.

Ceiling: the last step is marked in the panel, not on the line — the line is the diagram starter's, and a kit that wants a
recoloured edge reads `edges[].transitions` and draws its own SVG.
