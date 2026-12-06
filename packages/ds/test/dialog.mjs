import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { mount, renderServer, replay } = await import("../src/runtime/index.ts");
const { Dialog } = await import("../src/dialog.ts");

const props = {
  id: "demo",
  title: "Add delivery address",
  description: "A modal dialog.",
  children: "The open state is the model.",
  confirm: "Save",
};

const container = document.createElement("section");
document.body.appendChild(container);
const app = mount(Dialog, props, container);

const trigger = container.querySelector('[data-part="trigger"]');
const dialog = container.querySelector('[data-part="dialog"]');
const backdrop = container.querySelector('[data-part="backdrop"]');
const dismiss = container.querySelector('[data-part="dismiss"]');
const confirm = container.querySelector('[data-part="confirm"]');

assert.ok(trigger instanceof window.HTMLButtonElement);
assert.ok(dialog instanceof window.HTMLElement);
assert.ok(backdrop instanceof window.HTMLElement);
assert.ok(dismiss instanceof window.HTMLButtonElement);
assert.ok(confirm instanceof window.HTMLButtonElement);

assert.equal(app.model().open, false);
assert.equal(trigger.getAttribute("aria-expanded"), "false");
assert.equal(trigger.getAttribute("aria-controls"), "demo-dialog");
assert.equal(dialog.hasAttribute("hidden"), true);
assert.equal(dialog.getAttribute("role"), "dialog");
assert.equal(dialog.getAttribute("aria-labelledby"), "demo-title");
assert.equal(dialog.getAttribute("aria-describedby"), "demo-description");
assert.equal(dialog.getAttribute("aria-modal"), null);

trigger.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, true);
assert.equal(trigger.getAttribute("aria-expanded"), "true");
assert.equal(dialog.hasAttribute("hidden"), false);
assert.equal(dialog.getAttribute("aria-modal"), "true");
assert.equal(document.activeElement, dialog);

const pressTab = (shift = false) =>
  dialog.dispatchEvent(
    new window.KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: shift,
      bubbles: true,
      cancelable: true,
    }),
  );

assert.equal(pressTab(), false);
assert.equal(document.activeElement, confirm);
assert.equal(pressTab(), false);
assert.equal(document.activeElement, dismiss);
assert.equal(pressTab(), false);
assert.equal(document.activeElement, confirm);
assert.equal(pressTab(true), false);
assert.equal(document.activeElement, dismiss);
assert.equal(pressTab(true), false);
assert.equal(document.activeElement, confirm);
assert.ok(container.contains(document.activeElement));

dialog.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
assert.equal(app.model().open, false);
assert.equal(dialog.hasAttribute("hidden"), true);
assert.equal(document.activeElement, trigger);

trigger.dispatchEvent(new window.Event("click"));
backdrop.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, false);

trigger.dispatchEvent(new window.Event("click"));
dismiss.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, false);

trigger.dispatchEvent(new window.Event("click"));
confirm.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, false);

const messages = app.log.map((entry) => entry.message);
assert.deepEqual(
  messages.map((message) => message.type),
  [
    "open",
    "tab",
    "tab",
    "tab",
    "tab",
    "tab",
    "escape",
    "open",
    "backdrop",
    "open",
    "close",
    "open",
    "confirm",
  ],
);
assert.deepEqual(replay(Dialog, props, messages), app.model());

app.rewind(2);
assert.equal(app.model().open, true);
assert.equal(dialog.hasAttribute("hidden"), false);
assert.equal(trigger.getAttribute("aria-expanded"), "true");
assert.equal(app.log.length, 3);
assert.deepEqual(
  replay(
    Dialog,
    props,
    app.log.map((entry) => entry.message),
  ),
  app.model(),
);

app.rewind(-1);
assert.equal(app.model().open, false);
assert.equal(dialog.hasAttribute("hidden"), true);
assert.equal(app.log.length, 0);

const fixed = document.createElement("section");
document.body.appendChild(fixed);
const locked = mount(
  Dialog,
  { ...props, id: "locked", dismissable: false, keyboardDismissDisabled: true },
  fixed,
);
const lockedTrigger = fixed.querySelector('[data-part="trigger"]');
const lockedDialog = fixed.querySelector('[data-part="dialog"]');
const lockedBackdrop = fixed.querySelector('[data-part="backdrop"]');

lockedTrigger?.dispatchEvent(new window.Event("click"));
assert.equal(locked.model().open, true);
lockedDialog?.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
assert.equal(locked.model().open, true);
lockedBackdrop?.dispatchEvent(new window.Event("click"));
assert.equal(locked.model().open, true);

const opened = document.createElement("section");
document.body.appendChild(opened);
const started = mount(Dialog, { ...props, id: "started", defaultOpen: true }, opened);
assert.equal(started.model().open, true);
assert.equal(opened.querySelector('[data-part="dialog"]')?.hasAttribute("hidden"), false);
assert.equal(document.activeElement, opened.querySelector('[data-part="dialog"]'));

const serverProps = { ...props, id: "server" };
const server = renderServer(Dialog, serverProps);
assert.match(server.html, /role="dialog"/);
assert.match(server.html, /aria-labelledby="server-title"/);
assert.match(server.html, /hidden="true"/);

const drawn = document.createElement("div");
drawn.innerHTML = server.html;
const root = document.createElement("div");
root.append(...drawn.childNodes);
document.body.appendChild(root);
const before = root.innerHTML;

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
const hydrated = mount(Dialog, serverProps, root, { hydrate: true, model: server.model });
document.createElement = createElement;
document.createTextNode = createTextNode;
document.createComment = createComment;

assert.equal(created, 0);
assert.equal(root.innerHTML, before);
hydrated.dispatch({ type: "open" });
assert.equal(root.querySelector('[data-part="dialog"]')?.hasAttribute("hidden"), false);
assert.equal(root.querySelector('[data-part="trigger"]')?.getAttribute("aria-expanded"), "true");

console.log("dialog: open, escape, backdrop, dismiss, focus, replay, rewind, ssr + adopt");
