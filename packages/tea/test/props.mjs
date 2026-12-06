import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { define, mount, renderServer } = await import("../src/index.ts");

const Form = define({
  name: "Form",
  init: () => ({ text: "hello", on: true, mode: "a" }),
  update: ($, message) => {
    switch (message.type) {
      case "text":
        return $.set({ ...$.model, text: message.value });
      case "on":
        return $.set({ ...$.model, on: message.on });
      case "mode":
        return $.set({ ...$.model, mode: message.mode });
      default:
        return $.model;
    }
  },
  view: (h, model) =>
    h.el(
      "div",
      h
        .el("input")
        .attr("type", "text")
        .attr("data-part", "text")
        .prop("value", model.text)
        .on("input", (event) => ({
          type: "text",
          value: event.currentTarget.value,
        })),
      h
        .el("input")
        .attr("type", "checkbox")
        .attr("data-part", "on")
        .prop("checked", model.on)
        .on("change", (event) => ({
          type: "on",
          on: event.currentTarget.checked,
        })),
      h
        .el("input")
        .attr("type", "radio")
        .attr("name", "mode")
        .attr("value", "a")
        .attr("data-part", "a")
        .prop("checked", model.mode === "a")
        .on("change", () => ({ type: "mode", mode: "a" })),
      h
        .el("input")
        .attr("type", "radio")
        .attr("name", "mode")
        .attr("value", "b")
        .attr("data-part", "b")
        .prop("checked", model.mode === "b")
        .on("change", () => ({ type: "mode", mode: "b" })),
    ),
}).make();

const container = document.createElement("section");
document.body.appendChild(container);
const app = mount(Form, {}, container);

const text = container.querySelector('[data-part="text"]');
const on = container.querySelector('[data-part="on"]');
const a = container.querySelector('[data-part="a"]');
const b = container.querySelector('[data-part="b"]');

assert.ok(text instanceof window.HTMLInputElement);
assert.ok(on instanceof window.HTMLInputElement);
assert.ok(a instanceof window.HTMLInputElement);
assert.ok(b instanceof window.HTMLInputElement);

assert.equal(text.value, "hello");
assert.equal(on.checked, true);
assert.equal(a.checked, true);
assert.equal(b.checked, false);

text.value = "world";
text.dispatchEvent(new window.Event("input"));
assert.equal(app.model().text, "world");

app.rewind(-1);
assert.equal(text.value, "hello");
assert.equal(app.log.length, 0);

on.checked = false;
on.dispatchEvent(new window.Event("change"));
assert.equal(app.model().on, false);

app.rewind(-1);
assert.equal(on.checked, true);

b.checked = true;
b.dispatchEvent(new window.Event("change"));
assert.equal(app.model().mode, "b");
assert.equal(a.checked, false);
assert.equal(b.checked, true);
assert.equal(app.log.length, 1);

const server = renderServer(Form, {});
assert.match(server.html, /value="hello"/);
assert.match(server.html, /checked/);

const drawn = document.createElement("div");
drawn.innerHTML = server.html;
const root = document.createElement("div");
root.append(...drawn.childNodes);
document.body.appendChild(root);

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
const hydrated = mount(Form, {}, root, { hydrate: true, model: server.model });
document.createElement = createElement;
document.createTextNode = createTextNode;
document.createComment = createComment;

assert.equal(created, 0);
assert.equal(root.querySelector('[data-part="text"]')?.value, "hello");
assert.equal(root.querySelector('[data-part="on"]')?.checked, true);
assert.equal(root.querySelector('[data-part="a"]')?.checked, true);
assert.equal(hydrated.model().mode, "a");

console.log("props: value and checked on input/checkbox/radio, patch, rewind, ssr + adopt");
