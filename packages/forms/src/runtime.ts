/**
 * The run-time half of `@cssints/forms`: what a host asks a browser, and the rail's drag. A module of its own
 * (`@cssints/forms/runtime`), imported without the attribute: the import of a module with the attribute is build-time,
 * and the engine removes it from the client.
 */

export { attachSwitchDrag } from "./attach-switch-drag.ts";
export type { AttachSwitchDragOptions } from "./attach-switch-drag.ts";
export { createSwitchDrag, switchDragDefinition } from "./switch-drag.ts";
export type {
  SwitchDrag,
  SwitchDragContext,
  SwitchDragEvent,
  SwitchDragMachine,
  SwitchDragOptions,
  SwitchDragPhase,
} from "./switch-drag.ts";

/**
 * Whether the engine draws `<input type="checkbox" switch>` itself: the `switch` property of
 * `HTMLInputElement.prototype`, and `false` where there is no DOM. Spread `switch()` only when this is `false`: where the engine has the control,
 * `appearance: none` is exactly what would erase it, and the accent colours the platform's own switch instead.
 *
 * A module of its own (`@cssints/forms/runtime`), imported without the attribute: the import of a module with the
 * attribute is build-time, and the engine removes it from the client.
 *
 * @returns {boolean} whether the platform implements the `switch` attribute
 */
export const hasNativeSwitch = () => {
  const input = (globalThis as { HTMLInputElement?: { prototype: object } }).HTMLInputElement;
  return input !== undefined && Object.hasOwn(input.prototype, "switch");
};
