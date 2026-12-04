---
# cssints-3hba
title: 'starting(): the @starting-style condition'
status: in-progress
type: feature
priority: normal
created_at: 2026-12-04T11:33:33Z
updated_at: 2026-12-04T11:33:33Z
---

cssints has no member for `@starting-style`, the at-rule that carries the style a transition starts from. effectcn's catalog uses Tailwind's `starting:` variant for entry animations (tooltip, popover, dialog), and the EOA design system had to leave those out or hand-write data attributes.

Add `starting(styles)` as a condition wrapper beside `supports`: it prints `@starting-style{...}` around the rule, takes no query, nests with media/container and with pseudo-classes, and is not a theme condition (createGlobalTheme keeps taking only media/container).

Touched: types.ts (the declaration), macro.ts (the wrapper and its rank), lib.ts BUILDERS, instrument.ts (a wrapper held in a variable is a site root), docs/API.md, test/conditions.mjs + fixture, a type test.

Check: `bun run test` in packages/cssints; the docs block type-checks; a fixture prints `@starting-style{.k{opacity:0}}` inside the right layer.
