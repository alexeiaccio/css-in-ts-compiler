---
"@cssints/headless": minor
---

`createNativeSwitch` is the platform's own switch: the state of `createSwitch` (`value` — a boolean or a getter —,
`defaultValue`, `disabled`, `readOnly`, `onValueChange`, `feedback`, `setChecked`, `toggle`) spread on a real
`<input type=checkbox switch role=switch>`. Space, the click, the label association, the form value and the autofill are the
browser's, so the primitive returns no key handlers and no `checked` attribute that would fight the DOM property; `readOnly`
undoes the platform's turn, since a checkbox has no read-only attribute. `role="switch"` is always set, so a browser without
the `switch` attribute still announces a switch.

`apps/ui`'s `native-switch` starter is the consumer: it vendors `input-switch-polyfill` (Apache-2.0) into `public/` and loads
it as a module script, because the polyfill resolves its own stylesheet with `import.meta.resolve` and a bundler moves that
away from the file.
