---
"cssints": minor
---

`scv(anatomy)({ ... })` takes the slots from an anatomy: any object with `keys()`, such as Zag's
`createAnatomy("dialog").parts("trigger", "content")`. `slots` styles its parts, a part with no style is `""` in the
result, and a name the anatomy does not have is a type error and a build error at the call. A bare style variant is still
the `base` part. Nothing of the anatomy ships: the plugin reads `keys()` while it evaluates the call and writes the same
`__scv(...)` as any other `scv()`.
