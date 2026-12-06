import { type Component, applyUpdate, initOf } from "./define.ts";

/** One logged message and the model after it: the snapshot `rewind` restores and `replay` recomputes. */
export interface Entry<Model, Message> {
  /** The number of the dispatch that produced the entry, not its index: a bounded window drops entries and keeps their numbers apart. */
  readonly seq: number;
  readonly message: Message;
  readonly model: Model;
}

/** The history of an instance: the kept entries, oldest first, and the model before the oldest kept one. */
export interface Log<Model, Message> extends Array<Entry<Model, Message>> {
  /** The model before the oldest kept entry: `init`'s model until a full window drops one. */
  base: Model;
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
