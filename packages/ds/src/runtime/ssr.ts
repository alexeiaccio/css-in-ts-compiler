import type { Component } from "./define.ts";
import { stringOf } from "./dom.ts";
import { createH } from "./h.ts";
import { initOf } from "./instance.ts";

export interface ServerRender<Model> {
  readonly html: string;
  readonly model: Model;
}

export const renderServer = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
): ServerRender<Model> => {
  const { model } = initOf(component, props);
  const h = createH<Message>();
  return { html: stringOf(component.view(h, model)), model };
};
