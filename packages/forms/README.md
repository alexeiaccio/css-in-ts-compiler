# @cssints/forms

Native form controls, drawn from the theme: a checkbox, a radio, a switch for the engines that have none, and the accent
of a range and a progress. The elements stay the platform's; what it draws (the tick, the dot, the rail) is ours.

```sh
bun add @cssints/forms
```

## The factory

`forms()` reads the theme once and gives a class per control. It is a definition site, like `@cssints/fonts`' `font()`
and `@cssints/placeholder`' `placeholder()`: call it in a module of its own, imported with the attribute, and call its
members where the control is used.

```ts
// forms.ts
import { forms } from "@cssints/forms" with { type: "cssints" };
import { t } from "./theme.ts" with { type: "cssints" };

export const f = forms({
  accent: t.color.highlight, // the on colour
  surface: t.color.surface, // the box, the thumb, the radio's gap
  line: t.color.border, // the track, the unchecked border
  ink: t.color.onHighlight, // the tick, the dash, the radio's dot
  radius: t.radius.sm, // optional: the checkbox's corner (default .25em)
  size: "1.1em", // optional: the control's square (default 1.1em)
});
```

```tsx
// the control
import { css } from "cssints" with { type: "cssints" };
import { f } from "./forms.ts" with { type: "cssints" };

<label class={css.cn(css.display("inline-flex"), css.gap("0.5rem"))}>
  <input type="checkbox" checked class={css.cn(f.checkbox())} />
  Wi-Fi
</label>;
```

Every class goes on its own control: a plugin cannot style a descendant by type (`within()` takes a state wrapper or
`attr()`, not a selector), so there is no container to wrap a row, and the members are per element — the same reason
`@cssints/headless` returns attribute objects per element.

| Member       | Element                                 | What it draws                                                                   |
| ------------ | --------------------------------------- | ------------------------------------------------------------------------------- |
| `checkbox()` | `<input type="checkbox">`               | A box, the tick on `:checked`, a dash on `:indeterminate`, faded on `:disabled` |
| `radio()`    | `<input type="radio">`                  | A ring with a dot of the accent in it, on `:checked`                            |
| `switch()`   | `<input type="checkbox" switch>`        | A rail and a thumb, for engines that draw none (see below)                      |
| `flip()`     | `<input type="checkbox" role="switch">` | A track and a `::before` thumb, the same in every engine; no predicate          |
| `range()`    | `<input type="range">`                  | `accent-color` alone                                                            |
| `progress()` | `<progress>`                            | `accent-color` alone                                                            |

## The switch is a fallback

`accent-color` already tints Safari's own `switch` control, and a CSS-only package cannot ask whether an engine draws
`<input switch>`: there is no `@supports` for an attribute's implementation, and `appearance: none` — the first line
of `switch()` — is exactly what would erase it. So the decision is the host's, asked at run time:

```ts
import { hasNativeSwitch } from "@cssints/forms/runtime";

const native = hasNativeSwitch(); // "switch" in HTMLInputElement.prototype
<input type="checkbox" switch class={css.cn(native ? undefined : f.switch())} />;
```

Where it is `true` the input keeps the platform's switch, coloured by the accent; where it is `false` the class draws
the rail: the thumb of `surface` on the leading side, the track of `line` on the trailing one, and the accent track
when it is on. `:dir(rtl)` mirrors both. The predicate lives on a subpath (`@cssints/forms/runtime`) because an import
with the attribute is build-time and the engine removes it from the client. In SSR the predicate reads `false` on the
server and `true` in a browser with the attribute, so the class the first paint carries and the class the browser wants
differ: render the switch on the client, or accept the mismatch.

## The flip: a switch that asks nothing

`switch()` asks the platform and draws only where the platform draws nothing. `flip()` is the other choice: it always
draws, so the server and the first paint agree and every engine shows the same control, with no predicate to call and no
polyfill to load. The element is still a native checkbox with `role="switch"`; `appearance: none` lets a `::before` thumb
be drawn on the input itself, `justify-content` carries it to the trailing side when checked, and its colour is `ink`
over the accent track.

```tsx
<input type="checkbox" role="switch" class={css.cn(f.flip())} />
```

- **The thumb is placed logically.** `justify-content: flex-end` follows the writing direction, so `dir="rtl"` mirrors
  the flip with no `:dir` block — the rail needs one because a box-shadow offset is physical.
- **There is no drag.** Safari's own switch drags itself and the fallback rail drags through `attachSwitchDrag`; a plain
  checkbox has neither, and the flip does not add one.
- **Forced colours give the platform's checkbox back**, as they do for every other control here: the drawing goes and
  the system's own box stays.

## The rail drag

