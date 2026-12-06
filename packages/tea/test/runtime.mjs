import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { define, mount, renderServer } = await import("../src/index.ts");

let runs = 0;
let commands = 0;
let initCommands = 0;

const App = define({
  name: "App",
  init: ($) =>
    $.set({ count: 0, next: 1, items: [{ id: 0, title: "item 0" }] }).run(() => {
      initCommands += 1;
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
      case "Rename":
        return $.set({
          ...$.model,
          items: $.model.items.map((item, index) =>
            index === 0 ? { ...item, title: `${item.title}!` } : item,
          ),
        });
      default:
        return $.set({ ...$.model }).run(() => {
          commands += 1;
        });
    }
  },
  view: (h, model) => {
    runs += 1;
    return h.el(
      "div",
      h.el("h1", "counter"),
      h.el("span", h.t`count: ${model.count}`),
      h.el("span", model.count % 2 === 0 ? "even" : "odd"),
      h.el(
        "div",
        h.el("button").on("click", { tag: "Inc" }).children("+"),
        h.el("button").on("click", { tag: "Add" }).children("add"),
        h.el("button").on("click", { tag: "Rename" }).children("rename"),
        h.el("button").on("click", { tag: "Command" }).children("command"),
      ),
      h.show(model.count >= 2, () => h.el("p", "big")),
      h.el(
        "ul",
        h.for(model.items, (item) => h.el("li", item.title)),
      ),
    );
  },
}).make();

const container = document.createElement("section");
document.body.appendChild(container);

const app = mount(App, {}, container);
assert.equal(container.childElementCount, 1, "mount draws before it returns");
assert.equal(container.querySelector("h1")?.textContent, "counter");
const countNode = container.querySelectorAll("span")[0]?.firstChild;
const heading = container.querySelector("h1");
const item = container.querySelector("li");

assert.equal(runs, 1);
assert.equal(initCommands, 1);
assert.equal(countNode?.textContent, "count: 0");
assert.equal(container.querySelector("p"), null);

const click = (index) => {
  const button = container.querySelectorAll("button")[index];
  assert.ok(button);
  button.dispatchEvent(new window.Event("click"));
};

click(0);
assert.equal(container.querySelectorAll("span")[0]?.textContent, "count: 1");
assert.equal(container.querySelectorAll("span")[1]?.textContent, "odd");
assert.equal(container.querySelector("h1"), heading);
assert.equal(container.querySelectorAll("span")[0]?.firstChild, countNode);
assert.equal(runs, 2);

click(0);
assert.equal(container.querySelectorAll("span")[0]?.textContent, "count: 2");
assert.equal(container.querySelector("p")?.textContent, "big");
assert.equal(container.querySelector("li"), item);

click(1);
assert.deepEqual(
  [...container.querySelectorAll("li")].map((row) => row.textContent),
  ["item 1", "item 0"],
);
assert.equal(container.querySelectorAll("li")[1], item);

click(2);
assert.deepEqual(
  [...container.querySelectorAll("li")].map((row) => row.textContent),
  ["item 1!", "item 0"],
);
assert.equal(container.querySelectorAll("span")[0]?.textContent, "count: 2");

click(3);
assert.equal(commands, 1);
assert.equal(container.querySelectorAll("span")[0]?.textContent, "count: 2");
assert.deepEqual(
  app.log.map((entry) => entry.message.tag),
  ["Inc", "Inc", "Add", "Rename", "Command"],
);

const server = renderServer(App, {});
assert.match(server.html, /count: 0/);
assert.equal(initCommands, 1);

const html = document.createElement("div");
html.innerHTML = server.html;
const root = document.createElement("div");
root.append(...html.childNodes);
document.body.appendChild(root);

const hydratedCount = root.querySelectorAll("span")[0]?.firstChild;
const hydratedItem = root.querySelector("li");
const before = root.innerHTML;
const runsBefore = runs;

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
const hydrated = mount(App, {}, root, { hydrate: true, model: server.model });
document.createElement = createElement;
document.createTextNode = createTextNode;
document.createComment = createComment;

assert.equal(created, 0);
assert.equal(root.innerHTML, before);
assert.equal(root.querySelectorAll("span")[0]?.firstChild, hydratedCount);
assert.equal(root.querySelector("li"), hydratedItem);
assert.equal(runs - runsBefore, 1);
assert.equal(initCommands, 1);

hydrated.dispatch({ tag: "Inc" });
assert.equal(root.querySelectorAll("span")[0]?.textContent, "count: 1");
assert.equal(root.querySelectorAll("span")[0]?.firstChild, hydratedCount);

console.log(`runtime: values, keys, show, commands, ssr + adopt, ${app.log.length} messages`);
