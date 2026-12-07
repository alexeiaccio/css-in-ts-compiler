---
# cssints-l5al
title: 'container queries: anchored() and container-type: anchored (css-anchor-position-2)'
status: scrapped
type: feature
priority: normal
created_at: 2026-12-07T06:56:14Z
updated_at: 2026-12-07T06:56:59Z
---

css-anchor-position-2 adds a container query over the applied fallback. The compiler rejects it at the grammar:

  css.container("anchored(fallback: flip-block)")
  @container: unexpected "anchored(fallback" in "anchored(fallback: flip-block)", expected <container-name> | <container-query> | a non-empty group

and `containerType("anchored")` cannot pass either: src/mdn.ts has `container-type: normal | [ [ size | inline-size ] || scroll-state ]`.

What the spec adds (drafts.csswg.org/css-anchor-position-2):

- §2.1 `container-type: normal | [ [ size | inline-size ] || scroll-state || anchored ]` — `anchored` establishes the query container, with style containment.
- §2.2 `<query-in-parens> = … | anchored( <anchored-query> )`, `<anchored-query> = not <anchored-in-parens> | <anchored-in-parens> [ [ and <anchored-in-parens> ]* | [ or <anchored-in-parens> ]* ] | <anchored-feature>`, `<anchored-in-parens> = ( <anchored-query> ) | ( <anchored-feature> ) | <general-enclosed>`.
- §2.3.1 descriptor `fallback: none | [ [ <dashed-ident> || <try-tactic> ] | <position-area-query> ]`, discrete — the arrow in a tooltip asks whether `flip-block` won.
- §2.3.2 `<position-area-query>` is `<position-area>`'s keywords plus `any` on every axis.

Where the grammar comes from. `scripts/extract.mjs` reads types from mdn-data and only *properties* from @webref/css, so `container-query`, `query-in-parens` and `container-condition` are mdn-data's stale ones. @webref/css 8.7.5 already has `anchored-query`, `anchored-in-parens`, `position-area-query` and the `fallback` descriptor on `@container` — the grammar need not be hand-written. `container-type: anchored` is in neither source (webref carries conditional-5 L1's syntax) and would be a hand addition like masonry's `grid-lanes`.

Support. BCD 8.1.3 has `css.properties.container-type.anchored` (Chrome/Edge 143, no Firefox or Safari), so `container-type` can carry a support warning; it has no entry for the anchored *query*, so `anchored()` itself has no BCD line to warn from — say so in the rule or leave it unwarned deliberately. live demo: nerdy.dev/anchored-auto-layout, which is where this was found: the library is a whole authoring API on `data-⚓️-*` attributes.

Do:
- [ ] `scripts/extract.mjs`: take `<query-in-parens>` / `<container-query>` / `<container-condition>` and the `fallback` descriptor from webref (a type override beside the property override of `webref-properties.json`), and add `anchored` to `container-type`
- [ ] `bun run extract`, then `bun run keywords` if it touches the keyword sets
- [ ] twin test: `container("anchored(fallback: flip-block)")`, `container("sidebar anchored(fallback: none)")`, `containerType("anchored")` accepted; `container("anchored(fallback: )")` and `container("anchored(unknown: 1)")` rejected
- [ ] type test in packages/css-grammar/test/ for the same three, with `@ts-expect-error` on the bad ones
- [ ] a support warning only where BCD has the line (`container-type: anchored`), and a sentence in docs/API.md on the query having none

## Reasons for Scrapping

A duplicate of cssints-e99n: the first `beans create` succeeded but its `--json` wrapper was parsed as the bean (`{ success, bean }`), so the call looked failed and the same body was created twice, three seconds apart. cssints-e99n is the one to work.
