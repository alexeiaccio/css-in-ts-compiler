---
"@cssints/headless": patch
---

The signal a teardown clears is written one microtask after the disposing scope, so a host that detaches a primitive
from `onCleanup` no longer makes a reactive write inside that scope (`REACTIVE_WRITE_IN_OWNED_SCOPE`, which Solid 2's
dev build raises once `@solidjs/signals` 2.0.5 sits beside `solid-js` 2.0.4). The writes were `popover`/`dialog-modal`/
`drawer`/`date-picker`/`confirm` detaching an element and `menu` clearing its panel; each attach pair takes a token so a
detach an attach in the same tick already replaced clears nothing.
