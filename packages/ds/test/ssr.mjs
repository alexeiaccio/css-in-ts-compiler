import assert from "node:assert/strict";

import { Window } from "happy-dom";
import { fromJSON, toJSON } from "seroval";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { define, mount, renderServer, replay } = await import("../src/runtime/index.ts");

const App = define({
  name: "App",
  init: () => ({
    count: 0,
    at: new Date("2026-12-05T00:00:00Z"),
    tags: new Map([["a", 1]]),
    next: 1,
    items: [{ id: 0, title: "item 0" }],
  }),
  update: ($, message) => {
    switch (message.tag) {
      case "Inc":
        return $.set({ ...$.model, count: $.model.count + 1 });
      case "Add":
        return $.set({
          ...$.model,
          items: [{ id: $.model.next, title: `item ${$.model.next}` }, ...$.model.items],
          next: $.model.next + 1,
        });
      default:
        return $.model;
    }
  },
  view: (h, model) =>
    h.el(
      "div",
      h.el("span", `count: ${model.count}`),
      h.el("time", model.at.toISOString()),
      h.el("span", `tags: ${model.tags.size}`),
      h.el("button").on("click", { tag: "Inc" }).children("+"),
      h.el("button").on("click", { tag: "Add" }).children("add"),
      h.el(
        "ul",
        h.for(model.items, (item) => h.el("li", item.title)),
      ),
    ),
}).make();

const server = renderServer(App, {});
const wire = JSON.stringify(toJSON(server.model));
const restored = fromJSON(JSON.parse(wire));
assert.ok(restored.at instanceof Date);
assert.equal(restored.tags.get("a"), 1);

const drawn = document.createElement("div");
drawn.innerHTML = server.html;
const root = document.createElement("div");
root.append(...drawn.childNodes);
document.body.appendChild(root);
const before = root.innerHTML;
const item = root.querySelector("li");

let created = 0;
const createElement = document.createElement.bind(document);
const createTextNode = document.createTextNode.bind(document);
const createComment = document.createComment.bind(document);
document.createElement = (tag) => {
  created += 1;
  return createElement(tag);
};
document.createTextNode = (value) => {
  created += 1;
  return createTextNode(value);
};
document.createComment = (value) => {
  created += 1;
  return createComment(value);
};
const app = mount(App, {}, root, { hydrate: true, model: restored });
document.createElement = createElement;
document.createTextNode = createTextNode;
document.createComment = createComment;

assert.equal(created, 0);
assert.equal(root.innerHTML, before);
assert.ok(app.store.at instanceof Date);
assert.equal(app.store.at.toISOString(), "2026-12-05T00:00:00.000Z");
assert.equal(app.store.tags.get("a"), 1);
assert.equal(root.querySelector("time")?.textContent, "2026-12-05T00:00:00.000Z");
assert.equal(root.querySelectorAll("span")[1]?.textContent, "tags: 1");

const click = (index) => {
  const button = root.querySelectorAll("button")[index];
  assert.ok(button);
  button.dispatchEvent(new window.Event("click"));
};

click(0);
assert.equal(root.querySelector("span")?.textContent, "count: 1");
click(1);
assert.deepEqual(
  [...root.querySelectorAll("li")].map((row) => row.textContent),
  ["item 1", "item 0"],
);
assert.equal(root.querySelectorAll("li")[1], item);

const messages = app.log.map((entry) => entry.message);
assert.deepEqual(replay(App, {}, messages), app.model());

app.rewind(-1);
assert.equal(app.model().count, 0);
assert.deepEqual(
  [...root.querySelectorAll("li")].map((row) => row.textContent),
  ["item 0"],
);
assert.equal(app.log.length, 0);

console.log("ssr: seroval wire, hydrate with zero created nodes, Date + Map restored");
