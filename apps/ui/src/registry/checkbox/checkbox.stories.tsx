// The checkbox's stories: a box, a check and the label beside it, in the two shapes the primitive has — on or off, and the
// tri-state the host asks for with `allowMixed`.
import { createSignal } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Meta, Story } from "@cssints/stories";
import * as css from "cssints" with { type: "cssints" };

import { t } from "../theme.ts" with { type: "cssints" };
import { Checkbox, type CheckboxProps } from "./checkbox.tsx";

const meta = {
  title: "Checkbox",
  component: Checkbox,
  args: { children: "Send me the changelog", defaultValue: "false" },
  argTypes: {
    disabled: { type: "boolean" },
    readOnly: { type: "boolean" },
  },
} satisfies Meta<CheckboxProps>;
export default meta;

export const Off: Story<CheckboxProps> = {};

export const On: Story<CheckboxProps> = { args: { defaultValue: "true" } };

export const Disabled: Story<CheckboxProps> = { args: { disabled: true } };

// The tri-state: `mixed` is announced as `aria-checked="mixed"`, and the box paints the dash instead of the tick.
export const Mixed: Story = {
  render: () => {
    const [checked, setChecked] = createSignal<"true" | "false" | "mixed">("mixed");
    return (
      <Checkbox allowMixed value={checked()} onValueChange={setChecked}>
        {checked() === "mixed" ? "Some items" : "All items"}
      </Checkbox>
    );
  },
};

const nativeRow = css.cn(
  css.display("inline-flex"),
  css.alignItems("center"),
  css.gap(t.space._2),
  css.fontSize(t.font.size),
  css.color(t.color.text),
  css.cursor("pointer"),
);
const nativeBox = css.cn(
  css.width("1.25rem"),
  css.height("1.25rem"),
  css.accentColor(t.color.highlight),
  css.cursor("pointer"),
);

const NativeCheckbox = (props: CheckboxProps): JSX.Element => (
  <label class={nativeRow}>
    <input
      type="checkbox"
      class={nativeBox}
      defaultChecked={props.defaultValue === "true"}
      disabled={props.disabled}
    />
    {props.children}
  </label>
);

// The recipe (docs/hosts.md): `<input type=checkbox>` is the checkbox. The platform owns the box, the keyboard, the
// label, the form value and `:checked`; the tri-state is the `indeterminate` property, not an attribute. The primitive
// stays for a design that cannot use the native box (a custom box with a checked state the input cannot carry).
export const Native: Story<CheckboxProps> = { render: (args) => <NativeCheckbox {...args} /> };
