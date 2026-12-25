# @cssints/forms

## 0.55.0

### Patch Changes

- cssints@0.55.0
  - @cssints/machine@0.55.0

## 0.54.0

### Patch Changes

- cssints@0.54.0
  - @cssints/machine@0.54.0

## 0.53.0

### Minor Changes

- 6230f7d: `flip()`: a switch drawn on a plain `<input type="checkbox" role="switch">`, with a `::before` thumb and a track, the
  same in every engine. `switch()` still prefers the platform's own control and falls back to the rail; `flip()` asks the
  platform nothing, so no predicate and no polyfill, the server and the first paint agree, and `justify-content` places the
  thumb logically (RTL needs no block, unlike the rail's box-shadow). It has no drag: the platform's switch drags itself
  and the rail drags through `attachSwitchDrag`, a plain checkbox does neither. Forced colours give the native checkbox
  back, as for every control here.

### Patch Changes

- Updated dependencies [f5662ea]
- Updated dependencies [6cce4fe]
  - cssints@0.53.0
  - @cssints/machine@0.53.0

## 0.52.0

### Patch Changes

- Updated dependencies [8f52c78]
  - cssints@0.52.0
  - @cssints/machine@0.52.0

## 0.51.0

### Patch Changes

- Updated dependencies [46ca215]
- Updated dependencies [4c2843f]
- Updated dependencies [82d3a24]
- Updated dependencies [bedc157]
- Updated dependencies [4c2843f]
  - cssints@0.51.0
  - @cssints/machine@0.51.0

## 0.50.0

### Patch Changes

- Updated dependencies [a147a22]
- Updated dependencies [c5bb144]
  - cssints@0.50.0
  - @cssints/machine@0.50.0

## 0.49.0

### Minor Changes

- 47b7995: `@cssints/forms`: the fallback rail drags. `attachSwitchDrag(input, { threshold?, onChange? })` on `@cssints/forms/runtime`
  is one pointer's gesture over the machine `createSwitchDrag()` (also exported there, on `@cssints/machine`): a press, the
  4 px threshold, the rail's midpoint, and the release that commits `!from` across it and suppresses the platform's click —
  the double toggle as state. The rail reads `--forms-at` and `data-forms-side` while it drags, and the static rules are
  unchanged.

  `@cssints/apg-specs`: `specs/patterns/switch-drag.qnt` and its ten scenarios — a fallback switch rail's drag phase, the
  value at the press, the threshold, the midpoint and the swallowed click. The bridge replays against
  `@cssints/forms`' machine or against a DOM through the same vocabulary.

- ddda8f6: `@cssints/forms`: the native form controls drawn from a theme — `forms({ accent, surface, line, ink, radius?, size? })`
  with `checkbox()`, `radio()`, `switch()` (a rail only where the engine draws no `<input switch>`, told by
  `hasNativeSwitch()` from `./runtime`), and `range()`/`progress()` as `accent-color`; the tick, the dash, the dot
  and the state of each control, and `appearance: auto` under forced colours.

### Patch Changes

- Updated dependencies [430d484]
  - cssints@0.49.0
  - @cssints/machine@0.49.0
