import {
  type ActionStep,
  type Driver,
  type Observer,
  type Probe,
  type ScenarioConfig,
  type SpecBridge,
  Unsupported,
  checkUnknownConfigKey,
} from "../scenario";
import type { QuintEvent, QuintModelValue, QuintValue } from "@quint-machine/core";
import { Schema } from "effect";

// oxlint-disable-next-line automation/no-manual-tagged-construction
const specEvent = (
  tag: string,
  params: Record<string, boolean | bigint | string> = {},
): QuintEvent => ({ _tag: tag, ...params });

const PART_CONSTANT = "rail";

/** The rail's own attribute: absent at rest, `on`/`off` while the pointer drags the thumb. */
const SIDE_ATTRIBUTE = "data-forms-side";

/** Scenario `config` -> what the machine is mounted with: the spec models the gesture, and the host's `disabled` is the only knob. */
export interface SwitchDragConfig {
  readonly disabled: boolean;
}

export const switchDragConfig = (config: ScenarioConfig): SwitchDragConfig => {
  let disabled = false;
  for (const [key, raw] of Object.entries(config)) {
    if (key === "disabled" && typeof raw === "boolean") {
      disabled = raw;
    } else {
      checkUnknownConfigKey(key, raw);
    }
  }
  return { disabled };
};

/** The 4 px threshold the spec and the kit share: `MOVE_PX` in `specs/patterns/switch-drag.qnt`, `DRAG_PX` in canvas-math. */
export const SWITCH_DRAG_PX = 4;

/** One move: how far the pointer travelled since the press, and which side of the rail's midpoint it is on. */
export interface SwitchDragMove {
  readonly distance: number;
  readonly pastMidpoint: boolean;
}

const MoveValue = Schema.Struct({ distance: Schema.Number, pastMidpoint: Schema.Boolean });

const moveOf = (value: Schema.Json | undefined): SwitchDragMove => {
  if (!Schema.is(MoveValue)(value)) {
    throw new Unsupported(`move ${JSON.stringify(value)}`);
  }
  return { distance: value.distance, pastMidpoint: value.pastMidpoint };
};

const partOf = (target: string): string => target.replace(/:0$/, "");

const sideOf = (phase: QuintValue | undefined, crossed: QuintValue | undefined): string | null =>
  phase === "dragging" ? (crossed === true ? "on" : "off") : null;

/** The context the machine's driver reads: the spec's variables, and the threshold as the machine's one setting. */
export interface SwitchDragContext {
  readonly checked: boolean;
  readonly from: boolean;
  readonly moved: boolean;
  readonly crossed: boolean;
  readonly suppressed: boolean;
  readonly disabled: boolean;
  readonly threshold: number;
}

/**
 * The machine's events, as `packages/forms/src/switch-drag.ts` declares them. The bridge owns the vocabulary both
 * targets share, so a scenario step becomes a spec event here and the same step becomes a machine event in
 * `switchDragDriver`; the machine is passed in structurally (`send` and `getState`), so this package depends on no
 * implementation.
 */
export type SwitchDragMachineEvent =
  | { readonly type: "press"; readonly checked: boolean }
  | { readonly type: "move"; readonly distance: number; readonly pastMidpoint: boolean }
  | { readonly type: "release" }
  | { readonly type: "cancel" }
  | { readonly type: "click" }
  | { readonly type: "setDisabled"; readonly disabled: boolean };

/** The part of `@cssints/machine`'s `Machine` this driver uses: one event in, one state and context out. */
export interface SwitchDragMachine {
  readonly send: (event: SwitchDragMachineEvent) => void;
  readonly getState: () => {
    readonly state: string;
    readonly context: SwitchDragContext;
  };
}

/**
 * Switch drag vocabulary <-> `specs/patterns/switch-drag.qnt`. Parts: `rail` (the input the class is on). The
 * gesture's own words — `press`, `move` (with `distance` and `pastMidpoint` in `value`), `release`, `cancel`, `click`
 * — are the same ones the adapter's pointer events name, so the file could drive a DOM as well as the machine.
 */
