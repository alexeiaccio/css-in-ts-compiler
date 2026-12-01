---
"@cssints/forms": minor
"@cssints/apg-specs": minor
---

`@cssints/forms`: the fallback rail drags. `attachSwitchDrag(input, { threshold?, onChange? })` on `@cssints/forms/runtime`
is one pointer's gesture over the machine `createSwitchDrag()` (also exported there, on `@cssints/machine`): a press, the
4 px threshold, the rail's midpoint, and the release that commits `!from` across it and suppresses the platform's click —
the double toggle as state. The rail reads `--forms-at` and `data-forms-side` while it drags, and the static rules are
unchanged.

`@cssints/apg-specs`: `specs/patterns/switch-drag.qnt` and its ten scenarios — a fallback switch rail's drag phase, the
value at the press, the threshold, the midpoint and the swallowed click. The bridge replays against
`@cssints/forms`' machine or against a DOM through the same vocabulary.
