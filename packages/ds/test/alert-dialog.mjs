import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { mount, replay } = await import("../src/runtime/index.ts");
const { AlertDialog } = await import("../src/alert-dialog.ts");

const calls = { confirm: 0, cancel: 0 };

const props = {
  id: "alert",
  title: "Discard notes?",
  description: "The notes will be lost, and this cannot be undone.",
  children: "Keep editing, or discard the notes for good.",
  trigger: "Discard notes",
  cancel: "Keep editing",
  confirm: "Discard",
  onConfirm: () => {
    calls.confirm += 1;
  },
  onCancel: () => {
    calls.cancel += 1;
  },
};

const container = document.createElement("section");
document.body.appendChild(container);
const app = mount(AlertDialog, props, container);

const trigger = container.querySelector('[data-part="trigger"]');
const dialog = container.querySelector('[data-part="dialog"]');
const backdrop = container.querySelector('[data-part="backdrop"]');
const cancel = container.querySelector('[data-part="cancel"]');
const confirm = container.querySelector('[data-part="confirm"]');

assert.ok(trigger instanceof window.HTMLButtonElement);
assert.ok(dialog instanceof window.HTMLElement);
assert.ok(backdrop instanceof window.HTMLElement);
assert.ok(cancel instanceof window.HTMLButtonElement);
assert.ok(confirm instanceof window.HTMLButtonElement);

assert.equal(dialog.getAttribute("role"), "alertdialog");
assert.equal(dialog.getAttribute("aria-describedby"), "alert-description");
assert.equal(dialog.getAttribute("aria-labelledby"), "alert-title");
assert.equal(dialog.hasAttribute("hidden"), true);
assert.equal(trigger.getAttribute("aria-expanded"), "false");

trigger.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, true);
assert.equal(dialog.hasAttribute("hidden"), false);
assert.equal(dialog.getAttribute("aria-modal"), "true");
assert.equal(document.activeElement, cancel);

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
assert.equal(document.activeElement, cancel);
assert.equal(pressTab(true), false);
assert.equal(document.activeElement, confirm);

dialog.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
assert.equal(app.model().open, false);
assert.equal(calls.cancel, 1);
assert.equal(document.activeElement, trigger);

trigger.dispatchEvent(new window.Event("click"));
backdrop.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, true);
assert.equal(calls.cancel, 1);
confirm.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, false);
assert.equal(calls.confirm, 1);
assert.equal(calls.cancel, 1);
assert.equal(document.activeElement, trigger);

trigger.dispatchEvent(new window.Event("click"));
cancel.dispatchEvent(new window.Event("click"));
assert.equal(app.model().open, false);
assert.equal(calls.cancel, 2);
assert.equal(calls.confirm, 1);

const messages = app.log.map((entry) => entry.message);
assert.deepEqual(
  messages.map((message) => message.type),
  ["open", "tab", "tab", "tab", "escape", "open", "backdrop", "confirm", "open", "close"],
);
assert.deepEqual(replay(AlertDialog, props, messages), app.model());
assert.equal(calls.confirm, 1);
assert.equal(calls.cancel, 2);

app.rewind(0);
assert.equal(app.model().open, true);
assert.equal(dialog.hasAttribute("hidden"), false);
assert.equal(app.log.length, 1);
assert.deepEqual(
  replay(
    AlertDialog,
    props,
    app.log.map((entry) => entry.message),
  ),
  app.model(),
);

app.rewind(-1);
assert.equal(app.model().open, false);
assert.equal(app.log.length, 0);
assert.equal(dialog.hasAttribute("hidden"), true);

const opened = document.createElement("section");
document.body.appendChild(opened);
const started = mount(AlertDialog, { ...props, id: "started-alert", defaultOpen: true }, opened);
assert.equal(started.model().open, true);
assert.equal(document.activeElement, opened.querySelector('[data-part="cancel"]'));

console.log(
  "alert dialog: role, describedby, least destructive focus, trap, no backdrop close, replay",
);