export const switchDragBridge: SpecBridge = {
  setup: (config) =>
    switchDragConfig(config).disabled ? [specEvent("set_disabled", { off: true })] : [],
  event: (step) => {
    switch (step.event) {
      case "press":
        return [specEvent("press")];
      case "move": {
        const { distance, pastMidpoint } = moveOf(step.value);
        return distance > SWITCH_DRAG_PX
          ? [specEvent("move", { across: pastMidpoint })]
          : [specEvent("move_near")];
      }
      case "release":
        return [specEvent("release")];
      case "cancel":
        return [specEvent("cancel")];
      case "click":
        return [specEvent("click")];
      case "prop":
        if (step.prop === "disabled" && typeof step.value === "boolean") {
          return [specEvent("set_disabled", { off: step.value })];
        }
        throw new Unsupported(`prop ${step.prop ?? ""}`);
      default:
        throw new Unsupported(`event ${step.event}`);
    }
  },
  value: (state) => ({
    checked: state["checked"] === true,
    dragging: state["phase"] === "dragging",
  }),
  focus: () => null,
  visible: () => [PART_CONSTANT],
  attr: (state: QuintModelValue, target: string, name: string) => {
    if (partOf(target) !== PART_CONSTANT) {
      throw new Unsupported(`part ${target}`);
    }
    if (name !== SIDE_ATTRIBUTE) {
      throw new Unsupported(`attribute ${name} on ${target}`);
    }
    return sideOf(state["phase"], state["crossed"]);
  },
  events: () => [],
};

/**
 * The machine as a replay target: a step sends the event `@cssints/machine` would receive, and an expectation reads
 * the machine's state and context. `press` carries the value the platform holds, as the adapter's does; `move` is
 * decided by the machine's threshold, as the pointer's is.
 */
export const switchDragDriver = (machine: SwitchDragMachine, config: SwitchDragConfig): Driver => {
  if (config.disabled) {
    machine.send({ type: "setDisabled", disabled: true });
  }
  const context = (): SwitchDragContext => machine.getState().context;
  const perform = (step: ActionStep): void => {
    switch (step.event) {
      case "press":
        machine.send({ type: "press", checked: context().checked });
        return;
      case "move": {
        const { distance, pastMidpoint } = moveOf(step.value);
        machine.send({ type: "move", distance, pastMidpoint });
        return;
      }
      case "release":
        machine.send({ type: "release" });
        return;
      case "cancel":
        machine.send({ type: "cancel" });
        return;
      case "click":
        machine.send({ type: "click" });
        return;
      case "prop":
        if (step.prop === "disabled" && typeof step.value === "boolean") {
          machine.send({ type: "setDisabled", disabled: step.value });
          return;
        }
        throw new Unsupported(`prop ${step.prop ?? ""}`);
      default:
        throw new Unsupported(`event ${step.event}`);
    }
  };
  const observer: Observer = {
    focus: () => null,
    attr: (target, name) => {
      if (partOf(target) !== PART_CONSTANT) {
        throw new Unsupported(`part ${target}`);
      }
      if (name !== SIDE_ATTRIBUTE) {
        throw new Unsupported(`attribute ${name} on ${target}`);
      }
      const now = machine.getState();
      return sideOf(now.state, context().crossed);
    },
    visible: () => [PART_CONSTANT],
    events: () => [],
    value: () => ({
      checked: context().checked,
      dragging: machine.getState().state === "dragging",
    }),
  };
  return { perform, observer };
};

/** The user-level steps a differential walk draws from. */
export const switchDragSteps: ReadonlyArray<ActionStep> = [
  { event: "press" },
  { event: "move", value: { distance: 2, pastMidpoint: false } },
  { event: "move", value: { distance: 2, pastMidpoint: true } },
  { event: "move", value: { distance: 12, pastMidpoint: false } },
  { event: "move", value: { distance: 12, pastMidpoint: true } },
  { event: "release" },
  { event: "cancel" },
  { event: "click" },
  { event: "prop", prop: "disabled", value: true },
  { event: "prop", prop: "disabled", value: false },
];

export const switchDragProbe: Probe = {
  attrs: [[PART_CONSTANT, SIDE_ATTRIBUTE]],
  value: true,
  events: [],
};
