import { type Component, applyUpdate, initOf } from "./define.ts";

/** One logged message and the model after it: the snapshot `rewind` restores and `replay` recomputes. */
export interface Entry<Model, Message> {
  readonly seq: number;
  readonly message: Message;
  readonly model: Model;
}

export const replay = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
  messages: ReadonlyArray<Message>,
): Model => {
  const initial = initOf(component, props).model;
  return messages.reduce(
    (model, message) => applyUpdate(component, props, model, message).model,
    initial,
  );
};
