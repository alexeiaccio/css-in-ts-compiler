---
"@cssints/forms": minor
---

`flip()`: a switch drawn on a plain `<input type="checkbox" role="switch">`, with a `::before` thumb and a track, the
same in every engine. `switch()` still prefers the platform's own control and falls back to the rail; `flip()` asks the
platform nothing, so no predicate and no polyfill, the server and the first paint agree, and `justify-content` places the
thumb logically (RTL needs no block, unlike the rail's box-shadow). It has no drag: the platform's switch drags itself
and the rail drags through `attachSwitchDrag`, a plain checkbox does neither. Forced colours give the native checkbox
back, as for every control here.
