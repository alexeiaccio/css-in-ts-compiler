import { type NativeSwitch as SwitchController, createNativeSwitch } from "@cssints/headless";
import type { JSX } from "@solidjs/web";
import * as css from "cssints" with { type: "cssints" };
import { Show, onSettled, untrack } from "solid-js";

import { t } from "../theme.ts" with { type: "cssints" };
import { loadSwitchPolyfill } from "./polyfill.ts";

export interface NativeSwitchProps {
  /** The label a click reaches the control through, and the name it is announced by. */
  readonly children?: JSX.Element;
  readonly value?: boolean | (() => boolean) | undefined;
  readonly defaultValue?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly class?: string;
  readonly onValueChange?: (checked: boolean) => void;
  readonly onReady?: (sw: SwitchController) => void;
}

const row = css.cn(
  css.display("inline-flex"),
  css.alignItems("center"),
  css.gap(t.space._2),
  css.color(t.color.text),
  css.fontSize(t.font.size),
  css.cursor("pointer"),
);

const control = css.cn(
  css.margin("0"),
  css.accentColor(t.color.highlight),
  css.cursor("pointer"),
  css.attr("disabled")(css.cursor("not-allowed"), css.opacity("0.55")),
);

/**
 * A switch that is the platform's own control: an `<input type=checkbox switch>`, drawn by the browser where the attribute
 * ships and by `input-switch-polyfill` everywhere else, with `role=switch` on both. The label, the form value, the
 * autofill, Space and the focus ring are the platform's; the tint is `accent-color`, which the polyfill maps to its own
 * `--switch-accent`.
 */
export const NativeSwitch = (props: NativeSwitchProps): JSX.Element => {
  onSettled(() => loadSwitchPolyfill());
  const sw = createNativeSwitch({
    get value() {
      return props.value;
    },
    defaultValue: props.defaultValue,
    disabled: props.disabled,
    readOnly: props.readOnly,
    onValueChange: props.onValueChange,
  });
  untrack(() => props.onReady)?.(sw);
  return (
    <label data-part="native-switch" class={css.cn(row, props.class)}>
      <input {...sw.inputProps} class={control} />
      <Show when={props.children}>
        <span data-part="label">{props.children}</span>
      </Show>
    </label>
  );
};
