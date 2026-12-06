import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { define, mount, replay } = await import("../src/runtime/index.ts");

let release;
const gate = new Promise((resolve) => {
  release = resolve;
});
let loaded;
const settled = new Promise((resolve) => {
  loaded = resolve;
});

const Async = define({
  name: "Async",
  init: () => ({ status: "idle", items: [] }),
  update: ($, message) => {
    switch (message.type) {
      case "load":
        return $.set({ ...$.model, status: "loading" }).run((send) => {
          void (async () => {
            await gate;
            send({ type: "loaded", items: ["a", "b"] });
            loaded();
          })();
        });
      case "loaded":
        return $.set({ ...$.model, status: "ready", items: message.items });
      default:
        return $.model;
    }
  },
  view: (h, model) => h.el("span", `${model.status}: ${model.items.join(",")}`),
}).make();

const container = document.createElement("section");
document.body.appendChild(container);
const app = mount(Async, {}, container);

app.dispatch({ type: "load" });
assert.equal(app.model().status, "loading");
assert.equal(container.querySelector("span")?.textContent, "loading: ");
assert.equal(app.log.length, 1);

release();
await settled;

assert.equal(app.model().status, "ready");
assert.deepEqual(app.model().items, ["a", "b"]);
assert.equal(container.querySelector("span")?.textContent, "ready: a,b");
assert.equal(app.log.length, 2);
assert.deepEqual(
  app.log.map((entry) => entry.message.type),
  ["load", "loaded"],
);
assert.deepEqual(
  replay(
    Async,
    {},
    app.log.map((entry) => entry.message),
  ),
  app.model(),
);

let cleaned = 0;
const Cleanup = define({
  name: "Cleanup",
  init: () => ({ count: 0 }),
  update: ($) =>
    $.set({ ...$.model, count: $.model.count + 1 }).run(() => () => {
      cleaned += 1;
    }),
  view: (h, model) => h.el("i", String(model.count)),
}).make();

const disposable = mount(Cleanup, {}, document.createElement("div"));
disposable.dispatch({ type: "bump" });
assert.equal(cleaned, 0);
disposable.dispose();
assert.equal(cleaned, 1);

let releaseCancelled;
const cancelledGate = new Promise((resolve) => {
  releaseCancelled = resolve;
});
let cancelledDone;
const cancelledSettled = new Promise((resolve) => {
  cancelledDone = resolve;
});
let sent = 0;

const Cancelled = define({
  name: "Cancelled",
  init: () => ({ value: 0 }),
  update: ($, message) =>
    message.type === "load"
      ? $.run((send) => {
          let alive = true;
          void (async () => {
            await cancelledGate;
            if (alive) {
              sent += 1;
              send({ type: "loaded" });
            }
            cancelledDone();
          })();
          return () => {
            alive = false;
          };
        })
      : $.set({ ...$.model, value: message.value }),
  view: (h, model) => h.el("b", String(model.value)),
}).make();

const cancelled = mount(Cancelled, {}, document.createElement("div"));
cancelled.dispatch({ type: "load" });
cancelled.dispose();
releaseCancelled();
await cancelledSettled;

assert.equal(sent, 0);
assert.equal(cancelled.log.length, 1);
assert.equal(cancelled.model().value, 0);

const Greeted = define({
  name: "Greeted",
  init: ($) => $.set({ greeted: false }).run((send) => send({ type: "greet" })),
  update: ($, message) =>
    message.type === "greet" ? $.set({ ...$.model, greeted: true }) : $.model,
  view: (h, model) => h.el("em", model.greeted ? "hi" : ""),
}).make();

const greeted = mount(Greeted, {}, document.createElement("div"));
assert.equal(greeted.model().greeted, true);
assert.equal(greeted.log.length, 1);
assert.equal(greeted.log[0]?.message.type, "greet");

console.log("commands: async dispatch, replay, cleanup on dispose, cancellation, init dispatch");
