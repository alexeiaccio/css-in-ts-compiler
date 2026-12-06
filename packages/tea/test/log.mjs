import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { define, mount, replay } = await import("../src/index.ts");

let commands = 0;

const Counter = define({
  name: "Counter",
  init: ($) => $.set({ count: 0, step: 2 }),
  update: ($, message) => {
    switch (message.tag) {
      case "Inc":
        return $.set({ ...$.model, count: $.model.count + 1 });
      case "Step":
        return $.set({ ...$.model, step: $.model.step + 1 }).run(() => {
          commands += 1;
        });
      case "Emit":
        return $.set($.model).emit({ tag: "Emitted" });
      default:
        return $.model;
    }
  },
  view: (h, model) =>
    h.el("div", h.el("span", `count: ${model.count}`), h.el("i", `step: ${model.step}`)),
}).make();

const container = document.createElement("section");
document.body.appendChild(container);
const app = mount(Counter, {}, container);
const countNode = container.querySelector("span")?.firstChild;

app.dispatch({ tag: "Inc" });
app.dispatch({ tag: "Inc" });
app.dispatch({ tag: "Step" });

assert.deepEqual(app.model(), { count: 2, step: 3 });
assert.equal(commands, 1);
assert.deepEqual(
  app.log.map((entry) => entry.seq),
  [0, 1, 2],
);
assert.deepEqual(app.log[0]?.model, { count: 1, step: 2 });
assert.deepEqual(app.log[2]?.model, { count: 2, step: 3 });
assert.deepEqual(app.log.base, { count: 0, step: 2 });

const messages = app.log.map((entry) => entry.message);
assert.deepEqual(replay(Counter, {}, messages), app.model());
assert.deepEqual(replay(Counter, {}, messages), replay(Counter, {}, messages));
assert.equal(commands, 1);

app.dispatch({ tag: "Emit" });
assert.equal(app.log.length, 4);
assert.deepEqual(app.events, [{ tag: "Emitted" }]);
assert.deepEqual(
  replay(
    Counter,
    {},
    app.log.map((entry) => entry.message),
  ),
  app.model(),
);

app.rewind(1);
assert.deepEqual(app.model(), { count: 2, step: 2 });
assert.equal(app.log.length, 2);
assert.equal(container.querySelector("span")?.textContent, "count: 2");
assert.equal(container.querySelector("i")?.textContent, "step: 2");
assert.equal(container.querySelector("span")?.firstChild, countNode);
assert.equal(commands, 1);

app.dispatch({ tag: "Step" });
assert.deepEqual(app.model(), { count: 2, step: 3 });
assert.equal(app.log.length, 3);
assert.equal(app.log[2]?.seq, 2);
assert.equal(commands, 2);
assert.deepEqual(
  replay(
    Counter,
    {},
    app.log.map((entry) => entry.message),
  ),
  app.model(),
);

app.rewind(-1);
assert.deepEqual(app.model(), { count: 0, step: 2 });
assert.equal(app.log.length, 0);
assert.equal(container.querySelector("span")?.textContent, "count: 0");
assert.equal(container.querySelector("i")?.textContent, "step: 2");
assert.equal(container.querySelector("span")?.firstChild, countNode);
assert.equal(commands, 2);

assert.throws(() => app.rewind(-2));
assert.throws(() => app.rewind(1));

app.dispatch({ tag: "Inc" });
assert.equal(app.log.length, 1);
assert.equal(app.log[0]?.seq, 0);
assert.deepEqual(replay(Counter, {}, [app.log[0]?.message]), { count: 1, step: 2 });

const boundedContainer = document.createElement("section");
document.body.appendChild(boundedContainer);
const bounded = mount(Counter, {}, boundedContainer, { log: 3 });

for (let index = 0; index < 5; index += 1) bounded.dispatch({ tag: "Inc" });
assert.equal(bounded.log.length, 3);
assert.deepEqual(
  bounded.log.map((entry) => entry.seq),
  [2, 3, 4],
);
assert.deepEqual(bounded.log.base, { count: 2, step: 2 });
assert.deepEqual(bounded.model(), { count: 5, step: 2 });
assert.deepEqual(bounded.replay(), bounded.model());
assert.equal(boundedContainer.querySelector("span")?.textContent, "count: 5");

bounded.rewind(bounded.log.length - 2);
assert.equal(bounded.log.length, 2);
assert.deepEqual(bounded.model(), { count: 4, step: 2 });
assert.equal(boundedContainer.querySelector("span")?.textContent, "count: 4");

bounded.rewind(0);
assert.equal(bounded.log.length, 1);
assert.deepEqual(bounded.model(), { count: 3, step: 2 });

bounded.rewind(-1);
assert.equal(bounded.log.length, 0);
assert.deepEqual(bounded.model(), { count: 2, step: 2 });
assert.deepEqual(bounded.replay(), bounded.model());
assert.equal(boundedContainer.querySelector("span")?.textContent, "count: 2");

assert.throws(() => bounded.rewind(0), /window/);
assert.throws(() => bounded.rewind(-2), /window/);

for (let index = 0; index < 5; index += 1) bounded.dispatch({ tag: "Inc" });
assert.equal(bounded.log.length, 3);
assert.deepEqual(
  bounded.log.map((entry) => entry.seq),
  [2, 3, 4],
);
assert.deepEqual(bounded.replay(), bounded.model());
assert.deepEqual(bounded.model(), { count: 7, step: 2 });
assert.deepEqual(bounded.log.base, { count: 4, step: 2 });

const silentContainer = document.createElement("section");
document.body.appendChild(silentContainer);
const silent = mount(Counter, {}, silentContainer, { log: false });
silent.dispatch({ tag: "Inc" });
silent.dispatch({ tag: "Step" });
assert.equal(silent.log.length, 0);
assert.deepEqual(silent.model(), { count: 1, step: 3 });
assert.deepEqual(silent.replay(), { count: 0, step: 2 });
assert.equal(silentContainer.querySelector("span")?.textContent, "count: 1");
assert.equal(silentContainer.querySelector("i")?.textContent, "step: 3");

console.log(
  "log: entries, replay === model, rewind, branch, commands stay outside, bounded window and base",
);
