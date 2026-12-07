---
"cssints": minor
"@cssints/css-grammar": minor
---

`@function` custom functions, and `--name(...)` calls as values of any property.

- `customFn({ params: { "--x": "<length>" }, returns: "<length>", result: "calc(var(--x) * 2)" })` writes the
  `@function` rule as a kernel of the modules that call it (`_.k`, `requires: css.at-rules.function`), and the call
  `double("1rem")` is a value of any property. The name is a hash of the rule, so identical specs are one rule; the
  `<syntax>`es, `result` against `returns`, and the arguments in order and count are checked.
- A `--name(...)` call is an arbitrary substitution function in css-mixins-1, so it joins `var()`, `env()`, `if()`
  and typed `attr()` in the grammar: accepted wherever a value goes, checked by shape at the call site and by
  `customFn()` where the rule is defined.
