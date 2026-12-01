import { type NativeSwitch as SwitchController, createNativeSwitch } from "@cssints/headless";
import { attachSwitchDrag, hasNativeSwitch } from "@cssints/forms/runtime";
import type { JSX } from "@solidjs/web";
import * as css from "cssints" with { type: "cssints" };
import { Show, onCleanup, untrack } from "solid-js";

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
 * switch (Safari) it is kept, tinted by the theme's accent, and its own drag is the platform's too; where it does not,
 * `@cssints/forms`' `switch()` draws the rail and `attachSwitchDrag` gives it the pointer gesture — the one thing the
 * sheets cannot own. `hasNativeSwitch()` is the only way to tell, since CSS cannot ask whether the attribute is
 * implemented.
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
  let detach: (() => void) | undefined;
  onCleanup(() => detach?.());
  return (
    <label data-part="native-switch" class={css.cn(row, props.class)}>
      <input
        {...sw.inputProps}
        class={css.cn(rail, control)}
        ref={(element) => {
          detach?.();
          detach =
            rail === undefined || !(element instanceof HTMLInputElement)
              ? undefined
              : attachSwitchDrag(element);
        }}
      />
      <Show when={props.children}>
        <span data-part="label">{props.children}</span>
      </Show>
    </label>
  );
};
