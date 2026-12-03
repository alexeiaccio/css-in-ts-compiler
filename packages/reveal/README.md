# @cssints/reveal

Entrance animations for [cssints](../../README.md), on [@cssints/motion](../motion/README.md)'s presets, plus a
scroll-progress bar, as three chain members of `cssints/plugin` `scope()`:

- **`reveal()`** is scroll-_driven_: an element runs the entrance as it scrolls into view, on `animation-timeline: view()`
  and `animation-range`, so the scroll scrubs it. In the spirit of
  [the supersonic plugin](https://github.com/the-illarionov/the-supersonic-plugin-for-scroll-based-animation) and
  [lax.js](https://github.com/alexfoxy/lax.js), with the browser doing the work.
- **`appear()`** is scroll-_triggered_: the scroll only decides _when_ a normal, time-based animation plays, on
  `timeline-trigger` + `animation-trigger`. It keeps its own duration and easing, so a slow scroll cannot stretch the
  entrance. The case is [utilitybend's article on CSS animation triggers](https://utilitybend.com/blog/scroll-triggered-animation-as-the-missing-piece-for-scrollytelling-on-the-web).
- **`progress()`** is the bar the two live under: the element's own `scale`, scrubbed by `animation-timeline: scroll()`
  over `animation-range`, so the scroll's position is the fill. It sets no size and no colour — a host makes it a 3 px
  line wherever it wants one.
- **`pointer()`** is the same scale with the _pointer_ as the timeline: the element grows as the pointer crosses it. No
  engine ships `pointer-timeline` yet (it is a draft with no BCD key), so the script is the feature, not a fallback.

Where a target lacks the feature a member runs on, a 0.4 kB script plays the same animation once when the element enters.

```ts
import { cn, hover } from "cssints" with { type: "cssints" };
import { blockSize, background } from "cssints" with { type: "cssints" };
import { appear, pointer, progress, reveal } from "@cssints/reveal" with { type: "cssints" };

// scroll-driven: the scroll scrubs it
export const fade = reveal();
export const card = reveal()
  .preset("slide-in-up")
  .range("entry 0% entry 100%")
  .duration("500ms")
  .easing("linear");
export const tile = cn(reveal().preset("blur-in"), hover(reveal().duration("1s")));

// scroll-triggered: it plays once on entry, with its own time
export const lede = appear().preset("slide-in-up").duration("600ms").easing("linear");
export const band = appear().preset("fade-in").inOut();

// a reading bar in a pane: the pane is the nearest scrollport, the bar grows from its left edge
export const bar = cn(
  progress().timeline("scroll(nearest)"),
  blockSize("3px"),
  background("tomato"),
);
export const side = progress().axis("y").range("entry 0% cover 100%"); // a section's own progress, from the top
```

The CSS of `reveal()` (`fade` and `card` above):

```css
@layer _.k {
  @keyframes kf-7f473efd {
    from {
      opacity: var(--motion-o);
      translate: var(--motion-x) var(--motion-y);
      scale: var(--motion-s);
      filter: blur(var(--motion-b));
    }
  }
  @keyframes kf-4f766ef7 {
    from {
      opacity: var(--motion-o);
    }
  }
  ._reveal-core {
    animation: var(--reveal-k) var(--reveal-d) var(--reveal-e) both;
    animation-range: var(--reveal-g);
    --reveal-k: kf-7f473efd;
    --reveal-rk: kf-4f766ef7;
    --reveal-d: 300ms;
    --reveal-e: ease-out;
    --reveal-g: entry 0% cover 40%;
    --motion-o: 0;
    --motion-x: 0;
    --motion-y: 0;
    --motion-s: 1;
    --motion-b: 0;
    animation-timeline: view();
  }
  @media (prefers-reduced-motion: reduce) {
    ._reveal-core {
      animation-name: var(--reveal-rk);
    }
  }
  /* only when a target lacks scroll-driven animations */
  @supports not (animation-timeline: view()) {
    [data-reveal] ._reveal-core:not([data-reveal-in]) {
      animation-play-state: paused;
    }
  }
}
@layer _.a {
  ._1a9p5a9 {
    --motion-y: 25%;
  }
  ._yorqor {
    --reveal-g: entry 0% entry 100%;
  }
  ._k4abtq {
    --reveal-d: 500ms;
  }
  /* ... */
}
```

The CSS of `appear()` (`lede` and `band` above):

```css
@layer _.k {
  /* motion's keyframes, the two rules reveal() names too (one pair for the page) */
  ._reveal-enter {
    animation: var(--reveal-enter-k) var(--reveal-enter-d) var(--reveal-enter-e) both;
    timeline-trigger: --reveal-t view() var(--reveal-enter-g);
    --reveal-enter-k: kf-7f473efd;
    --reveal-enter-rk: kf-4f766ef7;
    --reveal-enter-d: 300ms;
    --reveal-enter-e: ease-out;
    --reveal-enter-g: entry 100% exit 0%;
    --reveal-enter: play-once;
    --reveal-leave: none;
    --motion-o: 0;
    --motion-x: 0;
    --motion-y: 0;
    --motion-s: 1;
    --motion-b: 0;
    animation-trigger: --reveal-t var(--reveal-enter) var(--reveal-leave);
    trigger-scope: --reveal-t;
  }
  @media (prefers-reduced-motion: reduce) {
    ._reveal-enter {
      animation-name: var(--reveal-enter-rk);
    }
  }
  /* only when a target lacks animation triggers */
  @supports not (animation-trigger: none) {
    [data-reveal] ._reveal-enter:not([data-reveal-in]) {
      animation-play-state: paused;
    }
  }
}
@layer _.a {
  ._5mnsmm {
    --reveal-enter: play-forwards;
  }
  ._67iv7r {
    --reveal-leave: play-backwards;
  }
  ._1a9p5a9 {
    --motion-y: 25%;
  }
  ._knj5bv {
    --motion-o: 0;
  }
  ._oflqj4 {
    --reveal-enter-e: linear;
  }
  ._rsl9nu {
    --reveal-enter-d: 600ms;
  }
}
```

## Rules

- **Methods**, each once, in any order, all optional: `preset(name)` (`fade-in`), `range(<'animation-range'>)`
  (`entry 0% cover 40%` for `reveal()`, `entry 100% exit 0%` for `appear()`), `duration(<time [0s,∞]>)` (300ms),
  `easing(<easing-function>)` (`ease-out`) and `cascade(<time [0s,∞]>)` (none). Each is one class that sets a custom
  property, so a method works under a condition.
- **`cascade()`.** A stagger over a list's siblings with no script: each element's `animation-delay` is its
  `sibling-index() - 1` times the time, so the first starts at once and each later one follows. It needs css-values-5's
  sibling functions (Baseline 2026: Chrome 138, Firefox 154, Safari 26.2); an older engine drops the declaration and the
  entrance plays unstagged, which is the same animation without the order.
- **`reveal()`.** Where the timeline is native, the range decides when the animation runs and the scroll drives it (back
  and forth); the duration and the easing shape the fallback's one play (the easing applies to the scrubbed progress too).
- **`appear()`.** The range is the _activation_ range of the trigger: the element is fully in at `entry 100%`, so the
  animation plays there and not while it is entering. The animation then runs over `duration()` with `easing()`, whatever
  the scroll does. The default actions are `play-once none`: it plays once and stays, which is what an entrance wants —
  and exactly what the fallback does. `inOut()` sets `play-forwards play-backwards`, so it plays back out when the
  element leaves (where the triggers are native).
- **Presets** are motion's entrance presets: `fade-in`, `slide-in-up`, `slide-in-down`, `slide-in-left`,
  `slide-in-right`, `scale-in`, `blur-in`. The `-out` ones are not: the fallback can only play when an element enters.
- **Reuse of motion.** Both members name motion's `motionKeyframes.in` and `motionKeyframes.reducedIn`, so that rule is
  motion's kernel, printed once however many styles use it, and a preset sets the values those keyframes read from
  motion's `presets` table under motion's names (`motionVars`). Only each member's own properties are its own names:
  `appear()`'s are `--reveal-enter-*`, because `reveal()`'s kernel declares the scope's short names (`--reveal-k` and
  the rest) and two kernels of one scope may not share one of them. A scope may reuse a name another scope owns — that
  is how both of them set `--motion-*` — so `motion()`, `reveal()` and `appear()` can sit on one page.
- **`trigger-scope` is required.** The trigger name is the kernel's (`--reveal-t`) and every element of the class shares
  it; without `trigger-scope: --reveal-t`, the last element in the document would drive every card. With it, two boxes
  of the same class trigger independently (checked in Chrome 156). Two different styles on one page do not collide
  either: each kernel has its own name.
- **Reduced motion.** Under `prefers-reduced-motion: reduce` each kernel runs the opacity-only keyframes (motion's rule):
  a slide, scale or blur becomes a fade over the same range or trigger.
- **One kernel, written as styles.** The `animation` shorthand resets `animation-timeline` and `animation-trigger`; a
  kernel prints a shorthand before its longhands, so the declarations beside it win.
- **Conflicts.** `reveal()` and `appear()` set the animation: a `cn()` that holds one and an `animation*` property is a
  build error, derived from the kernel:
  `cssints: reveal: kernel enter sets animation, timeline-trigger, animation-trigger, trigger-scope, animation-name (this style also sets animation-duration)`.
- **Errors** are the grammar's, in the types and at build time: `reveal.preset: unexpected "fade-out" in "fade-out",
expected fade-in | ...`, `appear.range: unexpected "sideways" in "entry 0% sideways"`.

## `progress()`

```ts
progress()
  .axis("x" | "y")
  .timeline("<animation-timeline>")
  .range("<animation-range>");
```

- **What it sets.** `animation` (the shorthand first, since it resets the timeline), `animation-timeline`,
  `animation-range` and `transform-origin`; the keyframes scale the element from nothing to its full size along the
  axis. `axis("x")` (the default) grows from the left edge with `scale: 0 1` → `1 1`; `axis("y")` from the top edge with
  `1 0` → `1 1`. The defaults are `timeline("scroll(root)")` and `range("normal")`.
- **One element, two halves.** Where a browser has scroll-driven animations the animation scrubs the fill. Where it has
  not, nothing is drawn — there is no honest CSS fallback for a scrub (playing it once on entry, the fallback `reveal()`
  uses, would be a bar that lies). [@cssints/headless](../headless/README.md)'s `createScrollProgress` is the JS half:
  it keeps the `progressbar` value right and gives the same element an inline `scale`. A running animation beats an
  inline style, so one element can carry both without drawing twice.
- **Conflicts.** It sets the animation and the origin, so an `animation*` or `transform-origin` property in the same
  `cn()` is a build error: `cssints: reveal: kernel bar sets animation, animation-timeline, animation-range,
transform-origin (this style also sets animation-name)`.
- **No `prefers-reduced-motion` branch.** The bar follows the reader's own scrolling: it never moves on its own, so
  there is no motion to reduce.

## `pointer()`

```ts
pointer().axis("x" | "y");
```

- **What it sets.** `transform-origin` only — `0 50%` across (the default) or `50% 0` down — plus the class the script
  finds. Size and colour the element like any other, and it grows from that edge as the pointer crosses its box.
- **The script is the feature.** `pointer-timeline: <name> <axis>` and `animation-timeline: <name>` are a draft nobody
  implements (pointer-animations-1 has no BCD key at all), so this member ships `polyfills: []` — the engine's "every
  target gets the script" — and `runtime.ts` writes the fraction to the element's own `scale` on `pointermove`. The native
  timeline takes the marker's place the day an engine has it.
- **The layout box is what the pointer crosses.** Scaling shrinks the painted element, so the script measures against
  `offsetWidth`/`offsetHeight` (layout, untouched by the transform) from the fixed edge the origin sits on: a pointer past the
  painted edge is still on its way across the element, and the element that was last scrubbed keeps receiving the moves its
  own scale would otherwise steal. Leaving the element holds the last value — there is no position to read outside it.
- **Conflicts.** It sets `transform-origin`, so that in the same `cn()` is a build error (`cssints: reveal: kernel pt sets
transform-origin (this style also sets transform-origin)`).
- **No `prefers-reduced-motion` branch.** The element never moves on its own: it follows the pointer, and a reader who does
  not move it does not see it move.

## Browsers

- **Native.** `progress()`: `animation-timeline: scroll()` and `animation-range`, Chrome 115 and Safari 26 (Firefox has
  them behind a flag); no fallback, so the bar is not drawn there. `pointer()`: no engine has `pointer-timeline`; every
  target runs the script. `reveal()`: Chrome 115, Safari 26 (scroll-driven animations, `css.properties.animation-timeline` and
  `animation-range`); Firefox has them behind a flag only. `appear()`: Chrome 146, Edge 146, Opera 130
  (`css.properties.animation-trigger`, `timeline-trigger` and `trigger-scope`); Firefox and Safari have no animation
  triggers today. CSS animation triggers are a candidate for Interop 2027.
- **The fallback.** When a browserslist target lacks the feature a member runs on, the build adds that member's
  `@supports not` rule above to the sheet (it stays out of the sheet for targets that all have it), and the kernel's
  declarations give no support warning: the runtime polyfills them. The script, `@cssints/reveal/runtime`, comes with
  it: each runtime entry names it (`script`), so a module that uses `reveal()` imports it through
  `virtual:cssints/runtime/reveal.io` and one that uses `appear()` through `virtual:cssints/runtime/reveal.io-appear`;
  each is empty when every target has its feature. Nothing to import by hand.
- **One script, two gates.** In the browser the script does nothing where both features work. It gates on
  `CSS.supports("animation-timeline:view()")` for `reveal()` and `CSS.supports("animation-trigger:none")` for
  `appear()`: it marks `<html data-reveal>` (the rule then holds each fallback animation at its first frame) and an
  `IntersectionObserver` gives an element `data-reveal-in` when it enters the viewport, which plays the keyframes once,
  over `duration()`. A `MutationObserver` picks up elements added later. 605 bytes minified, 369 gzip; no imports.
- **The fallback equals `appear()`'s default.** Playing once on entry is exactly `play-once none`, so on Firefox and
  Safari `appear()` needs no extra behaviour; it cannot play back out (`inOut()`), follow the range, or react to the
  scroll.
- **Paper and the keyboard.** The held first frame is not a trap. `@media print` drops the animation, because the reader
  of a printed page cannot scroll and an entrance below the fold would print as an empty block; `:focus-within` runs it,
  because a keyboard user tabbing into a held element would otherwise land in a box at opacity 0. Both live in the same
  `@supports not` block, so a target that has the feature carries neither.
- **Why not a polyfill.** [flackr's scroll-timeline polyfill](https://github.com/flackr/scroll-timeline) scrubs the
  animation as the native timeline does, but it is about 61 kB minified (17 kB gzip), rewrites stylesheets and runs on
  every scroll. An entrance is a one-shot: playing it once on entry is what most sites want, costs 1/50 of the bytes and
  nothing per scroll. The price is that the fallback is not scrubbed and ignores `range()`.
- Without the script, a target that lacks the feature plays the animation on load, as `motion()` would: nothing stays
  hidden.
- Tested in Chrome 156 (native triggers and the fallback forced), Firefox 157 (the fallback) and WebKit 27.2 (the
  reveal timeline native, the fallback for `appear()`): `bun run test:browsers`.

## Limits

- With targets that mix both (the default browserslist), the script ships to every browser and only probes where the
  feature is native.
- The fallback does not follow the range, the scroll direction or an element that leaves the viewport: it plays once. An
  element that gets the class after it is in the document (not added with it) is not seen.
- Until the script runs, an animation below the fold may start playing; it is paused where it is and resumes on entry.
  The script runs with the first module that uses `reveal()` or `appear()`.
- None of `motion()`, `reveal()` and `appear()` may be put on one element: each sets the `animation`, which two
  kernels of one style refuse (`kernels ... both set animation`). On a page they share motion's keyframes and custom
  properties.
- The trigger is on the animated element itself. A tall section that triggers its children is written by hand:
  `css.timelineTrigger()` and `css.animationTrigger()` on the section, and `css.animationTrigger()` on the child. A
  separate trigger element and a `.from("--name")` method are deferred.
- Entrance presets only, one per element; for an exit on scroll write the animation with `animationTimeline("view()")`
  and `animationRange("exit ...")` yourself.

```bash
cd packages/reveal && bun run test            # fixtures through the engine (output by targets, runtime modules, conflicts, errors)
cd packages/reveal && bun run test:browsers   # Chrome, Firefox and WebKit through playwright-core
```

## Credits

In the spirit of [the supersonic plugin](https://github.com/the-illarionov/the-supersonic-plugin-for-scroll-based-animation)
(MIT, Alex Illarionov) and [lax.js](https://github.com/alexfoxy/lax.js) (MIT, Alex Fox). The presets are
[@cssints/motion](../motion/README.md)'s. No code is copied.
