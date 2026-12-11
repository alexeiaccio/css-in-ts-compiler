---
"cssints": minor
"@cssints/css-grammar": minor
---

Container style queries: `@container style(--name)` and `style(--name: value)`.

A style feature is a custom property, with a value (`style(--theme: dark)`) or alone: `style(--active)` is true
where the computed value differs from the `initial-value` of the registered property (and for any value of an
unregistered one). `not`, `and` and `or` combine them at the container level as with any other query:
`container("style(--big) and style(--round)")`.

A plain declaration — `style(display: grid)` — was accepted until now and is not a style feature in any browser;
it is a build error, as CSS says it must be until style queries can read properties.
