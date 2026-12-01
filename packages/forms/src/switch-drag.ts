import {
  type Clock,
  type ConfigEvent,
  type Machine,
  createMachine,
  defineMachine,
} from "@cssints/machine";

/**
 * The rail drag of a fallback switch, as a machine: a press, the 4 px threshold that turns it into a drag, the rail's
 * midpoint a release commits across, and the platform's click that follows the release.
 *
 * The states are the gesture — `idle`, `pressed` (a press that has not travelled) and `dragging` — and the context is
 * the spec's (`specs/patterns/switch-drag.qnt`): `checked`, `from` (the value at the press), `moved`, `crossed`,
 * `suppressed` and `disabled`. Nothing here is geometry: the distance the pointer travelled and the side of the
 * midpoint it is on arrive on the `move` event, and the adapter measures the rail.
 *
 * **The double toggle is a state, not a flag.** A release from `dragging` sets `suppressed`, and the `click` the
 * browser sends after any release only clears it: without that, a drag that turned the switch on would be turned back
 * off by the click the same gesture produces. A release from `pressed` never sets it — that click is the platform's
 * turn and must happen. `cancel` (a lost capture, `pointercancel`) puts the value back to `from` and leaves nothing to
 * swallow.
 *
 * The machine holds one setting, `threshold` (4 by default, the kit's `DRAG_PX`: canvas, diagram and cardboard use the
 * same number), because a `defineMachine` guard sees the context and the event, not the options. `disabled` is the
 * host's: a press on a disabled input is no transition at all.
 */
export interface SwitchDragContext {
  readonly checked: boolean;
  readonly from: boolean;
  readonly moved: boolean;
  readonly crossed: boolean;
  readonly suppressed: boolean;
  readonly disabled: boolean;
  readonly threshold: number;
}

/** The gesture: at rest, pressed, or a drag past the threshold. */
export type SwitchDragPhase = "idle" | "pressed" | "dragging";

type SwitchDragPayloads = {
  readonly press: { readonly checked: boolean };
  readonly move: { readonly distance: number; readonly pastMidpoint: boolean };
  readonly release: undefined;
  readonly cancel: undefined;
  readonly click: undefined;
  readonly setDisabled: { readonly disabled: boolean };
};

/** What the machine accepts: a press (with the value the platform holds), a move, an end, a click and the host's `disabled`. */
export type SwitchDragEvent =
  | { readonly type: "press"; readonly checked: boolean }
  | { readonly type: "move"; readonly distance: number; readonly pastMidpoint: boolean }
  | { readonly type: "release" }
  | { readonly type: "cancel" }
  | { readonly type: "click" }
  | { readonly type: "setDisabled"; readonly disabled: boolean };

/** The running machine, as a consumer names it. */
export type SwitchDragMachine = Machine<SwitchDragContext, SwitchDragPhase, SwitchDragEvent>;

type SwitchDragConfig = ConfigEvent<SwitchDragPayloads>;

const MOVE_PX = 4;

const distanceOf = (event: SwitchDragConfig) => (event.type === "move" ? event.distance : 0);

const sideOf = (event: SwitchDragConfig) => event.type === "move" && event.pastMidpoint;

const beyond = (context: SwitchDragContext, event: SwitchDragConfig) =>
  distanceOf(event) > context.threshold;

const disabledBy = (event: SwitchDragConfig) => event.type === "setDisabled" && event.disabled;

const heldBy = (event: SwitchDragConfig) => event.type === "press" && event.checked;

const resting: SwitchDragContext = {
  checked: false,
  from: false,
  moved: false,
  crossed: false,
  suppressed: false,
  disabled: false,
  threshold: MOVE_PX,
};

/** The machine's definition, for a harness or a test: the spec's states and context, with `threshold` as its setting. */
export const switchDragDefinition = defineMachine<SwitchDragPayloads>()({
  start: "idle",
  initial: resting,
  states: {
    idle: {
      on: {
        press: {
          target: "pressed",
          guard: (context) => !context.disabled,
          assign: (_context, event) => ({
            checked: heldBy(event),
            from: heldBy(event),
            moved: false,
            crossed: false,
            suppressed: false,
          }),
        },
        click: {
          target: "idle",
          assign: (context) => ({
            checked: context.suppressed ? context.checked : !context.checked,
            suppressed: false,
          }),
        },
        setDisabled: {
          target: "idle",
          assign: (_context, event) => ({ disabled: disabledBy(event) }),
        },
      },
    },
    pressed: {
      on: {
        move: [
          {
            target: "dragging",
            guard: beyond,
            assign: (_context, event) => ({ moved: true, crossed: sideOf(event) }),
          },
          { target: "pressed" },
        ],
        release: { target: "idle" },
        cancel: {
          target: "idle",
          assign: (context) => ({ checked: context.from, suppressed: false }),
        },
        setDisabled: {
          target: "pressed",
          assign: (_context, event) => ({ disabled: disabledBy(event) }),
        },
      },
    },
    dragging: {
      on: {
        move: [
          {
            target: "dragging",
            guard: beyond,
            assign: (_context, event) => ({ crossed: sideOf(event) }),
          },
          { target: "dragging" },
        ],
        release: {
          target: "idle",
          assign: (context) => ({
            checked: context.crossed ? !context.from : context.from,
            suppressed: true,
          }),
        },
        cancel: {
          target: "idle",
          assign: (context) => ({ checked: context.from, suppressed: false }),
        },
        setDisabled: {
          target: "dragging",
          assign: (_context, event) => ({ disabled: disabledBy(event) }),
        },
      },
    },
  },
});

/** What `createSwitchDrag` takes: the value the platform starts with, the host's `disabled`, the threshold and a clock. */
export interface SwitchDragOptions {
  /** The platform's value at attach: `input.checked`. */
  readonly checked?: boolean | undefined;
  /** The host's `disabled` at attach: `input.disabled`. */
  readonly disabled?: boolean | undefined;
  /** How far, in screen px, a press must travel before it is a drag. Default 4, the kit's `DRAG_PX`. */
  readonly threshold?: number | undefined;
  /** The clock, for a test; the system one by default. */
  readonly clock?: Clock | undefined;
}

/** The rail drag as a consumer reads it: the machine, the value it holds and whether the pointer is dragging. */
export interface SwitchDrag {
  readonly machine: SwitchDragMachine;
  /** The value the gesture holds; the input is written from it on a release. */
  readonly checked: () => boolean;
  /** `true` between the move that crossed the threshold and the release, the cancel or the lost capture. */
  readonly dragging: () => boolean;
}

/**
 * Run one rail's drag. The three accessors are plain reads of the machine — `@cssints/machine`'s store is the
 * reactive half, and the adapter wants the values, not a subscription.
 *
 * @param {SwitchDragOptions} options the value and `disabled` the platform starts with, the threshold and a clock
 * @returns {SwitchDrag} the machine, `checked()` and `dragging()`
 */
export const createSwitchDrag = (options: SwitchDragOptions = {}) => {
  const checked = options.checked === true;
  const machine: SwitchDragMachine = createMachine(
    {
      ...switchDragDefinition,
      initial: {
        ...switchDragDefinition.initial,
        checked,
        from: checked,
        disabled: options.disabled === true,
        threshold: options.threshold ?? MOVE_PX,
      },
    },
    options.clock === undefined ? {} : { clock: options.clock },
  );
  return {
    machine,
    checked: () => machine.getState().context.checked,
    dragging: () => machine.getState().state === "dragging",
  };
};
