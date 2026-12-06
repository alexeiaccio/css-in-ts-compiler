import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { createRoot, createSignal, flush } = await import("solid-js");
const { define } = await import("@cssints/tea");
const { createTeaHost } = await import("../src/host.ts");

const Screen = define({
  name: "HostScreen",
  init: () => ({ key: "unset" }),
  update: ($, message) => ({ ...$.model, key: message.key }),
  view: (h, model) => h.el("p").attr("data-testid", "screen").children(String(model.key)),
}).make();

const [key, setKey] = createSignal("a");
const page = document.createElement("section");
document.body.appendChild(page);

let host;
let dispose;
createRoot((teardown) => {
  dispose = teardown;
  host = createTeaHost(Screen, () => ({}), { key, model: (mounted) => ({ key: mounted }) });
  host.attach(page);
});

const screen = () => page.querySelectorAll('[data-testid="screen"]');
assert.equal(host.instance().model().key, "a");
assert.equal(screen().length, 1);
assert.equal(screen()[0].textContent, "a");
const first = host.instance();
const firstPane = screen()[0].parentElement;
assert.equal(page.childElementCount, 1);
assert.equal(page.firstElementChild.childElementCount, 1);

setKey("b");
flush();

assert.equal(host.instance().log.length, 0, "a remount starts with an empty log");
assert.equal(host.instance().model().key, "b");
assert.notEqual(host.instance(), first);
assert.equal(screen().length, 1);
assert.equal(screen()[0].textContent, "b");
assert.equal(firstPane.contains(screen()[0]), false, "the old pane left the page");
assert.equal(page.childElementCount, 1);
assert.equal(page.firstElementChild.childElementCount, 1);

const before = screen()[0].textContent;
first.dispatch({ type: "key", key: "stale" });
flush();
assert.equal(first.model().key, "stale", "the old instance is inert, not thrown away");
assert.equal(
  host.instance().model().key,
  "b",
  "a dispatch into the old instance misses the new one",
);
assert.equal(screen()[0].textContent, before);
assert.equal(screen().length, 1);

setKey("c");
flush();
assert.equal(host.instance().model().key, "c");
assert.equal(screen()[0].textContent, "c");

dispose();
assert.equal(screen().length, 0);

console.log(
  "host tea: keyed remount, fresh model and log, the old instance inert, one screen's nodes",
);
