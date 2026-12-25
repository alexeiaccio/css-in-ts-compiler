# @cssints/tui

## 0.55.0

### Patch Changes

- cssints@0.55.0

## 0.54.0

### Patch Changes

- cssints@0.54.0

## 0.53.0

### Patch Changes

- Updated dependencies [f5662ea]
- Updated dependencies [6cce4fe]
  - cssints@0.53.0

## 0.52.0

### Patch Changes

- Updated dependencies [8f52c78]
  - cssints@0.52.0

## 0.51.0

### Patch Changes

- Updated dependencies [46ca215]
- Updated dependencies [4c2843f]
- Updated dependencies [82d3a24]
- Updated dependencies [bedc157]
- Updated dependencies [4c2843f]
  - cssints@0.51.0

## 0.50.0

### Patch Changes

- a147a22: The dependency catalog of December 2026.
  
  - `@cssints/color-names`: `color-name-list` 14.61.0 → 14.86.0, and the ten buckets regenerated from it —
    **32 004** names against 31 939 (65 added, `bloodstained` among them), 32 154 key-sectors.
  - `@cssints/icons`: `@iconify/utils` 3.0.0 → 3.1.8. It now percent-encodes the whole `xmlns` URL in the
    data URI (`http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg`), which decodes to the same SVG; the package's test
    reads the decoded form.
  - `@cssints/css-grammar`: `browserslist` 4.29.6.
  - `@cssints/cssints`: the optional peer `@opencode/client` is `^2.4.5`.
  - `@cssints/tui`: the optional peer `@bomb.sh/tty` is `>=0.12.0`, which now needs an explicit terminal
    profile: without `terminfo` the renderer falls back to the 256-colour baseline. 0.9.13 of `@opentui/core`
    is **not** taken — it moved the palette detection off the JavaScript stdout stream, and that is the one
    place the app's system-theme test reads.
- Updated dependencies [a147a22]
- Updated dependencies [c5bb144]
  - cssints@0.50.0

## 0.49.0

### Patch Changes

- Updated dependencies [430d484]
  - cssints@0.49.0

## 0.48.0

### Patch Changes

- cssints@0.48.0

## 0.47.0

### Patch Changes

- Updated dependencies [301675e]
  - cssints@0.47.0

## 0.46.1

No changes in this release.

## 0.46.0

### Patch Changes

- cssints@0.46.0

## 0.45.1

No changes in this release.

## 0.45.0

### Patch Changes

- cssints@0.45.0

## 0.44.0

### Patch Changes

- cssints@0.44.0

## 0.43.0

### Patch Changes

- cssints@0.43.0

## 0.42.0

### Patch Changes

- Updated dependencies [a4edd40]
  - cssints@0.42.0

## 0.41.2

No changes in this release.

## 0.41.1

No changes in this release.

## 0.41.0

### Patch Changes

- cssints@0.41.0

## 0.40.0

### Patch Changes

- cssints@0.40.0

## 0.39.0

### Patch Changes

- Updated dependencies [5a4251f]
  - cssints@0.39.0

## 0.38.0

### Patch Changes

- cssints@0.38.0

## 0.37.0

### Patch Changes

- Updated dependencies [c1ea19e]
  - cssints@0.37.0

## 0.36.0

### Patch Changes

- cssints@0.36.0

## 0.35.1

No changes in this release.

## 0.35.0

### Patch Changes

- cssints@0.35.0

## 0.34.0

### Patch Changes

- cssints@0.34.0

## 0.33.0

### Patch Changes

- cssints@0.33.0

## 0.32.0

### Patch Changes

- Updated dependencies [57b644c]
  - cssints@0.32.0

## 0.31.0

### Patch Changes

- cssints@0.31.0

## 0.30.1

No changes in this release.

## 0.30.0

### Patch Changes

- cssints@0.30.0

## 0.29.0

### Patch Changes

- cssints@0.29.0

## 0.28.0

### Patch Changes

- cssints@0.28.0

## 0.27.0

### Patch Changes

- cssints@0.27.0

## 0.26.0

### Patch Changes

- cssints@0.26.0

## 0.25.0

### Patch Changes

- cssints@0.25.0

## 0.24.0

### Patch Changes

- Updated dependencies [2bcbb9e]
  - cssints@0.24.0

## 0.23.0

### Patch Changes

- cssints@0.23.0

## 0.22.0

### Patch Changes

- Updated dependencies [988df79]
  - cssints@0.22.0

## 0.21.0

### Patch Changes

- Updated dependencies [e69636e]
  - cssints@0.21.0

## 0.20.0

### Patch Changes

- cssints@0.20.0

## 0.19.0

### Patch Changes

- cssints@0.19.0

## 0.18.0

### Patch Changes

- cssints@0.18.0

## 0.17.0

### Patch Changes

- cssints@0.17.0

## 0.16.0

### Patch Changes

- cssints@0.16.0

## 0.15.0

### Patch Changes

- cssints@0.15.0

## 0.14.0

### Patch Changes

- cssints@0.14.0

## 0.13.1

No changes in this release.

## 0.13.0

### Patch Changes

- cssints@0.13.0

## 0.12.1

No changes in this release.

## 0.12.0

### Patch Changes

- Updated dependencies [a694911]
- Updated dependencies [ee3e52b]
  - cssints@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [02a4ef7]
  - cssints@0.11.0

## 0.10.0

### Patch Changes

- cssints@0.10.0

## 0.9.0

### Patch Changes

- cssints@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [60502ee]
  - cssints@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [135e011]
- Updated dependencies [561fc47]
- Updated dependencies [a269a19]
- Updated dependencies [91616c0]
  - cssints@0.7.0

## 0.6.1

No changes in this release.

## 0.6.0

### Patch Changes

- cssints@0.6.0

## 0.5.2

No changes in this release.

## 0.5.1

No changes in this release.

## 0.5.0

### Patch Changes

- 3da3e9c: Deprecated in favour of the `terminal/` target of [cssints-native](https://github.com/alexeiaccio/cssints-native): `cssints/clay` styles laid out by Clay and drawn into character cells on termbox2, with the focus layer in C. The package keeps working; importing it warns once, and the README says what carries over (`packages/tui/README.md`).
- Updated dependencies [c23f8ea]
  - cssints@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [6687dc2]
- Updated dependencies [3d97232]
  - cssints@0.4.0

## 0.3.1

No changes in this release.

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

## 0.2.0

### Patch Changes

- Updated dependencies [94d1f4f]
- Updated dependencies
  - cssints@0.2.0
