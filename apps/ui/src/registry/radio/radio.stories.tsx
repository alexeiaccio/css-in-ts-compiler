// The radio group's stories: one checked value, arrows move and check. The group is vertical or horizontal, and the skin
// paints the ring from the primitive's focus state.
import { createSignal } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Meta, Story } from "@cssints/stories";
import * as css from "cssints" with { type: "cssints" };

import { t } from "../theme.ts" with { type: "cssints" };
import { RadioGroup } from "./radio.tsx";

const meta = { title: "Radio" } satisfies Meta;
export default meta;

export const Vertical: Story = {
  render: () => {
    const [value, setValue] = createSignal("standard");
    return (
      <RadioGroup
        values={["standard", "express", "pickup"]}
        value={value()}
        onValueChange={setValue}
        orientation="vertical"
      >
        {(option) => option}
      </RadioGroup>
    );
  },
};

export const Horizontal: Story = {
  render: () => (
    <RadioGroup values={["day", "week", "month"]} defaultValue="week" orientation="horizontal">
      {(option) => option}
    </RadioGroup>
  ),
};

const nativeGroup = css.cn(
  css.display("flex"),
  css.flexDirection("column"),
  css.gap(t.space._2),
  css.margin("0"),
  css.padding("0"),
  css.border("0"),
);
const nativeLegend = css.cn(css.padding("0"), css.fontSize(t.font.size), css.color(t.color.muted));
const nativeItem = css.cn(
  css.display("inline-flex"),
  css.alignItems("center"),
  css.gap(t.space._2),
  css.fontSize(t.font.size),
  css.color(t.color.text),
  css.cursor("pointer"),
);
const nativeDot = css.cn(css.accentColor(t.color.highlight), css.cursor("pointer"));

const plans = ["standard", "express", "pickup"] as const;

const NativeRadio = (): JSX.Element => (
  <fieldset class={nativeGroup}>
    <legend class={nativeLegend}>Delivery</legend>
    {plans.map((plan) => (
      <label class={nativeItem}>
        <input
          type="radio"
          name="native-plan"
          value={plan}
          class={nativeDot}
          defaultChecked={plan === "standard"}
        />
        {plan}
      </label>
    ))}
  </fieldset>
);

// The recipe (docs/hosts.md): one `name` is one group. The arrows, the single tab stop, the form value and the group
// semantics are the platform's (`fieldset`/`legend` name the group), and the primitive stays for a custom dot the native
// radio cannot carry.
export const Native: Story = { render: () => <NativeRadio /> };
