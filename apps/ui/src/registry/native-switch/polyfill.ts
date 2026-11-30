/** Loads the vendored `input-switch-polyfill` once, and only where `switch` is not a property of the input. */
let requested = false;

export const loadSwitchPolyfill = (): void => {
  if (requested || typeof document === "undefined") {
    return;
  }
  if ("switch" in HTMLInputElement.prototype) {
    return;
  }
  requested = true;
  const script = document.createElement("script");
  script.type = "module";
  script.src = "/input-switch-polyfill.js";
  document.head.append(script);
};
