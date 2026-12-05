---
# cssints-url3
title: 'floating-ellipsis: nothing to port — CSS truncation is the WebKit box we already have'
status: scrapped
type: feature
priority: normal
created_at: 2026-12-05T09:19:36Z
updated_at: 2026-12-05T09:19:53Z
---

From https://github.com/gkurt/floating-ellipsis (a measuring truncation runtime: ellipsis at any position, balanced gaps, keeps, shorten, snap, lists, glyphs, autosize, `elideText`, adapters).

Checked, not assumed:

- [x] the library's own `fallback.css` is `display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:N; overflow:hidden` for N lines, plus `text-overflow` + `white-space:nowrap` for one — built through the plugin (`cn(css.display("-webkit-box"), css.WebkitBoxOrient("vertical"), css.WebkitLineClamp(2), css.overflow("hidden"))`) it emits exactly those, with no support warning
- [x] its `lines: 'fit'` is `line-clamp: auto`, `preview` in Chrome, Firefox and Safari (BCD 8.1.3, `css.properties.line-clamp.auto` and `height-based_clamping`) — nothing to ship
- [x] everything else it claims (positions, balanced gaps, keeps, tightening, snap, copy, find-in-page) needs measurement of laid-out text, which a value compiler cannot do

## Reasons for Scrapping

Same conclusion as `cssints-1l13` (2026-10-17), now with a second data point rather than the research doc's guess: a
widely used library (`floating-ellipsis`, npm) ships the WebKit box as its CSS fallback, word for word what our members
emit, and calls everything past it measurement — which a value compiler must not do. The sugar the old bean left open
(`clamp(n)` for the four declarations) gains nothing from a second consumer: it is a `cn()` a user writes once, and a
package would need its own first publish for one line.

Worth keeping from the library: its fallback is keyed `:not([data-elide])` — the instance sets an attribute and the CSS
gives way — the same opt-in shape as `@cssints/reveal`'s `[data-reveal]`. Independent confirmation, no change.

Watch item, not work: `lines: 'fit'` needs `line-clamp: auto` with height-based clamping, `preview` in every engine.
When one ships it is three declarations in `@cssints/*`, and `docs/research/unshipped-specs.md` already carries the row.
