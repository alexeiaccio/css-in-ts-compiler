---
"cssints": minor
"@cssints/css-grammar": minor
---

`progress()` and `random()`, the CSS Values 5 math functions.

`progress(no-clamp?, <a>, <b>, <c>)` is a number and `random(<--seed>?, <a>, <b>, <c>?)` has the kind of its arguments,
so `opacity("random(0.2, 0.8)")` and `width("calc(progress(0px, 10px, 100px) * 100px)")` compile. Both are math calls
in the twins (the count and the kind are checked at build time; the types take a math call as a number); the support
warnings come from `css.types.progress` and `css.types.random` in BCD.
