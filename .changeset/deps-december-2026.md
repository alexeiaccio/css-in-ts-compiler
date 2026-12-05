---
"@cssints/icons": patch
"@cssints/color-names": minor
"@cssints/css-grammar": patch
"@cssints/cssints": patch
"@cssints/tui": patch
---

The dependency catalog of December 2026.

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
