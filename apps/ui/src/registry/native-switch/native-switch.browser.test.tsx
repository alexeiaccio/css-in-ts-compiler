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

const settle = (): Promise<void> => Promise.resolve();

const pointer = (element: Element, type: string, clientX: number, clientY?: number): void => {
  const box = element.getBoundingClientRect();
  element.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY: clientY ?? box.top + box.height / 2,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
    }),
  );
};

const colourOf = (shadow: string): string | undefined =>
  /(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]*\)/i.exec(shadow)?.[0];

const at = (element: HTMLElement): number =>
  parseFloat(element.style.getPropertyValue("--forms-at"));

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

it("draws the flip on a plain checkbox: a ::before thumb that crosses to the trailing side", async () => {
  mount(() => <NativeControls />);
  const flip = document.querySelector("input[role=switch]:not([switch])") as HTMLInputElement;
  const other = document.querySelector("input[type=radio]") as HTMLInputElement;
  const style = getComputedStyle(flip);
  const thumb = getComputedStyle(flip, "::before");
  expect(flip.type).toBe("checkbox");
  expect(style.appearance).toBe("none");
  expect(style.justifyContent).toBe("flex-start");
  expect(style.display).toContain("flex");
  expect(parseFloat(thumb.width)).toBeGreaterThan(0);
  expect(parseFloat(style.width)).toBeCloseTo(1.8 * parseFloat(style.height), 1);
  const accent = getComputedStyle(other).backgroundColor;
  const off = thumb.backgroundColor;
  expect(off).not.toBe(style.backgroundColor);
  await userEvent.click(flip);
  expect(flip.checked).toBe(true);
  await vi.waitFor(() => expect(getComputedStyle(flip).backgroundColor).toBe(accent));
  expect(getComputedStyle(flip).justifyContent).toBe("flex-end");
  expect(getComputedStyle(flip, "::before").backgroundColor).not.toBe(off);
  flip.disabled = true;
  expect(getComputedStyle(flip).opacity).toBe("0.55");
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

it("drags the fallback rail: past the midpoint it turns on once, and the platform's click changes nothing", async () => {
  const turns: boolean[] = [];
  mount(() => (
    <>
      <NativeSwitch defaultValue onValueChange={() => {}}>
        On
      </NativeSwitch>
      <NativeSwitch onValueChange={(checked) => turns.push(checked)}>Wi-Fi</NativeSwitch>
    </>
  ));
  const [settled, target] = [...document.querySelectorAll("input")] as HTMLInputElement[];
  if (settled === undefined || target === undefined) {
    throw new Error("the starter did not render two switches");
  }
  expect(hasNativeSwitch()).toBe(false);
  const box = target.getBoundingClientRect();

  const line = colourOf(getComputedStyle(target).boxShadow);
  const accent = colourOf(getComputedStyle(settled).boxShadow);
  expect(line).toBeDefined();
  expect(accent).toBeDefined();
  expect(accent).not.toBe(line);

  pointer(target, "pointerdown", box.left + box.width * 0.15);
  pointer(target, "pointermove", box.left + box.width * 0.3);
  await settle();
  expect(target.dataset["formsSide"]).toBe("off");
  expect(at(target)).toBeCloseTo(box.height * 0.3, 0);
  const before = getComputedStyle(target).boxShadow;
  expect(before).toContain(line);
  expect(before).not.toContain(accent);

  pointer(target, "pointermove", box.left + box.width * 0.85);
  await settle();
  expect(target.dataset["formsSide"]).toBe("on");
  const past = getComputedStyle(target).boxShadow;
  expect(past).toContain(accent);
  expect(past).not.toBe(before);

  pointer(target, "pointerup", box.left + box.width * 0.85);
  await settle();
  expect(target.checked).toBe(true);
  expect(turns).toEqual([true]);
  expect(target.dataset["formsSide"]).toBeUndefined();
  expect(target.style.getPropertyValue("--forms-at")).toBe("");

  target.click();
  await settle();
  expect(target.checked).toBe(true);
  expect(turns).toEqual([true]);
});

it("a drag that comes back before the midpoint commits nothing and still swallows the click", async () => {
  const turns: boolean[] = [];
  mount(() => <NativeSwitch onValueChange={(checked) => turns.push(checked)}>Wi-Fi</NativeSwitch>);
  const element = input();
  const box = element.getBoundingClientRect();

  pointer(element, "pointerdown", box.left + box.width * 0.15);
  pointer(element, "pointermove", box.left + box.width * 0.85);
  pointer(element, "pointermove", box.left + box.width * 0.3);
  await settle();
  expect(element.dataset["formsSide"]).toBe("off");

  pointer(element, "pointerup", box.left + box.width * 0.3);
  await settle();
  expect(element.checked).toBe(false);
  expect(turns).toEqual([]);
  element.click();
  expect(element.checked).toBe(false);
  expect(turns).toEqual([]);
});

it("a press that does not travel is the platform's click, not a drag", async () => {
  const turns: boolean[] = [];
  mount(() => <NativeSwitch onValueChange={(checked) => turns.push(checked)}>Wi-Fi</NativeSwitch>);
  const element = input();
  const box = element.getBoundingClientRect();

  pointer(element, "pointerdown", box.left + box.width * 0.5);
  pointer(element, "pointermove", box.left + box.width * 0.52);
  pointer(element, "pointerup", box.left + box.width * 0.52);
  await settle();
  expect(element.dataset["formsSide"]).toBeUndefined();
  await userEvent.click(element);
  expect(element.checked).toBe(true);
  expect(turns).toEqual([true]);
});

it("a lost pointer puts the rail and the value back", async () => {
  const turns: boolean[] = [];
  mount(() => <NativeSwitch onValueChange={(checked) => turns.push(checked)}>Wi-Fi</NativeSwitch>);
  const element = input();
  const box = element.getBoundingClientRect();

  pointer(element, "pointerdown", box.left + box.width * 0.15);
  pointer(element, "pointermove", box.left + box.width * 0.85);
  await settle();
  expect(element.dataset["formsSide"]).toBe("on");

  pointer(element, "pointercancel", box.left + box.width * 0.85);
  await settle();
  expect(element.checked).toBe(false);
  expect(turns).toEqual([]);
  expect(element.dataset["formsSide"]).toBeUndefined();
  expect(element.style.getPropertyValue("--forms-at")).toBe("");

  await userEvent.click(element);
  expect(element.checked).toBe(true);
  expect(turns).toEqual([true]);
});

it("measures the fraction from the leading edge, so the rail drags in :dir(rtl) too", async () => {
  mount(() => (
    <div dir="rtl">
      <NativeSwitch onValueChange={() => {}}>Wi-Fi</NativeSwitch>
    </div>
  ));
  const element = input();
  expect(getComputedStyle(element).direction).toBe("rtl");
  const box = element.getBoundingClientRect();

  pointer(element, "pointerdown", box.right - 4);
  pointer(element, "pointermove", box.right - box.width * 0.85);
  await settle();
  expect(at(element)).toBeCloseTo(box.height * 0.85, 0);
  expect(element.dataset["formsSide"]).toBe("on");

  pointer(element, "pointerup", box.right - box.width * 0.85);
  await settle();
  expect(element.checked).toBe(true);
});

it("a drag released outside the rail commits once and leaves the next click to the platform", async () => {
  const turns: boolean[] = [];
  mount(() => <NativeSwitch onValueChange={(checked) => turns.push(checked)}>Wi-Fi</NativeSwitch>);
  const element = input();
  expect(hasNativeSwitch()).toBe(false);
  const box = element.getBoundingClientRect();
  const pairs: string[] = [];
  element.addEventListener("input", () => pairs.push("input"));
  element.addEventListener("change", () => pairs.push("change"));

  pointer(element, "pointerdown", box.left + box.width * 0.15);
  pointer(element, "pointermove", box.left + box.width * 0.85, box.top - 60);
  pointer(element, "pointerup", box.left + box.width * 0.85, box.top - 60);
  await settle();
  expect(element.checked).toBe(true);
  expect(turns).toEqual([true]);
  expect(pairs).toEqual(["input", "change"]);
  expect(element.dataset["formsSide"]).toBeUndefined();
  expect(element.style.getPropertyValue("--forms-at")).toBe("");

  const text = element.closest("label")?.querySelector('[data-part="label"]');
  if (!(text instanceof HTMLElement)) {
    throw new Error("the starter did not render a label");
  }
  await userEvent.click(text);
  expect(element.checked).toBe(false);
  expect(turns).toEqual([true, false]);

  element.focus();
  await userEvent.keyboard(" ");
  expect(element.checked).toBe(true);
  expect(turns).toEqual([true, false, true]);
});
