import { type Accessor, createSignal } from "solid-js";
import { createControllable } from "./controllable";
import { type Feedback, createFeedback } from "./feedback";

export interface NativeSwitchOptions {
  /**
   * Controlled: the host owns the state and this is the only thing that changes
   * it. A getter (`() => checked()`) is read on every access, so a host signal
   * moves a switch already built; a plain boolean is read once.
   */
  readonly value?: boolean | (() => boolean) | undefined;
  /** Uncontrolled starting state; ignored while `value` is set. */
  readonly defaultValue?: boolean;
  readonly disabled?: boolean;
  /**
   * Not a property of a checkbox in HTML: the platform's turn is undone and
   * nothing changes, which is what `aria-readonly` announces.
   */
  readonly readOnly?: boolean;
  /**
   * A request to change the state, called when the intent differs from the
   * current value. Uncontrolled it is accepted; controlled the host may ignore it.
   */
  readonly onValueChange?: (checked: boolean) => void;
  /** A user's turn: `latch` when it lands on, `release` when it lands off. */
  readonly feedback?: Feedback | undefined;
}

/**
 * Spread onto an `<input>`: the platform's own switch, `input[type=checkbox][switch]`.
 * `switch` is `true` rather than `""` because a browser that ships the attribute
 * exposes it as a boolean property, and `""` would read as off there.
 */
export interface NativeSwitchProps {
  readonly "data-part": string;
  readonly type: "checkbox";
  readonly switch: true;
  readonly role: "switch";
  readonly checked: boolean;
  readonly disabled: true | undefined;
  readonly "aria-readonly": "true" | undefined;
  readonly onChange: (event: Event) => void;
}

export interface NativeSwitch {
  readonly checked: Accessor<boolean>;
  readonly disabled: Accessor<boolean>;
  readonly readOnly: Accessor<boolean>;
  readonly setChecked: (checked: boolean) => void;
  readonly setDisabled: (value: boolean) => void;
  readonly toggle: () => void;
  readonly inputProps: NativeSwitchProps;
}

/**
 * The native half of the platform choice in
 * `packages/headless/docs/apg-platform-features.md`: an
 * `<input type=checkbox switch>` that a browser with the `switch` attribute
 * draws as a switch, a checkbox everywhere else, with `role=switch` so the
 * meaning survives either way. The keyboard, the label association, the form
 * value and the autofill are the platform's, so this primitive has no key
 * handlers and no `checked` attribute that fights the DOM property.
 *
 * `createSwitch` is the other half: a `role=switch` on any element, which is
 * what a host styles itself. The state API is the same, so a host swaps the
 * markup and keeps its state.
 *
 * There is no `enterToggles` (a checkbox does not answer Enter) and no
 * `focused` (the platform's focus is `:focus-visible` in CSS).
 */
export const createNativeSwitch = (options: NativeSwitchOptions = {}): NativeSwitch => {
  const hostValue = (): boolean | undefined =>
    typeof options.value === "function" ? options.value() : options.value;
  const [checked, requestChecked] = createControllable<boolean>({
    value: hostValue,
    initial: options.defaultValue ?? false,
    onChange: () => options.onValueChange,
  });
  const [disabled, setDisabledState] = createSignal(options.disabled === true);
  const readOnly = (): boolean => options.readOnly === true;
  const blocked = (): boolean => disabled() || readOnly();
  const feedback = createFeedback(() => options.feedback);

  const toggle = (): void => {
    if (blocked()) {
      return;
    }
    const next = !checked();
    requestChecked(next);
    feedback.turn(next);
  };

  return {
    checked,
    disabled,
    readOnly,
    setChecked: (value) => {
      requestChecked(value);
    },
    setDisabled: (value) => {
      setDisabledState(value);
    },
    toggle,
    inputProps: {
      "data-part": "switch",
      type: "checkbox",
      switch: true,
      role: "switch",
      get checked() {
        return checked();
      },
      get disabled() {
        return disabled() ? (true as const) : undefined;
      },
      get "aria-readonly"() {
        return readOnly() ? ("true" as const) : undefined;
      },
      onChange: (event) => {
        const input = event.currentTarget;
        if (!(input instanceof HTMLInputElement)) {
          return;
        }
        if (blocked()) {
          input.checked = checked();
          return;
        }
        const next = input.checked;
        requestChecked(next);
        if (hostValue() !== undefined) {
          input.checked = checked();
        }
        feedback.turn(next);
      },
    },
  };
};