Where the engine draws no switch, the rail also drags: a press makes the thumb follow the pointer, and a release past
the rail's midpoint turns the switch on (or off). Safari's own switch drags itself, so this is the fallback rail's
gesture, and it is attached only where `hasNativeSwitch()` is `false`:

```ts
import { attachSwitchDrag } from "@cssints/forms/runtime";

<input
  type="checkbox"
  switch
  class={css.cn(f.switch())}
  ref={(input) => attachSwitchDrag(input)}
/>;
```

`attachSwitchDrag(input, { threshold?, onChange? })` returns the detach. It is a thin adapter over a machine
(`@cssints/machine`) that the same subpath exports as `createSwitchDrag()` and `switchDragDefinition`:

| State      | What it is                                     |
| ---------- | ---------------------------------------------- |
| `idle`     | nothing is down                                |
| `pressed`  | a press that has not travelled the threshold   |
| `dragging` | past it: the rail has a split point and a side |

The gesture holds the value it started with (`from`) until the release, so nothing turns while the pointer is down; a
release past the midpoint commits `!from`, one before it commits `from`.

**The click after the release is suppressed, and that is the point.** The browser sends a `click` after every pointer
release, and on a checkbox that click toggles: without a guard, a drag that turned the switch on would be turned back
off by its own gesture — the double toggle. The machine records the release as `suppressed`, and the adapter cancels
that one click with `preventDefault()`, which also puts the platform's own flip back. A press that never travelled
suppresses nothing: that click is the platform's turn, and only the platform's.

A release that fires no click — a synthetic pointer is not captured, and a capture can fail — leaves nothing behind
either: a press anywhere in the page, or a key on the input, settles that suppression before the click it would
otherwise cancel, so the switch is never dead for one click.

Two properties are the rail's and are removed on any end (a release, `pointercancel`, a lost capture):

- `--forms-at` — the thumb's leading edge in px, `(clientX - left) / width * height`, measured from the leading edge so
  `:dir(rtl)` needs no second formula (the class mirrors the offset, because a box-shadow offset is physical).
- `data-forms-side` — `on` past the midpoint, `off` before it: the fill leading up to the split point is the accent or
  the line.

A drag that changed nothing dispatches no `input`/`change`; one that changed the value dispatches both, bubbling, so
`createNativeSwitch`'s `onValueChange` hears exactly one turn. `onChange` in the options is the same value for a host
that does not go through the primitive.

The threshold is 4 px, the one threshold the kit has (`DRAG_PX` in `@cssints/headless`'s canvas mathematics, the
diagram's and the card board's `dragThreshold`). `@cssints/forms` does not import `@cssints/headless` for it: the
number is the contract.

The gesture is a spec as well as code — `@cssints/apg-specs`' `specs/patterns/switch-drag.qnt` with ten scenarios, all
of them replayed against the machine. The DOM is `apps/ui`'s `native-switch` browser test.

## What is the platform's, and what is ours

- **The platform's**: the element, so the form value, the label (a click on it), autofill, Space and the focus ring; the
  range's track and thumb; the progress's bar where the engine has one.
- **Ours**: the tick (an SVG in a custom property, so a host can swap the image: `--forms-tick`), the dash of
  `:indeterminate`, the dot of a radio (a box-shadow of `surface` leaving the accent in the middle), the rail of a
  switch where the engine has none and its drag, the flip's thumb, and the `:disabled` state.
- **Forced colours**: `appearance: auto` comes back, the image and the accent go (a `@media (forced-colors: active)` block),
  so Windows high contrast gets the platform's own controls rather than a drawing of one.

## Limits

- The tick's white is the one colour that does not come from the options: it is an image, and `--forms-tick` replaces it
  (the checkbox reads `background-image: var(--forms-tick)`).
- `range()` and `progress()` set `accent-color` only. The track and the thumb are engine-specific pseudo-elements
  (`::-webkit-slider-runnable-track`, `::-moz-range-track`), and `accent-color` is the answer for a native control; a
  design that needs its own track is a different control (`@cssints/headless`'s slider, a styled set of elements).
- A switch's rail replaces what the engine could draw only where it draws nothing; see above. Its drag is one pointer and
  one button: touch, a long press, momentum and `prefers-reduced-motion` are not modelled, and neither is Safari's own
  switch, which drags itself and is left to the platform.
- The runtime subpath carries the gesture: `@cssints/forms/runtime` is 9.6 kB (3.0 kB gzipped) and imports
  `@cssints/machine` (13 kB, 3.6 kB gzipped), so a host that imports the subpath for `hasNativeSwitch()` alone pays for
  both chunks. A separate entry would split them; the predicate and the adapter share a module because the engine's
  client needs one import and the gesture is the module's second half.
- The engine's layers: a control's rule sits in `_.k`, and its colours are custom properties in `_.a`, so any style of
  the app over the same element wins by layer, not by specificity.
