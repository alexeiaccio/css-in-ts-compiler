import type { JSX } from "@solidjs/web";
import * as css from "cssints" with { type: "cssints" };

import { f } from "./forms.ts" with { type: "cssints" };
import { NativeSwitch } from "./native-switch.tsx";
import { t } from "../theme.ts" with { type: "cssints" };

const row = css.cn(
  css.display("flex"),
  css.flexDirection("column"),
  css.alignItems("flex-start"),
  css.gap(t.space._3),
  css.color(t.color.text),
  css.fontSize(t.font.size),
);

const lab = css.cn(
  css.display("inline-flex"),
  css.alignItems("center"),
  css.gap(t.space._2),
  css.cursor("pointer"),
);

/**
 * The rest of what `@cssints/forms` draws, in one row: a checkbox, a radio pair, the native switch and a range. The
 * elements are the platform's; the box, the dot and the accent are the theme's.
 */
export const NativeControls = (props: { readonly class?: string }): JSX.Element => (
  <div data-part="native-controls" class={css.cn(row, props.class)}>
    <label class={lab}>
      <input type="checkbox" class={css.cn(f.checkbox())} />
      Remember this device
    </label>
    <label class={lab}>
      <input type="radio" name="native-controls" checked class={css.cn(f.radio())} />
      Measurements
    </label>
    <label class={lab}>
      <input type="radio" name="native-controls" class={css.cn(f.radio())} />
      Estimates
    </label>
    <NativeSwitch>Wi-Fi</NativeSwitch>
    <label class={lab}>
      <input type="checkbox" role="switch" class={css.cn(f.flip())} />
      Reduce motion
    </label>
    <label class={lab}>
      <input type="range" min="0" max="100" value="40" class={css.cn(f.range())} />
      Volume
    </label>
  </div>
);
