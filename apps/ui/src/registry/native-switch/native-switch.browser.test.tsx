import type { JSX } from "@solidjs/web";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import { userEvent } from "vite-plus/test/browser";
import { hasNativeSwitch } from "@cssints/forms/runtime";

import { NativeControls } from "./native-controls.tsx";
import { NativeSwitch } from "./native-switch.tsx";

afterEach(() => {
  document.body.replaceChildren();
});

const input = (): HTMLInputElement => {
  const element = document.querySelector("input");
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("the starter did not render an input");
  }
  return element;
};

const mount = (view: () => JSX.Element): void => {
  const root = document.createElement("div");
  document.body.append(root);
  render(view, root);
};

const em = (element: Element, ratio: number): number =>
  ratio * parseFloat(getComputedStyle(element).fontSize);

it("is the platform's control: a checkbox with the switch attribute, labelled by its text", () => {
  mount(() => <NativeSwitch defaultValue>Wi-Fi</NativeSwitch>);
  const element = input();
  expect(element.type).toBe("checkbox");
  expect(element.hasAttribute("switch")).toBe(true);
  expect(element.getAttribute("role")).toBe("switch");
  expect(element.labels?.[0]?.textContent?.trim()).toBe("Wi-Fi");
});

it("asks the platform, once: Chrome has no switch of its own", () => {
  expect(hasNativeSwitch()).toBe(false);
  Object.defineProperty(HTMLInputElement.prototype, "switch", {
    configurable: true,
    value: false,
  });
  try {
    expect(hasNativeSwitch()).toBe(true);
  } finally {
    Reflect.deleteProperty(HTMLInputElement.prototype, "switch");
  }
  expect(hasNativeSwitch()).toBe(false);
});

it("draws the rail where the engine draws no switch: a thumb of the surface, a track, twice as wide as tall", () => {
  mount(() => <NativeSwitch>Wi-Fi</NativeSwitch>);
  const element = input();
  const style = getComputedStyle(element);
  expect(style.appearance).toBe("none");
  expect(parseFloat(style.height)).toBeCloseTo(em(element, 1.1), 1);
  expect(parseFloat(style.width)).toBeCloseTo(2 * parseFloat(style.height), 1);
  expect(parseFloat(style.borderRadius)).toBeCloseTo(parseFloat(style.height), 1);
  expect(style.backgroundColor).toBe("rgb(255, 255, 255)");
  expect(style.boxShadow).toContain("inset");
});

it("moves the thumb to the trailing side and the accent to the leading one when it is on", async () => {
  mount(() => <NativeSwitch>Wi-Fi</NativeSwitch>);
  const element = input();
  const off = getComputedStyle(element);
  const offShadow = off.boxShadow;
  const offBackground = off.backgroundColor;
  await userEvent.click(element);
  const on = getComputedStyle(element);
  expect(on.boxShadow).not.toBe(offShadow);
  expect(on.boxShadow).toContain("inset");
  expect(on.backgroundColor).toBe(offBackground);
});

it("keeps the platform's switch where the engine has one, and its accent", () => {
  Object.defineProperty(HTMLInputElement.prototype, "switch", {
    configurable: true,
    value: false,
  });
  try {
    mount(() => <NativeSwitch>Wi-Fi</NativeSwitch>);
    const element = input();
    const style = getComputedStyle(element);
    expect(element.classList.contains("_forms-rail")).toBe(false);
    expect(style.appearance).toBe("auto");
    expect(style.boxShadow).toBe("none");
  } finally {
    Reflect.deleteProperty(HTMLInputElement.prototype, "switch");
  }
});

it("draws a checkbox, a radio and a range from the same theme", async () => {
  mount(() => <NativeControls />);
  const box = document.querySelector("input[type=checkbox]") as HTMLInputElement;
  const [on, off] = [...document.querySelectorAll("input[type=radio]")] as HTMLInputElement[];
  const range = document.querySelector("input[type=range]") as HTMLInputElement;
  const boxStyle = getComputedStyle(box);
  expect(boxStyle.appearance).toBe("none");
  expect(parseFloat(boxStyle.width)).toBeCloseTo(em(box, 1.1), 1);
  expect(parseFloat(boxStyle.height)).toBeCloseTo(em(box, 1.1), 1);
  expect(parseFloat(boxStyle.borderRadius)).toBeCloseTo(em(box, 0.25), 1);
  expect(boxStyle.backgroundColor).toBe("rgb(255, 255, 255)");
  expect(boxStyle.backgroundImage).toBe("none");
  const surface = boxStyle.backgroundColor;
  const accent = getComputedStyle(on!).backgroundColor;
  expect(accent).not.toBe(surface);
  await userEvent.click(box);
  expect(box.checked).toBe(true);
  await vi.waitFor(() => expect(getComputedStyle(box).backgroundColor).toBe(accent));
  expect(getComputedStyle(box).backgroundImage).toContain("url(");
  box.indeterminate = true;
  expect(getComputedStyle(box).backgroundColor).toBe(accent);
  expect(getComputedStyle(box).backgroundImage).toContain("linear-gradient");
  box.indeterminate = false;
  box.disabled = true;
  expect(getComputedStyle(box).opacity).toBe("0.55");
  expect(getComputedStyle(box).cursor).toBe("not-allowed");
  box.disabled = false;
  expect(getComputedStyle(on!).backgroundColor).toBe(accent);
  expect(getComputedStyle(on!).boxShadow).toContain("inset");
  expect(getComputedStyle(on!).boxShadow).toContain("rgb(255, 255, 255)");
  expect(getComputedStyle(off!).backgroundColor).toBe(surface);
  expect(getComputedStyle(off!).boxShadow).toBe("none");
  expect(getComputedStyle(range).accentColor).toBe(accent);
});

it("turns on when clicked, and the host hears the turn", async () => {
  const turns: boolean[] = [];
  mount(() => <NativeSwitch onValueChange={(checked) => turns.push(checked)}>Wi-Fi</NativeSwitch>);
  const element = input();
  await userEvent.click(element);
  expect(element.checked).toBe(true);
  expect(turns).toEqual([true]);
});

it("turns on with Space, once: the keyboard is the platform's", async () => {
  mount(() => <NativeSwitch>Wi-Fi</NativeSwitch>);
  const element = input();
  element.focus();
  await userEvent.keyboard(" ");
  expect(element.checked).toBe(true);
  await userEvent.keyboard(" ");
  expect(element.checked).toBe(false);
});

it("keeps a controlled switch where the host put it", async () => {
  const view = (): JSX.Element => {
    const [checked, setChecked] = createSignal(false);
    const [turns, setTurns] = createSignal(0);
    return (
      <NativeSwitch
        value={checked}
        onValueChange={(next) => {
          setTurns(turns() + 1);
          setChecked(next);
        }}
      >
        {`Wi-Fi ${turns()}`}
      </NativeSwitch>
    );
  };
  mount(view);
  const element = input();
  await userEvent.click(element);
  expect(element.checked).toBe(true);
  expect(element.labels?.[0]?.textContent?.trim()).toBe("Wi-Fi 1");
});

it("blocks a disabled control in the platform", () => {
  const turns: boolean[] = [];
  mount(() => (
    <NativeSwitch disabled onValueChange={(checked) => turns.push(checked)}>
      Wi-Fi
    </NativeSwitch>
  ));
  const element = input();
  element.click();
  expect(element.checked).toBe(false);
  expect(element.disabled).toBe(true);
  expect(turns).toEqual([]);
});
