---
# cssints-ll88
title: 'values: typed attr() as a value of any property (CSS Values 5)'
status: completed
type: feature
priority: normal
created_at: 2026-12-07T06:56:32Z
updated_at: 2026-12-07T07:22:19Z
---

Typed `attr()` is a value of every property in CSS Values 5, and the compiler refuses it outside `content`:

  css.width("attr(data-w type(<length>), 10px)")
  width: unexpected "attr(data-w" in "attr(data-w type(<length>), 10px)", expected auto | <length-percentage> | min-content | …

  css.anchorName("attr(data-share type(<custom-ident>))")
  anchor-name: unexpected "attr(data-share" in "attr(data-share type(<custom-ident>))", expected none | <dashed-ident>

The grammar is already there. src/mdn.ts has `attr( <attr-name> <attr-type>?, <declaration-value>? )` and `attr-type: type( <syntax> ) | raw-string | number | <attr-unit>`, and `<syntax>` with its components and combinator. What is missing is the *substitution*: only `content-list` names `<attr()>`, so `attr()` is a `content` value and nothing else. Every other property is checked 1:1 against its own grammar, which is the whole premise (docs/prohibited.md: an unknown value does not compile).

Why it matters: nerdy.dev/anchored-auto-layout builds its entire authoring API on this (`data-⚓️-name` → `anchor-name: attr(data-⚓️-name type(<custom-ident>))`), so no markup in that style can pass through cssints. It is also the general escape hatch for a value decided in HTML, not in TypeScript.

What Values 5 says: the declaration substitutes an `<attr-type>`-typed value at computed-value time, and a value the property cannot take is *invalid at computed-value time* — the declaration is dropped, not a parse error, so the element silently falls back to inherited/initial. The browser does not check it either.

Decide the model first — these are not equivalent:

1. check the intersection. Accept `<attr()>` in any property position whose grammar shares an alternative with the `<syntax>` in `type()`. Honest and expensive: `<syntax>` is a grammar of its own (`*`, `+`, `#`, `|`, combinators, the string form), and the type-level twin (`src/css.ts`) would need a parser for it, on top of the property grammar.
2. accept and mark unchecked. A well-formed `attr(… type(…))` passes anywhere, with the declaration saying so (the way a plugin kernel or `positionTry()` content is unchecked, and the way the browser behaves). Small, and it moves a real error from compile time to "why is my colour inherited".
3. only the anchor properties (`anchor-name`, `position-anchor`, `position-area`, `position-try`). Cheapest, but it is the one property family where the need was noticed, not where it stops — a reviewer will ask why `width` is different.

Whoever picks 1 or 2: the change lands in the twin (`src/twin.ts` / `twin-core.ts`) and in the generated types of `src/css.ts` (both read the same grammar, so the acceptance rule must live where both can see it), `bun run members` is unaffected, `packages/css-grammar/test/` gets a runtime test and a `@ts-expect-error` pair, and docs/API.md's account of what a value check means gains the sentence.

Support: typed `attr()` is Chrome/Edge 133+ and Firefox 155+ (nerdy.dev/anchored-auto-layout, "the live demos need typed attr()"); BCD 8.1.3 carries it as `css.types.attr.type_function` (chrome 133, firefox 155, safari preview), so a support warning has a line to stand on.

## Summary of Changes

**The decision: option 2.** A well-formed `attr(… type(…))` is accepted in any property as a pending substitution, beside `var()`, `env()` and `if()`. The call and its `type()` are still checked — the twin runs `<attr()>`, so `attr(1x)` and an unbalanced call fail — but the place it stands in is not, which is what the browser does: a type the property cannot take is invalid at computed-value time, not a parse error. Option 1 (checking the `<syntax>` against the property grammar) was turned down on cost: `<syntax>` is a grammar of its own in both twins.

- `packages/css-grammar/src/twin-core.ts`: `PENDING` gains `attr`, `pendingEnd` validates the whole call with `<attr()>`; `<attr-type>` reads the `type()` body as balanced tokens (an `EXTRA` entry in `scripts/extract.mjs`), because `<length>` spells a type with `<` and `>`, grammar literals that are not tokens of a value — the reading `shape()` and `if()` get.
- `packages/css-grammar/src/css.ts`: `attr(` joins the alternative lists `HasPending`, `Pend`, `PendDone`, `Close` and `PendHead` already test. One union, not a second conditional level: the latter measured `empty.ts` at 34 508 against its 26 515 baseline (+30 %); folded in, 26 635 (+0.45 %), `pending.ts` +0.8 %, all fifteen bench files inside the 10 % band, no rebaseline.
- Tests: shared cases in `test/cases.ts` (`width` with a typed call and with a trailing value, `anchor-name`, `position-anchor`, `overflow` with a `|` in the type, an unbalanced call as a negative) and one runtime-only (`content: attr(1x)` — the types take the call as a placeholder, the twin checks it).
- `docs/API.md`'s raw-substitution bullet now says what is checked and what is not, with the honest example: `width("attr(data-w type(<color>))")` passes; `docs/wayfinder.md` has the numbers; the changeset carries the same two features.
