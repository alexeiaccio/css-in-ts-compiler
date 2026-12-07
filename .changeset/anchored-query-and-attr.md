---
"cssints": minor
"@cssints/css-grammar": minor
---

`@container anchored(fallback: …)` and `container-type: anchored` (CSS Anchor Positioning 2), and typed `attr()`
as a value of any property.

- `css.container("anchored(fallback: flip-block)")` asks which `position-try-fallbacks` option the browser
  applied, and `css.containerType("anchored")` makes the container it queries. The grammar comes from
  `@webref/css` (the query) and the spec (the keyword); BCD warns `container-type: anchored` on a target that
  lacks it (Chrome/Edge 143).
- `attr(data-w type(<length>), 10px)` is accepted in any property, beside `var()`, `env()` and `if()`: the call
  and its `type()` are checked, the place it stands in is not — the browser drops a value of the wrong type at
  computed-value time rather than at parse time. `attr()` inside `content` is unchanged.
