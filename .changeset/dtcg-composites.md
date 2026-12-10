---
"cssints": minor
"@cssints/css-grammar": minor
---

DTCG composite token types: `gradient`, `fontFamily`, `border` and `transition`.

- `gradient` is an image: `[{ color, position }]` becomes `linear-gradient(<color> <position>%, …)` and the token is a
  `<image>` (`css.backgroundImage(t.gradient.fade)`), `@property` syntax `<image>` as any image token.
- `fontFamily` is a family list: `["Inter", "Helvetica Neue", "sans-serif"]` becomes `Inter, "Helvetica Neue", sans-serif`
  (a name that is no identifier, or a CSS-wide keyword, is quoted). Ungrouped or a single string, it passes as written.
- `border` is `{ width, style, color }`, and `transition` is `{ duration, delay, timingFunction }`; each becomes the CSS
  shorthand value (`1px solid #111`, `200ms cubic-bezier(0, 0, 0.3, 1) 0ms`).
- These three have no `@property` syntax of their own, so their rules are `syntax:"*"` and their typed value is `⟨*⟩`:
  the types let such a token stand anywhere a value does, and the build checks the value it writes against the type's
  grammar (`1px solid red` in `css.color()`, say, is a build error). `css.token.fontFamily/border/transition()` are the
  same types for an initial value.
- `strokeStyle` and `typography` stay an error: a dash array with a line cap is no single CSS value, and a typography
  token is its parts.
