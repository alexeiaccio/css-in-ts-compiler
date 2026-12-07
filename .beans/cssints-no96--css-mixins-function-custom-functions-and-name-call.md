---
# cssints-no96
title: 'css-mixins: @function custom functions, and --name() calls as pending'
status: completed
type: feature
priority: normal
created_at: 2026-12-07T12:15:57Z
updated_at: 2026-12-07T12:41:44Z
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
- [x] decide the call-site typing above
- [x] `twin-core.ts` `PENDING`/`pendingEnd`: a dashed-ident call, args balanced (a `type(<syntax>)` argument and a
      `: default` are just balanced text here)
- [x] `css.ts`: the same prefix in `HasPending`, `Pend`, `PendDone`, `Close`, `PendHead`; `bench` for what the fifth
      prefix costs on `empty.ts` (the first four are 26 635 against the 26 515 baseline)
- [x] a definition helper (name, parameters with `<syntax>` and defaults, `returns`, `result`), the at-rule in the
      kernel layer, the parameter and result checks above
- [x] cases in `packages/css-grammar/test/` for the call shapes and the definition's checks; a support warning from
      `css.at-rules.function` (chrome 139; firefox none)

## Summary of Changes

Both halves are in, and the decisions the bean asked for are these.

**Calls are placeholders, as the spec says.** css-mixins-1 calls a custom function an arbitrary substitution function:
"assumed valid at parse time, and only evaluated and parsed at computed-value time". So `--name(...)` joins the pending
prefixes of `twin-core.ts` (`PENDING`, `pendingEnd`: a dashed ident at the head, balanced arguments) and `css.ts`
(`HasPending`, `Pend`, `PendDone`, `Close`, `PendHead` — the same union, a fifth alternative, not a second
conditional). `padding: --negative(1em)`, `color: --transparent(#faa6ff, 0.5)` and calls inside other functions are
accepted; `--negative(1em` (unbalanced) and a bare `--foo` are not. Cost: `empty.ts` 26 635 -> 26 747 (+0.4 %),
`pending.ts` +1.6 %, inside the 10 % band, no rebaseline.

**The definition asked for the call-site typing, and got the spec's model instead** (the smaller diff): `customFn()`
checks the definition, the call site is a placeholder. What the definition checks: a parameter name is a dashed ident
(`/^--[\w-]+$/`); a `<syntax>` is validated and used as the grammar — it needs no translator, the fifteen type names a
`type()` can name are mdn-data's own, keywords and `#`, `+`, `|` are the same, and `type(...)` and a quoted syntax
string are unwrapped; the `result` value is checked against `returns`; each call's arguments are checked against the
parameters in order, and the count must match. The rule is a kernel in `_.k` with `requires: css.at-rules.function`
(BCD: Chrome 139, no Firefox), the name is a hash of the prelude and the body, and identical specs are one rule.

**How the value works.** `customFn()` returns an object that is both a `CSSAtRuleValue` (so a site ships its name, as a
`keyframes()` name ships) and callable; a call returns a `CSSAtRuleValue` carrying the same kernel, so the rule reaches
the sheet of the module that calls it and nowhere else.

**Not in this pass**, each in the spec and addable when needed: defaults (`--x <length> : 1rem`) and conditional group
rules in the body (`@media` around a `result`).

Measured: `packages/cssints/test/custom-function.mjs` (in `bun run test`) — five definitions, three rules, dedupe, the
`@function` in `_.k`, the kernel warning on chrome 100, and five build errors at the line of the call; css-grammar 366
shared cases (360), `tsc` green; `typecheck` 52/52; `diff:check` clean.
