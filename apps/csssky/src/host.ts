import type { Accessor } from "solid-js";
import { createEffect, createSignal, onCleanup } from "solid-js";

import { type Component, type Instance, mount } from "@cssints/tea";

export interface TeaHostOptions<Model, Key> {
  /** What the screen is mounted for: a route's params, a handle, a tab. A new value remounts it. */
  readonly key: Accessor<Key>;
  /** Seeds each mount instead of the component's `init`; called with the key it is mounted for. */
  readonly model?: (key: Key) => Model;
  /** How many messages the instance keeps: a screen with history asks for a window, a feed asks for none. */
  readonly log?: number | false;
}

export interface TeaHost<Model extends object, Message> {
  /** The mounted instance: a new one after a remount, so call it rather than holding it. */
  readonly instance: Accessor<Instance<Model, Message>>;
  /** The element the mounted view lives in: the frame reads its panes before `attach` puts it on the page. */
  readonly pane: Accessor<HTMLDivElement>;
  /** Draws the screen: `<div ref={host.attach} />`. */
  readonly attach: (element: Element) => void;
}

/**
 * Mounts a tea component into an element the host owns, and mounts a fresh one (a fresh model, an
 * empty log) when `key` changes, disposing the previous one there and then.
 *
 * The first instance is mounted here, in the component body; a remount is mounted in the compute of
 * an effect, because Solid 2 forbids creating a root in the effect phase (`onSettled` and an
 * effect's own callback are leaf scopes).
 *
 * @param {Component<Model, Message, Props>} component - the tea component to mount
 * @param {(key: Key) => Props} props - its props, built at each mount from the key it is mounted for
 * @param {TeaHostOptions<Model, Key>} options - the key a remount follows, an optional model seed and the log window
 * @returns {TeaHost<Model, Message>} the mounted instance (an accessor) and the ref callback that draws it
 */
export const createTeaHost = <Model extends object, Message, Props, Key = unknown>(
  component: Component<Model, Message, Props>,
  props: (key: Key) => Props,
  options: TeaHostOptions<Model, Key>,
): TeaHost<Model, Message> => {
  const make = (
    key: Key,
  ): { readonly pane: HTMLDivElement; readonly instance: Instance<Model, Message> } => {
    const pane = document.createElement("div");
    const model = options.model?.(key);
    const instance = mount(component, props(key), pane, {
      ...(model === undefined ? {} : { model }),
      ...(options.log === undefined ? {} : { log: options.log }),
    });
    return { pane, instance };
  };

  const first = make(options.key());
  const [instance, setInstance] = createSignal(first.instance);
  const [pane, setPane] = createSignal(first.pane);
  let current = first;
  let target: Element | undefined;
  let booted = false;

  createEffect(
    () => {
      const key = options.key();
      if (!booted) {
        booted = true;
        return undefined;
      }
      return make(key);
    },
    (next) => {
      if (next === undefined) return;
      const previous = current;
      current = next;
      previous.instance.dispose();
      previous.pane.remove();
      target?.replaceChildren(next.pane);
      setInstance(() => next.instance);
      setPane(() => next.pane);
    },
  );

  onCleanup(() => {
    current.instance.dispose();
    current.pane.remove();
  });

  return {
    instance,
    pane,
    attach: (element) => {
      target = element;
      element.replaceChildren(current.pane);
    },
  };
};
