---
"@cssints/headless": patch
---

`@cssints/headless`: the `focusgroup` polyfill reconciles its item collection once after the render that filled it, so a
tablist a mode switch mounted is one Tab stop from the first keystroke instead of two — the owner's ref can run before its
items' refs, and the polyfill decorates the collection it was built with.
