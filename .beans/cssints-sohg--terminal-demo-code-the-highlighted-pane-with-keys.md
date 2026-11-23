---
# cssints-sohg
title: 'Terminal: demo --code, the highlighted pane with keys and scroll'
status: in-progress
type: feature
priority: high
created_at: 2026-11-02T15:28:48Z
updated_at: 2026-11-02T15:28:48Z
---

Follows cssints-h0rs (the pane itself). The pane exists as `terminal/test_code.c`'s viewer (`code file.tsx`), but nothing in the live demo draws it, because a scrolling window over the file was the missing half.

- [ ] `terminal/codeview.c/.h`: read the file, parse it once into an off-screen grid taller than the window, and blit the visible rows; keys (Up/Down, PgUp/PgDn, Home/End, and the wheel) move the top line; a status row names the file and the range.
- [ ] `main.c`: `--code FILE`, a `frame()` branch that draws the pane instead of Clay, and the resize path.
- [ ] `terminal/build.sh`: the grammar and `code.c` as objects (gnu11, as tree-sitter wants) linked into `demo`.
- [ ] `test.sh`: the fixture's first line, a page down, and Home back.
- [ ] docs (`native/docs/map.md`, `main.c`'s usage block) and a stored frame?
