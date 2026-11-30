import type { JSX } from "@solidjs/web";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import { userEvent } from "vite-plus/test/browser";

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

it("is the platform's control: a checkbox with the switch attribute, labelled by its text", () => {
  mount(() => <NativeSwitch defaultValue>Wi-Fi</NativeSwitch>);
  const element = input();
  expect(element.type).toBe("checkbox");
  expect(element.hasAttribute("switch")).toBe(true);
  expect(element.getAttribute("role")).toBe("switch");
  expect(element.labels?.[0]?.textContent?.trim()).toBe("Wi-Fi");
});

it("is upgraded by the polyfill where the attribute does not ship, because Chrome has no switch", async () => {
  mount(() => <NativeSwitch>Wi-Fi</NativeSwitch>);
  const element = input();
  await vi.waitFor(() => {
    expect(element.classList.contains("switch")).toBe(true);
    expect(getComputedStyle(element).appearance).toBe("none");
  });
  expect(getComputedStyle(element).width).toBe(
    `${2 * parseFloat(getComputedStyle(element).fontSize)}px`,
  );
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
