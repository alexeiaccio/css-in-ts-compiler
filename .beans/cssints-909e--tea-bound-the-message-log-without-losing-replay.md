---
# cssints-909e
title: 'tea: bound the message log without losing replay -'
status: completed
type: task
priority: high
created_at: 2026-12-06T07:05:37Z
updated_at: 2026-12-06T07:26:07Z
parent: cssints-nhss
---

## Summary of Changes

`mount(..., { log: number | false })`: `undefined` keeps the log unbounded (today), a number is the window, `false` keeps none and dispatch still runs. `Log<Model, Message> extends Array<Entry>` carries `base`, the model before the oldest kept entry, updated as the window drops one. `instance.replay()` folds `applyUpdate` from `base` (the exported standalone `replay` is unchanged), `rewind(-1)` means `base`, and the out-of-window error names the window. `seq` is the dispatch number, not the index, so kept entries never shift identity after a trim.

Gate `packages/tea/test/log.mjs`: window of 3 over 5 messages, `base`, `replay === model`, rewind inside the window, `rewind(-1) === base`, out-of-window throws, `log: false`, and the window staying bounded after a truncating rewind. `tea` and `ds` gates, fmt, lint and `diff:check` clean; `tsc` on tea clean (the `0 files checked` from effect-tsrs is the pre-existing tea baseline).
