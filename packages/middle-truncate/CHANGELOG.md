# @cssints/middle-truncate

## 0.55.0

### Patch Changes

- cssints@0.55.0

## 0.54.0

### Patch Changes

- cssints@0.54.0

## 0.53.0

### Minor Changes

- dfbd5b2: `middleTruncate()`: middle truncation for a long name in CSS only, a chain member of `cssints/plugin` `scope()`. The
  markup is three elements with the name in `data-name` on the outer and on the inner one and `dir="auto"` on the text; the
  class carries the whole mechanism — the grid cell, the hidden copy turned on its side that measures the name's width, a
  size container whose portrait state turns the visible line into a right-to-left paragraph of the name, an ellipsis and
  the text with a `text-indent` cut, the end-only case for narrow rows and the right-to-left mirror. `.end()` sets the
  width kept at the end (a length, 12ch by default; `12ic` for CJK or emoji), `.roomy()` gives tight line-heights room.
  No JavaScript and nothing split: copy, find in page and a screen reader get the whole name.

### Patch Changes

- Updated dependencies [f5662ea]
- Updated dependencies [6cce4fe]
  - cssints@0.53.0
