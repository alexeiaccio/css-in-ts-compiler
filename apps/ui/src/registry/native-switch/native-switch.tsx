import { type NativeSwitch as SwitchController, createNativeSwitch } from "@cssints/headless";
import { hasNativeSwitch } from "@cssints/forms/runtime";
import type { JSX } from "@solidjs/web";
import * as css from "cssints" with { type: "cssints" };
import { Show, untrack } from "solid-js";

import { f } from "./forms.ts" with { type: "cssints" };
import { t } from "../theme.ts" with { type: "cssints" };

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

const control = css.cn(css.margin("0"), css.cursor("pointer"));

/**
 * A switch that is the platform's own control: an `<input type=checkbox switch>` with `role=switch`, labelled by its
 * text. The label, the form value, autofill, Space and the focus ring are the platform's. Where the engine draws the
 * switch (Safari) it is kept, tinted by the theme's accent; where it does not, `@cssints/forms`' `switch()` draws the
 * rail. `hasNativeSwitch()` is the only way to tell, since CSS cannot ask whether the attribute is implemented.
 */
export const NativeSwitch = (props: NativeSwitchProps): JSX.Element => {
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
  const rail = hasNativeSwitch() ? undefined : f.switch();
  return (
    <label data-part="native-switch" class={css.cn(row, props.class)}>
      <input {...sw.inputProps} class={css.cn(rail, control)} />
      <Show when={props.children}>
        <span data-part="label">{props.children}</span>
      </Show>
    </label>
  );
};
