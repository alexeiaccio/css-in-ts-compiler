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
