import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";

import type { Meta, Story } from "@cssints/stories";

import { NativeControls } from "./native-controls.tsx";
import { NativeSwitch, type NativeSwitchProps } from "./native-switch.tsx";

const meta = {
  title: "Native switch",
  component: NativeSwitch,
  args: { children: "Wi-Fi", defaultValue: false },
  argTypes: {
    disabled: { type: "boolean" },
    readOnly: { type: "boolean" },
  },
} satisfies Meta<NativeSwitchProps>;
export default meta;

export const Off: Story<NativeSwitchProps> = {};

export const On: Story<NativeSwitchProps> = { args: { defaultValue: true } };

export const Disabled: Story<NativeSwitchProps> = { args: { disabled: true } };

export const ReadOnly: Story<NativeSwitchProps> = { args: { readOnly: true } };

export const Controls: Story<NativeSwitchProps> = {
  render: (): JSX.Element => <NativeControls />,
};

export const Controlled: Story<NativeSwitchProps> = {
  render: (): JSX.Element => {
    const [checked, setChecked] = createSignal(true);
    return (
      <div class="demo-row">
        <NativeSwitch value={checked} onValueChange={setChecked}>
          {checked() ? "Wi-Fi on" : "Wi-Fi off"}
        </NativeSwitch>
      </div>
    );
  },
};
