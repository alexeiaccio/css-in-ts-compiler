---
cssints: minor
---

`starting(styles)` is `@starting-style`: the at-rule a browser reads once, before an element's first style, so an entry
transition has a state to come from. It takes no query, so it is a wrapper like `hover` rather than a member like
`media()`: `starting(opacity(0))` prints `@starting-style{._x{opacity:0}}`, it nests with the query conditions and the
states, it counts as one condition (layer `_.b`), and `createGlobalTheme` does not take it, since a theme is not an entry
state. A browser that does not know the at-rule ignores it and the element starts at its final style, so a component
needs no fallback for it.

The devtools' sheet reader already parsed `@starting-style`; the engine could not print it, so a tooltip's entry scale had
to be hand-written. `starting()` makes it a member, and the type test holds it out of `QueryWrap`.
