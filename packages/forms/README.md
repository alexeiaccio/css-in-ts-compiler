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

| Member       | Element                          | What it draws                                                                   |
| ------------ | -------------------------------- | ------------------------------------------------------------------------------- |
| `checkbox()` | `<input type="checkbox">`        | A box, the tick on `:checked`, a dash on `:indeterminate`, faded on `:disabled` |
| `radio()`    | `<input type="radio">`           | A ring with a dot of the accent in it, on `:checked`                            |
| `switch()`   | `<input type="checkbox" switch>` | A rail and a thumb, for engines that draw none (see below)                      |
| `range()`    | `<input type="range">`           | `accent-color` alone                                                            |
| `progress()` | `<progress>`                     | `accent-color` alone                                                            |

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

## What is the platform's, and what is ours

- **The platform's**: the element, so the form value, the label (a click on it), autofill, Space and the focus ring; the
  range's track and thumb; the progress's bar where the engine has one.
- **Ours**: the tick (an SVG in a custom property, so a host can swap the image: `--forms-tick`), the dash of
  `:indeterminate`, the dot of a radio (a box-shadow of `surface` leaving the accent in the middle), the rail of a
  switch where the engine has none, and the `:disabled` state.
- **Forced colours**: `appearance: auto` comes back, the image and the accent go (a `@media (forced-colors: active)` block),
  so Windows high contrast gets the platform's own controls rather than a drawing of one.

## Limits

- The tick's white is the one colour that does not come from the options: it is an image, and `--forms-tick` replaces it
  (the checkbox reads `background-image: var(--forms-tick)`).
- `range()` and `progress()` set `accent-color` only. The track and the thumb are engine-specific pseudo-elements
  (`::-webkit-slider-runnable-track`, `::-moz-range-track`), and `accent-color` is the answer for a native control; a
  design that needs its own track is a different control (`@cssints/headless`'s slider, a styled set of elements).
- A switch's rail replaces what the engine could draw only where it draws nothing; see above. It has no drag: the thumb
  follows a click, not a pointer (the removed `input-switch-polyfill` could be dragged).
- The engine's layers: a control's rule sits in `_.k`, and its colours are custom properties in `_.a`, so any style of
  the app over the same element wins by layer, not by specificity.
