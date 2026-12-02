---
# cssints-ziv1
title: 'the inspector''s skin: a page that draws frame()'
status: todo
type: feature
priority: normal
created_at: 2026-12-02T10:57:39Z
updated_at: 2026-12-02T10:57:39Z
---

The kit's half of `@cssints/machine-inspector` (the package is cssints-mpi1). A page in `apps/ui`'s registry that draws the frames the package returns: `diagram()`'s boxes and routes as the diagram item already draws an SVG pattern, `frame().current` highlighted, the last step's edge marked, `canSend` as buttons that call `send`, and `frame().log` beside the drawing. The anchors: `apps/ui/src/registry/diagram/` (its SVG and its card), `packages/machine-inspector` (the frame), the machine of `packages/forms/src/switch-drag.ts` (a real machine with a timer-free graph) or a fetch machine with an `after`.

- [ ] the starter `apps/ui/src/registry/machine-inspector/` (`machine-inspector.tsx`, `.stories.tsx`, `.browser.test.tsx`), drawn from `inspect(...)` in a story
- [ ] the back edge: `edges[].transitions` gives the direction, so the arrow or the dash of an `after` timer is the skin's choice
- [ ] the browser test: a `send` moves the highlight and adds a log row; `canSend` lists exactly the current state's events
- [ ] numbers: bytes of the sheet and the script, test counts; a wayfinder line in the inspector's entry
