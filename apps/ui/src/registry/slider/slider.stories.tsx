// The slider's stories: a rail, a fill and the thumb the primitive announces as `role="slider"`. The orientation is the
// primitive's; a page sets a vertical rail's height.
import { createSignal } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Meta, Story } from "@cssints/stories";
import * as css from "cssints" with { type: "cssints" };

import { t } from "../theme.ts" with { type: "cssints" };
import { Slider } from "./slider.tsx";

const meta = { title: "Slider" } satisfies Meta;
export default meta;

export const Horizontal: Story = {
  render: () => {
    const [volume, setVolume] = createSignal(4);
    return <Slider label="Volume" value={volume()} onValueChange={setVolume} />;
  },
};

export const Vertical: Story = {
  render: () => (
    <div class="demo-row">
      <Slider label="Zoom" min={1} max={4} defaultValue={2} orientation="vertical" />
    </div>
  ),
};

// A range the host owns: two bounds and a step, as the primitive takes them.
export const Range: Story = {
  render: () => <Slider label="Opacity" min={0} max={100} step={10} defaultValue={50} />,
};

const nativeField = css.cn(
  css.display("grid"),
  css.gap(t.space._1),
  css.inlineSize("100%"),
  css.fontSize(t.font.size),
  css.color(t.color.text),
);
const nativeRange = css.cn(
  css.inlineSize("100%"),
  css.accentColor(t.color.highlight),
  css.cursor("pointer"),
);

const NativeSlider = (): JSX.Element => (
  <label class={nativeField}>
    Volume
    <input type="range" min="0" max="100" step="1" value="40" class={nativeRange} />
  </label>
);

// The recipe (docs/hosts.md): `<input type=range>` is the slider. The role, the value mapping, the arrows, Home/End,
// PageUp/PageDown, the vertical form and the accessibility tree are the platform's, and `accent-color` colours the track
// and the thumb; a rail and a thumb of the design's own keep the primitive, since CSS has no standard `::track`/`::thumb`.
export const Native: Story = { render: () => <NativeSlider /> };
