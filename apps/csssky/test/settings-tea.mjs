import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;
globalThis.localStorage = window.localStorage;

const { mount, replay } = await import("@cssints/tea");
const { SettingsPanel } = await import("../src/settings/panel.ts");
const { KEY, apply, hueOf, save } = await import("../src/settings.ts");

const skin = {
  root: "root",
  section: "section",
  heading: "heading",
  legend: "legend",
  hint: "hint",
  row: "row",
  option: "option",
  control: "control",
  slider: "slider",
  swatch: "swatch",
  chips: ["chip-accent", "chip-hover", "chip-strong", "chip-soft"],
  button: "button",
  buttonLabel: "button-label",
  avatarBig: "avatar-big",
  avatarSmall: "avatar-small",
  fieldset: "fieldset",
};

const container = document.createElement("section");
document.body.appendChild(container);
const seeded = mount(SettingsPanel, { skin }, container, {
  model: { hue: 40, mode: "dark", squareButtons: true, squareAvatars: false },
});

const hue = container.querySelector('input[aria-label="Accent hue"]');
const output = container.querySelector('[data-testid="hue"]');
const dark = container.querySelector('input[name="mode"][value="dark"]');
const light = container.querySelector('input[name="mode"][value="light"]');
const boxes = [...container.querySelectorAll('input[type="checkbox"]')];

assert.ok(hue instanceof window.HTMLInputElement);
assert.equal(hue.value, "40");
assert.equal(output?.textContent, "40");
assert.equal(dark?.checked, true);
assert.equal(light?.checked, false);
assert.equal(boxes[0]?.checked, true);
assert.equal(boxes[1]?.checked, false);
assert.equal(container.querySelector('[data-testid="swatch-strong"]')?.className, "chip-strong");

hue.value = "90";
hue.dispatchEvent(new window.Event("input"));
assert.equal(seeded.model().hue, 90);
assert.equal(output?.textContent, "90");
assert.deepEqual(JSON.parse(localStorage.getItem(KEY)), {
  hue: 90,
  mode: "dark",
  squareButtons: true,
  squareAvatars: false,
});
assert.equal(document.documentElement.style.getPropertyValue("--hue-accent"), String(hueOf(90)));
assert.equal(document.documentElement.classList.contains("dark"), true);

light.checked = true;
light.dispatchEvent(new window.Event("change"));
assert.equal(seeded.model().mode, "light");
assert.equal(document.documentElement.classList.contains("light"), true);
assert.equal(document.documentElement.classList.contains("dark"), false);

boxes[1].checked = true;
boxes[1].dispatchEvent(new window.Event("change"));
assert.equal(seeded.model().squareAvatars, true);
assert.equal(document.documentElement.classList.contains("square-avatars"), true);
assert.equal(seeded.log.length, 3);

const undo = () => {
  if (seeded.log.length === 0) return;
  seeded.rewind(seeded.log.length - 2);
  const next = seeded.model();
  save(next);
  apply(next);
};

undo();
assert.equal(seeded.model().squareAvatars, false);
assert.equal(boxes[1].checked, false);
assert.equal(document.documentElement.classList.contains("square-avatars"), false);
assert.equal(seeded.log.length, 2);

undo();
assert.equal(seeded.model().mode, "dark");
assert.equal(dark?.checked, true);
assert.equal(light?.checked, false);
assert.equal(document.documentElement.classList.contains("dark"), true);
assert.equal(seeded.log.length, 1);

hue.value = "12";
hue.dispatchEvent(new window.Event("input"));
assert.equal(seeded.model().hue, 12);
assert.equal(seeded.log.length, 2);
assert.equal(seeded.log[1]?.message.type, "hue");

const freshHost = document.createElement("section");
document.body.appendChild(freshHost);
const fresh = mount(SettingsPanel, { skin }, freshHost);
assert.deepEqual(fresh.model(), {
  hue: 0,
  mode: "system",
  squareButtons: false,
  squareAvatars: false,
});
fresh.dispatch({ type: "hue", value: 33 });
fresh.dispatch({ type: "mode", mode: "dim" });
assert.deepEqual(
  replay(
    SettingsPanel,
    { skin },
    fresh.log.map((entry) => entry.message),
  ),
  fresh.model(),
);

console.log("settings tea: seeded model, inputs, save/apply, undo, replay");
