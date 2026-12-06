import { createSignal, onCleanup, onSettled } from "solid-js";

import { type Component, type Instance, mount } from "./runtime/index.ts";

interface Mounted<Model, Message> {
  host?: HTMLDivElement;
  instance?: Instance<Model, Message>;
}

export const useStoryHost = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
) => {
  const [instance, setInstance] = createSignal<Instance<Model, Message>>();
  const mounted: Mounted<Model, Message> = {};
  onCleanup(() => mounted.instance?.dispose());
  onSettled(() => {
    if (mounted.host !== undefined && mounted.instance === undefined) {
      mounted.instance = mount(component, { ...props }, mounted.host);
      setInstance(mounted.instance);
    }
  });
  const attach = (element: HTMLDivElement) => {
    mounted.host = element;
  };
  return { instance, attach };
};
