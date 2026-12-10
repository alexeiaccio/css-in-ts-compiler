---
"cssints": minor
---

Custom properties that are no tokens: `css.var("--name", fallback?)`, and `createTokens(tokens, { atProperty: false })`.

- `css.var("--name")` is a value of any type — no token, no `@property` rule — and its fallback is not checked, so it
  fits every property. `css.var(token, fallback?)` is unchanged: the token's type, the fallback checked against it. A
  token or a `--name` that is not a dashed ident is still a build error.
- `createTokens(data, { atProperty: false })` writes no `@property` rules for the set: the values go on `:root` (or
  `:where(*)` for a token that does not inherit) as written. The types still hold, `token.set()`, aliases and
  `createGlobalTheme()` still work; what is lost is registration — no `syntax`, no `inherits`, no initial value, so the
  browser takes any value, does not animate it, and a value a target cannot parse leaves the token unset.
- The second argument may still be the mapper function; an object `{ name?, atProperty? }` is the other form. One name
  is registered or not, once: a set that declares it the other way is a build error.
