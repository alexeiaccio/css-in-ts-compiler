import {
  type NativeSwitch,
  type NativeSwitchOptions,
  createNativeSwitch,
} from "../src/native-switch";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { render } from "@solidjs/web";
import { userEvent } from "vite-plus/test/browser";

interface Mounted {
  readonly api: NativeSwitch;
  readonly input: HTMLInputElement;
  readonly requests: boolean[];
  readonly intents: string[];
}

const disposers: Array<() => void> = [];

afterEach(() => {
  for (const dispose of disposers.splice(0)) {
    dispose();
  }
  document.body.replaceChildren();
});

const inputIn = (root: Element = document.body): HTMLInputElement => {
  const input = root.querySelector("input");
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("the switch did not render an input");
  }
  return input;
};

const mount = (options: Omit<NativeSwitchOptions, "onValueChange" | "feedback"> = {}): Mounted => {
  const root = document.createElement("div");
  document.body.append(root);
  const requests: boolean[] = [];
  const intents: string[] = [];
  let api: NativeSwitch | undefined;
  const dispose = render(() => {
    const native = createNativeSwitch({
      ...options,
      onValueChange: (checked) => requests.push(checked),
      feedback: { haptic: (intent) => intents.push(intent) },
    });
    api = native;
    return (
      <label>
        Wi-Fi
        <input {...native.inputProps} />
      </label>
    );
  }, root);
  disposers.push(dispose);
  if (api === undefined) {
    throw new Error("the switch did not build");
  }
  return { api, input: inputIn(root), requests, intents };
};

describe("createNativeSwitch", () => {
  it("renders the platform's switch: a checkbox with the switch attribute and role=switch", () => {
    const { input } = mount();
    flush();
    expect(input.type).toBe("checkbox");
    expect(input.hasAttribute("switch")).toBe(true);
    expect(input.getAttribute("role")).toBe("switch");
    expect(input.getAttribute("data-part")).toBe("switch");
    expect(input.checked).toBe(false);
  });

  it("takes the label as its name, which a div with role=switch cannot", () => {
    const { input } = mount();
    flush();
    expect(input.labels).toHaveLength(1);
    expect(input.labels?.[0]?.textContent?.trim()).toBe("Wi-Fi");
  });

  it("turns on with a click, once, and reports the intent", async () => {
    const { api, input, requests, intents } = mount();
    flush();
    await userEvent.click(input);
    flush();
    expect(input.checked).toBe(true);
    expect(api.checked()).toBe(true);
    expect(requests).toEqual([true]);
    expect(intents).toEqual(["latch"]);
  });

  it("turns on with Space once, not twice: the keyboard is the platform's", async () => {
    const { api, input, requests } = mount();
    flush();
    input.focus();
    await userEvent.keyboard(" ");
    flush();
    expect(input.checked).toBe(true);
    expect(api.checked()).toBe(true);
    expect(requests).toEqual([true]);
    await userEvent.keyboard(" ");
    flush();
    expect(input.checked).toBe(false);
    expect(requests).toEqual([true, false]);
  });

  it("blocks a disabled switch in the platform, so nothing is reported", async () => {
    const { api, input, requests } = mount({ disabled: true });
    flush();
    expect(input.disabled).toBe(true);
    input.click();
    flush();
    expect(input.checked).toBe(false);
    expect(api.checked()).toBe(false);
    expect(requests).toEqual([]);
  });

  it("undoes a read-only turn, which a checkbox has no attribute for", async () => {
    const { api, input, requests } = mount({ readOnly: true });
    flush();
    expect(input.getAttribute("aria-readonly")).toBe("true");
    await userEvent.click(input);
    flush();
    expect(input.checked).toBe(false);
    expect(api.checked()).toBe(false);
    expect(requests).toEqual([]);
  });

  it("keeps a controlled switch where the host put it when the request is ignored", async () => {
    const { input } = mount({ value: false });
    flush();
    await userEvent.click(input);
    flush();
    expect(input.checked).toBe(false);
  });

  it("follows the host's value when the request is accepted", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const dispose = render(() => {
      const [value, setValue] = createSignal(false);
      const native = createNativeSwitch({ value: () => value(), onValueChange: setValue });
      return <input {...native.inputProps} />;
    }, root);
    disposers.push(dispose);
    flush();
    const input = inputIn(root);
    await userEvent.click(input);
    flush();
    expect(input.checked).toBe(true);
  });

  it("writes a programmatic change into the input, and the platform's turn back into the state", () => {
    const { api, input } = mount();
    flush();
    api.setChecked(true);
    flush();
    expect(input.checked).toBe(true);
    api.toggle();
    flush();
    expect(input.checked).toBe(false);
  });
});
