---
# cssints-x0g9
title: 'reveal: cascade() on sibling-index(), and the sibling functions in the grammar'
status: in-progress
type: feature
created_at: 2026-12-03T11:19:46Z
updated_at: 2026-12-03T11:19:46Z
---

The one idea of morello.dev/blog/rewriting-awesome-reveal worth porting (the rest is a verdict in cssints-pmt4).

- [x] css-grammar: sibling-index() and sibling-count() as math functions (integers, no arguments), type-level and twin
- [x] cases.ts: four values and one runtime-only rejection; the shared table drives both twins
- [x] reveal: cascade(<time>) on reveal() and appear(), the delay from sibling-index() with no script
- [x] docs: README (a rule for cascade()), docs/API.md row, the member JSDoc
- [x] checks: css-grammar test + bench, reveal test (4 target sets), typecheck, docs.mjs
