# @cssints/reveal

## 0.55.0

### Patch Changes

- cssints@0.55.0
  - @cssints/motion@0.55.0

## 0.54.0

### Patch Changes

- cssints@0.54.0
  - @cssints/motion@0.54.0

## 0.53.0

### Patch Changes

- Updated dependencies [f5662ea]
- Updated dependencies [6cce4fe]
  - cssints@0.53.0
  - @cssints/motion@0.53.0

## 0.52.0

### Patch Changes

- Updated dependencies [8f52c78]
  - cssints@0.52.0
  - @cssints/motion@0.52.0

## 0.51.0

### Patch Changes

- Updated dependencies [46ca215]
- Updated dependencies [4c2843f]
- Updated dependencies [82d3a24]
- Updated dependencies [bedc157]
- Updated dependencies [4c2843f]
  - cssints@0.51.0
  - @cssints/motion@0.51.0

## 0.50.0

### Patch Changes

- Updated dependencies [a147a22]
- Updated dependencies [c5bb144]
  - cssints@0.50.0
  - @cssints/motion@0.50.0

## 0.49.0

### Minor Changes

- 4e4ca21: `sibling-index()` and `sibling-count()` (css-values-5) are math functions now — integers, no arguments — so
  `calc((sibling-index() - 1) * 60ms)` is a `<time>` like any other. `reveal()` and `appear()` gain `cascade(<time>):` a
  stagger over a list's siblings with no script.

### Patch Changes

- af3045e: `reveal()` and `appear()`: the fallback's held first frame is not a trap — print drops the animation, and focus inside
  the element runs it.
- Updated dependencies [430d484]
  - cssints@0.49.0
  - @cssints/motion@0.49.0

## 0.48.0

### Patch Changes

- cssints@0.48.0
  - @cssints/motion@0.48.0

## 0.47.0

### Patch Changes

- Updated dependencies [301675e]
  - cssints@0.47.0
  - @cssints/motion@0.47.0

## 0.46.1

### Patch Changes

- @cssints/motion@0.46.1

## 0.46.0

### Patch Changes

- cssints@0.46.0
  - @cssints/motion@0.46.0

## 0.45.1

### Patch Changes

- @cssints/motion@0.45.1

## 0.45.0

### Patch Changes

- cssints@0.45.0
  - @cssints/motion@0.45.0

## 0.44.0

### Patch Changes

- cssints@0.44.0
  - @cssints/motion@0.44.0

## 0.43.0

### Patch Changes

- cssints@0.43.0
  - @cssints/motion@0.43.0

## 0.42.0

### Patch Changes

- Updated dependencies [a4edd40]
  - cssints@0.42.0
  - @cssints/motion@0.42.0

## 0.41.2

### Patch Changes

- @cssints/motion@0.41.2

## 0.41.1

### Patch Changes

- @cssints/motion@0.41.1

## 0.41.0

### Patch Changes

- cssints@0.41.0
  - @cssints/motion@0.41.0

## 0.40.0

### Patch Changes

- cssints@0.40.0
  - @cssints/motion@0.40.0

## 0.39.0

### Minor Changes

- b0f04b5: `pointer()` in `@cssints/reveal`: the element's own `scale`, scrubbed by the pointer's position across (or down) it —
  `axis("x" | "y")`. No engine ships `pointer-timeline` (a draft with no BCD key), so the runtime is the feature and it is
  delivered to every target; it measures the layout box, so the scrub survives its own shrink.

### Patch Changes

- Updated dependencies [5a4251f]
  - cssints@0.39.0
  - @cssints/motion@0.39.0

## 0.38.0

### Patch Changes

- cssints@0.38.0
  - @cssints/motion@0.38.0

## 0.37.0

### Minor Changes

- 21a9816: `progress()` in `@cssints/reveal`: a bar whose fill is the scroll's position — the element's own `scale`, scrubbed by
  `animation-timeline: scroll()` over `animation-range`, with `.axis("x" | "y")`, `.timeline(...)` and `.range(...)`. No
  CSS fallback for a scrub, so a browser without scroll-driven animations draws no bar.

  `createScrollProgress` in `@cssints/headless`: the container's scroll as 0..1 with `progressbar` props (`aria-valuenow`),
  one passive `scroll` listener and one `ResizeObserver`; 1 when there is nothing to scroll. It is the JS half of
  `progress()` — one element takes both, since a running animation beats an inline style.

### Patch Changes

- Updated dependencies [c1ea19e]
  - cssints@0.37.0
  - @cssints/motion@0.37.0

## 0.36.0

### Patch Changes

- cssints@0.36.0
  - @cssints/motion@0.36.0

## 0.35.1

### Patch Changes

- @cssints/motion@0.35.1

## 0.35.0

### Patch Changes

- cssints@0.35.0
  - @cssints/motion@0.35.0

## 0.34.0

