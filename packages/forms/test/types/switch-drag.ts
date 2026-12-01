import type { SwitchDragMachine } from "@cssints/apg-specs/patterns/switch-drag.bridge";

import {
  type SwitchDrag,
  type SwitchDragEvent,
  attachSwitchDrag,
  createSwitchDrag,
  hasNativeSwitch,
  switchDragDefinition,
} from "../../src/runtime.ts";

const drag: SwitchDrag = createSwitchDrag({ checked: true, disabled: false, threshold: 6 });
const machine: SwitchDragMachine = drag.machine;
export const checked: boolean = drag.checked();
export const dragging: boolean = drag.dragging();
export const native: boolean = hasNativeSwitch();
export const start = switchDragDefinition.start;

export const press: SwitchDragEvent = { type: "press", checked: false };
export const move: SwitchDragEvent = { type: "move", distance: 9, pastMidpoint: true };
machine.send(press);
machine.send(move);

const input = document.createElement("input");
input.checked = true;
export const detach: () => void = attachSwitchDrag(input, {
  threshold: 4,
  onChange: (next) => {
    const value: boolean = next;
    void value;
  },
});
export const plain: () => void = attachSwitchDrag(input);

// @ts-expect-error a move carries the distance and the midpoint
export const wrongMove: SwitchDragEvent = { type: "move", distance: 9 };
// @ts-expect-error the threshold is a number of pixels
export const wrongThreshold: SwitchDrag = createSwitchDrag({ threshold: "4px" });
