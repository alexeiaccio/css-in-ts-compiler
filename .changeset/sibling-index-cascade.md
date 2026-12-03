---
"@cssints/css-grammar": minor
"@cssints/reveal": minor
---

`sibling-index()` and `sibling-count()` (css-values-5) are math functions now — integers, no arguments — so
`calc((sibling-index() - 1) * 60ms)` is a `<time>` like any other. `reveal()` and `appear()` gain `cascade(<time>):` a
stagger over a list's siblings with no script.
