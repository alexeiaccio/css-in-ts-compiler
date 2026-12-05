import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { define, mount } = await import("../src/runtime/index.ts");
const { logRows, replayMatches, sliderOf } = await import("../src/devtools.ts");

const App = define({
  name: "Counter",
  init: () => ({ count: 0 }),
  update: ($, message) =>
    message.tag === "Inc" ? $.set({ ...$.model, count: $.model.count + 1 }) : $.model,
  view: (h, model) => h.el("span", `count: ${model.count}`),
}).make();

const container = document.createElement("section");
document.body.appendChild(container);
const app = mount(App, {}, container);
const label = (message) => message.tag;

assert.deepEqual(logRows(app, label), []);
assert.deepEqual(sliderOf(app), { min: -1, max: -1, value: -1, disabled: true });
assert.equal(replayMatches(app), true);

app.dispatch({ tag: "Inc" });
app.dispatch({ tag: "Inc" });

const rows = logRows(app, label);
assert.equal(rows.length, 2);
assert.deepEqual(
  rows.map((row) => row.label),
  ["Inc", "Inc"],
);
assert.deepEqual(
  rows.map((row) => row.index),
  [0, 1],
);
assert.equal(rows[1]?.current, true);
assert.equal(rows[0]?.current, false);
assert.deepEqual(sliderOf(app), { min: -1, max: 1, value: 1, disabled: false });
assert.equal(replayMatches(app), true);

app.rewind(0);
assert.equal(logRows(app, label).length, 1);
assert.equal(logRows(app, label)[0]?.current, true);
assert.deepEqual(sliderOf(app), { min: -1, max: 0, value: 0, disabled: false });
assert.equal(replayMatches(app), true);

app.rewind(-1);
assert.deepEqual(logRows(app, label), []);
assert.deepEqual(sliderOf(app), { min: -1, max: -1, value: -1, disabled: true });

let seed = 0;
const Drift = define({
  name: "Drift",
  init: () => ({ count: 0 }),
  update: ($) => {
    seed += 1;
    return $.set({ ...$.model, count: $.model.count + seed });
  },
  view: (h, model) => h.el("i", `count: ${model.count}`),
}).make();

const drift = mount(Drift, {}, document.createElement("div"));
drift.dispatch({ tag: "Bump" });
assert.equal(drift.model().count, 1);
assert.equal(replayMatches(drift), false);
assert.equal(drift.model().count, 1);

console.log("devtools: rows, slider, replay matches the model and catches drift");
