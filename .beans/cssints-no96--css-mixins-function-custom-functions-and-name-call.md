---
# cssints-no96
title: 'css-mixins: @function custom functions, and --name() calls as pending'
status: draft
type: feature
priority: normal
created_at: 2026-12-07T12:15:57Z
updated_at: 2026-12-07T12:15:57Z
---

`@function` defines a custom function and `--name( args )` calls it; the compiler rejects both. A call today:

  padding: --negative(1em)               ->  padding: unexpected "--negative(1em" … expected <'padding-top'>
  color: --transparent(#faa6ff, 0.5)     ->  color: unexpected "--transparent(#faa6ff" … expected <color>

Sources. The grammar is css-mixins-1 (ED 2026-07-14):

  <@function> = @function <function-token> <function-parameter>#? ,? ) [ returns <css-type> ]? { <declaration-rule-list> }
  <function-parameter> = <custom-property-name> <css-type>? [ : <default-value> ]?
  <css-type> = <syntax-component> | type( <syntax> )

@webref/css 8.7.5 has the at-rule with exactly one descriptor (`result: <declaration-value>?`) and no prelude syntax, so
the prelude above is the spec's. BCD 8.1.3: `css.at-rules.function` chrome 139, firefox false, safari preview.

Why the calls are cheap, and the one thing that is not. The spec says a custom function call is an arbitrary
substitution function like var(): "their presence in a property's value causes it to be assumed valid at parse time, and
only evaluated and parsed at computed-value time". That is the pending machinery exactly, and it already knows four
prefixes — `var(--`, `env(`, `if(`, and now `attr(`. A call is `<dashed-ident>(`, so `Pend`/`PendDone`/`Close`/
`PendHead`/`HasPending` gain a branch that matches `--` followed by `(`, and `valid()`'s message stops at the call
instead of the property grammar. The check is the call's shape (a dashed ident, balanced arguments), not the
arguments — same trade as typed `attr()`, and for the same reason.

The definition is the larger half, and it is a local at-rule, the way `keyframes()` and `positionTry()` are
(docs/API.md, "Local at-rules"): a helper that writes `@function --name( --p <length> : 1rem, --q type( <length> |
<percentage> ) ) returns <color> { result: …; }` into `_.k`, hashes the name from the content, and returns a Typed OM
value (`<dashed-ident>`) that fits where a call is accepted. Two things it must check that `positionTry()` does not:

- each parameter's type against the grammar its `<syntax>` names, and its default against that type;
- the `result` value against `returns` (the spec: "result actually uses the return type as its grammar"), which is the
  only place a custom function can be typed at all — at the call site the value is a placeholder by definition.

A conditional inside the body (`@media` around a `result`) is a nested rule the writer does not have for at-rules yet
(`@function` bodies take conditional group rules, css-mixins-1 §4.1).

Decide first: does a call declared in the same module get checked against its `returns`? The name is known at the call
site (it is a value, like a keyframes name), so a typed call is possible — `--transparent(#faa6ff, 0.5)` would be
checked as a `<color>`, `--negative(1em)` as the return type. The cost is a second kind of call name (one that carries
its grammar, as `keyframes()`/`positionTry()` names carry a rule), and a `firstThatWorks()`/`style()` limit like theirs.
Without it, every call is pending and the compiler only checks the shape — the spec's own model, and the smaller diff.

Do:
- [ ] decide the call-site typing above
- [ ] `twin-core.ts` `PENDING`/`pendingEnd`: a dashed-ident call, args balanced (a `type(<syntax>)` argument and a
      `: default` are just balanced text here)
- [ ] `css.ts`: the same prefix in `HasPending`, `Pend`, `PendDone`, `Close`, `PendHead`; `bench` for what the fifth
      prefix costs on `empty.ts` (the first four are 26 635 against the 26 515 baseline)
- [ ] a definition helper (name, parameters with `<syntax>` and defaults, `returns`, `result`), the at-rule in the
      kernel layer, the parameter and result checks above
- [ ] cases in `packages/css-grammar/test/` for the call shapes and the definition's checks; a support warning from
      `css.at-rules.function` (chrome 139; firefox none)
