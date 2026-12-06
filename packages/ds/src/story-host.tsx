import { onCleanup } from "solid-js";

import { type Component, mount } from "./runtime/index.ts";

export const useStoryHost = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
) => {
  const host = document.createElement("div");
  const instance = mount(component, { ...props }, host);
  onCleanup(() => instance.dispose());
  const attach = (element: HTMLDivElement) => {
    element.appendChild(host);
  };
  return { instance, attach };
};
