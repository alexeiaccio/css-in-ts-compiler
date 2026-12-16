# @cssints/middle-truncate

Middle truncation for [cssints](../../README.md): keep both ends of a long name and cut the middle, with CSS only. Long
file names lose their end first, and the end is often what tells them apart (`budget-v3.xlsx`,
`budget-v4-after-venue-call.xlsx`). `middleTruncate()` is a chain member of `cssints/plugin` `scope()`. No JavaScript,
nothing split: copy, find in page and a screen reader get the whole name, and the `…` appears only when the name does
not fit.

```ts
import { cn, p } from "cssints" with { type: "cssints" };
import { middleTruncate } from "@cssints/middle-truncate" with { type: "cssints" };

export const name = middleTruncate();
export const row = cn(middleTruncate().end("12ic"), p(2));
```

The markup has three elements, and `data-name` sits on the outer and on the inner one (Safari 18 reads `attr()` from
the element that uses it):

```tsx
<span class={middleTruncate()} data-name={name}>
  <span>
    <span dir="auto" data-name={name}>
      {name}
    </span>
  </span>
</span>
```

## How it works

Everything is the kernel's one class (`_middle-truncate-core`), printed once in layer `_.k`:

- The outer element is a grid cell (`height: 1lh`, `overflow: clip`, `white-space: pre-wrap`, `line-break: anywhere`) with
  three children in the same area: a hidden copy (`::before`, its height zero, so it takes no room), a hidden copy turned
  on its side (`::after`, `writing-mode: vertical-lr`, so its height is the name's width) and the visible line (`> *`).
- The middle child (`> *`) is a size container named `mt`; its height is the vertical copy's, so `@container mt
  (orientation: portrait)` matches exactly when the name is wider than the row.
- Then the visible text (`> * > *`) becomes a right-to-left paragraph whose `::before` is the whole name, an ellipsis and
  the real text, with `text-indent` set so the visible line shows the start, `…` and the last `--middle-truncate-end`
  (12ch by default). Every cut falls between whole characters, so emoji and decomposed accents are never split, and the
  bidi isolates (`U+2068`/`U+2069`) keep mixed-direction names in order.
- Right-to-left names mirror (`> * > :dir(rtl)` goes back to `direction: ltr`). A row too narrow for the end and a little
  of the start shows only the end, so the extension stays whole.

## Methods

Each once, in any order:

| Method  | Default | What it is                                                                                                                                         |
| ------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `end`   | 12ch    | the width the kept end may take: a length (`"10ic"` for CJK or emoji lists, whose `ch` is narrower)                                                |
| `roomy` | —       | gives glyphs room above and below the clip for a line-height under 1.4 (`padding-block: .25em`, `margin-block: -.25em`, `box-sizing: content-box`) |

The types check each method, and the build checks it again. A method sets its declaration (a custom property for `end`),
so a condition wraps the method: `media("(width <= 40rem)")(middleTruncate().end("8ch"))`. The bare member is only the
kernel's marker, so a condition around `middleTruncate()` itself is a build error: put it outside, or wrap a method.

## Rules

- **Kernel.** One raw kernel in layer `_.k`, once: the class is the whole mechanism (the grid, the two hidden copies,
  the container, the `@container` rules and the `::before` content). `requires` names the features it needs
  (`container-type: size`, `content: attr() / ""`, `lh`, `line-break: anywhere`, `text-orientation: sideways`,
  `writing-mode: vertical-lr`), so a target that lacks one gets the support warning.
- **Conflicts are not derived.** The kernel is raw CSS — the mechanism spans pseudo-elements, children and a container
  query, which `css.*` styles cannot express — so a `cn()` that also sets `display`, `height`, `overflow`,
  `white-space` or `line-break` on the same element is not a build error. Do not put them on the element that carries
  `middleTruncate()`; the class layer is above the kernel layer, so one of them would win and the measurement breaks.
  Colours, padding, font and the box around the row are fine.
- **The row needs a width to shrink in.** As plain text in a grid or flex track, give it `min-width: 0` on its own
  wrapper (or place it in a `minmax(0, 1fr)` column, as the demo does); the kernel already sets it on the element.

## Browsers

Size container queries, `lh`, and alternative text in `content` (`attr(data-name) / ""`): Chrome and Edge 109, Safari
17.4, Firefox 128 and later (the same baseline as the original demo). The support warning comes from the BCD keys in
`requires`, so an older target says which feature it lacks.

## Limits

- **One line, a fixed height.** The root is `height: 1lh`: it needs a line-height (inherited or set on the element), and
  it does not wrap to two lines. A multi-line clamp is another control.
- **The end keeps its width, not its characters.** `--middle-truncate-end` is a length (12ch by default), so the number
  of end characters depends on the font; `end("12ic")` keeps 12 CJK characters, `end("18ch")` more Latin ones.
- **The `…` is drawn, not in the text.** It is part of `::before` in the portrait state, so it does not appear in a
  selection or a copied string (the copied string is the whole name, which is the point).
- Not here: a browser without size container queries (`@supports` fallback), a truncation that keeps a suffix other
  than the name's end (a path or a version split), a vertical row, or a table cell whose layout does not give the name a
  definite width.

```bash
cd packages/middle-truncate && bun run test   # fixtures through the engine (the kernel, the methods, build errors, a build), and the type test via bun run typecheck
```

## Credits

The technique is [uzoway/css-middle-truncate](https://github.com/uzoway/css-middle-truncate) by Uzo Okafor (MIT): the
measuring copy, the size container and the two-line `text-indent` cut are theirs; its CSS is ported into the kernel
here, with the right-to-left and narrow-row add-ons in the core, `--end` as the `end()` method (a scoped custom
property) and the tight-line-height add-on as `roomy()`.