### Patch Changes

- cssints@0.34.0
  - @cssints/motion@0.34.0

## 0.33.0

### Patch Changes

- cssints@0.33.0
  - @cssints/motion@0.33.0

## 0.32.0

### Patch Changes

- Updated dependencies [57b644c]
  - cssints@0.32.0
  - @cssints/motion@0.32.0

## 0.31.0

### Patch Changes

- cssints@0.31.0
  - @cssints/motion@0.31.0

## 0.30.1

### Patch Changes

- @cssints/motion@0.30.1

## 0.30.0

### Patch Changes

- cssints@0.30.0
  - @cssints/motion@0.30.0

## 0.29.0

### Patch Changes

- cssints@0.29.0
  - @cssints/motion@0.29.0

## 0.28.0

### Patch Changes

- cssints@0.28.0
  - @cssints/motion@0.28.0

## 0.27.0

### Patch Changes

- cssints@0.27.0
  - @cssints/motion@0.27.0

## 0.26.0

### Patch Changes

- cssints@0.26.0
  - @cssints/motion@0.26.0

## 0.25.0

### Patch Changes

- cssints@0.25.0
  - @cssints/motion@0.25.0

## 0.24.0

### Patch Changes

- Updated dependencies [2bcbb9e]
  - cssints@0.24.0
  - @cssints/motion@0.24.0

## 0.23.0

### Patch Changes

- cssints@0.23.0
  - @cssints/motion@0.23.0

## 0.22.0

### Patch Changes

- Updated dependencies [988df79]
  - cssints@0.22.0
  - @cssints/motion@0.22.0

## 0.21.0

### Patch Changes

- Updated dependencies [e69636e]
  - cssints@0.21.0
  - @cssints/motion@0.21.0

## 0.20.0

### Patch Changes

- cssints@0.20.0
  - @cssints/motion@0.20.0

## 0.19.0

### Patch Changes

- cssints@0.19.0
  - @cssints/motion@0.19.0

## 0.18.0

### Patch Changes

- cssints@0.18.0
  - @cssints/motion@0.18.0

## 0.17.0

### Patch Changes

- cssints@0.17.0
  - @cssints/motion@0.17.0

## 0.16.0

### Patch Changes

- cssints@0.16.0
  - @cssints/motion@0.16.0

## 0.15.0

### Patch Changes

- cssints@0.15.0
  - @cssints/motion@0.15.0

## 0.14.0

### Patch Changes

- cssints@0.14.0
  - @cssints/motion@0.14.0

## 0.13.1

### Patch Changes

- @cssints/motion@0.13.1

## 0.13.0

### Patch Changes

- cssints@0.13.0
  - @cssints/motion@0.13.0

## 0.12.1

### Patch Changes

- @cssints/motion@0.12.1

## 0.12.0

### Minor Changes

- dd14bc0: appear(): the same entrance presets as reveal(), but scroll-triggered (timeline-trigger + animation-trigger) with their own duration and easing, an inOut() method, and the same IntersectionObserver fallback

### Patch Changes

- Updated dependencies [a694911]
- Updated dependencies [ee3e52b]
  - cssints@0.12.0
  - @cssints/motion@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [02a4ef7]
  - cssints@0.11.0
  - @cssints/motion@0.11.0

## 0.10.0

### Patch Changes

- cssints@0.10.0
  - @cssints/motion@0.10.0

## 0.9.0

### Patch Changes

- cssints@0.9.0
  - @cssints/motion@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [60502ee]
  - cssints@0.8.0
  - @cssints/motion@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [135e011]
- Updated dependencies [561fc47]
- Updated dependencies [a269a19]
- Updated dependencies [91616c0]
  - cssints@0.7.0
  - @cssints/motion@0.7.0

## 0.6.1

### Patch Changes

- @cssints/motion@0.6.1

## 0.6.0

### Patch Changes

- cssints@0.6.0
  - @cssints/motion@0.6.0

## 0.5.2

### Patch Changes

- @cssints/motion@0.5.2

## 0.5.1

### Patch Changes

- @cssints/motion@0.5.1

## 0.5.0

### Patch Changes

- Updated dependencies [c23f8ea]
  - cssints@0.5.0
  - @cssints/motion@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [6687dc2]
- Updated dependencies [3d97232]
  - cssints@0.4.0
  - @cssints/motion@0.4.0

## 0.3.1

### Patch Changes

- @cssints/motion@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [50227e4]
- Updated dependencies [7fd459b]
- Updated dependencies [e859042]
- Updated dependencies [79cbfd2]
- Updated dependencies [10789c5]
- Updated dependencies [6c1e8a3]
- Updated dependencies [987a382]
  - cssints@0.3.0
  - @cssints/motion@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [94d1f4f]
- Updated dependencies
  - cssints@0.2.0
  - @cssints/motion@0.2.0
