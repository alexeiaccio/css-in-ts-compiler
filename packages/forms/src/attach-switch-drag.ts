import { createSwitchDrag } from "./switch-drag.ts";

/** What `attachSwitchDrag` takes: the threshold and a listener for the turns a drag commits. */
export interface AttachSwitchDragOptions {
  /**
   * How far, in screen px, the pointer must travel before the press is a drag rather than a click. Default 4: the one
   * threshold the kit has (`DRAG_PX` in `@cssints/headless`'s canvas maths, the diagram's and the card board's
   * `dragThreshold`). The number is the contract here — importing `@cssints/headless` for it would put a Solid package
   * in a browser module that needs none of it.
   */
  readonly threshold?: number | undefined;
  /**
   * Called with the value a drag committed. The adapter also dispatches `input` and `change` on the element, both
   * bubbling, so a primitive that listens (as `createNativeSwitch` does) hears the turn without this.
   */
  readonly onChange?: ((checked: boolean) => void) | undefined;
}

interface Gesture {
  readonly rect: DOMRect;
  /** Where the press was, in screen px. */
  readonly x: number;
  /** The rail's height: the thumb's diameter, and the travel of its leading edge. */
  readonly size: number;
  /** The fraction is measured from the leading edge, so `:dir(rtl)` needs no second formula. */
  readonly rtl: boolean;
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * The rail drag of the fallback switch: pointer events on the input, the machine in `./switch-drag.ts`, and the two
 * things a machine cannot own — the rail's geometry and the platform's click.
 *
 * A primary press on an enabled input starts the gesture and captures the pointer (`try`, because a synthetic
 * `PointerEvent` is not an active pointer); the rail's box, its `direction` and the press's x are read once. Each move
 * sends the distance travelled and the side of the midpoint, and while the machine is `dragging` writes the CSS the
 * rail reads: `--forms-at`, the thumb's leading edge in px, and `data-forms-side` (`on` past the midpoint, `off`
 * before it). A release past the threshold writes `input.checked` from the machine and dispatches `input` and `change`,
 * so the host hears exactly one turn; the click the browser sends after that release is cancelled
 * (`preventDefault`), which is what puts the platform's own flip back. A press that never travelled writes nothing and
 * leaves the click to the platform. `pointercancel` and a lost capture put the value back and clear both properties. A
 * release that fires no click (a synthetic pointer is not captured) leaves a suppression behind, which the next press
 * anywhere or key on the input settles first, so it cannot swallow that click.
 *
 * Attach it only where `hasNativeSwitch()` is `false`: Safari's own switch already drags, and the rail is the fallback.
 *
 * @param {HTMLInputElement} input the switch's own `<input type="checkbox" switch>`
 * @param {AttachSwitchDragOptions} options the threshold (default 4) and a listener for the committed turns
 * @returns {() => void} the detach, for the host's cleanup
 */
export const attachSwitchDrag = (
  input: HTMLInputElement,
  options: AttachSwitchDragOptions = {},
): (() => void) => {
  const drag = createSwitchDrag({
    checked: input.checked,
    disabled: input.disabled,
    threshold: options.threshold,
  });
  let gesture: Gesture | undefined;

  const context = () => drag.machine.getState().context;

  const capture = (pointerId: number): void => {
    try {
      input.setPointerCapture(pointerId);
    } catch {
      return;
    }
  };

  const clearRail = (): void => {
    input.style.removeProperty("--forms-at");
    delete input.dataset["formsSide"];
  };

  const settle = (): void => {
    if (context().suppressed) {
      drag.machine.send({ type: "click" });
    }
  };

  let watched: Document | undefined;

  const watch = (): void => {
    const live = input.ownerDocument;
    if (live === watched) {
      return;
    }
    watched?.removeEventListener("pointerdown", settle, true);
    live.addEventListener("pointerdown", settle, true);
    watched = live;
  };

  const syncDisabled = (): void => {
    if (input.disabled !== context().disabled) {
      drag.machine.send({ type: "setDisabled", disabled: input.disabled });
    }
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || input.disabled) {
      return;
    }
    syncDisabled();
    watch();
    const rect = input.getBoundingClientRect();
    gesture = {
      rect,
      x: event.clientX,
      size: rect.height,
      rtl: getComputedStyle(input).direction === "rtl",
    };
    drag.machine.send({ type: "press", checked: input.checked });
    capture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent): void => {
    const at = gesture;
    if (at === undefined) {
      return;
    }
    const distance = Math.abs(event.clientX - at.x);
    const fraction = clamp(
      at.rtl
        ? (at.rect.right - event.clientX) / at.rect.width
        : (event.clientX - at.rect.left) / at.rect.width,
    );
    drag.machine.send({ type: "move", distance, pastMidpoint: fraction > 0.5 });
    if (!drag.dragging()) {
      return;
    }
    input.style.setProperty("--forms-at", `${fraction * at.size}px`);
    input.dataset["formsSide"] = context().crossed ? "on" : "off";
  };

  const onPointerUp = (): void => {
    if (gesture === undefined) {
      return;
    }
    gesture = undefined;
    const dragged = drag.dragging();
    const before = input.checked;
    drag.machine.send({ type: "release" });
    const after = context();
    clearRail();
    if (!dragged || after.checked === before) {
      return;
    }
    input.checked = after.checked;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    options.onChange?.(after.checked);
  };

  const onEnd = (): void => {
    gesture = undefined;
    const wasDragging = drag.dragging();
    drag.machine.send({ type: "cancel" });
    clearRail();
    if (wasDragging) {
      input.checked = context().checked;
    }
  };

  const onClick = (event: MouseEvent): void => {
    syncDisabled();
    if (context().suppressed) {
      event.preventDefault();
      drag.machine.send({ type: "click" });
      input.checked = context().checked;
      return;
    }
    drag.machine.send({ type: "click" });
  };

  input.addEventListener("pointerdown", onPointerDown);
  input.addEventListener("pointermove", onPointerMove);
  input.addEventListener("pointerup", onPointerUp);
  input.addEventListener("pointercancel", onEnd);
  input.addEventListener("lostpointercapture", onEnd);
  input.addEventListener("click", onClick);
  input.addEventListener("keydown", settle);

  return () => {
    input.removeEventListener("pointerdown", onPointerDown);
    input.removeEventListener("pointermove", onPointerMove);
    input.removeEventListener("pointerup", onPointerUp);
    input.removeEventListener("pointercancel", onEnd);
    input.removeEventListener("lostpointercapture", onEnd);
    input.removeEventListener("click", onClick);
    input.removeEventListener("keydown", settle);
    watched?.removeEventListener("pointerdown", settle, true);
    clearRail();
    drag.machine.destroy();
  };
};
