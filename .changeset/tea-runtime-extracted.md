---
"cssints": patch
---

A module that only mentions a cssints package (any import whose name contains `cssints`) was marked and then instrumented,
and a `.tsx` module with no sites reached Vite as raw JSX in the SSR evaluation. Marked modules with no cssints import now
take the same inert-JSX path as unmarked ones.
